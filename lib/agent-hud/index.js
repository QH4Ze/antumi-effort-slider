(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiAgentHud.core;

  if (isNode) {
    module.exports = core;
    return;
  }
  if (typeof window === "undefined" || typeof document === "undefined") return;

  if (typeof window.__antumiAgentHudDestroy === "function") {
    try { window.__antumiAgentHudDestroy(); } catch {}
  }

  const styles = root.__antumiAgentHud.styles;
  const rpcBridge = root.__antumiAgentHud.rpcBridge;
  const timelineView = root.__antumiAgentHud.timelineView;
  const pillView = root.__antumiAgentHud.pillView;
  const theme = root.__antumiShared.theme;

  function loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(core.STORAGE_KEY) || "{}");
      return {
        readKeys: new Set(Array.isArray(s.readKeys) ? s.readKeys.slice(-1000) : []),
        open: !!s.open,
        mini: !!s.mini,
        scope: ["auto", "current", "global"].includes(s.scope) ? s.scope : "auto",
        filter: ["all", "exchange", "discussion", "error"].includes(s.filter) ? s.filter : "all",
        pos: s.pos && typeof s.pos.x === "number" && typeof s.pos.y === "number" ? s.pos : null
      };
    } catch {
      return { readKeys: new Set(), open: false, mini: false, scope: "auto", filter: "all", pos: null };
    }
  }

  function saveState(st) {
    try { localStorage.setItem(core.STORAGE_KEY, JSON.stringify({ readKeys: [...st.readKeys], open: st.open, mini: st.mini, scope: st.scope, filter: st.filter, pos: st.pos })); } catch {}
  }

  let uiState = loadState();
  let snapshot = window.__antumiAgentHudInitialData || null;
  let hasMainSnapshot = !!(snapshot && snapshot.source !== "rpc");
  let rpcFetchInFlight = false;
  const expandedRows = new Set();
  const expandedFolds = new Set();
  const armedCancels = new Map();
  let highlightId = null;
  let refreshDebounce = null;
  let toastTimer = null;
  let rpcBound = null;
  let rpcUnsubs = [];
  let rpcRetryTimer = null;
  let liveTickTimer = null;
  let lastCtxKey = "";
  let desktopOrbEnabled = !!window.__antumiDesktopOrbEnabled;

  styles.ensureStyles();

  const host = document.createElement("div");
  host.className = "aah-root";
  host.dataset.aahRoot = "1";

  const pill = document.createElement("div");
  pill.className = "aah-pill";
  pill.setAttribute("role", "button");
  pill.setAttribute("tabindex", "0");
  pill.setAttribute("aria-label", "多 Agent 协同 HUD");

  const popover = document.createElement("div");
  popover.className = "aah-popover";

  const ctxMenu = document.createElement("div");
  ctxMenu.className = "aah-ctx";

  const drawer = document.createElement("aside");
  drawer.className = "aah-drawer";
  drawer.setAttribute("aria-label", "多 Agent 协同时间线");

  const toastEl = document.createElement("div");
  toastEl.className = "aah-toast";

  host.append(pill, popover, ctxMenu, drawer, toastEl);
  document.body.appendChild(host);

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("is-show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-show"), 2200);
  }

  async function fetchCollabFromRpc() {
    if (rpcFetchInFlight || hasMainSnapshot) return;
    rpcFetchInFlight = true;
    try {
      const next = await rpcBridge.fetchCollabSnapshotFromRpc();
      if (next && !hasMainSnapshot) {
        snapshot = next;
        renderAll();
      }
    } finally {
      rpcFetchInFlight = false;
    }
  }

  function requestRefresh() {
    try { console.debug(core.REFRESH_SIGNAL); } catch {}
    if (!hasMainSnapshot) void fetchCollabFromRpc();
    if (typeof window.__antumiAgentHudMockRefresh === "function") {
      try { window.__antumiAgentHudMockRefresh(); } catch {}
    }
  }

  function scheduleRefresh() {
    if (refreshDebounce) clearTimeout(refreshDebounce);
    refreshDebounce = setTimeout(() => { refreshDebounce = null; requestRefresh(); }, 240);
  }

  async function submitReply(row, question, answerText, btnEl) {
    const text = String(answerText || "").trim();
    if (!text) return;
    if (btnEl) btnEl.disabled = true;
    try {
      const res = await rpcBridge.performRpcAction({
        action: "reply", parentId: row.parentId, callId: row.callId, questionId: question?.id, answer: text
      });
      if (res.ok) { showToast("已发送回复给子 Agent"); scheduleRefresh(); }
      else showToast(res.error || "回复失败");
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  async function executeCancel(row, btnEl) {
    if (btnEl) btnEl.disabled = true;
    try {
      const res = await rpcBridge.performRpcAction({
        action: "cancel", callKind: row.callKind, parentId: row.parentId, callId: row.callId
      });
      if (res.ok) { showToast("已请求取消该协同任务"); scheduleRefresh(); }
      else showToast(res.error || "取消失败");
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  function renderDrawer() {
    timelineView.renderDrawerView(drawer, {
      uiState, snapshot, activeContext: rpcBridge.detectActiveContext(),
      expandedRows, expandedFolds, armedCancels, highlightId,
      handlers: {
        onRead: markRead,
        onScopeChange(scope) { uiState.scope = scope; saveState(uiState); renderDrawer(); },
        onFilterChange(filter) { uiState.filter = filter; saveState(uiState); renderDrawer(); },
        onRefresh() { requestRefresh(); showToast("已触发协同数据刷新"); },
        onClose() { uiState.open = false; saveState(uiState); renderAll(); },
        onExpandFold(key) { expandedFolds.add(key); renderDrawer(); },
        onToggleExpandRow(id) {
          if (expandedRows.has(id)) expandedRows.delete(id);
          else expandedRows.add(id);
          renderDrawer();
        },
        onNavigate(target) { rpcBridge.navigateToTarget(target, showToast); },
        onCancelClick(row, btn) {
          if (!armedCancels.has(row.callId)) {
            armedCancels.set(row.callId, setTimeout(() => { armedCancels.delete(row.callId); renderDrawer(); }, 3000));
            renderDrawer();
            return;
          }
          clearTimeout(armedCancels.get(row.callId));
          armedCancels.delete(row.callId);
          void executeCancel(row, btn);
        },
        onReplySubmit(row, q, text, btn) { void submitReply(row, q, text, btn); },
        onHighlightConsumed() { highlightId = null; }
      }
    });
  }

  function syncLiveTicker(summary) {
    const needTick = summary.runningCount > 0 || summary.awaitingCount > 0;
    if (needTick && !liveTickTimer) {
      liveTickTimer = setInterval(() => { if (uiState.open) renderDrawer(); }, 5000);
    } else if (!needTick && liveTickTimer) {
      clearInterval(liveTickTimer);
      liveTickTimer = null;
    }
  }

  function markRead(key) {
    const keys = uiState.readKeys;
    keys.add(key);
    if (keys.size > 1000) keys.delete(keys.values().next().value);
    saveState(uiState);
    renderAll();
  }

  function onSelectPopoverItem(item) {
    if (item.readKey) return markRead(item.readKey);
    highlightId = item.id;
    uiState.open = true;
    uiState.scope = "global";
    uiState.filter = "all";
    saveState(uiState);
    renderAll();
  }

  function renderAll() {
    styles.ensureStyles();
    host.classList.toggle("is-light", !theme.isDarkTheme());
    const summary = core.buildHudSummary(snapshot, Date.now(), uiState.readKeys);
    pillView.renderPillView(pill, summary, uiState);
    pillView.renderPopoverView(popover, summary, onSelectPopoverItem);
    if (popover.classList.contains("is-open")) pillView.positionPopover(pill, popover);
    renderDrawer();
    syncLiveTicker(summary);
  }

  const pillCtrl = pillView.bindPillInteractions({ pill, popover, ctxMenu }, {
    isDrawerOpen: () => uiState.open,
    isMini: () => uiState.mini,
    onDragMove(pos) { uiState.pos = pos; pillView.positionPill(pill, uiState); },
    onDragEnd(pos) { uiState.pos = pos; saveState(uiState); },
    onToggleDrawer() { uiState.open = !uiState.open; saveState(uiState); renderAll(); },
    onShowPopover() { pillView.renderPopoverView(popover, core.buildHudSummary(snapshot, Date.now(), uiState.readKeys), onSelectPopoverItem); },
    onToggleMini() { uiState.mini = !uiState.mini; saveState(uiState); renderAll(); },
    onToggleDesktopOrb() {
      try { console.debug(core.ORB_TOGGLE_SIGNAL); } catch {}
      showToast("已切换桌面悬浮球状态");
    },
    onResetPos() { uiState.pos = null; saveState(uiState); pillView.positionPill(pill, uiState); },
    onRefresh() { requestRefresh(); showToast("已触发协同数据刷新"); }
  });

  function syncDesktopOrbVisibility() {
    pill.classList.toggle("is-hidden", desktopOrbEnabled);
    if (desktopOrbEnabled) {
      pillCtrl.clearHoverTimers();
      popover.classList.remove("is-open");
      ctxMenu.classList.remove("is-open");
    } else {
      pillView.positionPill(pill, uiState);
    }
  }

  function bindRpcEvents() {
    const rpc = rpcBridge.findAntumiRpc();
    if (!rpc || rpcBound === rpc) return;
    for (const u of rpcUnsubs) { try { u(); } catch {} }
    rpcBound = rpc;
    rpcUnsubs = rpcBridge.subscribeRpcEvents(rpc, scheduleRefresh);
  }

  const onDocClick = (e) => { if (!ctxMenu.contains(e.target)) ctxMenu.classList.remove("is-open"); };
  const onKeyDown = (e) => {
    if (e.key === "Escape") {
      ctxMenu.classList.remove("is-open");
      popover.classList.remove("is-open");
      if (uiState.open) { uiState.open = false; saveState(uiState); renderAll(); }
    }
  };
  const onResize = () => {
    pillView.positionPill(pill, uiState);
    if (popover.classList.contains("is-open")) pillView.positionPopover(pill, popover);
    if (uiState.open) renderDrawer();
  };

  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", onResize);

  const mo = new MutationObserver(() => {
    const dark = theme.isDarkTheme();
    if (host.classList.contains("is-light") === dark) {
      host.classList.toggle("is-light", !dark);
      if (uiState.open) renderDrawer();
    }
    const ctx = rpcBridge.detectActiveContext();
    const key = `${ctx.conversationId || ""}|${ctx.discussionId || ""}|${ctx.taskId || ""}`;
    if (key !== lastCtxKey) {
      lastCtxKey = key;
      if (uiState.open) renderDrawer();
    }
  });
  mo.observe(document.documentElement, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ["data-theme", "class", "aria-current", "data-conversation-id", "data-discussion-id"]
  });

  rpcRetryTimer = setInterval(() => {
    bindRpcEvents();
    if (!hasMainSnapshot && !snapshot && rpcBound) void fetchCollabFromRpc();
    if (rpcBound && (hasMainSnapshot || snapshot)) { clearInterval(rpcRetryTimer); rpcRetryTimer = null; }
  }, 1500);

  window.__antumiAgentHudPush = function push(data) {
    if (data && typeof data === "object") {
      snapshot = data;
      hasMainSnapshot = data.source !== "rpc";
      renderAll();
    }
  };
  window.__antumiAgentHudOpen = function open(flag) {
    uiState.open = flag !== false;
    saveState(uiState);
    renderAll();
  };
  window.__antumiAgentHudSetDesktopMode = function setDesktopMode(enabled) {
    desktopOrbEnabled = !!enabled;
    syncDesktopOrbVisibility();
  };
  window.__antumiAgentHudFocus = function focus(payload) {
    const p = payload && typeof payload === "object" ? payload : {};
    if (p.highlightId) highlightId = String(p.highlightId);
    if (p.navTarget) rpcBridge.navigateToTarget(p.navTarget, showToast);
    if (p.openDrawer !== false) {
      uiState.open = true;
      if (p.highlightId) { uiState.scope = "global"; uiState.filter = "all"; }
      saveState(uiState);
    }
    renderAll();
  };
  window.__antumiAgentHudPerformAction = async function performAction(payload) {
    const res = await rpcBridge.performRpcAction(payload);
    if (res.ok) scheduleRefresh();
    return res;
  };
  window.__antumiAgentHudDestroy = function destroy() {
    mo.disconnect();
    pillCtrl.clearHoverTimers();
    if (rpcRetryTimer) { clearInterval(rpcRetryTimer); rpcRetryTimer = null; }
    if (liveTickTimer) { clearInterval(liveTickTimer); liveTickTimer = null; }
    if (refreshDebounce) clearTimeout(refreshDebounce);
    if (toastTimer) clearTimeout(toastTimer);
    for (const tm of armedCancels.values()) clearTimeout(tm);
    armedCancels.clear();
    for (const u of rpcUnsubs) { try { u(); } catch {} }
    rpcUnsubs = [];
    document.removeEventListener("click", onDocClick);
    document.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("resize", onResize);
    host.remove();
    document.getElementById(core.STYLE_ID)?.remove();
    delete window.__antumiAgentHudPush;
    delete window.__antumiAgentHudOpen;
    delete window.__antumiAgentHudSetDesktopMode;
    delete window.__antumiAgentHudFocus;
    delete window.__antumiAgentHudPerformAction;
    delete window.__antumiAgentHudDestroy;
  };

  bindRpcEvents();
  renderAll();
  syncDesktopOrbVisibility();
  setTimeout(() => { if (!hasMainSnapshot && !snapshot) void fetchCollabFromRpc(); }, 300);
})(typeof globalThis !== "undefined" ? globalThis : this);
