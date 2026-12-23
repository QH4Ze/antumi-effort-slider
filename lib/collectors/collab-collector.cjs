"use strict";

const fs = require("node:fs");
const { getAntumiHome, getDbPath } = require("../shared/paths.cjs");
const { getDbSignature, loadSqlite, safeJson, clipText, resolveProjectName } = require("../shared/db-util.cjs");

function normalizeQuestions(rawQuestions, attempt) {
  if (!Array.isArray(rawQuestions)) return [];
  const curAttempt = Number.isFinite(Number(attempt)) ? Number(attempt) : 0;
  return rawQuestions.filter((q) => q && typeof q === "object" && q.id).map((q) => ({
    id: String(q.id),
    text: clipText(q.text || "", 1200),
    options: Array.isArray(q.options) ? q.options.map((o) => String(o)).slice(0, 8) : [],
    askedAt: Number(q.askedAt) || 0,
    attempt: Number.isFinite(Number(q.attempt)) ? Number(q.attempt) : 0,
    answer: q.answer != null ? clipText(q.answer, 1200) : null,
    answeredAt: Number(q.answeredAt) || null,
    open: q.answer == null && (Number.isFinite(Number(q.attempt)) ? Number(q.attempt) : 0) >= curAttempt
  }));
}

function collectCollabSnapshot(customHome, opts = {}) {
  const dbPath = getDbPath(customHome);
  const generatedAt = Date.now();
  const maxCalls = Number(opts.maxCalls) > 0 ? Number(opts.maxCalls) : 80;
  const maxDiscussions = Number(opts.maxDiscussions) > 0 ? Number(opts.maxDiscussions) : 20;
  const maxPostsPerDiscussion = Number(opts.maxPostsPerDiscussion) > 0 ? Number(opts.maxPostsPerDiscussion) : 60;
  const maxMsgsPerConv = Number(opts.maxMsgsPerConv) > 0 ? Number(opts.maxMsgsPerConv) : 24;

  const empty = {
    version: 1, generatedAt, dbExists: false, error: null,
    conversations: {}, agentCalls: [], discussions: [], squadCalls: [], taskCalls: [], deliveries: [], messagesByConv: {}
  };

  if (!fs.existsSync(dbPath)) return empty;
  const DatabaseSync = loadSqlite();
  if (!DatabaseSync) return { ...empty, dbExists: true, error: "node:sqlite unavailable" };

  let db = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });

    const convMap = {};
    try {
      const cRows = db.prepare(`
        SELECT id, title, agent, workspace_path, project_paths, parent_conversation_id,
               agent_call_id, discussion_id, squad_run_id, task_id, helper_of, created_at, updated_at
        FROM conversations ORDER BY updated_at DESC LIMIT 300
      `).all();
      for (const r of cRows) {
        convMap[r.id] = {
          id: r.id, title: clipText(r.title || "未命名会话", 140), agent: String(r.agent || "unknown"),
          project: resolveProjectName(r.project_paths, r.workspace_path),
          parentId: r.parent_conversation_id || null, agentCallId: r.agent_call_id || null,
          discussionId: r.discussion_id || null, squadRunId: r.squad_run_id || null,
          taskId: r.task_id || null, helperOf: r.helper_of || null,
          createdAt: Number(r.created_at) || 0, updatedAt: Number(r.updated_at) || 0
        };
      }
    } catch {}

    const activeParentIds = new Set();

    const agentCalls = [];
    try {
      for (const r of db.prepare("SELECT id, parent_id, data FROM agent_calls").all()) {
        const d = safeJson(r.data, null);
        if (!d || typeof d !== "object") continue;
        const parentId = String(d.parentId || r.parent_id || "");
        const parentConv = convMap[parentId] || null;
        const childConv = d.conversationId ? convMap[d.conversationId] || null : null;
        const prof = d.profile && typeof d.profile === "object" ? d.profile : {};
        const createdAt = Number(d.createdAt) || childConv?.createdAt || 0;
        const updatedAt = Number(d.updatedAt) || childConv?.updatedAt || createdAt;
        if (parentId) activeParentIds.add(parentId);
        agentCalls.push({
          id: String(d.id || r.id), parentId,
          conversationId: d.conversationId ? String(d.conversationId) : null,
          ref: d.ref ? String(d.ref) : null,
          agent: String(prof.agent || childConv?.agent || "unknown"),
          profileName: clipText(prof.name || prof.agent || "子智能体", 64),
          model: prof.model ? String(prof.model) : null,
          effort: prof.effort ? String(prof.effort) : null,
          instruction: clipText(d.instruction || "", 4000),
          result: typeof d.result === "string" ? clipText(d.result, 4000) : clipText(d.result?.text || "", 4000),
          error: clipText(d.error || "", 1500),
          state: String(d.state || "unknown"),
          readOnly: !!d.readOnly,
          workspace: d.workspace ? String(d.workspace) : null,
          scope: Array.isArray(d.scope) ? d.scope.map(String) : null,
          waiting: d.waiting || null,
          attempt: Number(d.attempt) || 0,
          questions: normalizeQuestions(d.questions, d.attempt),
          createdAt, updatedAt, endedAt: d.endedAt != null ? Number(d.endedAt) : null,
          project: parentConv?.project || childConv?.project || "未分组",
          parentTitle: parentConv?.title || "主会话",
          parentAgent: parentConv?.agent || "antigravity"
        });
      }
      agentCalls.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
      if (agentCalls.length > maxCalls) agentCalls.length = maxCalls;
    } catch {}

    const discussions = [];
    try {
      const dRows = db.prepare(`
        SELECT id, title, topic, project_paths, chair_id, max_rounds, state, round, format, created_at, updated_at
        FROM discussions WHERE archived_at IS NULL ORDER BY updated_at DESC LIMIT ?
      `).all(maxDiscussions);
      const memberStmt = db.prepare(`
        SELECT id, discussion_id, position, conversation_id, agent, model, effort, name, role
        FROM discussion_members WHERE discussion_id = ? AND removed_at IS NULL ORDER BY position ASC
      `);
      const postStmt = db.prepare(`
        SELECT id, discussion_id, sequence, round, member_id, kind, text, mentions, state, error, verdict, reply_to, created_at, updated_at
        FROM discussion_posts WHERE discussion_id = ? ORDER BY sequence DESC LIMIT ?
      `);
      for (const dr of dRows) {
        const members = [];
        try {
          for (const m of memberStmt.all(dr.id)) {
            members.push({
              id: m.id, position: Number(m.position) || 0, conversationId: m.conversation_id || null,
              agent: String(m.agent || "unknown"), model: m.model || null, effort: m.effort || null,
              name: clipText(m.name || m.agent || "成员", 64), role: clipText(m.role || "", 120)
            });
          }
        } catch {}
        const posts = [];
        try {
          for (const p of postStmt.all(dr.id, maxPostsPerDiscussion).reverse()) {
            const mentions = safeJson(p.mentions, []);
            posts.push({
              id: p.id, sequence: Number(p.sequence) || 0, round: Number(p.round) || 0,
              memberId: p.member_id || null, kind: String(p.kind || "post"), state: String(p.state || "done"),
              mentions: Array.isArray(mentions) ? mentions.map(String) : [],
              replyTo: p.reply_to || null, verdict: p.verdict || null,
              text: clipText(p.text || "", 3200), error: clipText(p.error || "", 1200),
              createdAt: Number(p.created_at) || 0, updatedAt: Number(p.updated_at) || Number(p.created_at) || 0
            });
          }
        } catch {}
        discussions.push({
          id: dr.id, title: clipText(dr.title || "多 Agent 讨论", 140), topic: clipText(dr.topic || "", 500),
          format: String(dr.format || "roundtable"), state: String(dr.state || "idle"),
          round: Number(dr.round) || 0, maxRounds: Number(dr.max_rounds) || 0,
          chairId: dr.chair_id || null, project: resolveProjectName(dr.project_paths, null),
          createdAt: Number(dr.created_at) || 0, updatedAt: Number(dr.updated_at) || 0, members, posts
        });
      }
    } catch {}

    const squadMetaMap = new Map();
    try {
      for (const sr of db.prepare("SELECT id, data FROM squads").all()) {
        const sd = safeJson(sr.data, {});
        squadMetaMap.set(sr.id, {
          id: sr.id, name: clipText(sd.name || "团队", 64),
          members: Array.isArray(sd.members)
            ? sd.members.map((m) => ({
                id: m.id, name: clipText(m.name || m.agent || "成员", 48),
                agent: String(m.agent || "unknown"), model: m.model || null, capability: m.capability || null
              }))
            : []
        });
      }
    } catch {}

    const taskMap = new Map();
    try {
      for (const tr of db.prepare("SELECT id, title, status, agent, squad_id, awaiting_input, created_at, updated_at FROM tasks").all()) {
        taskMap.set(tr.id, {
          id: tr.id, title: clipText(tr.title || "任务", 140), status: String(tr.status || ""),
          agent: tr.agent ? String(tr.agent) : null, squadId: tr.squad_id || null,
          awaitingInput: !!tr.awaiting_input, createdAt: Number(tr.created_at) || 0, updatedAt: Number(tr.updated_at) || 0
        });
      }
    } catch {}

    const squadCalls = [];
    try {
      for (const r of db.prepare("SELECT id, parent_id, ref, task_id, data FROM squad_calls").all()) {
        const d = safeJson(r.data, null);
        if (!d || typeof d !== "object") continue;
        const parentId = String(d.parentId || r.parent_id || "");
        const parentConv = convMap[parentId] || null;
        const taskInfo = taskMap.get(r.task_id) || null;
        const squadInfo = d.squad || squadMetaMap.get(d.squadId || taskInfo?.squadId) || null;
        if (parentId) activeParentIds.add(parentId);
        squadCalls.push({
          id: String(d.id || r.id), parentId, ref: String(d.ref || r.ref || ""), taskId: String(d.taskId || r.task_id || ""),
          squadId: squadInfo?.id || d.squadId || taskInfo?.squadId || null,
          squadName: clipText(squadInfo?.name || "协同团队", 64),
          state: String(d.state || taskInfo?.status || "unknown"),
          instruction: clipText(d.instruction || d.prompt || taskInfo?.title || "", 3200),
          result: clipText(typeof d.result === "string" ? d.result : (d.result?.text || ""), 3200),
          error: clipText(d.error || "", 1500),
          waiting: Array.isArray(d.waiting) ? d.waiting : [],
          members: Array.isArray(squadInfo?.members)
            ? squadInfo.members.map((m) => ({
                id: m.id, name: clipText(m.name || m.agent || "成员", 48), agent: String(m.agent || "unknown"), model: m.model || null
              }))
            : [],
          createdAt: Number(d.createdAt) || taskInfo?.createdAt || 0,
          updatedAt: Number(d.updatedAt) || taskInfo?.updatedAt || 0,
          endedAt: d.endedAt != null ? Number(d.endedAt) : null,
          project: parentConv?.project || "未分组", parentTitle: parentConv?.title || "主会话", parentAgent: parentConv?.agent || "antigravity"
        });
      }
      squadCalls.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
      if (squadCalls.length > 40) squadCalls.length = 40;
    } catch {}

    const taskCalls = [];
    try {
      for (const r of db.prepare("SELECT id, parent_id, ref, task_id, data, settled FROM task_calls").all()) {
        const d = safeJson(r.data, null);
        if (!d || typeof d !== "object") continue;
        const parentId = String(d.parentId || r.parent_id || "");
        const parentConv = convMap[parentId] || null;
        const taskInfo = taskMap.get(r.task_id) || null;
        if (parentId) activeParentIds.add(parentId);
        taskCalls.push({
          id: String(d.id || r.id), parentId, ref: String(d.ref || r.ref || ""), taskId: String(d.taskId || r.task_id || ""),
          conversationId: d.conversationId ? String(d.conversationId) : null,
          agent: String(d.agent || d.profile?.agent || taskInfo?.agent || "unknown"),
          title: clipText(d.title || taskInfo?.title || "看板任务", 140),
          state: String(d.state || taskInfo?.status || "unknown"),
          instruction: clipText(d.instruction || d.details || "", 3200),
          result: clipText(typeof d.result === "string" ? d.result : (d.result?.text || ""), 3200),
          error: clipText(d.error || "", 1500),
          waiting: d.waiting || null, settled: !!r.settled,
          createdAt: Number(d.createdAt) || taskInfo?.createdAt || 0,
          updatedAt: Number(d.updatedAt) || taskInfo?.updatedAt || 0,
          endedAt: d.endedAt != null ? Number(d.endedAt) : null,
          project: parentConv?.project || "未分组", parentTitle: parentConv?.title || "主会话", parentAgent: parentConv?.agent || "antigravity"
        });
      }
      taskCalls.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
      if (taskCalls.length > 40) taskCalls.length = 40;
    } catch {}

    const deliveries = [];
    try {
      for (const r of db.prepare("SELECT id, parent_id, data, sent FROM delegation_deliveries ORDER BY rowid DESC LIMIT 30").all()) {
        const d = safeJson(r.data, {});
        deliveries.push({
          id: r.id, parentId: r.parent_id, sent: !!r.sent,
          ref: d.ref || null, kind: d.kind || null, createdAt: Number(d.createdAt || d.at) || 0
        });
      }
    } catch {}

    const messagesByConv = {};
    if (activeParentIds.size > 0) {
      try {
        const msgStmt = db.prepare(`
          SELECT sequence, role, agent, text, complete, created_at
          FROM conversation_messages WHERE conversation_id = ? ORDER BY sequence DESC LIMIT ?
        `);
        for (const cid of activeParentIds) {
          const rows = msgStmt.all(cid, maxMsgsPerConv).reverse();
          if (rows.length) {
            messagesByConv[cid] = rows.map((m) => ({
              sequence: Number(m.sequence) || 0, role: String(m.role || "assistant"),
              agent: String(m.agent || "unknown"), text: clipText(m.text || "", 600),
              complete: !!m.complete, createdAt: Number(m.created_at) || 0
            }));
          }
        }
      } catch {}
    }

    return {
      version: 1, generatedAt, dbExists: true, error: null,
      conversations: convMap, agentCalls, discussions, squadCalls, taskCalls, deliveries, messagesByConv
    };
  } catch (err) {
    return { ...empty, dbExists: true, error: err instanceof Error ? err.message : String(err) };
  } finally {
    if (db) { try { db.close(); } catch {} }
  }
}

module.exports = { getAntumiHome, getDbPath, getDbSignature, collectCollabSnapshot };
