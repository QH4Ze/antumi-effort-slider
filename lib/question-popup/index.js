(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const parser = isNode ? require("./parser.js") : root.__antumiQuestionPopup.parser;

  if (isNode) {
    module.exports = parser;
    return;
  }
  if (typeof window === "undefined" || typeof document === "undefined") return;

  if (typeof window.__antumiQuestionPopupDestroy === "function") {
    try { window.__antumiQuestionPopupDestroy(); } catch {}
  }

  const composer = root.__antumiShared.composerBridge;
  const messageBridge = root.__antumiQuestionPopup.composerBridge;
  const popupViewMod = root.__antumiQuestionPopup.popupView;

  function loadDismissedSet() {
    try {
      const arr = JSON.parse(sessionStorage.getItem(parser.STORAGE_KEY) || "null");
      return Array.isArray(arr) ? new Set(arr.slice(-120)) : new Set();
    } catch { return new Set(); }
  }

  function saveDismissedSet(set) {
    try { sessionStorage.setItem(parser.STORAGE_KEY, JSON.stringify([...set].slice(-120))); } catch {}
  }

  const dismissedKeys = loadDismissedSet();
  let activeState = null;
  let scanTimer = null;
  let positionRaf = null;

  function closePopup(markDismissed) {
    if (!activeState) return;
    if (markDismissed && activeState.messageKey) {
      dismissedKeys.add(activeState.messageKey);
      saveDismissedSet(dismissedKeys);
    }
    activeState = null;
    view.clear();
  }

  function submitCurrent() {
    if (!activeState) return;
    // 防抖期间会话或消息可能已经变了，不能把旧选项提交给新问题。
    if (activeState.convId) {
      const pending = activeState;
      evaluateNow();
      if (activeState !== pending) return;
    }
    const selectedOpt = activeState.selectedIndex >= 0 ? activeState.parsed.options[activeState.selectedIndex] : null;
    const reply = parser.composeReplyText(selectedOpt, activeState.customText);
    if (!reply) return;
    const { messageKey, chatView, onSend } = activeState;
    dismissedKeys.add(messageKey);
    saveDismissedSet(dismissedKeys);
    closePopup(false);
    if (typeof onSend === "function") onSend(reply);
    else composer.sendReplyToAntumi(chatView, reply);
  }

  const view = popupViewMod.createPopupView({
    onClose: (mark) => closePopup(mark),
    onToggleMinimize(next) {
      if (!activeState) return;
      activeState.minimized = typeof next === "boolean" ? next : !activeState.minimized;
      view.updateMinimized(activeState);
    },
    onToggleSelect(idx) {
      if (!activeState) return;
      activeState.selectedIndex = activeState.selectedIndex === idx ? -1 : idx;
      view.updateSelection(activeState);
    },
    onQuickSubmit(idx) {
      if (!activeState) return;
      activeState.selectedIndex = idx;
      submitCurrent();
    },
    onCustomInput(val) {
      if (!activeState) return;
      activeState.customText = val;
      view.updateSelection(activeState);
    },
    onSubmit: () => submitCurrent()
  });

  function schedulePosition() {
    if (positionRaf) return;
    positionRaf = requestAnimationFrame(() => {
      positionRaf = null;
      if (activeState?.convId) {
        const { chatView, convId } = activeState;
        if (!composer.isElementVisible(chatView) || chatView.getAttribute("data-conversation-id") !== convId ||
            composer.isChatBusy(chatView, composer.findComposerCard(chatView))) {
          closePopup(false);
          return;
        }
      }
      view.position(activeState);
    });
  }

  function showQuestion(parsed, meta = {}) {
    const messageKey = meta.messageKey || `manual::${parsed.signature}`;
    if (activeState && activeState.messageKey === messageKey) {
      activeState.chatView = meta.chatView || activeState.chatView;
      schedulePosition();
      return;
    }
    activeState = {
      messageKey,
      parsed,
      convId: meta.convId,
      chatView: meta.chatView || composer.findActiveChatView(),
      selectedIndex: -1,
      customText: "",
      minimized: false,
      onSend: meta.onSend || null
    };
    view.render(activeState);
  }

  function evaluateNow() {
    if (activeState?.onSend) return;
    const chatView = composer.findActiveChatView();
    if (!chatView || composer.isChatBusy(chatView, composer.findComposerCard(chatView))) return closePopup(false);
    const latest = messageBridge.getLatestAssistantInfo(chatView);
    if (!latest) return closePopup(false);
    const parsed = parser.parseQuestionBlock(latest.text);
    if (!parsed) return closePopup(false);
    const messageKey = `${latest.convId}::${latest.msgId || parsed.signature}::${parsed.signature}`;
    if (dismissedKeys.has(messageKey)) return closePopup(false);
    showQuestion(parsed, { messageKey, chatView, convId: latest.convId });
  }

  function scheduleScan(delay = parser.SETTLE_MS) {
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(() => { scanTimer = null; evaluateNow(); }, delay);
  }

  function isOwnMutation(record) {
    const t = record?.target;
    if (!t || t.nodeType !== 1) return false;
    return !!(t.id === parser.ROOT_ID || t.closest?.(`#${parser.ROOT_ID}`));
  }

  const mo = new MutationObserver((records) => {
    for (let i = 0; i < records.length; i++) {
      if (!isOwnMutation(records[i])) {
        scheduleScan(parser.SETTLE_MS);
        if (activeState) schedulePosition();
        return;
      }
    }
  });
  mo.observe(document.documentElement, {
    childList: true, subtree: true, characterData: true, attributes: true,
    attributeFilter: ["data-streaming", "data-working", "data-awaiting", "data-waiting", "data-conversation-id", "hidden", "inert", "class"]
  });

  const onKeyDown = (ev) => {
    if (!activeState || activeState.minimized || ev.metaKey || ev.ctrlKey || ev.altKey || ev.isComposing) return;
    const target = ev.target;
    if (target?.classList?.contains("aqp-custom-input") || composer.isEditableTarget(target)) return;
    if (ev.key === "Escape") { ev.preventDefault(); closePopup(true); return; }
    if (ev.key === "Enter" && activeState.selectedIndex >= 0) { ev.preventDefault(); submitCurrent(); return; }
    if (/^[1-9]$/.test(ev.key)) {
      const idx = Number(ev.key) - 1;
      if (idx >= 0 && idx < activeState.parsed.options.length) {
        ev.preventDefault();
        activeState.selectedIndex = activeState.selectedIndex === idx ? -1 : idx;
        view.updateSelection(activeState);
      }
    }
  };

  const onResize = () => { if (activeState) schedulePosition(); };
  document.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("resize", onResize, { passive: true });
  window.addEventListener("scroll", onResize, true);

  window.__antumiQuestionPopupShow = function showManual(payload) {
    const parsed = parser.normalizeManualPayload(payload);
    if (!parsed) return false;
    showQuestion(parsed, {
      messageKey: `manual::${parsed.signature}::${Date.now()}`,
      onSend: typeof payload === "object" ? payload.onSend : null
    });
    return true;
  };
  window.__antumiQuestionPopupScan = evaluateNow;
  window.__antumiQuestionPopupDestroy = function destroy() {
    if (scanTimer) { clearTimeout(scanTimer); scanTimer = null; }
    if (positionRaf) { cancelAnimationFrame(positionRaf); positionRaf = null; }
    mo.disconnect();
    document.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("scroll", onResize, true);
    closePopup(false);
    view.remove();
    delete window.__antumiQuestionPopupShow;
    delete window.__antumiQuestionPopupScan;
    delete window.__antumiQuestionPopupDestroy;
  };

  scheduleScan(450);
})(typeof globalThis !== "undefined" ? globalThis : this);
