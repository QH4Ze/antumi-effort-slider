(function (root) {
  "use strict";

  const RPC_EVENTS = [
    "agentCalls.changed",
    "discussions.changed",
    "discussions.posts",
    "squadCalls.changed",
    "squads.runChanged",
    "taskCalls.changed",
    "tasks.changed",
    "conversations.changed"
  ];

  function isRpcClient(v) {
    return !!(v && typeof v === "object" && typeof v.call === "function" && typeof v.on === "function");
  }

  function findAntumiRpc() {
    if (isRpcClient(window.__antumiAgentHudMockRpc)) return window.__antumiAgentHudMockRpc;
    const rootEl = document.getElementById("root") || document.body;
    if (!rootEl) return null;
    let startFiber = null;
    for (const k of Object.keys(rootEl)) {
      if (k.startsWith("__reactContainer$") || k.startsWith("__reactFiber$")) { startFiber = rootEl[k]; break; }
    }
    if (!startFiber && rootEl.firstElementChild) {
      for (const k of Object.keys(rootEl.firstElementChild)) {
        if (k.startsWith("__reactFiber$")) { startFiber = rootEl.firstElementChild[k]; break; }
      }
    }
    if (!startFiber) return null;
    const stack = [startFiber];
    let visited = 0;
    while (stack.length && visited < 2500) {
      const f = stack.pop();
      if (!f) continue;
      visited++;
      if (f.memoizedProps && typeof f.memoizedProps === "object") {
        if (isRpcClient(f.memoizedProps.rpc)) return f.memoizedProps.rpc;
        if (isRpcClient(f.memoizedProps.value)) return f.memoizedProps.value;
      }
      let h = f.memoizedState;
      let hc = 0;
      while (h && hc < 30) {
        hc++;
        const ms = h.memoizedState;
        if (isRpcClient(ms)) return ms;
        if (ms && typeof ms === "object") {
          if (isRpcClient(ms.value)) return ms.value;
          if (isRpcClient(ms.rpc)) return ms.rpc;
          if (isRpcClient(ms.current)) return ms.current;
        }
        if (h.queue && typeof h.queue === "object") {
          if (isRpcClient(h.queue.value)) return h.queue.value;
          if (h.queue.value && typeof h.queue.value === "object" && isRpcClient(h.queue.value.rpc)) return h.queue.value.rpc;
        }
        h = h.next;
      }
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    return null;
  }

  function detectActiveContext() {
    const chatView = document.querySelector(".chat-view[data-conversation-id]");
    const convBtn = document.querySelector('[data-conversation-id][aria-current="true"]');
    const discBtn = document.querySelector('[data-discussion-id][aria-current="true"]');
    const taskBtn = document.querySelector('[data-task-id][aria-current="true"]');
    return {
      conversationId: chatView?.getAttribute("data-conversation-id") || convBtn?.getAttribute("data-conversation-id") || null,
      discussionId: discBtn?.getAttribute("data-discussion-id") || null,
      taskId: taskBtn?.getAttribute("data-task-id") || null
    };
  }

  function navigateToTarget(target, notify) {
    if (!target) return;
    if (typeof window.__antumiAgentHudMockNavigate === "function") {
      window.__antumiAgentHudMockNavigate(target);
      notify?.("已定位至对应协同会话");
      return;
    }
    const tryClick = (sel) => {
      const el = document.querySelector(sel);
      if (el && typeof el.click === "function") { el.click(); return true; }
      return false;
    };
    if (target.discussionId && tryClick(`button[data-discussion-id="${CSS.escape(target.discussionId)}"]`)) {
      notify?.("已切换到对应讨论");
      return;
    }
    if (target.conversationId && tryClick(`button[data-conversation-id="${CSS.escape(target.conversationId)}"], .conversation-row[data-conversation-id="${CSS.escape(target.conversationId)}"]`)) {
      notify?.("已切换到对应会话");
      return;
    }
    if (target.taskId && tryClick(`button[data-task-id="${CSS.escape(target.taskId)}"], [data-task-id="${CSS.escape(target.taskId)}"]`)) {
      notify?.("已切换到对应任务");
      return;
    }
    if (target.parentId && tryClick(`button[data-conversation-id="${CSS.escape(target.parentId)}"], .conversation-row[data-conversation-id="${CSS.escape(target.parentId)}"]`)) {
      setTimeout(() => {
        if (target.callId) document.querySelector(`[data-call-id="${CSS.escape(target.callId)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
      notify?.("已定位至所属主会话");
      return;
    }
    notify?.("当前视图未找到可跳转入口");
  }

  async function fetchCollabSnapshotFromRpc() {
    const rpc = findAntumiRpc();
    if (!rpc || rpc === window.__antumiAgentHudMockRpc) return null;
    const [convRes, discRes] = await Promise.all([
      rpc.call("conversations.list", { limit: 35 }).catch(() => null),
      rpc.call("discussions.list", {}).catch(() => null)
    ]);
    const convArr = Array.isArray(convRes?.conversations) ? convRes.conversations : (Array.isArray(convRes) ? convRes : []);
    const conversations = {};
    const projectOf = (pPaths, wp) => {
      const p = (Array.isArray(pPaths) && pPaths[0]) || wp || "";
      const segs = String(p).trim().replace(/[\\/]+$/, "").split(/[\\/]+/).filter(Boolean);
      return segs.length ? segs[segs.length - 1] : "未分组";
    };
    for (const c of convArr) {
      if (!c?.id) continue;
      conversations[c.id] = {
        id: c.id, title: c.title || "未命名会话", agent: c.agent || "unknown",
        project: projectOf(c.projectPaths, c.workspacePath), parentId: c.parentConversationId || null,
        agentCallId: c.agentCallId || null, discussionId: c.discussionId || null,
        squadRunId: c.squadRunId || null, taskId: c.taskId || null, updatedAt: Number(c.updatedAt) || 0
      };
    }

    const activeCtx = detectActiveContext();
    const targetConvIds = [];
    if (activeCtx.conversationId) targetConvIds.push(activeCtx.conversationId);
    for (const c of convArr) {
      if (targetConvIds.length >= 12) break;
      if (c?.id && !c.parentConversationId && !targetConvIds.includes(c.id)) targetConvIds.push(c.id);
    }

    const callBatches = await Promise.all(targetConvIds.map(async (cid) => {
      const [ac, sc, tc] = await Promise.all([
        rpc.call("agentCalls.list", { id: cid }).catch(() => []),
        rpc.call("squadCalls.list", { id: cid }).catch(() => []),
        rpc.call("taskCalls.list", { id: cid }).catch(() => [])
      ]);
      return { cid, ac: Array.isArray(ac) ? ac : [], sc: Array.isArray(sc) ? sc : [], tc: Array.isArray(tc) ? tc : [] };
    }));

    const agentCalls = [], squadCalls = [], taskCalls = [];
    const seenCall = new Set(), seenSquad = new Set(), seenTask = new Set();

    for (const b of callBatches) {
      const parent = conversations[b.cid] || null;
      for (const d of b.ac) {
        if (!d?.id || seenCall.has(d.id)) continue;
        seenCall.add(d.id);
        const prof = d.profile || {};
        agentCalls.push({
          id: d.id, parentId: d.parentId || b.cid, conversationId: d.conversationId || null,
          ref: d.ref || null, agent: prof.agent || "unknown", profileName: prof.name || prof.agent || "子智能体",
          model: prof.model || null, effort: prof.effort || null,
          instruction: String(d.instruction || ""),
          result: typeof d.result === "string" ? d.result : String(d.result?.text || ""),
          error: String(d.error || ""), state: String(d.state || "unknown"),
          readOnly: !!d.readOnly, workspace: d.workspace || null, scope: d.scope || null,
          waiting: d.waiting || null, attempt: d.attempt || 0,
          questions: Array.isArray(d.questions) ? d.questions.map((q) => ({
            id: q.id, text: q.text || "", options: Array.isArray(q.options) ? q.options : [],
            askedAt: q.askedAt || 0, attempt: q.attempt || 0, answer: q.answer ?? null,
            answeredAt: q.answeredAt || null, open: q.answer == null && (q.attempt || 0) >= (d.attempt || 0)
          })) : [],
          createdAt: Number(d.createdAt) || 0, updatedAt: Number(d.updatedAt) || 0, endedAt: d.endedAt || null,
          project: parent?.project || "未分组", parentTitle: parent?.title || "主会话", parentAgent: parent?.agent || "antigravity"
        });
      }
      for (const d of b.sc) {
        if (!d?.id || seenSquad.has(d.id)) continue;
        seenSquad.add(d.id);
        squadCalls.push({
          id: d.id, parentId: d.parentId || b.cid, ref: d.ref || "", taskId: d.taskId || "",
          squadId: d.squad?.id || d.squadId || null, squadName: d.squad?.name || "协同团队",
          state: String(d.state || "unknown"), instruction: String(d.instruction || d.prompt || ""),
          result: typeof d.result === "string" ? d.result : String(d.result?.text || ""),
          error: String(d.error || ""), waiting: Array.isArray(d.waiting) ? d.waiting : [],
          members: Array.isArray(d.squad?.members) ? d.squad.members : [],
          createdAt: Number(d.createdAt) || 0, updatedAt: Number(d.updatedAt) || 0, endedAt: d.endedAt || null,
          project: parent?.project || "未分组", parentTitle: parent?.title || "主会话", parentAgent: parent?.agent || "antigravity"
        });
      }
      for (const d of b.tc) {
        if (!d?.id || seenTask.has(d.id)) continue;
        seenTask.add(d.id);
        taskCalls.push({
          id: d.id, parentId: d.parentId || b.cid, ref: d.ref || "", taskId: d.taskId || "",
          conversationId: d.conversationId || null, agent: d.agent || d.profile?.agent || "task",
          title: d.title || "看板任务", state: String(d.state || "unknown"),
          instruction: String(d.instruction || d.details || ""),
          result: typeof d.result === "string" ? d.result : String(d.result?.text || ""),
          error: String(d.error || ""), waiting: d.waiting || null,
          createdAt: Number(d.createdAt) || 0, updatedAt: Number(d.updatedAt) || 0, endedAt: d.endedAt || null,
          project: parent?.project || "未分组", parentTitle: parent?.title || "主会话", parentAgent: parent?.agent || "antigravity"
        });
      }
    }

    const discArr = Array.isArray(discRes?.discussions) ? discRes.discussions : (Array.isArray(discRes) ? discRes : []);
    const discussions = await Promise.all(discArr.slice(0, 8).map(async (d) => {
      const postsRaw = await rpc.call("discussions.posts", { id: d.id }).catch(() => []);
      const posts = (Array.isArray(postsRaw) ? postsRaw : []).map((p) => ({
        id: p.id, sequence: Number(p.sequence) || 0, round: Number(p.round) || 0,
        memberId: p.memberId || null, kind: String(p.kind || "post"), state: String(p.state || "done"),
        mentions: Array.isArray(p.mentions) ? p.mentions : [], replyTo: p.replyTo || null,
        verdict: p.verdict || null, text: String(p.text || ""), error: String(p.error || ""),
        createdAt: Number(p.createdAt) || 0, updatedAt: Number(p.updatedAt || p.createdAt) || 0
      }));
      return {
        id: d.id, title: d.title || "多 Agent 讨论", topic: d.topic || "",
        format: d.format || "roundtable", state: d.state || "idle",
        round: Number(d.round) || 0, maxRounds: Number(d.maxRounds) || 0,
        chairId: d.chairId || null, project: projectOf(d.projectPaths, null),
        createdAt: Number(d.createdAt) || 0, updatedAt: Number(d.updatedAt) || 0,
        members: Array.isArray(d.members) ? d.members : [], posts
      };
    }));

    return {
      version: 1, source: "rpc", generatedAt: Date.now(), dbExists: true, error: null,
      conversations, agentCalls, discussions, squadCalls, taskCalls, deliveries: [], messagesByConv: {}
    };
  }

  async function performRpcAction(payload) {
    const p = payload && typeof payload === "object" ? payload : {};
    const rpc = findAntumiRpc();
    if (!rpc) return { ok: false, error: "未连接到 Antumi RPC" };
    try {
      if (p.action === "reply") {
        const answer = String(p.answer || "").trim();
        if (!answer) return { ok: false, error: "回复内容不能为空" };
        const req = { id: p.parentId, callId: p.callId, answer, by: "user" };
        if (p.questionId) req.questionId = p.questionId;
        await rpc.call("agentCalls.reply", req);
        return { ok: true };
      }
      if (p.action === "cancel") {
        const method = p.callKind === "squad" ? "squadCalls.cancel" : p.callKind === "task" ? "taskCalls.cancel" : "agentCalls.cancel";
        await rpc.call(method, { id: p.parentId, callId: p.callId });
        return { ok: true };
      }
      return { ok: false, error: "不支持的操作类型" };
    } catch (err) {
      return { ok: false, error: err?.message ? String(err.message) : "操作失败" };
    }
  }

  function subscribeRpcEvents(rpc, onEvent) {
    const unsubs = [];
    for (const ev of RPC_EVENTS) {
      try {
        const u = rpc.on(ev, onEvent);
        if (typeof u === "function") unsubs.push(u);
      } catch {}
    }
    return unsubs;
  }

  const api = {
    isRpcClient, findAntumiRpc, detectActiveContext, navigateToTarget,
    fetchCollabSnapshotFromRpc, performRpcAction, subscribeRpcEvents
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiAgentHud = root.__antumiAgentHud || {};
    root.__antumiAgentHud.rpcBridge = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
