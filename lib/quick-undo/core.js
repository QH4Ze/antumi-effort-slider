(function (root) {
  "use strict";

  const BTN_ATTR = "data-antumi-quick-undo";
  const STYLE_ID = "antumi-quick-undo-style";
  const PROMPT_STORAGE_KEY = "antumiQuickUndoPromptV1";
  const DEFAULT_UNDO_PROMPT = "请撤回你上一步的所有改动，恢复到修改前的状态。";
  const COOLDOWN_MS = 1800;
  const SETTLE_MS = 60;

  const UNDO_SVG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 4.2 2.5 7.2l3 3"/><path d="M2.8 7.2h6.4a3.8 3.8 0 1 1 0 7.6H6.2"/></svg>';
  const CHECK_SVG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.4 6.5 11.7 12.8 4.8"/></svg>';

  function getUndoPrompt(storage) {
    try {
      const store = storage !== undefined ? storage : (typeof localStorage !== "undefined" ? localStorage : null);
      const raw = store && typeof store.getItem === "function" ? store.getItem(PROMPT_STORAGE_KEY) : null;
      const cleaned = typeof raw === "string" ? raw.trim() : "";
      return cleaned || DEFAULT_UNDO_PROMPT;
    } catch {
      return DEFAULT_UNDO_PROMPT;
    }
  }

  function setUndoPrompt(prompt, storage) {
    const cleaned = typeof prompt === "string" ? prompt.trim() : "";
    try {
      const store = storage !== undefined ? storage : (typeof localStorage !== "undefined" ? localStorage : null);
      if (!store) return false;
      if (!cleaned) {
        if (typeof store.removeItem === "function") store.removeItem(PROMPT_STORAGE_KEY);
      } else if (typeof store.setItem === "function") {
        store.setItem(PROMPT_STORAGE_KEY, cleaned);
      }
      return true;
    } catch {
      return false;
    }
  }

  function findCopyButton(actionsEl) {
    if (!actionsEl || typeof actionsEl.querySelectorAll !== "function") return null;
    const buttons = actionsEl.querySelectorAll("button.copy-button");
    let fallback = null;
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      if (!btn || btn.hasAttribute?.(BTN_ATTR)) continue;
      if (!fallback) fallback = btn;
      const cls = btn.classList;
      if (cls && (cls.contains("fork-button") || cls.contains("chat-translate"))) continue;
      return btn;
    }
    return fallback;
  }

  function findLatestCompletedAssistant(chatView) {
    if (!chatView || typeof chatView.querySelectorAll !== "function") return null;
    const list = (typeof chatView.querySelector === "function" && chatView.querySelector(".chat-list")) || chatView;
    const nodes = list.querySelectorAll(".chat-assistant, .chat-user");
    if (!nodes || !nodes.length) return null;
    const last = nodes[nodes.length - 1];
    if (!last || !last.classList?.contains("chat-assistant")) return null;
    if (last.hasAttribute?.("data-streaming")) return null;
    const actionsEl = typeof last.querySelector === "function" ? last.querySelector(".chat-message-actions") : null;
    if (!actionsEl) return null;
    const copyBtn = findCopyButton(actionsEl);
    if (!copyBtn) return null;
    return {
      assistantEl: last,
      actionsEl,
      copyBtn,
      msgId: last.getAttribute?.("data-message-id") || ""
    };
  }

  function buildUndoIconSvg(sent) {
    return sent ? CHECK_SVG : UNDO_SVG;
  }

  const api = {
    BTN_ATTR, STYLE_ID, PROMPT_STORAGE_KEY, DEFAULT_UNDO_PROMPT, COOLDOWN_MS, SETTLE_MS,
    getUndoPrompt, setUndoPrompt, findCopyButton, findLatestCompletedAssistant, buildUndoIconSvg
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiQuickUndo = root.__antumiQuickUndo || {};
    root.__antumiQuickUndo.core = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
