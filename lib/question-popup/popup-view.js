(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const parser = isNode ? require("./parser.js") : root.__antumiQuestionPopup.parser;
  const styles = isNode ? require("./styles.js") : root.__antumiQuestionPopup.styles;
  const composer = isNode ? require("../shared/composer-bridge.js") : root.__antumiShared.composerBridge;
  const theme = isNode ? require("../shared/theme.js") : root.__antumiShared.theme;
  const messageBridge = isNode ? require("./composer-bridge.js") : root.__antumiQuestionPopup.composerBridge;

  function createPopupView(handlers) {
    let rootEl = null;
    let trigger = null;
    let progress = null;

    function syncTrigger(host, key, expanded) {
      if (trigger && (trigger.parentElement !== host || trigger.getAttribute("data-key") !== key)) {
        trigger.remove();
        trigger = null;
      }
      if (!host) return;
      if (!trigger) {
        styles.ensureStyle();
        trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "aqp-trigger";
        trigger.setAttribute("data-key", key);
        trigger.setAttribute("aria-haspopup", "dialog");
        trigger.textContent = "快捷选择";
        trigger.addEventListener("click", ev => {
          ev.stopPropagation();
          handlers.onOpen(key);
        });
        host.appendChild(trigger);
      }
      trigger.setAttribute("aria-expanded", String(expanded));
    }

    function syncNative(card) {
      const info = messageBridge.nativeProgress(card);
      const host = info && card.querySelector(".chat-ask-head");
      if (progress && progress.parentElement !== host) {
        progress.remove();
        progress = null;
      }
      if (!host) return;
      if (!progress) {
        styles.ensureStyle();
        progress = document.createElement("button");
        progress.type = "button";
        progress.className = "aqp-progress";
        progress.addEventListener("click", ev => {
          ev.stopPropagation();
          // 跳转仍走宿主 tab，不替宿主记录答案或提交请求。
          const next = messageBridge.nativeProgress(card)?.next;
          if (next && next.isConnected) {
            next.click();
            next.focus({ preventScroll: true });
          }
        });
        host.appendChild(progress);
      }
      const label = `已答 ${info.answered}/${info.total}${info.next ? " · 跳至未答" : ""}`;
      if (progress.textContent !== label) progress.textContent = label;
      progress.disabled = !info.next;
    }

    function icon(paths, size = 14) {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
    }

    function control(name, label, paths, onClick) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "aqp-icon-btn " + name;
      button.title = label;
      button.setAttribute("aria-label", label);
      button.innerHTML = icon(paths);
      button.addEventListener("click", ev => {
        ev.stopPropagation();
        onClick();
      });
      return button;
    }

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
        const width = Math.min(rect.width, vw - 32);
        rootEl.style.left = `${Math.round(Math.min(Math.max(rect.left, 16), vw - width - 16))}px`;
        rootEl.style.width = `${Math.round(width)}px`;
        const gap = rect.top >= 300 ? 50 : 10;
        const bottom = Math.min(vh - 156, vh - rect.top + gap);
        rootEl.style.bottom = `${Math.round(Math.max(16, bottom))}px`;
      } else {
        const width = Math.min(768, vw - 32);
        rootEl.style.left = `${Math.round((vw - width) / 2)}px`;
        rootEl.style.width = `${Math.round(width)}px`;
        rootEl.style.bottom = "108px";
      }
      rootEl.style.maxHeight = `${Math.max(100, vh - parseFloat(rootEl.style.bottom) - 12)}px`;
      rootEl.style.right = "auto";
      rootEl.setAttribute("data-theme", theme.detectThemeMode());
    }

    function updateSelection(activeState) {
      if (!rootEl || !activeState) return;
      const { selectedIndex, customText, reply, skipped } = activeState.current;
      rootEl.querySelector(".aqp-card").setAttribute("aria-busy", String(activeState.sending));
      rootEl.querySelector(".aqp-body").inert = activeState.minimized || activeState.sending;
      rootEl.querySelector(".aqp-unsent").hidden = true;
      rootEl.querySelectorAll(".aqp-option").forEach((btn, idx) => {
        const selected = String(idx === selectedIndex);
        btn.setAttribute("data-selected", selected);
        btn.setAttribute("aria-pressed", selected);
      });
      rootEl.querySelector(".aqp-input-wrap").setAttribute("data-selected", String(!!customText.trim() && selectedIndex < 0));
      rootEl.querySelector(".aqp-custom-input").placeholder = skipped && activeState.pages.length > 1
        ? "本题已跳过（点选选项或输入可恢复）"
        : (selectedIndex >= 0 ? "补充说明（可选）" : "其他（自行填写）");
      const skip = rootEl.querySelector(".aqp-btn-skip");
      if (skip) {
        skip.textContent = skipped && activeState.pages.length > 1 ? "已跳过" : "跳过";
        skip.disabled = activeState.sending || activeState.unconfirmed || (skipped && activeState.pages.length > 1);
      }
      const send = rootEl.querySelector(".aqp-btn-send");
      send.disabled = activeState.sending || activeState.unconfirmed || !reply || skipped;
      rootEl.querySelector(".aqp-send-label").textContent = activeState.sending ? "发送中" :
        activeState.nextPending < 0 ? "提交" : "继续";
    }

    function updateMinimized(activeState) {
      const card = rootEl?.querySelector(".aqp-card");
      if (!card) return;
      const { minimized } = activeState;
      card.setAttribute("data-minimized", String(minimized));
      card.querySelector(".aqp-body").inert = minimized || activeState.sending;
      card.querySelector(".aqp-minimize").hidden = minimized;
      card.querySelector(".aqp-expand").hidden = !minimized;
      position(activeState);
      if (!minimized && !activeState.sending) card.focus({ preventScroll: true });
    }

    function render(activeState, paging = false) {
      if (!activeState) return clear();
      const container = ensureRoot();
      const { pages, pageIndex, current } = activeState;
      const { parsed } = current;

      const card = document.createElement("div");
      card.className = "aqp-card";
      card.tabIndex = -1;
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-label", parsed.question);
      if (paging) card.style.animation = "none";

      const header = document.createElement("div");
      header.className = "aqp-header aqp-mini-bar";
      header.innerHTML = `<span class="aqp-icon">${icon('<path d="M21.4 10.6A9.5 9.5 0 1 1 13.4 2.6M9.6 9.2a2.5 2.5 0 0 1 4.7.8c0 1.4-2.3 1.9-2.3 3.2M12 16.5h.01"/>', 15)}</span>`;
      const title = document.createElement("span");
      title.className = "aqp-question aqp-mini-question";
      title.textContent = title.title = parsed.question;
      header.appendChild(title);
      if (pages.length > 1) {
        const prev = control("aqp-prev", "上一题", '<path d="M20 12H4m7-7-7 7 7 7"/>', () => handlers.onPage(pageIndex - 1));
        const next = control("aqp-next", "下一题", '<path d="M4 12h16m-7-7 7 7-7 7"/>', () => handlers.onPage(pageIndex + 1));
        prev.disabled = pageIndex === 0;
        next.disabled = pageIndex === pages.length - 1;
        const count = document.createElement("span");
        count.className = "aqp-count";
        count.textContent = `${pageIndex + 1}/${pages.length}`;
        header.append(prev, count, next);
      }
      header.append(
        control("aqp-minimize", "收起", '<path d="m6 9 6 6 6-6"/>', () => handlers.onToggleMinimize(true)),
        control("aqp-expand", "展开", '<path d="m6 15 6-6 6 6"/>', () => handlers.onToggleMinimize(false)),
        control("aqp-close", "关闭", '<path d="M18 6 6 18M6 6l12 12"/>', () => handlers.onClose())
      );
      header.addEventListener("click", () => {
        if (activeState.minimized) handlers.onToggleMinimize(false);
      });
      card.appendChild(header);

      const fold = document.createElement("div");
      fold.className = "aqp-fold";
      const body = document.createElement("div");
      body.className = "aqp-body";
      fold.appendChild(body);
      card.appendChild(fold);
      const optList = document.createElement("div");
      optList.className = "aqp-options";
      parsed.options.forEach((opt, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "aqp-option";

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
      body.appendChild(optList);

      const unsent = document.createElement("div");
      unsent.className = "aqp-unsent";
      unsent.setAttribute("role", "status");
      const reason = document.createElement("span");
      reason.className = "aqp-reason";
      unsent.appendChild(reason);
      const output = document.createElement("textarea");
      output.className = "aqp-answer";
      output.rows = 3;
      output.readOnly = true;
      output.setAttribute("aria-label", "待复制的回答");
      unsent.appendChild(output);
      body.appendChild(unsent);

      const footer = document.createElement("div");
      footer.className = "aqp-footer";

      const inputWrap = document.createElement("div");
      inputWrap.className = "aqp-input-wrap";
      const badge = document.createElement("span");
      badge.className = "aqp-badge";
      badge.textContent = String(parsed.options.length + 1);
      const customInput = document.createElement("input");
      customInput.type = "text";
      customInput.className = "aqp-custom-input";
      customInput.setAttribute("aria-label", "自行填写或补充回答");
      customInput.value = current.customText;
      customInput.addEventListener("input", () => handlers.onCustomInput(customInput.value));
      customInput.addEventListener("keydown", ev => {
        if (ev.isComposing || ev.keyCode === 229) return;
        if (ev.key === "Enter" && !ev.shiftKey) {
          ev.preventDefault();
          if (!ev.repeat) handlers.onSubmit();
        }
      });
      inputWrap.append(badge, customInput);
      inputWrap.addEventListener("click", () => customInput.focus());
      if (/Win/i.test(root.navigator?.platform || "")) {
        const mic = control("aqp-mic", "语音输入：按 Win + H", '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4"/>', () => {
          customInput.focus();
          customInput.placeholder = "按 Win + H 开始语音输入";
        });
        inputWrap.appendChild(mic);
      }
      const skip = document.createElement("button");
      skip.type = "button";
      skip.className = "aqp-btn aqp-btn-skip";
      skip.textContent = "跳过";
      skip.addEventListener("click", handlers.onSkip);

      const send = document.createElement("button");
      send.type = "button";
      send.className = "aqp-btn aqp-btn-send";
      send.innerHTML = `<span class="aqp-send-label"></span>${icon('<path d="M19 5v9H5m5-5-5 5 5 5"/>', 10)}`;
      send.addEventListener("click", handlers.onSubmit);
      footer.append(inputWrap, skip, send);
      body.appendChild(footer);

      container.innerHTML = "";
      container.appendChild(card);
      updateSelection(activeState);
      updateMinimized(activeState);
    }

    function focusInput() {
      rootEl?.querySelector(".aqp-custom-input")?.focus();
    }

    function showUnsent(reply, status) {
      const reasons = {
        blocked: "输入框已有内容或暂不可用，未发送。可复制下方回答：",
        changed: "输入内容或会话已变化，已停止发送。请核对后再提交。",
        timeout: "发送按钮暂不可用，回答已保留在输入框。可点击重试。",
        unconfirmed: "未确认是否已发送，请先检查会话，避免重复提交。"
      };
      rootEl.querySelector(".aqp-unsent").hidden = false;
      rootEl.querySelector(".aqp-reason").textContent = reasons[status];
      if (status === "timeout") rootEl.querySelector(".aqp-send-label").textContent = "重试";
      if (status === "unconfirmed") rootEl.querySelector(".aqp-btn-send").disabled = true;
      const output = rootEl.querySelector(".aqp-answer");
      output.value = reply;
      if (status === "blocked") output.select();
    }

    function clear() {
      trigger?.setAttribute("aria-expanded", "false");
      if (rootEl) rootEl.innerHTML = "";
    }
    function remove() {
      trigger?.remove();
      progress?.remove();
      document.getElementById(parser.ROOT_ID)?.remove();
      document.getElementById(parser.STYLE_ID)?.remove();
      rootEl = null;
    }

    return { render, focusInput, updateSelection, updateMinimized, position, clear, remove, syncTrigger, syncNative, showUnsent };
  }

  const api = { createPopupView };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiQuestionPopup = root.__antumiQuestionPopup || {};
    root.__antumiQuestionPopup.popupView = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
