(function (root) {
  "use strict";

  function isElementVisible(el) {
    if (!el || !el.isConnected || el.hidden || el.hasAttribute("inert")) return false;
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 80 && rect.height > 40;
  }

  function findActiveChatView() {
    let best = null;
    let bestArea = 0;
    for (const v of document.querySelectorAll(".chat-view[data-conversation-id]")) {
      if (v.classList.contains("appearance-preview-chat") || v.classList.contains("plugin-page-typeface")) continue;
      if (!api.isElementVisible(v)) continue;
      const r = v.getBoundingClientRect();
      const area = r.width * r.height;
      if (area > bestArea) { bestArea = area; best = v; }
    }
    return best;
  }

  function findComposerCard(chatView) {
    const scope = chatView || document;
    for (const card of scope.querySelectorAll(".chat-input-card")) {
      if (api.isElementVisible(card)) return card;
    }
    const dock = scope.querySelector(".chat-dock");
    return dock && api.isElementVisible(dock) ? dock : null;
  }

  function isChatBusy(chatView, composerCard) {
    if (chatView?.querySelector('.chat-request[data-waiting]:not([data-waiting="false"])')) return true;
    if (composerCard) {
      if (composerCard.hasAttribute("data-working") || composerCard.hasAttribute("data-awaiting")) return true;
      if (composerCard.hidden || composerCard.hasAttribute("inert")) return true;
      if (composerCard.querySelector("button.chat-input-button[data-stop]")) return true;
    }
    return !!(chatView && chatView.querySelector('.chat-assistant[data-streaming="true"], .chat-assistant[data-streaming=""]'));
  }

  function findCodeMirrorView(card) {
    // 新版 CodeMirror 的 findFromDOM 通过 cmTile.root 取视图；DOM 文本还包含占位提示。
    function viewOf(node) {
      const view = node?.cmTile?.root?.view ?? node?.cmView?.view;
      return typeof view?.dispatch === "function" && view.state?.doc != null ? view : null;
    }
    const candidates = [
      card.querySelector(".cm-content.chat-input"),
      card.querySelector(".cm-content"),
      card.querySelector(".cm-editor"),
      card.querySelector(".chat-input-field")
    ].filter(Boolean);
    for (const el of candidates) {
      let cur = el;
      for (let depth = 0; depth < 4 && cur; depth++, cur = cur.parentElement) {
        const view = viewOf(cur);
        if (view) return view;
      }
      const nested = viewOf(el.querySelector?.(".cm-content"));
      if (nested) return nested;
    }
    return null;
  }

  function writeComposerText(card, text) {
    const cmView = api.findCodeMirrorView(card);
    if (cmView) {
      cmView.dispatch({
        changes: { from: 0, to: cmView.state.doc.length, insert: text },
        selection: { anchor: text.length },
        userEvent: "input.type"
      });
      cmView.focus();
      return { ok: true, mode: "codemirror", focusEl: card.querySelector(".cm-content.chat-input") || card.querySelector(".cm-content") };
    }

    const ta = card.querySelector("textarea.chat-input, textarea");
    if (ta) {
      const proto = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value");
      if (proto && typeof proto.set === "function") proto.set.call(ta, text);
      else ta.value = text;
      ta.focus();
      ta.dispatchEvent(new Event("input", { bubbles: true }));
      ta.dispatchEvent(new Event("change", { bubbles: true }));
      return { ok: true, mode: "textarea", focusEl: ta };
    }

    const editable = card.querySelector('.chat-input[contenteditable="true"], [contenteditable="true"]');
    if (editable) {
      editable.focus();
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(editable);
        sel.removeAllRanges();
        sel.addRange(range);
        document.execCommand("insertText", false, text);
      } catch {
        editable.textContent = text;
        editable.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
      }
      return { ok: true, mode: "contenteditable", focusEl: editable };
    }
    return { ok: false, mode: "none", focusEl: null };
  }

  function findSendButton(card) {
    const primary = card.querySelector("button.chat-input-button:not([data-stop])");
    if (primary) return primary;
    for (const btn of card.querySelectorAll?.("button") || []) {
      if (btn.hasAttribute("data-stop")) continue;
      if (/发送|send|submit/.test(`${btn.getAttribute("aria-label") || ""} ${btn.getAttribute("title") || ""} ${btn.textContent || ""}`.toLowerCase())) {
        return btn;
      }
    }
    return null;
  }

  function sendReplyToAntumi(chatView, text) {
    const card = api.findComposerCard(chatView) || api.findComposerCard(document);
    if (!card) return false;
    const written = api.writeComposerText(card, text);
    if (!written.ok) return false;
    let tries = 0;
    function trySubmit() {
      tries++;
      const btn = api.findSendButton(card);
      if (btn && !btn.disabled) { btn.click(); return; }
      if (tries < 14) { setTimeout(trySubmit, 25); return; }
      written.focusEl?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true })
      );
    }
    requestAnimationFrame(trySubmit);
    return true;
  }

  function isEditableTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable) return true;
    return !!(el.closest && el.closest(".cm-content, [contenteditable='true']"));
  }

  const api = {
    isElementVisible, findActiveChatView, findComposerCard, isChatBusy,
    findCodeMirrorView, writeComposerText, findSendButton, sendReplyToAntumi, isEditableTarget
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiShared = root.__antumiShared || {};
    root.__antumiShared.composerBridge = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
