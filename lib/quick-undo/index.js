(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiQuickUndo.core;

  if (isNode) {
    module.exports = core;
    return;
  }
  if (typeof window === "undefined" || typeof document === "undefined") return;

  if (typeof window.__antumiQuickUndoDestroy === "function") {
    try { window.__antumiQuickUndoDestroy(); } catch {}
  }

  const styles = root.__antumiQuickUndo.styles;
  const composer = root.__antumiShared.composerBridge;
  styles.ensureStyle();

  const { BTN_ATTR, COOLDOWN_MS, SETTLE_MS } = core;
  const SENT_FEEDBACK_MS = 1200;
  let scanTimer = null;
  let lastTriggerAt = 0;

  function sendUndo(chatView, text) {
    if (typeof window.__antumiQuickUndoMockSend === "function") {
      window.__antumiQuickUndoMockSend(text, chatView);
      return true;
    }
    return composer.sendReplyToAntumi(chatView, text);
  }

  function findChatViews() {
    const out = [];
    for (const v of document.querySelectorAll(".chat-view[data-conversation-id], .chat-view[data-antumi-quick-undo-host]")) {
      if (v.classList.contains("appearance-preview-chat") || v.classList.contains("plugin-page-typeface")) continue;
      if (composer.isElementVisible(v)) out.push(v);
    }
    return out;
  }

  function setButtonState(btn, sent) {
    if (sent) {
      btn.setAttribute("data-sent", "true");
      btn.setAttribute("aria-label", "已发送撤回指令");
      btn.setAttribute("title", "已发送撤回指令");
      btn.setAttribute("data-tooltip", "已发送撤回指令");
      btn.disabled = true;
    } else {
      btn.removeAttribute("data-sent");
      btn.setAttribute("aria-label", "撤回上一步");
      btn.setAttribute("title", "撤回上一步");
      btn.setAttribute("data-tooltip", "撤回上一步");
      btn.disabled = false;
    }
    btn.innerHTML = core.buildUndoIconSvg(sent);
  }

  function createUndoButton(chatView) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-button antumi-quick-undo-btn";
    btn.setAttribute(BTN_ATTR, "true");
    setButtonState(btn, false);
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const now = Date.now();
      if (btn.disabled || now - lastTriggerAt < COOLDOWN_MS) return;
      const card = composer.findComposerCard(chatView);
      if (composer.isChatBusy(chatView, card)) return;
      const prompt = core.getUndoPrompt();
      if (!sendUndo(chatView, prompt)) return;
      lastTriggerAt = now;
      setButtonState(btn, true);
      setTimeout(() => {
        if (btn.isConnected && btn.getAttribute("data-sent") === "true") {
          setButtonState(btn, false);
          scheduleScan(0);
        }
      }, SENT_FEEDBACK_MS);
    });
    return btn;
  }

  function syncAll() {
    const views = findChatViews();
    const keepButtons = new Set();

    for (const view of views) {
      const card = composer.findComposerCard(view);
      if (composer.isChatBusy(view, card)) continue;
      const target = core.findLatestCompletedAssistant(view);
      if (!target) continue;
      let btn = target.actionsEl.querySelector(`button[${BTN_ATTR}="true"]`);
      if (!btn) btn = createUndoButton(view);
      if (btn.previousElementSibling !== target.copyBtn) {
        target.copyBtn.insertAdjacentElement("afterend", btn);
      }
      keepButtons.add(btn);
    }

    for (const btn of document.querySelectorAll(`button[${BTN_ATTR}="true"]`)) {
      if (keepButtons.has(btn)) continue;
      if (btn.getAttribute("data-sent") === "true") continue;
      btn.remove();
    }
  }

  function scheduleScan(delay = SETTLE_MS) {
    if (scanTimer && delay > 0) return;
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(() => { scanTimer = null; syncAll(); }, delay);
  }

  function isOwnMutation(record) {
    const t = record?.target;
    if (!t || t.nodeType !== 1) return false;
    if (t.id === core.STYLE_ID || t.hasAttribute?.(BTN_ATTR) || t.closest?.(`button[${BTN_ATTR}="true"]`)) return true;
    const onlyOwn = (nodes) => nodes && nodes.length > 0 && Array.from(nodes).every((n) => n?.nodeType === 1 && n.hasAttribute?.(BTN_ATTR));
    if (record.type === "childList" && (onlyOwn(record.addedNodes) || onlyOwn(record.removedNodes)) && !Array.from(record.addedNodes).some((n) => !(n?.nodeType === 1 && n.hasAttribute?.(BTN_ATTR))) && !Array.from(record.removedNodes).some((n) => !(n?.nodeType === 1 && n.hasAttribute?.(BTN_ATTR)))) {
      return true;
    }
    return false;
  }

  const mo = new MutationObserver((records) => {
    for (let i = 0; i < records.length; i++) {
      if (!isOwnMutation(records[i])) {
        scheduleScan(SETTLE_MS);
        return;
      }
    }
  });
  mo.observe(document.documentElement, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ["data-streaming", "data-working", "data-awaiting", "data-waiting", "data-conversation-id", "hidden", "inert", "class"]
  });

  window.__antumiQuickUndoScan = syncAll;
  window.__antumiQuickUndoSetPrompt = (text) => core.setUndoPrompt(text);
  window.__antumiQuickUndoDestroy = function destroy() {
    if (scanTimer) { clearTimeout(scanTimer); scanTimer = null; }
    mo.disconnect();
    document.querySelectorAll(`button[${BTN_ATTR}="true"]`).forEach((b) => b.remove());
    styles.removeStyle();
    delete window.__antumiQuickUndoScan;
    delete window.__antumiQuickUndoSetPrompt;
    delete window.__antumiQuickUndoDestroy;
  };

  scheduleScan(120);
})(typeof globalThis !== "undefined" ? globalThis : this);
