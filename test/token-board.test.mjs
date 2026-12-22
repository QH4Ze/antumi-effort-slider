import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";

const require = createRequire(import.meta.url);
const board = require("../lib/token-board.js");
const collector = require("../lib/usage-collector.cjs");

test("formatTokens, niceCeiling, computeBookCount, and formatResetCountdown format accurately", () => {
  assert.equal(board.formatTokens(0), "0");
  assert.equal(board.formatTokens(850), "850");
  assert.equal(board.formatTokens(12500), "12.5k");
  assert.equal(board.formatTokens(420000000), "420M");
  assert.equal(board.formatTokens(189400000), "189M");
  assert.equal(board.formatTokens(26500000), "26.5M");
  assert.equal(board.niceCeiling(82000000), 100000000);
  assert.equal(board.niceCeiling(41000000), 50000000);
  assert.equal(board.computeBookCount(420000000), 658);

  const now = Date.UTC(2026, 11, 22, 10, 0, 0);
  assert.equal(board.formatResetCountdown(now + (112 * 60000), now), "1小时52分");
  assert.equal(board.formatResetCountdown(now + (45 * 60000), now), "45分钟");
  assert.equal(board.formatResetCountdown(now - 1000, now), "即将重置");
});

test("buildBoardViewModel aggregates KPIs, heatmap, daily stacked series, and project/range filters", () => {
  const now = new Date(2026, 11, 22, 12, 0, 0);
  const snapshot = {
    projects: ["小程序", "Antumi"],
    models: ["gemini-4-neon", "claude-opus-5-5"],
    rows: [
      { d: "2026-12-22", p: 0, m: 0, a: "antigravity", in: 10000000, out: 100000, cr: 9000000, cw: 0, n: 10, sub: 1000000 },
      { d: "2026-12-21", p: 1, m: 1, a: "claude", in: 5000000, out: 200000, cr: 4000000, cw: 0, n: 5, sub: 0 },
      { d: "2026-11-01", p: 0, m: 0, a: "antigravity", in: 20000000, out: 500000, cr: 15000000, cw: 0, n: 20, sub: 0 }
    ],
    sessions: [
      ["2026-12-22", 0, "s1"],
      ["2026-12-21", 1, "s2"],
      ["2026-11-01", 0, "s3"]
    ],
    quotas: [
      { agent: "antigravity", account: "default", windowKind: "session", group: null, used: 44, remaining: 56, resetAt: now.getTime() + 6720000 }
    ]
  };

  const vm30 = board.buildBoardViewModel(snapshot, { range: "30d", project: "__all__", now });
  assert.equal(vm30.kpis.sessions, 2);
  assert.equal(vm30.kpis.messages, 15);
  assert.equal(vm30.kpis.totalTokens, 15300000);
  assert.equal(vm30.kpis.activeDays, 2);
  assert.equal(vm30.kpis.topModel, "gemini-4-neon");
  assert.equal(vm30.seriesDays.length, 30);
  assert.equal(vm30.seriesDays[29].day, "2026-12-22");
  assert.equal(vm30.seriesDays[29].total, 10100000);
  assert.equal(vm30.heatmap.weeks, 26);

  const vmProj = board.buildBoardViewModel(snapshot, { range: "30d", project: "Antumi", now });
  assert.equal(vmProj.kpis.sessions, 1);
  assert.equal(vmProj.kpis.totalTokens, 5200000);
  assert.equal(vmProj.kpis.topModel, "claude-opus-5-5");

  const vmAll = board.buildBoardViewModel(snapshot, { range: "all", project: "__all__", now });
  assert.equal(vmAll.kpis.sessions, 3);
  assert.equal(vmAll.kpis.totalTokens, 35800000);

  const qCard = board.formatQuotaCard(snapshot.quotas[0], now.getTime());
  assert.equal(qCard.title, "Gemini");
  assert.equal(qCard.rem, 56);
  assert.equal(qCard.badge.text, "充裕");
});

test("collectUsageSnapshot reads antumi.db read-only, joins missing cwd, and parses quotas", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-usage-test-"));
  try {
    const dbPath = path.join(dir, "antumi.db");
    const db = new DatabaseSync(dbPath);
    db.exec(`
      CREATE TABLE conversations (id TEXT PRIMARY KEY, workspace_path TEXT, parent_conversation_id TEXT, helper_of TEXT);
      CREATE TABLE conversation_stages (id TEXT PRIMARY KEY, conversation_id TEXT, session_id TEXT, provider_session_id TEXT, workspace_path TEXT);
      CREATE TABLE usage_records (file TEXT, id TEXT, at INTEGER, data TEXT);
      CREATE TABLE usage_quota_samples (scope TEXT, at INTEGER, data TEXT);
    `);
    const ts = new Date(2026, 11, 22, 15, 30, 0).getTime();
    db.prepare("INSERT INTO conversations VALUES (?,?,?,?)").run("c1", "C:\\Users\\demo\\Desktop\\Antumi", null, null);
    db.prepare("INSERT INTO conversation_stages VALUES (?,?,?,?,?)").run("st1", "c1", "sess-a", "prov-a", null);
    db.prepare("INSERT INTO usage_records VALUES (?,?,?,?)").run(
      "live", "antigravity/1", ts,
      JSON.stringify({ agent: "antigravity", model: "gemini-4-neon", input: 50000, output: 1000, cacheRead: 40000, cacheWrite: 0, cwd: null, session: "prov-a" })
    );
    db.prepare("INSERT INTO usage_records VALUES (?,?,?,?)").run(
      "subagents/run.jsonl", "claude/2", ts,
      JSON.stringify({ agent: "claude", model: "claude-opus-5-5", input: 20000, output: 500, cacheRead: 10000, cacheWrite: 0, cwd: "C:\\Users\\demo\\Desktop\\DemoProj", session: "sess-b" })
    );
    db.prepare("INSERT INTO usage_quota_samples VALUES (?,?,?)").run(
      JSON.stringify(["antigravity", "default", "session", null]), ts,
      JSON.stringify({ at: ts, used: 42.4, reset: ts + 3600000, identity: "u@example.com" })
    );
    db.close();

    const snap = collector.collectUsageSnapshot(dir);
    assert.equal(snap.dbExists, true);
    assert.equal(snap.error, null);
    assert.deepEqual(snap.projects.sort(), ["Antumi", "DemoProj"]);
    assert.equal(snap.rows.length, 2);
    assert.equal(snap.quotas.length, 1);
    assert.equal(snap.quotas[0].remaining, 57.6);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
