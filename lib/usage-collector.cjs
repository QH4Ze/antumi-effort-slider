"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

function getAntumiHome(customHome) {
  return customHome || process.env.ANTUMI_HOME || path.join(os.homedir(), ".antumi");
}

function getDbPath(customHome) {
  return path.join(getAntumiHome(customHome), "antumi.db");
}

function getDbSignature(customHome) {
  const dbPath = getDbPath(customHome);
  const parts = [];
  for (const p of [dbPath, `${dbPath}-wal`]) {
    try {
      const st = fs.statSync(p);
      parts.push(`${st.size}:${Math.floor(st.mtimeMs)}`);
    } catch {
      parts.push("0:0");
    }
  }
  return parts.join("|");
}

function toLocalDay(ms) {
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function projectNameFromPath(rawPath) {
  if (!rawPath || typeof rawPath !== "string") return "未分组";
  const cleaned = rawPath.trim().replace(/[\\/]+$/, "");
  if (!cleaned) return "未分组";
  const segs = cleaned.split(/[\\/]+/).filter(Boolean);
  return segs.length ? segs[segs.length - 1] : "未分组";
}

function formatModelLabel(rawModel) {
  const s = String(rawModel || "").trim();
  if (!s) return "Unknown";
  return s;
}

function parseQuotaScope(scopeStr) {
  try {
    const arr = JSON.parse(scopeStr);
    if (Array.isArray(arr)) {
      return {
        agent: String(arr[0] || "unknown"),
        account: String(arr[1] || "default"),
        windowKind: String(arr[2] || "session"),
        group: arr[3] ? String(arr[3]) : null
      };
    }
  } catch {}
  return { agent: "unknown", account: "default", windowKind: "session", group: null };
}

function loadSqlite() {
  try {
    return require("node:sqlite").DatabaseSync;
  } catch {
    return null;
  }
}

function collectUsageSnapshot(customHome) {
  const dbPath = getDbPath(customHome);
  const generatedAt = Date.now();
  const empty = { version: 1, generatedAt, dbExists: false, projects: [], models: [], rows: [], sessions: [], quotas: [], error: null };
  if (!fs.existsSync(dbPath)) return empty;

  const DatabaseSync = loadSqlite();
  if (!DatabaseSync) return { ...empty, dbExists: true, error: "node:sqlite unavailable" };

  let db = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });

    const sessionMeta = new Map();
    try {
      const stageRows = db.prepare(`
        SELECT cs.session_id, cs.provider_session_id, cs.workspace_path AS stage_cwd,
               c.workspace_path AS conv_cwd, c.parent_conversation_id, c.helper_of
        FROM conversation_stages cs
        LEFT JOIN conversations c ON c.id = cs.conversation_id
      `).all();
      for (const r of stageRows) {
        const cwd = r.stage_cwd || r.conv_cwd || null;
        const isSub = !!(r.parent_conversation_id || r.helper_of);
        if (r.session_id) sessionMeta.set(String(r.session_id), { cwd, isSub });
        if (r.provider_session_id) sessionMeta.set(String(r.provider_session_id), { cwd, isSub });
      }
    } catch {}

    const projectIdxMap = new Map();
    const projects = [];
    const getProjectIdx = (name) => {
      let idx = projectIdxMap.get(name);
      if (idx === undefined) { idx = projects.length; projects.push(name); projectIdxMap.set(name, idx); }
      return idx;
    };

    const modelIdxMap = new Map();
    const models = [];
    const getModelIdx = (name) => {
      let idx = modelIdxMap.get(name);
      if (idx === undefined) { idx = models.length; models.push(name); modelIdxMap.set(name, idx); }
      return idx;
    };

    const bucketMap = new Map();
    const sessionBucketSet = new Set();
    const sessions = [];

    const records = db.prepare("SELECT file, id, at, data FROM usage_records").all();
    for (const rec of records) {
      let d;
      try { d = JSON.parse(rec.data); } catch { continue; }
      const ts = rec.at ?? d.at;
      const day = toLocalDay(ts);
      if (!day) continue;

      const sessId = d.session ? String(d.session) : (rec.file ? String(rec.file) : String(rec.id || ""));
      const meta = sessId ? sessionMeta.get(sessId) : null;
      const cwd = d.cwd || meta?.cwd || null;
      const projName = projectNameFromPath(cwd);
      const modelName = formatModelLabel(d.model);
      const agent = String(d.agent || (rec.id ? String(rec.id).split("/")[0] : "unknown"));
      const isSub = !!(meta?.isSub || /subagent/i.test(String(rec.file || "")) || /subagent/i.test(String(rec.id || "")));

      const input = Math.max(0, Number(d.input) || 0);
      const output = Math.max(0, Number(d.output) || 0);
      const cacheRead = Math.max(0, Number(d.cacheRead) || 0);
      const cacheWrite = Math.max(0, Number(d.cacheWrite) || 0);
      const costUsd = typeof d.costUsd === "number" && Number.isFinite(d.costUsd) ? d.costUsd : 0;

      const pIdx = getProjectIdx(projName);
      const mIdx = getModelIdx(modelName);
      const key = `${day}|${pIdx}|${mIdx}|${agent}`;
      let b = bucketMap.get(key);
      if (!b) {
        b = { d: day, p: pIdx, m: mIdx, a: agent, in: 0, out: 0, cr: 0, cw: 0, n: 0, sub: 0, usd: 0 };
        bucketMap.set(key, b);
      }
      b.in += input;
      b.out += output;
      b.cr += cacheRead;
      b.cw += cacheWrite;
      b.n += 1;
      b.usd += costUsd;
      if (isSub) b.sub += input + output;

      if (sessId) {
        const sKey = `${day}|${pIdx}|${sessId}`;
        if (!sessionBucketSet.has(sKey)) {
          sessionBucketSet.add(sKey);
          sessions.push([day, pIdx, sessId]);
        }
      }
    }

    const rows = [...bucketMap.values()].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (b.in + b.out) - (a.in + a.out)));

    const quotas = [];
    try {
      const qRows = db.prepare(`
        SELECT q.scope, q.at, q.data
        FROM usage_quota_samples q
        INNER JOIN (
          SELECT scope, MAX(at) AS max_at FROM usage_quota_samples GROUP BY scope
        ) latest ON q.scope = latest.scope AND q.at = latest.max_at
        ORDER BY q.at DESC
      `).all();
      for (const qr of qRows) {
        let qd;
        try { qd = JSON.parse(qr.data); } catch { continue; }
        const parsed = parseQuotaScope(qr.scope);
        const used = Math.min(100, Math.max(0, Number(qd.used) || 0));
        quotas.push({
          scope: qr.scope,
          agent: parsed.agent,
          account: parsed.account,
          windowKind: parsed.windowKind,
          group: parsed.group,
          used,
          remaining: Math.round(Math.max(0, 100 - used) * 10) / 10,
          resetAt: typeof qd.reset === "number" ? qd.reset : null,
          at: Number(qd.at || qr.at) || generatedAt,
          identity: qd.identity || null
        });
      }
    } catch {}

    return { version: 1, generatedAt, dbExists: true, projects, models, rows, sessions, quotas, error: null };
  } catch (err) {
    return { ...empty, dbExists: true, error: String(err && err.message || err) };
  } finally {
    if (db) { try { db.close(); } catch {} }
  }
}

module.exports = {
  getAntumiHome,
  getDbPath,
  getDbSignature,
  toLocalDay,
  projectNameFromPath,
  parseQuotaScope,
  collectUsageSnapshot
};
