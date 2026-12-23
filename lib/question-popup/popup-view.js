(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const parser = isNode ? require("./parser.js") : root.__antumiQuestionPopup.parser;
  const styles = isNode ? require("./styles.js") : root.__antumiQuestionPopup.styles;
  const composer = isNode ? require("../shared/composer-bridge.js") : root.__antumiShared.composerBridge;
  const theme = isNode ? require("../shared/theme.js") : root.__antumiShared.theme;

  function createPopupView(handlers) {
    let rootEl = null;

    function ensureRoot() {
      styles.ensureStyle();
      if (rootEl && rootEl.isConnected) return rootEl;
      rootEl = document.getElementById(parser.ROOT_ID);
      if (!rootEl) {
        rootEl = document.createElement("div");
        rootEl.id = parser.ROOT_ID;
        rootEl.setAttribute("data-aqp-root", "1");
        document.body.appendChild(rootEl);
      }
      return rootEl;
    }

    function position(activeState) {
      if (!rootEl || !activeState) return;
      const chatView = activeState.chatView?.isConnected ? activeState.chatView : composer.findActiveChatView();
      const card = composer.findComposerCard(chatView);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (card) {
        const rect = card.getBoundingClientRect();
        const width = Math.min(Math.max(rect.width, 320), vw - 32);
        rootEl.style.left = `${Math.round(Math.min(Math.max(rect.left, 16), vw - width - 16))}px`;
        rootEl.style.width = `${Math.round(width)}px`;
        rootEl.style.bottom = `${Math.round(Math.max(16, vh - rect.top + 10))}px`;
      } else {
        const width = Math.min(680, vw - 32);
        rootEl.style.left = `${Math.round((vw - width) / 2)}px`;
        rootEl.style.width = `${Math.round(width)}px`;
        rootEl.style.bottom = "108px";
      }
      rootEl.style.right = "auto";
      rootEl.setAttribute("data-theme", theme.detectThemeMode());
    }

    function updateSelection(activeState) {
      if (!rootEl || !activeState) return;
      rootEl.querySelectorAll(".aqp-option").forEach((btn, idx) => {
        const sel = idx === activeState.selectedIndex ? "true" : "false";
        btn.setAttribute("data-selected", sel);
        btn.setAttribute("aria-pressed", sel);
      });
      const sendBtn = rootEl.querySelector(".aqp-btn-send");
      if (sendBtn) sendBtn.disabled = !(activeState.selectedIndex >= 0 || Boolean(String(activeState.customText || "").trim()));
      const input = rootEl.querySelector(".aqp-custom-input");
      if (input) input.placeholder = activeState.selectedIndex >= 0 ? "补充说明（可选），回车发送" : "或自行撰写回复";
    }

    function updateMinimized(activeState) {
      if (!rootEl || !activeState) return;
      const card = rootEl.querySelector(".aqp-card");
      if (!card) return;
      card.setAttribute("data-minimized", activeState.minimized ? "true" : "false");
      position(activeState);
    }

    function render(activeState) {
      if (!activeState) {
        if (rootEl) rootEl.innerHTML = "";
        return;
      }
      const container = ensureRoot();
      const { parsed } = activeState;

      const card = document.createElement("div");
      card.className = "aqp-card";
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-label", "问题选择");
      card.setAttribute("data-minimized", activeState.minimized ? "true" : "false");

      const header = document.createElement("div");
      header.className = "aqp-header";
      header.innerHTML =
        `<span class="aqp-header-title">` +
        `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
        `<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>` +
        `<path d="M9.5 9a2.5 2.5 0 0 1 4.8.8c0 1.4-2.3 1.8-2.3 3.2"></path>` +
        `<circle cx="12" cy="15.8" r="0.6" fill="currentColor"></circle></svg><span>问题</span></span>` +
        `<div class="aqp-header-actions">` +
        `<button type="button" class="aqp-icon-btn aqp-minimize" aria-label="缩小" title="缩小">` +
        `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"></path></svg></button>` +
        `<button type="button" class="aqp-icon-btn aqp-close" aria-label="关闭" title="关闭">` +
        `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg></button>` +
        `</div>`;
      header.querySelector(".aqp-minimize").addEventListener("click", () => handlers.onToggleMinimize(true));
      header.querySelector(".aqp-close").addEventListener("click", () => handlers.onClose(true));
      card.appendChild(header);

      const miniBar = document.createElement("div");
      miniBar.className = "aqp-mini-bar";
      miniBar.innerHTML =
        `<div class="aqp-mini-main">` +
        `<span class="aqp-mini-icon" aria-hidden="true">` +
        `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">` +
        `<path d="M21.4 10.6A9.5 9.5 0 1 1 13.4 2.6"></path>` +
        `<path d="M9.6 9.2a2.5 2.5 0 0 1 4.7.8c0 1.4-2.3 1.9-2.3 3.2"></path>` +
        `<circle cx="12" cy="16.5" r="0.7" fill="currentColor" stroke="none"></circle></svg>` +
        `<span class="aqp-mini-dot"></span></span>` +
        `<span class="aqp-mini-question"></span></div>` +
        `<div class="aqp-header-actions">` +
        `<button type="button" class="aqp-icon-btn aqp-expand" aria-label="展开" title="展开">` +
        `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15l-6-6-6 6"></path></svg></button>` +
        `<button type="button" class="aqp-icon-btn aqp-close" aria-label="关闭" title="关闭">` +
        `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg></button>` +
        `</div>`;
      const miniQ = miniBar.querySelector(".aqp-mini-question");
      miniQ.textContent = parsed.question;
      miniQ.title = parsed.question;
      miniBar.addEventListener("click", () => handlers.onToggleMinimize(false));
      miniBar.querySelector(".aqp-expand").addEventListener("click", (ev) => { ev.stopPropagation(); handlers.onToggleMinimize(false); });
      miniBar.querySelector(".aqp-close").addEventListener("click", (ev) => { ev.stopPropagation(); handlers.onClose(true); });
      card.appendChild(miniBar);

      const qEl = document.createElement("div");
      qEl.className = "aqp-question";
      qEl.textContent = parsed.question;
      card.appendChild(qEl);

      const optList = document.createElement("div");
      optList.className = "aqp-options";
      parsed.options.forEach((opt, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "aqp-option";
        const sel = idx === activeState.selectedIndex ? "true" : "false";
        btn.setAttribute("data-selected", sel);
        btn.setAttribute("aria-pressed", sel);

        const badge = document.createElement("span");
        badge.className = "aqp-badge";
        badge.textContent = opt.badge;

        const body = document.createElement("span");
        body.className = "aqp-option-body";
        const title = document.createElement("span");
        title.className = "aqp-option-title";
        title.textContent = opt.title;
        body.appendChild(title);
        if (opt.desc) {
          const desc = document.createElement("span");
          desc.className = "aqp-option-desc";
          desc.textContent = opt.desc;
          body.appendChild(desc);
        }

        btn.append(badge, body);
        btn.addEventListener("click", () => handlers.onToggleSelect(idx));
        btn.addEventListener("dblclick", () => handlers.onQuickSubmit(idx));
        optList.appendChild(btn);
      });
      card.appendChild(optList);

      const footer = document.createElement("div");
      footer.className = "aqp-footer";

      const inputWrap = document.createElement("div");
      inputWrap.className = "aqp-input-wrap";
      inputWrap.innerHTML =
        `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
        `<path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"></path></svg>`;

      const customInput = document.createElement("input");
      customInput.type = "text";
      customInput.className = "aqp-custom-input";
      customInput.placeholder = "或自行撰写回复";
      customInput.value = activeState.customText || "";
      customInput.addEventListener("input", () => handlers.onCustomInput(customInput.value));
      customInput.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" && !ev.isComposing && !ev.shiftKey) { ev.preventDefault(); handlers.onSubmit(); }
        else if (ev.key === "Escape") { ev.preventDefault(); handlers.onClose(true); }
      });
      inputWrap.appendChild(customInput);
      footer.appendChild(inputWrap);

      const actions = document.createElement("div");
      actions.className = "aqp-actions";
      const skipBtn = document.createElement("button");
      skipBtn.type = "button";
      skipBtn.className = "aqp-btn aqp-btn-skip";
      skipBtn.textContent = "跳过";
      skipBtn.addEventListener("click", () => handlers.onClose(true));

      const sendBtn = document.createElement("button");
      sendBtn.type = "button";
      sendBtn.className = "aqp-btn aqp-btn-send";
      sendBtn.textContent = "发送";
      sendBtn.disabled = true;
      sendBtn.addEventListener("click", () => handlers.onSubmit());

      actions.append(skipBtn, sendBtn);
      footer.appendChild(actions);
      card.appendChild(footer);

      container.innerHTML = "";
      container.appendChild(card);
      updateSelection(activeState);
      position(activeState);
    }

    function clear() { if (rootEl) rootEl.innerHTML = ""; }
    function remove() {
      document.getElementById(parser.ROOT_ID)?.remove();
      document.getElementById(parser.STYLE_ID)?.remove();
      rootEl = null;
    }

    return { render, updateSelection, updateMinimized, position, clear, remove };
  }

  const api = { createPopupView };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiQuestionPopup = root.__antumiQuestionPopup || {};
    root.__antumiQuestionPopup.popupView = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
