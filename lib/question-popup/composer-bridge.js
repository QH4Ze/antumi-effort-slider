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
    if (!last.classList.contains("chat-assistant") || last.hasAttribute("data-streaming")) return null;
    const text = parser.extractTextFromMessageElement(last);
    if (!text) return null;
    return {
      convId: chatView.getAttribute("data-conversation-id") || "default",
      msgId: last.getAttribute("data-message-id") || "",
      text,
      element: last
    };
  }

  const api = { getLatestAssistantInfo };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiQuestionPopup = root.__antumiQuestionPopup || {};
    root.__antumiQuestionPopup.composerBridge = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
