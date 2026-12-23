(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiThinkingTranslate.core;
  const TOKEN_HEADER = "X-Antumi-Translate-Token";
  const QUICK_SUPPORTED_AGENTS = ["claude", "codex", "cursor", "trae"];
  const QUICK_AGENT_RANK = new Map(QUICK_SUPPORTED_AGENTS.map((a, i) => [a, i]));
  const SMALL_MODEL_TIMEOUT_MS = 25000;
  const FAILED_AGENT_COOLDOWN_MS = 10 * 60 * 1000;

  function convActivityTs(conv) {
    if (!conv || typeof conv !== "object") return 0;
    const raw = conv.updatedAt ?? conv.updated_at ?? conv.lastMessageAt ?? conv.createdAt ?? conv.created_at ?? 0;
    const n = typeof raw === "number" ? raw : Date.parse(String(raw || ""));
    return Number.isFinite(n) ? n : 0;
  }

  function withTimeout(promise, ms, label) {
    if (!(ms > 0)) return promise;
    let timer = null;
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(label || `请求超时（${Math.round(ms / 1000)}s）`)), ms);
      })
    ]).finally(() => { if (timer) clearTimeout(timer); });
  }

  function isOneOffUnsupportedError(err) {
    const msg = err instanceof Error ? err.message : String(err || "");
    return /takes no one-off requests|quick-unsupported/i.test(msg);
  }

  function extractUnsupportedAgent(err) {
    const msg = err instanceof Error ? err.message : String(err || "");
    const m = msg.match(/^([a-z0-9_-]+)\s+takes no one-off requests/i);
    return m ? m[1].toLowerCase() : "";
  }

  async function listConversationsSafe(rpc) {
    if (!rpc || typeof rpc.call !== "function") return [];
    try {
      const res = await rpc.call("conversations.list", { includeTasks: true, includeSquads: true, includeDelegates: true });
      if (Array.isArray(res)) return res;
    } catch {}
    try {
      const res = await rpc.call("conversations.list", {});
      if (Array.isArray(res)) return res;
    } catch {}
    return [];
  }

  const ACTION_HTTP = {
    getState: ["GET", "/api/state"],
    updateSettings: ["POST", "/api/settings"],
    saveChannel: ["POST", "/api/channel/save"],
    deleteChannel: ["POST", "/api/channel/delete"],
    clearChannelKey: ["POST", "/api/channel/clear-key"],
    fetchModels: ["POST", "/api/channel/models"],
    testChannel: ["POST", "/api/channel/test"],
    clearCache: ["POST", "/api/cache/clear"],
    cacheLookup: ["POST", "/api/cache/lookup"],
    cacheStore: ["POST", "/api/cache/store"],
    translate: ["POST", "/api/translate"],
    translateBatch: ["POST", "/api/translate-batch"],
    diagnose: ["POST", "/api/diagnose"]
  };

  function isRpcClient(v) {
    return !!(v && typeof v === "object" && typeof v.call === "function" && typeof v.on === "function");
  }

  function findAntumiRpc() {
    if (root.__antumiAgentHud?.rpcBridge && typeof root.__antumiAgentHud.rpcBridge.findAntumiRpc === "function") {
      const shared = root.__antumiAgentHud.rpcBridge.findAntumiRpc();
      if (shared && shared !== root.__antumiAgentHudMockRpc) return shared;
    }
    if (typeof document === "undefined") return null;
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
        h = h.next;
      }
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    return null;
  }

  function hasNativeThinkingTranslate() {
    if (root.__antumiThinkingTranslateMockBridge) return false;
    const rpc = findAntumiRpc();
    if (rpc && Array.isArray(rpc.features) && rpc.features.includes("thinking-translate")) return true;
    if (typeof document !== "undefined" && document.querySelector(".thinking-info-box")) return true;
    return false;
  }

  function findActiveConversationId() {
    if (typeof document === "undefined") return null;
    const view = document.querySelector(".chat-view[data-conversation-id]");
    if (view) return view.getAttribute("data-conversation-id");
    const current = document.querySelector('.conversation-row[data-conversation-id][aria-current="true"]');
    if (current) return current.getAttribute("data-conversation-id");
    const anyRow = document.querySelector(".conversation-row[data-conversation-id]");
    return anyRow ? anyRow.getAttribute("data-conversation-id") : null;
  }

  function getReactFiber(el) {
    if (!el) return null;
    for (const k of Object.keys(el)) {
      if (k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$")) return el[k];
    }
    return null;
  }

  function extractReasoningInfo(reasoningEl) {
    let fiber = getReactFiber(reasoningEl);
    for (let i = 0; i < 8 && fiber; i++, fiber = fiber.return) {
      const p = fiber.memoizedProps;
      if (p && p.item && p.item.kind === "reasoning" && typeof p.item.text === "string") {
        return {
          text: p.item.text,
          streaming: Boolean(p.item.streaming),
          conversationId: typeof p.conversationId === "string" ? p.conversationId : null,
          itemId: p.item.id || p.item.key || null
        };
      }
    }
    const body = reasoningEl?.querySelector(".chat-reasoning-body");
    const textEl = reasoningEl?.querySelector(".chat-reasoning-text");
    const header = reasoningEl?.querySelector(".chat-fold-header");
    const text = reasoningEl?.dataset?.attSourceText || textEl?.textContent || "";
    const streaming = Boolean(body?.hasAttribute("data-streaming") || header?.querySelector(".chat-sheen"));
    return {
      text,
      streaming,
      conversationId: reasoningEl?.closest?.(".chat-view[data-conversation-id]")?.getAttribute("data-conversation-id") || null,
      itemId: reasoningEl?.getAttribute("data-reasoning-id") || null
    };
  }

  function detectConversationReasoningState() {
    if (typeof document === "undefined") return "no-conversation";
    const view = document.querySelector(".chat-view[data-conversation-id]");
    if (!view) return "no-conversation";
    const nodes = view.querySelectorAll(".chat-reasoning");
    for (const node of nodes) {
      const info = extractReasoningInfo(node);
      if (info.text && info.text.trim().length > 0) return "has-text";
    }
    return "no-text";
  }

  function detectSmallModelStatus() {
    if (root.__antumiThinkingTranslateMockBridge) {
      return { ok: true, label: "Antumi 小模型（模拟）", message: "预览环境模拟小模型就绪" };
    }
    const rpc = findAntumiRpc();
    if (!rpc) return { ok: false, label: "Antumi 小模型", message: "未连接到 Antumi RPC" };
    const features = Array.isArray(rpc.features) ? rpc.features : [];
    if (features.length > 0 && !features.includes("translate")) {
      return { ok: false, label: "Antumi 小模型", message: "当前 Antumi Core 版本不支持内置翻译 RPC" };
    }
    const convId = findActiveConversationId();
    if (!convId) {
      return { ok: true, label: "Antumi 小模型（自动跟随当前会话）", message: "内置翻译 RPC 就绪（打开任意会话后即可调用其小模型）" };
    }
    return { ok: true, label: "Antumi 小模型（自动跟随当前会话）", message: "内置翻译 RPC 就绪，将复用当前会话 Agent 小模型" };
  }

  function normalizeBridgeCfg(cfg) {
    if (!cfg || typeof cfg !== "object") return null;
    const baseUrl = cfg.baseUrl ? String(cfg.baseUrl).replace(/\/+$/, "") : "";
    const wsUrl = cfg.wsUrl
      ? String(cfg.wsUrl).replace(/\/+$/, "")
      : (baseUrl ? baseUrl.replace(/^http/i, "ws") : "");
    if (!wsUrl && !baseUrl) return null;
    return { baseUrl, wsUrl, token: String(cfg.token || "") };
  }

  function createClient(options) {
    let bridgeConfig = normalizeBridgeCfg(root.__antumiThinkingTranslateBridge);
    let ws = null;
    let wsKey = "";
    let wsConnectPromise = null;
    let reqSeq = 0;
    const pendingWs = new Map();
    const unsupportedSmallModelAgents = new Set();
    const failedSmallModelAgents = new Map();
    const smallModelTimeoutMs = options && options.smallModelTimeoutMs > 0 ? options.smallModelTimeoutMs : SMALL_MODEL_TIMEOUT_MS;
    let preferredSmallModelConvId = null;

    function closeWs(reason) {
      if (ws) {
        try { ws.close(); } catch {}
        ws = null;
      }
      wsConnectPromise = null;
      for (const [id, entry] of pendingWs.entries()) {
        pendingWs.delete(id);
        entry.reject(new Error(reason || "本地转译桥接连接已断开"));
      }
    }

    function setBridgeConfig(cfg) {
      const next = normalizeBridgeCfg(cfg);
      const nextKey = next ? `${next.wsUrl}|${next.token}` : "";
      if (nextKey !== wsKey) closeWs("桥接地址已更新");
      bridgeConfig = next;
    }

    function currentCfg() {
      return bridgeConfig || normalizeBridgeCfg(root.__antumiThinkingTranslateBridge);
    }

    function getMock() {
      return root.__antumiThinkingTranslateMockBridge || null;
    }

    function ensureWs(cfg) {
      if (typeof WebSocket !== "function" || !cfg?.wsUrl) return Promise.resolve(null);
      const key = `${cfg.wsUrl}|${cfg.token}`;
      if (ws && wsKey === key && ws.readyState === WebSocket.OPEN) return Promise.resolve(ws);
      if (wsConnectPromise && wsKey === key) return wsConnectPromise;
      closeWs("重新连接桥接服务");
      wsKey = key;
      wsConnectPromise = new Promise((resolve, reject) => {
        let settled = false;
        const url = `${cfg.wsUrl}/?token=${encodeURIComponent(cfg.token || "")}`;
        let socket;
        try {
          socket = new WebSocket(url);
        } catch (err) {
          wsConnectPromise = null;
          return reject(err);
        }
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          try { socket.close(); } catch {}
          wsConnectPromise = null;
          reject(new Error("连接本地转译服务超时"));
        }, 5000);

        socket.addEventListener("open", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          ws = socket;
          wsConnectPromise = null;
          resolve(socket);
        });
        socket.addEventListener("message", (ev) => {
          let msg;
          try { msg = JSON.parse(String(ev.data)); } catch { return; }
          const entry = msg && msg.id ? pendingWs.get(String(msg.id)) : null;
          if (!entry) return;
          if (msg.event === "chunk") {
            if (typeof entry.onChunk === "function") entry.onChunk(msg.delta || "", msg.text || "");
            return;
          }
          pendingWs.delete(String(msg.id));
          if (msg.ok) entry.resolve(msg.result);
          else entry.reject(new Error(msg.error || "本地转译请求失败"));
        });
        socket.addEventListener("error", () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            wsConnectPromise = null;
            reject(new Error("无法连接本地转译 WebSocket 服务"));
          }
        });
        socket.addEventListener("close", () => {
          if (ws === socket) ws = null;
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            wsConnectPromise = null;
            reject(new Error("本地转译 WebSocket 服务已关闭"));
          }
          for (const [id, entry] of pendingWs.entries()) {
            pendingWs.delete(id);
            entry.reject(new Error("本地转译桥接连接已关闭"));
          }
        });
      });
      return wsConnectPromise;
    }

    async function callWs(action, params, onChunk) {
      const cfg = currentCfg();
      if (!cfg || !cfg.wsUrl) throw new Error("插件主进程转译服务未启动（请通过安装补丁重启 Antumi）");
      const socket = await ensureWs(cfg);
      if (!socket) throw new Error("当前环境不支持 WebSocket");
      const id = `att-${++reqSeq}`;
      return new Promise((resolve, reject) => {
        pendingWs.set(id, { resolve, reject, onChunk });
        try {
          socket.send(JSON.stringify({ id, action, params: params || {} }));
        } catch (err) {
          pendingWs.delete(id);
          reject(err);
        }
      });
    }

    async function callAction(action, body, onChunk) {
      const mock = getMock();
      if (mock) {
        if (action === "translate" && body?.stream && typeof mock.translateStream === "function") {
          return mock.translateStream(body, onChunk);
        }
        const [method, pathname] = ACTION_HTTP[action] || ["POST", `/api/${action}`];
        if (typeof mock.request === "function") return mock.request(method, pathname, body);
      }
      const cfg = currentCfg();
      if (!cfg) throw new Error("插件主进程转译服务未启动（请通过安装补丁重启 Antumi）");
      if (typeof WebSocket === "function" && cfg.wsUrl) {
        return callWs(action, body, onChunk);
      }
      const [method, pathname] = ACTION_HTTP[action] || ["POST", `/api/${action}`];
      const headers = { [TOKEN_HEADER]: cfg.token || "" };
      if (body !== undefined && method !== "GET") headers["Content-Type"] = "application/json";
      const res = await fetch(`${cfg.baseUrl}${pathname}`, {
        method,
        headers,
        ...(body !== undefined && method !== "GET" ? { body: JSON.stringify(body) } : {})
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      return json;
    }

    async function resolveSmallModelCandidates(rpc, targetConvId) {
      const list = await listConversationsSafe(rpc);
      if (!list.length) return targetConvId ? [{ id: targetConvId, agent: "" }] : [];

      const now = Date.now();
      for (const [ag, until] of failedSmallModelAgents.entries()) {
        if (until <= now) failedSmallModelAgents.delete(ag);
      }

      const byId = new Map();
      for (const item of list) {
        if (item && typeof item.id === "string" && item.id) byId.set(item.id, item);
      }
      const candidates = [];
      const cooledCandidates = [];
      const seenIds = new Set();
      const seenAgents = new Set();
      const push = (id, agent, dedupeAgent) => {
        if (!id || seenIds.has(id)) return;
        const ag = String(agent || "").toLowerCase();
        if (ag && unsupportedSmallModelAgents.has(ag)) return;
        if (dedupeAgent && ag && seenAgents.has(ag)) return;
        seenIds.add(id);
        if (ag) seenAgents.add(ag);
        if (ag && failedSmallModelAgents.has(ag)) cooledCandidates.push({ id, agent: ag });
        else candidates.push({ id, agent: ag });
      };

      const cachedConv = preferredSmallModelConvId ? byId.get(preferredSmallModelConvId) : null;
      if (cachedConv && QUICK_AGENT_RANK.has(String(cachedConv.agent || "").toLowerCase())) {
        push(cachedConv.id, cachedConv.agent, false);
      }
      const currentConv = targetConvId ? byId.get(targetConvId) : null;
      if (currentConv && QUICK_AGENT_RANK.has(String(currentConv.agent || "").toLowerCase())) {
        push(currentConv.id, currentConv.agent, false);
      }

      const supported = list
        .filter((c) => c && typeof c.id === "string" && QUICK_AGENT_RANK.has(String(c.agent || "").toLowerCase()))
        .sort((a, b) => {
          const aa = (a.archivedAt || a.archived_at) ? 1 : 0;
          const ba = (b.archivedAt || b.archived_at) ? 1 : 0;
          if (aa !== ba) return aa - ba;
          const td = convActivityTs(b) - convActivityTs(a);
          if (td !== 0) return td;
          const ra = QUICK_AGENT_RANK.get(String(a.agent || "").toLowerCase()) ?? 99;
          const rb = QUICK_AGENT_RANK.get(String(b.agent || "").toLowerCase()) ?? 99;
          return ra - rb;
        });
      for (const c of supported) push(c.id, c.agent, true);

      if (currentConv) push(currentConv.id, currentConv.agent, false);
      else if (targetConvId) push(targetConvId, "", false);

      return candidates.length ? candidates : cooledCandidates;
    }

    async function translateViaSmallModel(kind, text, to, conversationId) {
      const mock = getMock();
      if (mock && typeof mock.translateSmallModel === "function") {
        return mock.translateSmallModel({ kind, text, to, conversationId });
      }
      const rpc = findAntumiRpc();
      if (!rpc) throw new Error("未连接到 Antumi RPC，无法调用 Antumi 小模型");
      const targetConvId = conversationId || findActiveConversationId();
      if (!targetConvId) throw new Error("请先打开任一会话，以便复用其小模型");

      const protectedInfo = kind === "reasoning" ? null : core.protectToolSummary(text);
      const payloadText = protectedInfo ? protectedInfo.masked : text;
      const cacheReq = { kind, engineSignature: "small-model", styleSignature: "", to, text };
      try {
        const hit = await callAction("cacheLookup", cacheReq);
        if (hit && hit.hit && hit.text) {
          return { text: hit.text, cached: true, engine: "small-model", model: hit.model || null, cacheCount: hit.cacheCount || 0 };
        }
      } catch {}

      const candidates = await resolveSmallModelCandidates(rpc, targetConvId);
      let res = null;
      let lastUnsupportedAgent = "";
      let lastError = null;
      for (const cand of candidates) {
        try {
          res = await withTimeout(
            rpc.call("conversations.translate", { id: cand.id, text: payloadText, to }),
            smallModelTimeoutMs,
            `Antumi 小模型（${cand.agent || "当前会话"}）响应超时`
          );
          preferredSmallModelConvId = cand.id;
          if (cand.agent) failedSmallModelAgents.delete(cand.agent);
          break;
        } catch (err) {
          if (isOneOffUnsupportedError(err)) {
            const ag = cand.agent || extractUnsupportedAgent(err);
            if (ag) {
              unsupportedSmallModelAgents.add(ag);
              lastUnsupportedAgent = ag;
            }
            if (preferredSmallModelConvId === cand.id) preferredSmallModelConvId = null;
            continue;
          }
          if (cand.agent) failedSmallModelAgents.set(cand.agent, Date.now() + FAILED_AGENT_COOLDOWN_MS);
          if (preferredSmallModelConvId === cand.id) preferredSmallModelConvId = null;
          lastError = err;
          continue;
        }
      }
      if (!res) {
        if (lastError) throw lastError;
        const agLabel = lastUnsupportedAgent ? `（${lastUnsupportedAgent}）` : "";
        throw new Error(`当前会话${agLabel}不支持 Antumi 内置小模型直译，且未找到可用的 Claude/Codex 会话可借用；请在「设置 → 会话」切换为「免费机翻」或「自定义 OpenAI 兼容渠道」`);
      }

      const rawOut = typeof res?.text === "string" ? res.text.trim() : "";
      if (!rawOut) throw new Error("Antumi 小模型返回了空译文");
      const restored = protectedInfo ? core.restoreProtected(rawOut, protectedInfo.tokens, text) : rawOut;
      let cacheCount = 0;
      try {
        const stored = await callAction("cacheStore", { ...cacheReq, translated: restored, model: res.model || null });
        cacheCount = stored?.cacheCount || 0;
      } catch {}
      return { text: restored, cached: false, engine: "small-model", model: res.model || null, cacheCount };
    }

    async function translateBatchViaSmallModel(kind, items, to, conversationId) {
      const results = {};
      let cacheCount = 0;
      for (const item of items) {
        try {
          if (kind === "session-title" && core.shouldSkipSessionTitle(item.text, to)) {
            results[item.key] = item.text;
            continue;
          }
          const info = core.protectToolSummary(item.text);
          if (kind === "tool-summary" && (!info.translatable || !core.needsThinkingTranslation(info.masked, to, 2))) {
            results[item.key] = item.text;
            continue;
          }
          const r = await translateViaSmallModel(kind, item.text, to, item.conversationId || conversationId);
          results[item.key] = r.text;
          if (r.cacheCount) cacheCount = r.cacheCount;
        } catch {
          results[item.key] = item.text;
        }
      }
      return { results, cacheCount };
    }

    return {
      setBridgeConfig,
      close: () => closeWs("客户端已销毁"),
      isAvailable: () => Boolean(getMock() || currentCfg()),
      getState: () => callAction("getState"),
      updateSettings: (patch) => callAction("updateSettings", patch),
      saveChannel: (input) => callAction("saveChannel", input),
      deleteChannel: (id) => callAction("deleteChannel", { id }),
      clearChannelKey: (id) => callAction("clearChannelKey", { id }),
      fetchModels: (params) => callAction("fetchModels", params),
      testChannel: (params) => callAction("testChannel", params),
      clearCache: () => callAction("clearCache", {}),
      diagnose: (to) => callAction("diagnose", {
        to,
        conversationHasReasoning: detectConversationReasoningState(),
        smallModelStatus: detectSmallModelStatus()
      }),
      translateReasoning: async (params, settings, onChunk) => {
        if (settings && settings.mode === "ai" && settings.aiSource === "small-model") {
          return translateViaSmallModel("reasoning", params.text, params.to, params.conversationId);
        }
        if (settings && settings.mode === "ai" && settings.aiSource === "custom") {
          return callAction("translate", { kind: "reasoning", text: params.text, to: params.to, stream: true }, onChunk);
        }
        return callAction("translate", { kind: "reasoning", text: params.text, to: params.to, stream: false });
      },
      translateBatch: async (params, settings) => {
        if (settings && settings.mode === "ai" && settings.aiSource === "small-model") {
          return translateBatchViaSmallModel(params.kind, params.items, params.to, params.conversationId);
        }
        return callAction("translateBatch", params);
      }
    };
  }

  const api = {
    TOKEN_HEADER,
    findAntumiRpc,
    hasNativeThinkingTranslate,
    findActiveConversationId,
    extractReasoningInfo,
    detectConversationReasoningState,
    detectSmallModelStatus,
    createClient
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiThinkingTranslate = root.__antumiThinkingTranslate || {};
    root.__antumiThinkingTranslate.bridge = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
