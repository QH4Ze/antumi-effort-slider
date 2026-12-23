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

  const WAITING = '.chat-request[data-waiting]:not([data-waiting="false"])';
  let activeState = null;
  let destroyed = false;
  let scanTimer = null;
  let positionRaf = null;

  function closePopup() {
    if (!activeState) return;
    if (!activeState.messageKey && !destroyed) scheduleScan(0);
    activeState = null;
    view.clear();
  }

  function goToPage(index) {
    if (!activeState || activeState.sending || activeState.unconfirmed || index < 0 || index >= activeState.pages.length) return;
    activeState.pageIndex = index;
    view.render(activeState, true);
  }

  async function submitCurrent() {
    if (!activeState || activeState.sending || activeState.unconfirmed || !activeState.current.reply) return;
    // 防抖期间会话或消息可能已经变了，不能把旧选项提交给新问题。
    const pending = activeState;
    evaluateNow();
    if (activeState !== pending) return;
    const { pages, nextPending, chatView, onSend, convId, messageKey } = activeState;
    if (nextPending >= 0) return goToPage(nextPending);

    const reply = pages.length === 1 ? pages[0].reply : pages
      .filter(page => !page.skipped)
      .map(page => `${page.parsed.question}\n${page.reply}`).join("\n\n");
    if (onSend) {
      closePopup();
      onSend(reply);
      return;
    }
    const isCurrent = () => !destroyed && activeState === pending && chatView?.getAttribute("data-conversation-id") === convId &&
      !chatView.querySelector(WAITING) && (!messageKey || getCandidate(chatView)?.messageKey === messageKey);
    pending.sending = true;
    view.updateSelection(pending);
    let result;
    try {
      result = chatView ? await messageBridge.sendChoice(chatView, reply, isCurrent, pending.retry) : { status: "blocked" };
    } catch {
      result = { status: "unconfirmed" };
    }
    if (activeState !== pending) return;
    pending.sending = false;
    if (result.status === "submitted") return closePopup();
    pending.retry = result.retry;
    pending.unconfirmed = result.status === "unconfirmed";
    evaluateNow();
    if (activeState !== pending) return;
    view.updateSelection(pending);
    view.showUnsent(reply, result.status);
  }

  function toggleSelect(idx) {
    if (!activeState || activeState.sending || activeState.unconfirmed) return;
    const page = activeState.current;
    page.skipped = false;
    page.selectedIndex = page.selectedIndex === idx ? -1 : idx;
    view.updateSelection(activeState);
  }

  const view = popupViewMod.createPopupView({
    onOpen(key) {
      const candidate = evaluateNow();
      if (candidate?.messageKey !== key) return;
      if (activeState?.messageKey === key) {
        if (!activeState.minimized) return closePopup();
        activeState.minimized = false;
        view.updateMinimized(activeState);
      } else {
        showQuestion(candidate.questions, candidate);
      }
      view.syncTrigger(candidate.host, key, true);
    },
    onClose: closePopup,
    onPage: goToPage,
    onSkip() {
      if (!activeState || activeState.sending || activeState.unconfirmed) return;
      const { pages, current, nextPending } = activeState;
      Object.assign(current, { skipped: true, selectedIndex: -1, customText: "" });
      // 跳过只翻页，不代替用户提交其他答案。
      const next = nextPending >= 0 ? nextPending : pages.findIndex(page => !page.skipped);
      if (next < 0) closePopup();
      else goToPage(next);
    },
    onToggleMinimize(next) {
      if (!activeState) return;
      activeState.minimized = next;
      view.updateMinimized(activeState);
    },
    onToggleSelect: toggleSelect,
    onQuickSubmit(idx) {
      if (!activeState || activeState.sending || activeState.unconfirmed) return;
      activeState.current.selectedIndex = idx;
      activeState.current.skipped = false;
      // 双击前的第二次 click 可能已取消选中；提交受阻时仍要能重试。
      view.updateSelection(activeState);
      submitCurrent();
    },
    onCustomInput(val) {
      if (!activeState || activeState.sending || activeState.unconfirmed) return;
      activeState.current.customText = val;
      activeState.current.skipped = false;
      view.updateSelection(activeState);
    },
    onSubmit: submitCurrent
  });

  function schedulePosition() {
    if (positionRaf) return;
    positionRaf = requestAnimationFrame(() => {
      positionRaf = null;
      if (activeState?.convId) {
        const { chatView, convId } = activeState;
        if (!composer.isElementVisible(chatView) || chatView.getAttribute("data-conversation-id") !== convId ||
            chatView.querySelector(WAITING) || composer.isChatBusy(chatView, composer.findComposerCard(chatView))) {
          closePopup();
          return;
        }
      }
      view.position(activeState);
    });
  }

  function showQuestion(questions, meta) {
    const { messageKey } = meta;
    activeState = {
      messageKey,
      pages: questions.map(parsed => ({
        parsed, selectedIndex: -1, customText: "", skipped: false,
        get reply() {
          return parser.composeReplyText(parsed.options[this.selectedIndex], this.customText);
        }
      })),
      pageIndex: 0,
      sending: false,
      unconfirmed: false,
      retry: null,
      get current() { return this.pages[this.pageIndex]; },
      get nextPending() {
        for (let offset = 1; offset < this.pages.length; offset++) {
          const i = (this.pageIndex + offset) % this.pages.length;
          if (!this.pages[i].skipped && !this.pages[i].reply) return i;
        }
        return -1;
      },
      convId: meta.convId,
      chatView: meta.chatView || composer.findActiveChatView(),
      minimized: false,
      onSend: meta.onSend || null
    };
    view.render(activeState);
  }

  function findTriggerHost(el) {
    const own = el.querySelector?.(".chat-message-actions");
    if (own) return own;
    let next = (el.closest?.(".chat-entry") || el).nextElementSibling;
    while (next && !next.querySelector?.(".chat-assistant") && !next.querySelector?.(".chat-user")) {
      const turnActions = next.classList?.contains("chat-turn-actions") ? next : next.querySelector?.(".chat-turn-actions");
      if (turnActions?.classList?.contains("chat-message-actions")) return turnActions;
      next = next.nextElementSibling;
    }
    return el;
  }

  function getCandidate(chatView) {
    const latest = messageBridge.getLatestAssistantInfo(chatView);
    if (!latest) return null;
    const questions = parser.parseQuestionnaire(latest.text);
    if (!questions.length) return null;
    const signature = questions.map(q => q.signature).join(".");
    const messageKey = `${latest.convId}::${latest.msgId || signature}::${signature}`;
    const host = findTriggerHost(latest.element);
    return { questions, messageKey, chatView, convId: latest.convId, host };
  }

  function evaluateNow() {
    const chatView = composer.findActiveChatView();
    const request = chatView?.querySelector(WAITING);
    view.syncNative(request?.classList?.contains("chat-ask") ? request : null);
    if (request || (chatView && composer.isChatBusy(chatView, composer.findComposerCard(chatView)))) {
      view.syncTrigger(null);
      closePopup();
      return;
    }
    if (activeState && !activeState.messageKey) {
      if (activeState.chatView === chatView && activeState.convId === chatView?.getAttribute("data-conversation-id")) return;
      closePopup();
    }
    // 文本解析只能提供入口；扫描、切换会话和历史重绘均不自动打开。
    const candidate = chatView && getCandidate(chatView);
    if (activeState && (activeState.chatView !== chatView || activeState.messageKey !== candidate?.messageKey)) closePopup();
    view.syncTrigger(candidate?.host, candidate?.messageKey, !!activeState);
    return candidate;
  }

  function scheduleScan(delay = parser.SETTLE_MS) {
    // HUD 等其他组件可能持续更新；不要让无关变更无限推迟扫描。
    if (scanTimer && delay > 0) return;
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(() => { scanTimer = null; evaluateNow(); }, delay);
  }

  function isOwnNode(node) {
    if (!node || node.nodeType !== 1) return false;
    return !!(node.id === parser.ROOT_ID || node.id === parser.STYLE_ID ||
      node.classList?.contains("aqp-trigger") || node.classList?.contains("aqp-progress") ||
      node.closest?.(`#${parser.ROOT_ID}, .aqp-progress, .aqp-trigger`));
  }

  function isOwnMutation(record) {
    if (isOwnNode(record?.target)) return true;
    if (record?.type !== "childList") return false;
    const nodes = [...Array.from(record.addedNodes || []), ...Array.from(record.removedNodes || [])];
    return nodes.length > 0 && nodes.every(isOwnNode);
  }

  const mo = new MutationObserver((records) => {
    if (records.every(isOwnMutation)) return;
    const hasRequestNode = nodes => Array.from(nodes || []).some(node => node?.matches?.(".chat-request") || !!node?.querySelector?.(".chat-request"));
    const nativeChanged = records.some(record => {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      return target?.closest?.(".chat-ask") || hasRequestNode(record.addedNodes) || hasRequestNode(record.removedNodes);
    });
    scheduleScan(nativeChanged ? 0 : parser.SETTLE_MS);
    if (activeState) schedulePosition();
  });
  mo.observe(document.documentElement, {
    childList: true, subtree: true, characterData: true, attributes: true,
    attributeFilter: ["data-streaming", "data-working", "data-awaiting", "data-waiting", "data-stop", "data-conversation-id", "data-message-id", "aria-selected", "hidden", "inert", "class", "style"]
  });

  const onKeyDown = (ev) => {
    if (!activeState || activeState.minimized || ev.metaKey || ev.ctrlKey || ev.altKey || ev.isComposing || ev.defaultPrevented) return;
    const target = ev.target;
    if (!target?.closest?.(`#${parser.ROOT_ID} .aqp-card`)) return;
    if (ev.key === "Escape") { ev.preventDefault(); closePopup(); return; }
    if (activeState.sending || activeState.unconfirmed) return;
    if (target?.classList?.contains("aqp-custom-input") || composer.isEditableTarget(target)) return;
    if (ev.key === "Enter" && activeState.current.reply && !target?.closest?.(".aqp-header, .aqp-btn, .aqp-mic")) {
      ev.preventDefault();
      if (!ev.repeat) submitCurrent();
      return;
    }
    if (/^[1-9]$/.test(ev.key)) {
      if (ev.repeat) return;
      const idx = Number(ev.key) - 1;
      const count = activeState.current.parsed.options.length;
      if (idx > count) return;
      ev.preventDefault();
      if (idx === count) view.focusInput();
      else toggleSelect(idx);
    }
  };

  const onResize = () => { if (activeState) schedulePosition(); };
  document.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("resize", onResize, { passive: true });
  window.addEventListener("scroll", onResize, true);

  window.__antumiQuestionPopupShow = function showManual(payload) {
    const questions = parser.normalizeQuestionnaire(payload);
    const chatView = composer.findActiveChatView();
    if (!questions.length || chatView?.querySelector(WAITING) ||
        (chatView && composer.isChatBusy(chatView, composer.findComposerCard(chatView)))) return false;
    view.syncTrigger(null);
    showQuestion(questions, {
      chatView, convId: chatView?.getAttribute("data-conversation-id"),
      onSend: typeof payload?.onSend === "function" ? payload.onSend : null
    });
    return true;
  };
  window.__antumiQuestionPopupScan = evaluateNow;
  window.__antumiQuestionPopupDestroy = function destroy() {
    destroyed = true;
    if (scanTimer) { clearTimeout(scanTimer); scanTimer = null; }
    if (positionRaf) { cancelAnimationFrame(positionRaf); positionRaf = null; }
    mo.disconnect();
    document.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("scroll", onResize, true);
    closePopup();
    view.remove();
    delete window.__antumiQuestionPopupShow;
    delete window.__antumiQuestionPopupScan;
    delete window.__antumiQuestionPopupDestroy;
  };

  scheduleScan(450);
})(typeof globalThis !== "undefined" ? globalThis : this);
