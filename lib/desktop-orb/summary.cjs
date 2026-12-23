"use strict";

const { classifyState } = require("../shared/collab-status.js");

function detectNewAlert(prevSummary, nextSummary) {
  if (!prevSummary || !nextSummary) return null;
  const prevMap = new Map((prevSummary.items || []).map((i) => [i.id, i]));
  for (const it of nextSummary.items || []) {
    const old = prevMap.get(it.id);
    if (it.status === "awaiting" && (!old || old.status !== "awaiting")) {
      return { tone: "awaiting", id: it.id, title: it.title, text: it.openQuestion?.text || it.summary || "等待你的回复" };
    }
    if (it.status === "error" && (!old || old.status !== "error")) {
      return { tone: "error", id: it.id, title: it.title, text: it.summary || "任务执行出错" };
    }
    if (it.status === "done" && old && (old.status === "running" || old.status === "awaiting")) {
      return { tone: "done", id: it.id, title: it.title, text: it.summary || "已返回新回复" };
    }
  }
  return null;
}

function summarizeOrbState(snapshot, nowMs, usageSnapshot) {
  const now = Number(nowMs) || Date.now();
  const agentCalls = Array.isArray(snapshot?.agentCalls) ? snapshot.agentCalls : [];
  const squadCalls = Array.isArray(snapshot?.squadCalls) ? snapshot.squadCalls : [];
  const taskCalls = Array.isArray(snapshot?.taskCalls) ? snapshot.taskCalls : [];
  const discussions = Array.isArray(snapshot?.discussions) ? snapshot.discussions : [];

  let running = 0;
  let awaiting = 0;
  let error = 0;
  const items = [];
  const agentsMap = new Map();

  const bumpCount = (status) => {
    if (status === "running") running++;
    else if (status === "awaiting") awaiting++;
    else if (status === "error") error++;
  };

  const touch = (agent, status, ts) => {
    const k = String(agent || "unknown").toLowerCase();
    let cur = agentsMap.get(k);
    if (!cur) { cur = { agent: k, running: 0, awaiting: 0, error: 0, total: 0, lastAt: 0 }; agentsMap.set(k, cur); }
    cur.total++;
    if (status === "running") cur.running++;
    else if (status === "awaiting") cur.awaiting++;
    else if (status === "error") cur.error++;
    if (ts > cur.lastAt) cur.lastAt = ts;
  };

  for (const c of agentCalls) {
    const status = classifyState(c.state, c.waiting, c.error, c.questions);
    const ts = c.updatedAt || c.createdAt || 0;
    const durationMs = Math.max(0, ((["done", "error", "cancelled"].includes(status) ? (c.endedAt || ts || now) : now) - (c.createdAt || ts)));
    bumpCount(status);
    touch(c.agent, status, ts);
    const openQ = (c.questions || []).find((q) => q && (q.open || q.answer == null)) || null;
    const fullParts = [];
    if (c.instruction) fullParts.push(`指令：${c.instruction}`);
    if (c.result) fullParts.push(`回复：${c.result}`);
    if (c.error) fullParts.push(`错误：${c.error}`);
    items.push({
      id: `call:${c.id}`, kind: "exchange", callKind: "agent", callId: c.id,
      parentId: c.parentId, conversationId: c.conversationId, agent: c.agent,
      title: `发给 ${c.profileName || c.agent}`,
      subtitle: [c.model, c.readOnly ? "只读" : null, c.project].filter(Boolean).join(" · "),
      summary: String(openQ?.text || c.error || c.result || c.instruction || "").replace(/\s+/g, " ").trim().slice(0, 120),
      fullText: fullParts.join("\n\n").slice(0, 2600),
      status, ts, durationMs, project: c.project || "未分组",
      canCancel: (status === "running" || status === "awaiting") && !!(c.id && c.parentId),
      hasQuestion: !!openQ,
      openQuestion: openQ ? { id: openQ.id, text: openQ.text, options: openQ.options || [] } : null,
      navTarget: { conversationId: c.conversationId, parentId: c.parentId, callId: c.id }
    });
  }

  for (const sc of squadCalls) {
    const status = classifyState(sc.state, sc.waiting, sc.error, null);
    const ts = sc.updatedAt || sc.createdAt || 0;
    const durationMs = Math.max(0, ((["done", "error", "cancelled"].includes(status) ? (sc.endedAt || ts) : now) - (sc.createdAt || ts)));
    bumpCount(status);
    touch("squad", status, ts);
    items.push({
      id: `squad:${sc.id}`, kind: "exchange", callKind: "squad", callId: sc.id,
      parentId: sc.parentId, taskId: sc.taskId, agent: "squad",
      title: `团队 · ${sc.squadName}`,
      subtitle: [sc.members?.length ? `${sc.members.length} 成员` : null, sc.project].filter(Boolean).join(" · "),
      summary: String(sc.error || sc.result || sc.instruction || "").replace(/\s+/g, " ").trim().slice(0, 120),
      fullText: [sc.instruction, sc.result, sc.error].filter(Boolean).join("\n\n").slice(0, 2600),
      status, ts, durationMs, project: sc.project || "未分组",
      canCancel: (status === "running" || status === "awaiting") && !!(sc.id && sc.parentId),
      hasQuestion: false, openQuestion: null,
      navTarget: { taskId: sc.taskId, parentId: sc.parentId }
    });
  }

  for (const tc of taskCalls) {
    const status = classifyState(tc.state, tc.waiting, tc.error, null);
    const ts = tc.updatedAt || tc.createdAt || 0;
    const durationMs = Math.max(0, ((["done", "error", "cancelled"].includes(status) ? (tc.endedAt || ts) : now) - (tc.createdAt || ts)));
    bumpCount(status);
    touch(tc.agent || "task", status, ts);
    items.push({
      id: `task:${tc.id}`, kind: "exchange", callKind: "task", callId: tc.id,
      parentId: tc.parentId, taskId: tc.taskId, conversationId: tc.conversationId,
      agent: tc.agent || "task", title: `任务 · ${tc.title}`, subtitle: tc.project || "未分组",
      summary: String(tc.error || tc.result || tc.instruction || "").replace(/\s+/g, " ").trim().slice(0, 120),
      fullText: [tc.instruction, tc.result, tc.error].filter(Boolean).join("\n\n").slice(0, 2600),
      status, ts, durationMs, project: tc.project || "未分组",
      canCancel: (status === "running" || status === "awaiting") && !!(tc.id && tc.parentId),
      hasQuestion: false, openQuestion: null,
      navTarget: { taskId: tc.taskId, conversationId: tc.conversationId, parentId: tc.parentId }
    });
  }

  for (const d of discussions) {
    const status = classifyState(d.state, null, null, null);
    const ts = d.updatedAt || d.createdAt || 0;
    bumpCount(status);
    for (const m of d.members || []) touch(m.agent, status, ts);
    const lastPost = Array.isArray(d.posts) && d.posts.length ? d.posts[d.posts.length - 1] : null;
    const transcript = (d.posts || []).slice(-4).map((p) => {
      const mem = (d.members || []).find((m) => m.id === p.memberId);
      return `[第${p.round || 1}轮 · ${mem?.name || "成员"}] ${String(p.text || "").slice(0, 400)}`;
    }).join("\n\n");
    items.push({
      id: `disc:${d.id}`, kind: "discussion", discussionId: d.id,
      agent: d.members?.[0]?.agent || "antigravity",
      title: `${d.format === "review" ? "评审" : "讨论"} · ${d.title}`,
      subtitle: `第 ${d.round || 0}/${d.maxRounds || 0} 轮 · ${d.members?.length || 0} 位成员 · ${d.project || "未分组"}`,
      summary: String(lastPost?.text || d.topic || "").replace(/\s+/g, " ").trim().slice(0, 120),
      fullText: transcript || d.topic || "",
      status, ts, durationMs: Math.max(0, (d.updatedAt || ts) - (d.createdAt || ts)),
      project: d.project || "未分组", canCancel: false, hasQuestion: false, openQuestion: null,
      navTarget: { discussionId: d.id }
    });
  }

  const prio = { error: 0, awaiting: 1, running: 2, done: 3, cancelled: 4, idle: 5 };
  items.sort((a, b) => {
    const pa = prio[a.status] ?? 5;
    const pb = prio[b.status] ?? 5;
    if (pa !== pb && (pa <= 2 || pb <= 2)) return pa - pb;
    return (b.ts || 0) - (a.ts || 0);
  });

  const agents = [...agentsMap.values()].sort((a, b) => {
    const wa = a.error * 100 + a.awaiting * 30 + a.running * 10;
    const wb = b.error * 100 + b.awaiting * 30 + b.running * 10;
    return wb !== wa ? wb - wa : b.lastAt - a.lastAt;
  }).slice(0, 5);

  const quotas = [];
  if (Array.isArray(usageSnapshot?.quotas)) {
    const seen = new Set();
    for (const q of usageSnapshot.quotas) {
      if (!q?.agent) continue;
      const key = `${String(q.agent).toLowerCase()}:${q.windowKind || "session"}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const used = Math.min(100, Math.max(0, Number(q.used) || 0));
      quotas.push({
        agent: String(q.agent), windowKind: String(q.windowKind || "session"),
        used, remaining: Math.round(Math.max(0, 100 - used)), resetAt: q.resetAt || null
      });
      if (quotas.length >= 24) break;
    }
  }

  const tone = error > 0 ? "error" : awaiting > 0 ? "awaiting" : running > 0 ? "running" : "idle";
  const badgeCount = error > 0 ? error : awaiting > 0 ? awaiting : running;
  return { now, tone, running, awaiting, error, badgeCount, total: items.length, agents, quotas, items: items.slice(0, 18) };
}

module.exports = { detectNewAlert, summarizeOrbState };
