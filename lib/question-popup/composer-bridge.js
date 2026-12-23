(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const parser = isNode ? require("./parser.js") : root.__antumiQuestionPopup.parser;

  function getLatestAssistantInfo(chatView) {
    if (!chatView) return null;
    const list = chatView.querySelector(".chat-list") || chatView;
    const nodes = list.querySelectorAll(".chat-assistant, .chat-user");
    if (!nodes.length) return null;
    const last = nodes[nodes.length - 1];
    const streaming = last.getAttribute("data-streaming");
    if (!last.classList.contains("chat-assistant") || streaming === "" || streaming === "true") return null;
    const text = parser.extractTextFromMessageElement(last);
    if (!text) return null;
    return {
      convId: chatView.getAttribute("data-conversation-id") || "default",
      msgId: last.getAttribute("data-message-id") || "",
      text,
      element: last
    };
  }

  // 只读取原生题签的完成标记。备注和直接回复也是 tab，但不计入题数。
  function nativeProgress(card) {
    if (!card) return null;
    const allTabs = Array.from(card.querySelectorAll(".chat-ask-tab"));
    const count = card.querySelector(".chat-ask-count")?.textContent;
    const countTotal = Number(count?.match(/\/\s*(\d+)\s*$/)?.[1]);
    const altIdx = allTabs.findIndex(tab => tab.classList.contains("chat-ask-tab-alt"));
    const freeSelected = altIdx > 1 && allTabs.slice(altIdx).some(tab => tab.getAttribute("aria-selected") === "true");
    const total = countTotal > 1 ? countTotal : (freeSelected ? altIdx : 0);
    if (!(total > 1)) return null;
    const tabs = allTabs.slice(0, total);
    const current = tabs.findIndex(tab => tab.getAttribute("aria-selected") === "true");
    if (tabs.length !== total || (current < 0 && !freeSelected) || tabs.some(tab => tab.classList.contains("chat-ask-tab-alt"))) return null;
    // 直接回复会替代全部逐题答案，宿主此时只在「直接回复」上显示对勾。
    if (allTabs[total]?.classList.contains("chat-ask-tab-alt") && allTabs[total + 1]?.querySelector("svg")) {
      return { total, answered: total, next: null };
    }
    let answered = 0, next = null;
    const base = current >= 0 ? current : 0;
    for (let offset = 0; offset < total; offset++) {
      const tab = tabs[(base + offset) % total];
      if (tab.querySelector("svg")) answered++;
      else if ((current < 0 || offset) && !next) next = tab;
    }
    return { total, answered, next };
  }

  const normText = s => String(s ?? "").replace(/\r\n?/g, "\n");

  function composerText(composer, card) {
    const cm = composer.findCodeMirrorView(card);
    if (cm) return normText(cm.state.doc.toString());
    const ta = card.querySelector("textarea.chat-input, textarea");
    if (ta) return normText(ta.value);
    const ce = card.querySelector('.chat-input[contenteditable="true"], [contenteditable="true"]');
    if (!ce) return undefined;
    const raw = normText(ce.innerText ?? ce.textContent ?? "");
    return raw === "\n" ? "" : raw;
  }

  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  async function sendChoice(chatView, reply, isCurrent, retry) {
    const composer = root.__antumiShared.composerBridge;
    const card = composer.findComposerCard(chatView);
    if (!card || composer.isChatBusy(chatView, card)) return { status: "blocked" };
    const blocked = () => card.querySelector('.chat-images, .chat-quotes, .chat-handoff-send, .cm-content[contenteditable="false"], textarea:disabled, textarea[readonly]');
    const expected = normText(reply);
    const matchesExpected = text => text === expected || (text != null && text.endsWith("\n") && text.slice(0, -1) === expected);
    const draft = composerText(composer, card);
    // 只复用同一卡片上次超时留下的原文，其他内容即使与选项相同也视为用户草稿。
    const reuse = retry?.card === card && retry.reply === reply && matchesExpected(draft);
    if (blocked() || (!reuse && draft !== "")) return { status: "blocked" };
    if (!reuse && !composer.writeComposerText(card, reply).ok) return { status: "blocked" };

    const sameCard = () => composer.findActiveChatView() === chatView && composer.findComposerCard(chatView) === card;
    await new Promise(resolve => requestAnimationFrame(resolve));
    for (let attempt = 0; attempt < 20; attempt++) {
      if (attempt) await wait(25);
      if (!sameCard() || composer.isChatBusy(chatView, card) || blocked() || !matchesExpected(composerText(composer, card))) {
        return { status: "changed" };
      }
      const button = (typeof composer.findSendButton === "function" ? composer.findSendButton(card) : null) ||
        card.querySelector("button.chat-input-button:not([data-stop])");
      if (!button || button.disabled) continue;
      if (!isCurrent()) return { status: "changed" };
      button.click();
      // 单次点击后只观察宿主是否接收，绝不因确认超时再次点击。
      for (let check = 0; check < 20; check++) {
        if (!sameCard()) return { status: "changed" };
        if (composerText(composer, card) === "" || composer.isChatBusy(chatView, card)) return { status: "submitted" };
        await wait(50);
      }
      return { status: "unconfirmed" };
    }
    return { status: "timeout", retry: { card, reply } };
  }

  const api = { getLatestAssistantInfo, nativeProgress, sendChoice };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiQuestionPopup = root.__antumiQuestionPopup || {};
    root.__antumiQuestionPopup.composerBridge = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
