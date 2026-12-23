(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const agentMeta = isNode ? require("../shared/agent-meta.js") : root.__antumiShared.agentMeta;
  const collabStatus = isNode ? require("../shared/collab-status.js") : root.__antumiShared.collabStatus;

  const VERSION = "1.0.0";
  const STYLE_ID = "antumi-agent-hud-styles";
  const STORAGE_KEY = "antumi.agentHud.state.v1";
  const REFRESH_SIGNAL = "__ANTUMI_AGENT_HUD_REFRESH__";
  const ORB_TOGGLE_SIGNAL = "__ANTUMI_DESKTOP_ORB_TOGGLE__";
  const DEFAULT_MAX_LANES = 3;

  const { AGENT_THEMES, getAgentMeta } = agentMeta;
  const { classifyState, stateLabel, formatDuration, formatClock, formatShortDateClock, buildSummaryText } = collabStatus;

  function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }

  function readKey(id, status, ts) {
    return ["done", "cancelled", "error"].includes(status) ? JSON.stringify([id, status, ts]) : null;
  }

  function buildHudSummary(snapshot, nowMs, readKeys) {
    const now = Number(nowMs) || Date.now();
    const agentCalls = Array.isArray(snapshot?.agentCalls) ? snapshot.agentCalls : [];
    const squadCalls = Array.isArray(snapshot?.squadCalls) ? snapshot.squadCalls : [];
    const taskCalls = Array.isArray(snapshot?.taskCalls) ? snapshot.taskCalls : [];
    const discussions = Array.isArray(snapshot?.discussions) ? snapshot.discussions : [];

    let runningCount = 0;
    let awaitingCount = 0;
    let errorCount = 0;
    const agentAgg = new Map();
    const recent = [];

    const touchAgent = (rawAgent, status, ts) => {
      const meta = getAgentMeta(rawAgent);
      const key = `${meta.short}:${meta.label}`;
      let cur = agentAgg.get(key);
      if (!cur) {
        cur = { key, agent: String(rawAgent || "unknown"), ...meta, running: 0, awaiting: 0, error: 0, total: 0, lastAt: 0 };
        agentAgg.set(key, cur);
      }
      cur.total += 1;
      if (status === "running") cur.running += 1;
      else if (status === "awaiting") cur.awaiting += 1;
      else if (status === "error") cur.error += 1;
      if (ts > cur.lastAt) cur.lastAt = ts;
    };

    const bumpCount = (status) => {
      if (status === "running") runningCount++;
      else if (status === "awaiting") awaitingCount++;
      else if (status === "error") errorCount++;
    };

    for (const c of agentCalls) {
      const status = classifyState(c.state, c.waiting, c.error, c.questions);
      const ts = c.updatedAt || c.createdAt || 0;
      const key = readKey(`call:${c.id}`, status, ts);
      if (key && readKeys?.has(key)) continue;
      bumpCount(status);
      touchAgent(c.agent, status, ts);
      recent.push({
        readKey: key, id: `call:${c.id}`, kind: "exchange", callKind: "agent", callId: c.id,
        parentId: c.parentId, conversationId: c.conversationId, agent: c.agent,
        title: `发给 ${c.profileName || getAgentMeta(c.agent).label}`,
        summary: buildSummaryText(c.error || c.result || c.instruction, 80),
        status, ts, project: c.project || "未分组"
      });
    }

    for (const sc of squadCalls) {
      const status = classifyState(sc.state, sc.waiting, sc.error, null);
      const ts = sc.updatedAt || sc.createdAt || 0;
      const key = readKey(`squad:${sc.id}`, status, ts);
      if (key && readKeys?.has(key)) continue;
      bumpCount(status);
      touchAgent("squad", status, ts);
      recent.push({
        readKey: key, id: `squad:${sc.id}`, kind: "exchange", callKind: "squad", callId: sc.id,
        parentId: sc.parentId, taskId: sc.taskId, agent: "squad",
        title: `委派团队 · ${sc.squadName}`,
        summary: buildSummaryText(sc.error || sc.result || sc.instruction, 80),
        status, ts, project: sc.project || "未分组"
      });
    }

    for (const tc of taskCalls) {
      const status = classifyState(tc.state, tc.waiting, tc.error, null);
      const ts = tc.updatedAt || tc.createdAt || 0;
      const key = readKey(`task:${tc.id}`, status, ts);
      if (key && readKeys?.has(key)) continue;
      bumpCount(status);
      touchAgent(tc.agent || "task", status, ts);
      recent.push({
        readKey: key, id: `task:${tc.id}`, kind: "exchange", callKind: "task", callId: tc.id,
        parentId: tc.parentId, taskId: tc.taskId, conversationId: tc.conversationId,
        agent: tc.agent || "task", title: `看板任务 · ${tc.title}`,
        summary: buildSummaryText(tc.error || tc.result || tc.instruction, 80),
        status, ts, project: tc.project || "未分组"
      });
    }

    for (const d of discussions) {
      const status = classifyState(d.state, null, null, null);
      const ts = d.updatedAt || d.createdAt || 0;
      const key = readKey(`disc:${d.id}`, status, ts);
      if (key && readKeys?.has(key)) continue;
      bumpCount(status);
      for (const m of d.members || []) touchAgent(m.agent, status, ts);
      const lastPost = Array.isArray(d.posts) && d.posts.length ? d.posts[d.posts.length - 1] : null;
      recent.push({
        readKey: key, id: `disc:${d.id}`, kind: "discussion", discussionId: d.id,
        agent: d.members?.[0]?.agent || "antigravity",
        title: `${d.format === "review" ? "评审讨论" : "圆桌讨论"} · ${d.title}`,
        summary: buildSummaryText(lastPost?.text || d.topic, 80),
        status, ts, project: d.project || "未分组"
      });
    }

    const prio = { error: 0, awaiting: 1, running: 2, done: 3, cancelled: 4, idle: 5 };
    recent.sort((a, b) => {
      const pa = prio[a.status] ?? 5;
      const pb = prio[b.status] ?? 5;
      if (pa !== pb && (pa <= 2 || pb <= 2)) return pa - pb;
      return (b.ts || 0) - (a.ts || 0);
    });

    const agents = [...agentAgg.values()].sort((a, b) => {
      const wa = a.error * 100 + a.awaiting * 30 + a.running * 10;
      const wb = b.error * 100 + b.awaiting * 30 + b.running * 10;
      return wa !== wb ? wb - wa : b.lastAt - a.lastAt;
    }).slice(0, 5);

    const glowTone = errorCount > 0 ? "error" : awaitingCount > 0 ? "awaiting" : runningCount > 0 ? "running" : "idle";
    const totalCount = recent.length;

    return { now, runningCount, awaitingCount, errorCount, totalCount, glowTone, agents, recent: recent.slice(0, 5) };
  }

  function assignBranchLanes(branches, maxLanes, expandedFolds) {
    const limit = Math.max(1, Number(maxLanes) || DEFAULT_MAX_LANES);
    const expanded = expandedFolds instanceof Set ? expandedFolds : new Set(Array.isArray(expandedFolds) ? expandedFolds : []);
    const sorted = [...branches].sort((a, b) => a.startRow - b.startRow || a.endRow - b.endRow);
    const laneEndRow = [];
    const placed = [];
    const foldBuckets = new Map();

    for (const br of sorted) {
      let assigned = -1;
      for (let l = 0; l < laneEndRow.length; l++) {
        if (laneEndRow[l] < br.startRow) { assigned = l; break; }
      }
      const foldKey = `row:${br.startRow}`;
      if (assigned === -1) {
        if (laneEndRow.length < limit || expanded.has(foldKey)) {
          assigned = laneEndRow.length;
          laneEndRow.push(br.endRow);
        }
      } else {
        laneEndRow[assigned] = br.endRow;
      }

      if (assigned !== -1) {
        placed.push({ ...br, lane: assigned + 1, folded: false });
      } else {
        let bucket = foldBuckets.get(foldKey);
        if (!bucket) {
          bucket = { key: foldKey, startRow: br.startRow, branches: [] };
          foldBuckets.set(foldKey, bucket);
        }
        bucket.branches.push({ ...br, lane: limit, folded: true });
      }
    }

    return { placed, folds: [...foldBuckets.values()], lanesCount: Math.max(1, laneEndRow.length) };
  }

  function buildTimelineGraph(snapshot, opts = {}) {
    const now = Number(opts.now) || Date.now();
    const filter = ["all", "exchange", "discussion", "error"].includes(opts.filter) ? opts.filter : "all";
    const ctx = opts.activeContext || {};
    const maxLanes = Number(opts.maxLanes) > 0 ? Number(opts.maxLanes) : DEFAULT_MAX_LANES;
    const expandedFolds = opts.expandedFolds instanceof Set ? opts.expandedFolds : new Set();

    const agentCalls = Array.isArray(snapshot?.agentCalls) ? snapshot.agentCalls : [];
    const squadCalls = Array.isArray(snapshot?.squadCalls) ? snapshot.squadCalls : [];
    const taskCalls = Array.isArray(snapshot?.taskCalls) ? snapshot.taskCalls : [];
    const discussions = Array.isArray(snapshot?.discussions) ? snapshot.discussions : [];
    const conversations = snapshot?.conversations && typeof snapshot.conversations === "object" ? snapshot.conversations : {};
    const messagesByConv = snapshot?.messagesByConv && typeof snapshot.messagesByConv === "object" ? snapshot.messagesByConv : {};

    let resolvedConvId = ctx.conversationId || null;
    if (resolvedConvId && conversations[resolvedConvId]?.parentId) resolvedConvId = conversations[resolvedConvId].parentId;
    let resolvedDiscId = ctx.discussionId || null;
    if (!resolvedDiscId && ctx.conversationId && conversations[ctx.conversationId]?.discussionId) {
      resolvedDiscId = conversations[ctx.conversationId].discussionId;
    }

    const curCalls = resolvedConvId ? agentCalls.filter((c) => c.parentId === resolvedConvId || c.conversationId === ctx.conversationId) : [];
    const curSquads = resolvedConvId ? squadCalls.filter((c) => c.parentId === resolvedConvId) : [];
    const curTasks = resolvedConvId ? taskCalls.filter((c) => c.parentId === resolvedConvId || c.conversationId === ctx.conversationId) : [];
    const curDiscs = resolvedDiscId ? discussions.filter((d) => d.id === resolvedDiscId) : [];
    const hasCurrentData = curCalls.length + curSquads.length + curTasks.length + curDiscs.length > 0;

    const requestedScope = opts.scope === "current" || opts.scope === "global" ? opts.scope : "auto";
    const scopeUsed = requestedScope === "auto" ? (hasCurrentData ? "current" : "global") : requestedScope;

    const useCalls = scopeUsed === "current" ? curCalls : agentCalls;
    const useSquads = scopeUsed === "current" ? curSquads : squadCalls;
    const useTasks = scopeUsed === "current" ? curTasks : taskCalls;
    const useDiscs = scopeUsed === "current" ? curDiscs : discussions;

    const rawEvents = [];

    for (const c of useCalls) {
      const status = classifyState(c.state, c.waiting, c.error, c.questions);
      const meta = getAgentMeta(c.agent);
      const branchId = `call:${c.id}`;
      const startTs = c.createdAt || c.updatedAt || now;
      const endTs = c.endedAt || c.updatedAt || now;
      const durMs = Math.max(0, (["done", "error", "cancelled"].includes(status) ? endTs : now) - startTs);
      const openQs = (c.questions || []).filter((q) => q.open || q.answer == null);
      const titleName = c.profileName || meta.label;
      const navTarget = { conversationId: c.conversationId, parentId: c.parentId, callId: c.id };

      rawEvents.push({
        id: `${branchId}:out`, branchId, kind: "exchange", subKind: "dispatch", callKind: "agent",
        callId: c.id, parentId: c.parentId, conversationId: c.conversationId, agent: c.agent, color: meta.color,
        title: `发给 ${titleName}`,
        subtitle: [c.model, c.readOnly ? "只读" : null, scopeUsed === "global" ? c.project : null].filter(Boolean).join(" · "),
        text: c.instruction || "（无指令内容）", status, ts: startTs, durationMs: durMs,
        openQuestions: openQs, canCancel: ["running", "awaiting"].includes(status), isError: status === "error", navTarget
      });

      if (["done", "error", "cancelled"].includes(status)) {
        rawEvents.push({
          id: `${branchId}:in`, branchId, kind: "exchange", subKind: "reply", callKind: "agent",
          readKey: readKey(branchId, status, c.updatedAt || c.createdAt || 0),
          callId: c.id, parentId: c.parentId, conversationId: c.conversationId, agent: c.agent, color: meta.color,
          title: status === "error" ? `${titleName} 出错` : status === "cancelled" ? `${titleName} 已取消` : `${titleName} 回复`,
          subtitle: c.parentTitle && scopeUsed === "global" ? `回复至「${buildSummaryText(c.parentTitle, 28)}」` : (c.ref || ""),
          text: c.error || c.result || (status === "cancelled" ? "委派任务已被取消。" : "已完成委派任务。"),
          status, ts: Math.max(startTs + 1, endTs), durationMs: durMs,
          openQuestions: [], canCancel: false, isError: status === "error", navTarget
        });
      }
    }

    for (const sc of useSquads) {
      const status = classifyState(sc.state, sc.waiting, sc.error, null);
      const meta = getAgentMeta("squad");
      const branchId = `squad:${sc.id}`;
      const startTs = sc.createdAt || sc.updatedAt || now;
      const endTs = sc.endedAt || sc.updatedAt || now;
      const durMs = Math.max(0, (["done", "error", "cancelled"].includes(status) ? endTs : now) - startTs);
      const navTarget = { taskId: sc.taskId, parentId: sc.parentId };

      rawEvents.push({
        id: `${branchId}:out`, branchId, kind: "exchange", subKind: "dispatch", callKind: "squad",
        callId: sc.id, parentId: sc.parentId, taskId: sc.taskId, agent: "squad", color: meta.color,
        title: `委派团队 · ${sc.squadName}`,
        subtitle: sc.members?.length ? `${sc.members.length} 位成员${scopeUsed === "global" ? ` · ${sc.project}` : ""}` : (scopeUsed === "global" ? sc.project : ""),
        text: sc.instruction || "（无任务描述）", status, ts: startTs, durationMs: durMs,
        openQuestions: [], canCancel: ["running", "awaiting"].includes(status), isError: status === "error", navTarget
      });

      if (["done", "error", "cancelled"].includes(status)) {
        rawEvents.push({
          id: `${branchId}:in`, branchId, kind: "exchange", subKind: "reply", callKind: "squad",
          readKey: readKey(branchId, status, sc.updatedAt || sc.createdAt || 0),
          callId: sc.id, parentId: sc.parentId, taskId: sc.taskId, agent: "squad", color: meta.color,
          title: status === "error" ? `${sc.squadName} 出错` : status === "cancelled" ? `${sc.squadName} 已取消` : `${sc.squadName} 交付结果`,
          subtitle: sc.ref || "", text: sc.error || sc.result || "团队协作已结束。",
          status, ts: Math.max(startTs + 1, endTs), durationMs: durMs,
          openQuestions: [], canCancel: false, isError: status === "error", navTarget
        });
      }
    }

    for (const tc of useTasks) {
      const status = classifyState(tc.state, tc.waiting, tc.error, null);
      const meta = getAgentMeta(tc.agent || "task");
      const branchId = `task:${tc.id}`;
      const startTs = tc.createdAt || tc.updatedAt || now;
      const endTs = tc.endedAt || tc.updatedAt || now;
      const durMs = Math.max(0, (["done", "error", "cancelled"].includes(status) ? endTs : now) - startTs);
      const navTarget = { taskId: tc.taskId, conversationId: tc.conversationId, parentId: tc.parentId };

      rawEvents.push({
        id: `${branchId}:out`, branchId, kind: "exchange", subKind: "dispatch", callKind: "task",
        callId: tc.id, parentId: tc.parentId, taskId: tc.taskId, conversationId: tc.conversationId,
        agent: tc.agent || "task", color: meta.color, title: `看板任务 · ${tc.title}`,
        subtitle: scopeUsed === "global" ? tc.project : (tc.ref || ""),
        text: tc.instruction || tc.title, status, ts: startTs, durationMs: durMs,
        openQuestions: [], canCancel: ["running", "awaiting"].includes(status), isError: status === "error", navTarget
      });

      if (["done", "error", "cancelled"].includes(status)) {
        rawEvents.push({
          id: `${branchId}:in`, branchId, kind: "exchange", subKind: "reply", callKind: "task",
          readKey: readKey(branchId, status, tc.updatedAt || tc.createdAt || 0),
          callId: tc.id, parentId: tc.parentId, taskId: tc.taskId, conversationId: tc.conversationId,
          agent: tc.agent || "task", color: meta.color,
          title: status === "error" ? `任务出错 · ${tc.title}` : status === "cancelled" ? `任务已取消 · ${tc.title}` : `任务完成 · ${tc.title}`,
          subtitle: tc.ref || "", text: tc.error || tc.result || "任务执行完成。",
          status, ts: Math.max(startTs + 1, endTs), durationMs: durMs,
          openQuestions: [], canCancel: false, isError: status === "error", navTarget
        });
      }
    }

    for (const d of useDiscs) {
      const memberMap = new Map((d.members || []).map((m) => [m.id, m]));
      const posts = Array.isArray(d.posts) ? d.posts : [];
      for (const p of scopeUsed === "global" ? posts.slice(-6) : posts) {
        const mem = p.memberId ? memberMap.get(p.memberId) : null;
        const agent = mem?.agent || (p.memberId ? "unknown" : "user");
        const meta = getAgentMeta(agent);
        const status = classifyState(p.state, null, p.error, null);
        const isChair = !!(d.chairId && p.memberId === d.chairId);
        const branchId = isChair || !p.memberId ? null : `disc:${d.id}:${p.memberId}:r${p.round}`;
        const kindLabel = p.kind === "opening" ? "首轮发言" : p.kind === "rebuttal" ? "回应" : p.kind === "verdict" || p.verdict ? "结论" : "发言";
        rawEvents.push({
          id: `post:${p.id}`, branchId, discussionId: d.id, kind: "discussion",
          subKind: branchId ? "post-branch" : "post-main", agent, color: meta.color,
          title: `${mem ? mem.name : "主持人"} · 第 ${p.round || 1} 轮${kindLabel}`,
          subtitle: scopeUsed === "global" ? buildSummaryText(d.title, 34) : (p.verdict ? `结论: ${p.verdict}` : (mem?.model || "")),
          text: p.error || p.text || "（空内容）", status, ts: p.createdAt || d.updatedAt || now,
          durationMs: Math.max(0, (p.updatedAt || p.createdAt) - p.createdAt),
          openQuestions: [], canCancel: false, isError: status === "error",
          navTarget: { discussionId: d.id, conversationId: mem?.conversationId || null }
        });
      }
    }

    if (scopeUsed === "current" && resolvedConvId && Array.isArray(messagesByConv[resolvedConvId])) {
      const times = rawEvents.map((e) => e.ts).filter(Boolean);
      const minT = times.length ? Math.min(...times) - 600000 : 0;
      const maxT = times.length ? Math.max(...times) + 600000 : Infinity;
      for (const m of messagesByConv[resolvedConvId]) {
        if (m.createdAt < minT || m.createdAt > maxT) continue;
        const isUser = m.role === "user";
        const meta = getAgentMeta(isUser ? "user" : m.agent);
        rawEvents.push({
          id: `msg:${resolvedConvId}:${m.sequence}`, branchId: null, kind: "turn",
          subKind: isUser ? "user" : "assistant", agent: isUser ? "user" : m.agent, color: meta.color,
          title: isUser ? "你" : meta.label, subtitle: "主会话轮次", text: m.text || "…",
          status: m.complete ? "done" : "running", ts: m.createdAt, durationMs: 0,
          openQuestions: [], canCancel: false, isError: false, navTarget: { conversationId: resolvedConvId }
        });
      }
    }

    const unread = rawEvents.filter((event) => {
      event.readKey ??= readKey(event.id, event.status, event.ts);
      return !event.readKey || !opts.readKeys?.has(event.readKey);
    });
    unread.sort((a, b) => (a.ts || 0) - (b.ts || 0) || a.id.localeCompare(b.id));

    const counts = {
      all: unread.length,
      exchange: unread.filter((e) => e.kind === "exchange").length,
      discussion: unread.filter((e) => e.kind === "discussion").length,
      error: unread.filter((e) => e.isError).length
    };

    const rows = unread.filter((e) => {
      if (filter === "exchange") return e.kind === "exchange";
      if (filter === "discussion") return e.kind === "discussion";
      if (filter === "error") return e.isError;
      return true;
    }).map((ev, idx) => ({ ...ev, rowIndex: idx }));

    const branchMap = new Map();
    for (const r of rows) {
      if (!r.branchId) continue;
      let br = branchMap.get(r.branchId);
      if (!br) {
        br = {
          id: r.branchId, color: r.color, agent: r.agent, title: r.title, status: r.status,
          durationMs: r.durationMs, startRow: r.rowIndex, endRow: r.rowIndex, closed: false, kind: r.kind
        };
        branchMap.set(r.branchId, br);
      } else {
        br.endRow = r.rowIndex;
        br.closed = true;
        br.status = r.status;
        if (r.durationMs > br.durationMs) br.durationMs = r.durationMs;
      }
    }

    const rawBranches = [];
    for (const br of branchMap.values()) {
      if (!br.closed && (br.status === "running" || br.status === "awaiting")) {
        br.endRow = Math.max(br.startRow, rows.length - 1);
      }
      rawBranches.push(br);
    }

    const { placed, folds, lanesCount } = assignBranchLanes(rawBranches, maxLanes, expandedFolds);
    const placedById = new Map(placed.map((b) => [b.id, b]));
    const foldsByRow = new Map(folds.map((f) => [f.startRow, f]));

    const finalRows = rows.map((r) => {
      const br = r.branchId ? placedById.get(r.branchId) : null;
      const lane = r.subKind === "dispatch" || r.subKind === "reply" || !r.branchId ? 0 : (br ? br.lane : 0);
      return { ...r, lane, branchLane: br ? br.lane : null, foldBadge: foldsByRow.get(r.rowIndex) || null };
    });

    const activeTitle = scopeUsed === "current"
      ? (resolvedDiscId ? (discussions.find((d) => d.id === resolvedDiscId)?.title || "当前讨论") : (conversations[resolvedConvId]?.title || "当前会话"))
      : "全部多 Agent 协同";

    return { scopeUsed, hasCurrentData, activeTitle, counts, rows: finalRows, branches: placed, folds, lanesCount: Math.max(1, lanesCount) };
  }

  const core = {
    VERSION, STYLE_ID, STORAGE_KEY, REFRESH_SIGNAL, ORB_TOGGLE_SIGNAL, DEFAULT_MAX_LANES, AGENT_THEMES,
    clamp, getAgentMeta, classifyState, stateLabel, formatDuration, formatClock,
    formatShortDateClock, buildSummaryText, buildHudSummary, assignBranchLanes, buildTimelineGraph
  };

  if (typeof module !== "undefined" && module.exports) module.exports = core;
  if (root) {
    root.__antumiAgentHudCore = core;
    root.__antumiAgentHud = root.__antumiAgentHud || {};
    root.__antumiAgentHud.core = core;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
