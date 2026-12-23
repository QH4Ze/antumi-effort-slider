(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiThinkingTranslate.core;

  if (isNode) {
    module.exports = core;
    return;
  }
  if (typeof window === "undefined" || typeof document === "undefined") return;

  if (typeof window.__antumiThinkingTranslateDestroy === "function") {
    try { window.__antumiThinkingTranslateDestroy(); } catch {}
  }

  const styles = root.__antumiThinkingTranslate.styles;
  const bridgeMod = root.__antumiThinkingTranslate.bridge;
  const settingsViewMod = root.__antumiThinkingTranslate.settingsView;
  const OWN_ATTR = "data-att-own";
  const HIDDEN_ATTR = "data-att-hidden";
  const BATCH_DEBOUNCE_MS = 150;
  const BATCH_MAX = 20;
  const SCAN_DEBOUNCE_MS = 90;

  styles.ensureStyle();
  const client = bridgeMod.createClient();

  let state = null;
  let lastSig = "";
  let translateTo = core.readAntumiTranslateTo();
  let scanTimer = null;
  let stateLoading = false;
  let destroyed = false;

  const reasoningEntries = new Map();
  const summaryCache = new Map();
  const titleCache = new Map();
  const wasStreamingMap = new WeakMap();
  const batchQueues = { "tool-summary": new Map(), "session-title": new Map() };
  const batchTimers = { "tool-summary": null, "session-title": null };
  const batchInFlight = new Set();

  function getSettings() {
    return state?.settings || null;
  }

  function currentSignature() {
    return core.thinkingSettingsSignature(getSettings(), translateTo);
  }

  function clearAllInlineOverlays() {
    for (const el of document.querySelectorAll(`[${OWN_ATTR}="true"]:not([${settingsViewMod.SECTION_ATTR}])`)) {
      el.remove();
    }
    for (const el of document.querySelectorAll(`[${HIDDEN_ATTR}="true"]`)) {
      el.removeAttribute(HIDDEN_ATTR);
    }
  }

  function applyState(nextState) {
    const prev = state;
    state = nextState || null;
    const nextSig = currentSignature();
    const cacheCleared = Boolean(prev && prev.cacheCount > 0 && state && state.cacheCount === 0);
    if (nextSig !== lastSig || cacheCleared) {
      lastSig = nextSig;
      reasoningEntries.clear();
      summaryCache.clear();
      titleCache.clear();
      clearAllInlineOverlays();
    }
    settingsView.render();
    scheduleScan(0);
  }

  async function refreshState() {
    if (destroyed || stateLoading || !client.isAvailable()) return;
    if (bridgeMod.hasNativeThinkingTranslate()) return;
    stateLoading = true;
    try {
      const next = await client.getState();
      if (!destroyed) applyState(next);
    } catch {} finally {
      stateLoading = false;
    }
  }

  const settingsView = settingsViewMod.createSettingsView({
    getState: () => state,
    isBridgeAvailable: () => client.isAvailable(),
    detectConversationReasoningState: () => bridgeMod.detectConversationReasoningState(),
    detectSmallModelStatus: () => bridgeMod.detectSmallModelStatus(),
    updateSettings: async (patch) => {
      const next = await client.updateSettings(patch);
      applyState(next);
      return next;
    },
    saveChannel: async (input) => {
      const next = await client.saveChannel(input);
      applyState(next);
      return next;
    },
    deleteChannel: async (id) => {
      const next = await client.deleteChannel(id);
      applyState(next);
      return next;
    },
    clearChannelKey: async (id) => {
      const next = await client.clearChannelKey(id);
      applyState(next);
      return next;
    },
    fetchModels: (params) => client.fetchModels(params),
    testChannel: (params) => client.testChannel(params),
    clearCache: async () => {
      const res = await client.clearCache();
      if (res && res.state) applyState(res.state);
      else if (state) applyState({ ...state, cacheCount: 0 });
      return res;
    },
    diagnose: () => client.diagnose(translateTo)
  });

  function updateCacheCount(count) {
    if (state && typeof count === "number" && Number.isFinite(count) && state.cacheCount !== count) {
      state = { ...state, cacheCount: count };
      if (settingsView.isMounted()) settingsView.updateCacheBadges(count);
    }
  }

  async function requestReasoning(entryKey, convId, text, force = false) {
    const settings = getSettings();
    if (!settings || settings.mode === "off") return;
    if (!core.needsThinkingTranslation(text, translateTo, 4)) return;
    const existing = reasoningEntries.get(entryKey);
    if (!force && existing && (existing.status === "pending" || existing.status === "streaming" || existing.status === "done")) return;

    const reqSig = currentSignature();
    reasoningEntries.set(entryKey, {
      status: "pending",
      text: existing?.text || "",
      showOriginal: Boolean(existing?.showOriginal)
    });
    renderReasoningNodes();

    try {
      const res = await client.translateReasoning(
        { text, to: translateTo, conversationId: convId },
        settings,
        (_delta, accumulated) => {
          if (destroyed || currentSignature() !== reqSig) return;
          const prev = reasoningEntries.get(entryKey);
          reasoningEntries.set(entryKey, {
            ...prev,
            status: "streaming",
            text: accumulated
          });
          renderReasoningNodes();
        }
      );
      if (destroyed || currentSignature() !== reqSig) return;
      const prev = reasoningEntries.get(entryKey);
      reasoningEntries.set(entryKey, {
        ...prev,
        status: "done",
        text: res.text,
        engine: res.engine,
        model: res.model || null,
        error: undefined
      });
      if (typeof res.cacheCount === "number") updateCacheCount(res.cacheCount);
      renderReasoningNodes();
    } catch (err) {
      if (destroyed || currentSignature() !== reqSig) return;
      const prev = reasoningEntries.get(entryKey);
      reasoningEntries.set(entryKey, {
        ...prev,
        status: "failed",
        text: prev?.text || "",
        error: err instanceof Error ? err.message : String(err)
      });
      renderReasoningNodes();
    }
  }

  function renderReasoningBar(bodyEl, entryKey, entry, convId, sourceText) {
    let bar = bodyEl.querySelector(`:scope > .att-reasoning-bar[${OWN_ATTR}="true"]`);
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "att-reasoning-bar";
      bar.setAttribute(OWN_ATTR, "true");
      bodyEl.prepend(bar);
    }
    const statusText = (entry?.status === "pending" || entry?.status === "streaming")
      ? "正在转译思考过程…"
      : entry?.status === "failed"
        ? `转译失败：${entry.error || "未知错误"}`
        : entry?.status === "done"
          ? (entry.showOriginal ? "思考原文" : `已转译 · ${entry.model || (entry.engine === "machine" ? "机器翻译" : "AI 润色")}`)
          : "";

    const renderKey = `${entry?.status || ""}|${entry?.showOriginal ? 1 : 0}|${statusText}`;
    if (bar.dataset.attRenderKey === renderKey) return;
    bar.dataset.attRenderKey = renderKey;
    bar.innerHTML = "";

    const left = document.createElement("span");
    if (entry?.status === "failed") left.className = "att-reasoning-error";
    left.textContent = statusText;

    const actions = document.createElement("span");
    actions.className = "att-reasoning-bar-actions";
    if (entry?.status === "done") {
      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "att-reasoning-action";
      toggleBtn.textContent = entry.showOriginal ? "查看译文" : "查看原文";
      toggleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const cur = reasoningEntries.get(entryKey);
        if (!cur) return;
        reasoningEntries.set(entryKey, { ...cur, showOriginal: !cur.showOriginal });
        renderReasoningNodes();
      });
      actions.appendChild(toggleBtn);
    }
    if (entry?.status === "failed") {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "att-reasoning-action";
      retryBtn.textContent = "重试";
      retryBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        void requestReasoning(entryKey, convId, sourceText, true);
      });
      actions.appendChild(retryBtn);
    }
    bar.append(left, actions);
  }

  function renderReasoningView(bodyEl, nativeTextEl, entry, layout, sourceText) {
    let view = bodyEl.querySelector(`:scope > .att-reasoning-view[${OWN_ATTR}="true"]`);
    if (!view) {
      view = document.createElement("div");
      view.className = "att-reasoning-view";
      view.setAttribute(OWN_ATTR, "true");
      nativeTextEl.insertAdjacentElement("afterend", view);
    }
    const contentKey = `${layout}|${entry.status}|${entry.text}`;
    if (view.dataset.attContentKey === contentKey) return;
    view.dataset.attContentKey = contentKey;

    if (layout === "bilingual") {
      const pairs = entry.status === "streaming"
        ? [{ source: sourceText.trim(), translated: entry.text }]
        : core.alignBilingualParagraphs(sourceText, entry.text);
      view.innerHTML = "";
      const wrap = document.createElement("div");
      wrap.className = "att-reasoning-bilingual";
      for (const pair of pairs) {
        const pairEl = document.createElement("div");
        pairEl.className = "att-reasoning-bilingual-pair";
        const srcEl = document.createElement("div");
        srcEl.className = "att-reasoning-bilingual-source";
        srcEl.textContent = pair.source;
        const dstEl = document.createElement("div");
        dstEl.className = "att-reasoning-bilingual-target";
        dstEl.textContent = pair.translated;
        pairEl.append(srcEl, dstEl);
        wrap.appendChild(pairEl);
      }
      view.appendChild(wrap);
    } else {
      view.textContent = entry.text;
    }
    if (entry.status === "streaming") view.scrollTop = view.scrollHeight;
  }

  function cleanupReasoningNode(node) {
    const body = node.querySelector(".chat-reasoning-body");
    if (!body) return;
    body.querySelector(`:scope > .att-reasoning-bar[${OWN_ATTR}="true"]`)?.remove();
    body.querySelector(`:scope > .att-reasoning-view[${OWN_ATTR}="true"]`)?.remove();
    body.querySelector(".chat-reasoning-text")?.removeAttribute(HIDDEN_ATTR);
  }

  function renderReasoningNodes() {
    const settings = getSettings();
    const mode = settings?.mode || "off";
    const trigger = settings?.trigger || "on-finish";
    const layout = settings?.layout || "immersive";
    const sig = currentSignature();
    const allNodes = [...document.querySelectorAll(".chat-reasoning")];

    if (mode === "off") {
      for (const node of allNodes) cleanupReasoningNode(node);
      return;
    }

    const latestByView = new Map();
    for (const node of allNodes) {
      const view = node.closest(".chat-view") || document.body;
      latestByView.set(view, node);
    }

    for (const node of allNodes) {
      const info = bridgeMod.extractReasoningInfo(node);
      if (info.streaming) wasStreamingMap.set(node, true);
      const body = node.querySelector(".chat-reasoning-body");
      const nativeTextEl = body?.querySelector(".chat-reasoning-text") || null;
      const open = Boolean(body && nativeTextEl);
      const sourceText = info.text || "";
      const needsTranslate = Boolean(sourceText && core.needsThinkingTranslation(sourceText, translateTo, 4));

      if (!needsTranslate || info.streaming) {
        cleanupReasoningNode(node);
        continue;
      }

      const convId = info.conversationId || bridgeMod.findActiveConversationId() || "global";
      const itemKey = info.itemId || core.hashText(sourceText);
      const entryKey = `${sig}\n${convId}\n${itemKey}`;
      const entry = reasoningEntries.get(entryKey);
      const view = node.closest(".chat-view") || document.body;
      const isLatest = latestByView.get(view) === node;

      if (core.shouldAutoTranslateReasoning({
        mode,
        trigger,
        streaming: info.streaming,
        wasStreaming: Boolean(wasStreamingMap.get(node)),
        isLatest,
        open,
        hasEntry: Boolean(entry),
        needsTranslate
      })) {
        void requestReasoning(entryKey, convId, sourceText, false);
      }

      if (!open) continue;
      const latestEntry = reasoningEntries.get(entryKey);
      renderReasoningBar(body, entryKey, latestEntry, convId, sourceText);

      const showTranslation = Boolean(latestEntry && !latestEntry.showOriginal && (latestEntry.status === "done" || latestEntry.status === "streaming") && latestEntry.text);
      if (showTranslation) {
        nativeTextEl.setAttribute(HIDDEN_ATTR, "true");
        renderReasoningView(body, nativeTextEl, latestEntry, layout, sourceText);
      } else {
        nativeTextEl.removeAttribute(HIDDEN_ATTR);
        body.querySelector(`:scope > .att-reasoning-view[${OWN_ATTR}="true"]`)?.remove();
      }
    }
  }

  function flushBatch(kind) {
    batchTimers[kind] = null;
    const queue = batchQueues[kind];
    if (!queue.size) return;
    const settings = getSettings();
    const enabled = Boolean(settings && settings.mode !== "off" && (kind === "tool-summary" ? settings.translateToolSummary : settings.translateSessionTitle));
    if (!enabled) { queue.clear(); return; }

    const entries = [...queue.values()].slice(0, BATCH_MAX);
    for (const item of entries) queue.delete(item.cacheKey);
    if (queue.size > 0) batchTimers[kind] = setTimeout(() => flushBatch(kind), BATCH_DEBOUNCE_MS);

    const reqSig = currentSignature();
    const items = entries.map((entry, idx) => ({ key: String(idx), text: entry.text, conversationId: entry.conversationId }));
    for (const entry of entries) batchInFlight.add(entry.cacheKey);

    void client.translateBatch({
      kind,
      items,
      to: translateTo,
      conversationId: entries[0]?.conversationId || bridgeMod.findActiveConversationId()
    }, settings).then((res) => {
      if (destroyed || currentSignature() !== reqSig) return;
      const targetMap = kind === "tool-summary" ? summaryCache : titleCache;
      entries.forEach((entry, idx) => {
        const translated = res?.results?.[String(idx)];
        if (translated) targetMap.set(entry.cacheKey, translated);
      });
      if (typeof res?.cacheCount === "number") updateCacheCount(res.cacheCount);
      syncInlineTranslations();
    }).catch(() => {}).finally(() => {
      for (const entry of entries) batchInFlight.delete(entry.cacheKey);
    });
  }

  function enqueueBatch(kind, item) {
    if (batchInFlight.has(item.cacheKey) || batchQueues[kind].has(item.cacheKey)) return;
    batchQueues[kind].set(item.cacheKey, item);
    if (!batchTimers[kind]) {
      batchTimers[kind] = setTimeout(() => flushBatch(kind), BATCH_DEBOUNCE_MS);
    }
  }

  function applyInlineSibling(sourceEl, translated) {
    const next = sourceEl.nextElementSibling;
    if (next && next.getAttribute(OWN_ATTR) === "true" && next.getAttribute("data-att-inline") === "true") {
      if (next.textContent !== translated) next.textContent = translated;
      sourceEl.setAttribute(HIDDEN_ATTR, "true");
      return;
    }
    const clone = document.createElement(sourceEl.tagName.toLowerCase());
    clone.className = sourceEl.className;
    clone.setAttribute(OWN_ATTR, "true");
    clone.setAttribute("data-att-inline", "true");
    const origTitle = sourceEl.getAttribute("title") || sourceEl.textContent || "";
    if (origTitle) clone.setAttribute("title", origTitle);
    clone.textContent = translated;
    sourceEl.setAttribute(HIDDEN_ATTR, "true");
    sourceEl.insertAdjacentElement("afterend", clone);
  }

  function restoreInlineSibling(sourceEl) {
    sourceEl.removeAttribute(HIDDEN_ATTR);
    const next = sourceEl.nextElementSibling;
    if (next && next.getAttribute(OWN_ATTR) === "true" && next.getAttribute("data-att-inline") === "true") {
      next.remove();
    }
  }

  function syncInlineTranslations() {
    const settings = getSettings();
    const active = Boolean(settings && settings.mode !== "off");
    const sig = currentSignature();
    const wantTools = active && Boolean(settings.translateToolSummary);
    const wantTitles = active && Boolean(settings.translateSessionTitle);

    for (const el of document.querySelectorAll(`.chat-tool-line .chat-tool-description:not([${OWN_ATTR}]), .chat-tool-run .chat-tool-summary:not([${OWN_ATTR}])`)) {
      if (!wantTools || el.children.length > 0) {
        restoreInlineSibling(el);
        continue;
      }
      const raw = (el.textContent || "").trim();
      if (!raw) { restoreInlineSibling(el); continue; }
      const info = core.protectToolSummary(raw);
      if (!info.translatable || !core.needsThinkingTranslation(info.masked, translateTo, 2)) {
        restoreInlineSibling(el);
        continue;
      }
      const cacheKey = `${sig}\n${raw}`;
      const hit = summaryCache.get(cacheKey);
      if (hit && hit !== raw) {
        applyInlineSibling(el, hit);
      } else {
        restoreInlineSibling(el);
        const convId = el.closest(".chat-view[data-conversation-id]")?.getAttribute("data-conversation-id") || undefined;
        enqueueBatch("tool-summary", { cacheKey, text: raw, conversationId: convId });
      }
    }

    for (const el of document.querySelectorAll(`.conversation-row .task-row-title:not([${OWN_ATTR}])`)) {
      const row = el.closest(".conversation-row");
      if (!wantTitles || !row || row.hasAttribute("data-renaming") || el.children.length > 0) {
        restoreInlineSibling(el);
        continue;
      }
      const raw = (el.textContent || "").trim();
      if (!raw || core.shouldSkipSessionTitle(raw, translateTo)) {
        restoreInlineSibling(el);
        continue;
      }
      const cacheKey = `${sig}\n${raw}`;
      const hit = titleCache.get(cacheKey);
      if (hit && hit !== raw) {
        applyInlineSibling(el, hit);
      } else {
        restoreInlineSibling(el);
        const convId = row.getAttribute("data-conversation-id") || undefined;
        enqueueBatch("session-title", { cacheKey, text: raw, conversationId: convId });
      }
    }
  }

  function syncTranslateToPreference() {
    const nextTo = core.readAntumiTranslateTo();
    if (nextTo !== translateTo) {
      translateTo = nextTo;
      lastSig = currentSignature();
      reasoningEntries.clear();
      summaryCache.clear();
      titleCache.clear();
      clearAllInlineOverlays();
    }
  }

  function syncAll() {
    if (destroyed) return;
    if (bridgeMod.hasNativeThinkingTranslate()) {
      settingsView.destroy();
      clearAllInlineOverlays();
      return;
    }
    syncTranslateToPreference();
    if (!state && client.isAvailable()) void refreshState();
    settingsView.sync();
    renderReasoningNodes();
    syncInlineTranslations();
  }

  function scheduleScan(delay = SCAN_DEBOUNCE_MS) {
    if (destroyed) return;
    if (scanTimer && delay > 0) return;
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(() => { scanTimer = null; syncAll(); }, delay);
  }

  function isOwnNode(node) {
    if (!node || node.nodeType !== 1) return false;
    return node.id === styles.STYLE_ID || node.getAttribute(OWN_ATTR) === "true" || Boolean(node.closest?.(`[${OWN_ATTR}="true"]`));
  }

  function isOwnMutation(record) {
    if (record.type === "attributes" && record.attributeName === HIDDEN_ATTR) return true;
    if (isOwnNode(record.target)) return true;
    if (record.type === "childList") {
      const added = [...(record.addedNodes || [])];
      const removed = [...(record.removedNodes || [])];
      if ((added.length || removed.length) && added.every(isOwnNode) && removed.every(isOwnNode)) return true;
    }
    return false;
  }

  const mo = new MutationObserver((records) => {
    for (let i = 0; i < records.length; i++) {
      if (!isOwnMutation(records[i])) {
        scheduleScan(SCAN_DEBOUNCE_MS);
        return;
      }
    }
  });
  mo.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-expanded", "data-streaming", "data-renaming", "data-conversation-id", "aria-current", "hidden"]
  });

  const onStorage = (ev) => {
    if (!ev || ev.key === "antumi.preferences") scheduleScan(20);
  };
  window.addEventListener("storage", onStorage);

  const prefPollTimer = setInterval(() => {
    if (destroyed) return;
    const nextTo = core.readAntumiTranslateTo();
    if (nextTo !== translateTo) scheduleScan(0);
  }, 1500);

  window.__antumiThinkingTranslateSetBridge = function setBridge(cfg) {
    client.setBridgeConfig(cfg);
    void refreshState();
  };
  window.__antumiThinkingTranslateScan = syncAll;
  window.__antumiThinkingTranslateGetState = () => state;
  window.__antumiThinkingTranslateDestroy = function destroy() {
    destroyed = true;
    if (scanTimer) { clearTimeout(scanTimer); scanTimer = null; }
    clearInterval(prefPollTimer);
    for (const k of Object.keys(batchTimers)) {
      if (batchTimers[k]) { clearTimeout(batchTimers[k]); batchTimers[k] = null; }
      batchQueues[k].clear();
    }
    mo.disconnect();
    window.removeEventListener("storage", onStorage);
    client.close();
    settingsView.destroy();
    clearAllInlineOverlays();
    styles.removeStyle();
    delete window.__antumiThinkingTranslateSetBridge;
    delete window.__antumiThinkingTranslateScan;
    delete window.__antumiThinkingTranslateGetState;
    delete window.__antumiThinkingTranslateDestroy;
  };

  if (client.isAvailable()) void refreshState();
  scheduleScan(80);
})(typeof globalThis !== "undefined" ? globalThis : this);
