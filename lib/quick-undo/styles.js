(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiQuickUndo.core;
  const { BTN_ATTR, STYLE_ID } = core;

  const CSS_TEXT = `
button[${BTN_ATTR}="true"]{display:inline-grid;place-items:center;width:22px;height:22px;padding:0;border:0;border-radius:var(--radius-sm,6px);background:transparent;color:var(--text-muted,#94a3b8);cursor:pointer;transition:color 120ms ease,background 120ms ease,opacity 120ms ease}
button[${BTN_ATTR}="true"]:hover:not(:disabled){color:var(--text-1,inherit);background:var(--bg-hover,rgba(128,136,155,.14))}
button[${BTN_ATTR}="true"]:focus-visible{outline:1.5px solid var(--accent,#6366f1);outline-offset:1px}
button[${BTN_ATTR}="true"] svg{width:14px;height:14px;display:block;pointer-events:none}
button[${BTN_ATTR}="true"][data-sent="true"]{color:#22c55e}
button[${BTN_ATTR}="true"]:disabled{opacity:.55;cursor:default}
`;

  function ensureStyle() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS_TEXT;
    (document.head || document.documentElement).appendChild(style);
  }

  function removeStyle() {
    if (typeof document === "undefined") return;
    document.getElementById(STYLE_ID)?.remove();
  }

  const api = { CSS_TEXT, ensureStyle, removeStyle };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiQuickUndo = root.__antumiQuickUndo || {};
    root.__antumiQuickUndo.styles = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
