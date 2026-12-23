(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const parser = isNode ? require("./parser.js") : root.__antumiQuestionPopup.parser;
  const { ROOT_ID, STYLE_ID } = parser;

  const CSS_TEXT = `
.chat-message-actions:has(.aqp-trigger){opacity:1}
.chat-ask-head:has(.aqp-progress){flex-wrap:wrap}
.chat-assistant .aqp-trigger,.chat-turn-actions .aqp-trigger,.chat-ask-head .aqp-progress{
  flex:none;display:inline-flex;align-items:center;white-space:nowrap;padding:2px 8px;
  border:0;border-radius:6px;background:var(--fill,rgba(128,128,128,.1));font:inherit;
  font-size:12px;line-height:18px;font-variant-numeric:tabular-nums;color:var(--accent,#487cdf);cursor:pointer
}
.chat-assistant .aqp-trigger:is(:hover,[aria-expanded="true"]),.chat-turn-actions .aqp-trigger:is(:hover,[aria-expanded="true"]),.chat-ask-head .aqp-progress:enabled:hover{
  background:var(--fill-2,rgba(128,128,128,.2))
}
.chat-ask-head .aqp-progress:disabled{background:none;color:var(--muted,inherit);cursor:default}
.aqp-unsent{color:var(--aqp-muted);font-size:12px;margin:4px 12px}
.aqp-answer{display:block;width:100%;margin-top:4px;padding:6px 8px;font:12px/18px inherit;background:var(--aqp-row);border:1px solid var(--aqp-line);color:var(--aqp-text);border-radius:6px;resize:none}
#${ROOT_ID}{
  position:fixed;z-index:99990;pointer-events:none;font:14px/20px "Segoe UI","Microsoft YaHei",sans-serif;
  --aqp-bg:linear-gradient(#17181d,#101115);--aqp-edge:#27282e;--aqp-text:#eeeff4;--aqp-muted:#a4a5b0;
  --aqp-row:rgba(255,255,255,.022);--aqp-hover:rgba(255,255,255,.06);--aqp-badge:#26272d;
  --aqp-line:#3b3c45;--aqp-dim:#898b98;--aqp-hint:#717482;--aqp-blue:#609dff;
  --aqp-active:#1e293c;--aqp-ring:#547bb7;--aqp-shadow:rgba(0,0,0,.24)
}
#${ROOT_ID}[data-theme="light"]{
  --aqp-bg:linear-gradient(#fff,#fafbfd);--aqp-edge:#dfe2e8;--aqp-text:#171b24;--aqp-muted:#505563;
  --aqp-row:#f4f5f8;--aqp-hover:#eaedf2;--aqp-badge:#fff;--aqp-line:#d6dae1;--aqp-dim:#646b79;
  --aqp-hint:#727886;--aqp-blue:#326dda;--aqp-active:#e7efff;--aqp-ring:#6796ec;--aqp-shadow:rgba(25,40,70,.12)
}
#${ROOT_ID} *{box-sizing:border-box}
#${ROOT_ID} button{font:inherit;cursor:pointer;border:none;padding:0;background:transparent;color:inherit}
#${ROOT_ID} button:disabled{opacity:.45;cursor:default}
#${ROOT_ID} button:focus-visible{outline:2px solid var(--aqp-blue);outline-offset:-2px}
#${ROOT_ID} button[hidden]{display:none}
.aqp-card{
  pointer-events:auto;display:flex;flex-direction:column;width:100%;max-height:inherit;overflow:hidden;
  background:var(--aqp-bg);color:var(--aqp-text);border:1px solid var(--aqp-edge);border-radius:10px;
  box-shadow:0 8px 20px var(--aqp-shadow),inset 0 1px rgba(255,255,255,.07);
  animation:aqpSlideIn 170ms ease-out
}
@keyframes aqpSlideIn{from{opacity:0;transform:translateY(6px)}}
.aqp-header{display:flex;align-items:center;min-height:44px;flex:none;padding:8px 10px 8px 12px;gap:4px}
.aqp-icon{position:relative;display:flex;color:var(--aqp-muted);margin-right:4px}
.aqp-icon::after{content:"";position:absolute;right:-1px;top:-1px;width:4px;height:4px;border-radius:50%;background:var(--aqp-blue)}
.aqp-question{flex:1;min-width:0;font-size:13px;line-height:20px;font-weight:600;overflow-wrap:anywhere;max-height:80px;overflow:auto}
.aqp-count{font-size:12px;font-weight:600;color:var(--aqp-muted);font-variant-numeric:tabular-nums}
#${ROOT_ID} .aqp-icon-btn{display:inline-flex;flex:none;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;color:var(--aqp-dim)}
#${ROOT_ID} .aqp-icon-btn:hover:enabled,#${ROOT_ID} .aqp-btn-skip:hover{background:var(--aqp-hover);color:var(--aqp-text)}
.aqp-fold{display:grid;grid-template-rows:1fr;min-height:0;transition:grid-template-rows 200ms cubic-bezier(.2,.8,.35,1)}
.aqp-body{min-height:0;overflow:hidden;display:flex;flex-direction:column}
.aqp-card[data-minimized="true"] .aqp-header{cursor:pointer}
.aqp-card[data-minimized="true"] .aqp-question{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.aqp-card[data-minimized="true"] .aqp-fold{grid-template-rows:0fr}
.aqp-options{display:flex;flex-direction:column;gap:2px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:0 6px}
.aqp-options:not(:empty){padding-top:2px}
#${ROOT_ID} .aqp-option,#${ROOT_ID} .aqp-input-wrap{
  position:relative;display:flex;align-items:center;gap:8px;min-height:30px;padding:4px 11px;
  border:1px solid transparent;border-radius:8px;background:var(--aqp-row);text-align:left;
  color:var(--aqp-muted);transition:background 120ms,border-color 120ms,color 120ms,box-shadow 120ms
}
#${ROOT_ID} .aqp-option{flex:none;width:100%}
#${ROOT_ID} .aqp-option:hover,#${ROOT_ID} .aqp-input-wrap:hover{background:var(--aqp-hover);color:var(--aqp-text)}
#${ROOT_ID} :is(.aqp-option[data-selected="true"],.aqp-input-wrap[data-selected="true"],.aqp-input-wrap:focus-within){
  background:var(--aqp-active);border-color:var(--aqp-ring);color:var(--aqp-text);
  box-shadow:inset 0 0 0 .5px var(--aqp-ring),0 2px 9px rgba(81,143,255,.15)
}
.aqp-badge{
  flex:none;width:16px;height:16px;border-radius:4px;font:12px/14px "Segoe UI",sans-serif;text-align:center;
  background:var(--aqp-badge);border:1px solid var(--aqp-line);color:var(--aqp-dim)
}
:is(.aqp-option[data-selected="true"],.aqp-input-wrap[data-selected="true"],.aqp-input-wrap:focus-within)>.aqp-badge{
  background:var(--aqp-blue);color:white;border-color:transparent;box-shadow:0 0 8px #639fff61;font-weight:700
}
:is(.aqp-option[data-selected="true"],.aqp-input-wrap[data-selected="true"],.aqp-input-wrap:focus-within)::before{
  content:"";position:absolute;left:4px;top:6px;bottom:6px;width:2px;border-radius:2px;background:var(--aqp-blue)
}
.aqp-option-body{min-width:0;overflow-wrap:anywhere}
.aqp-option[data-selected="true"] .aqp-option-title{font-weight:600}
.aqp-option-desc{display:block;font-size:12px;line-height:18px;color:var(--aqp-muted)}
.aqp-footer{display:flex;flex:none;align-items:center;gap:6px;padding:2px 6px 6px}
#${ROOT_ID} .aqp-input-wrap{flex:1;min-width:0;cursor:text}
#${ROOT_ID} .aqp-custom-input{font:inherit;flex:1;min-width:0;width:0;padding:0;background:none;color:var(--aqp-text);outline:0;border:0;box-shadow:none}
.aqp-custom-input::placeholder{color:var(--aqp-hint)}
#${ROOT_ID} .aqp-mic{height:20px;color:var(--aqp-muted)}
#${ROOT_ID} .aqp-btn{display:inline-flex;align-items:center;justify-content:center;height:28px;flex:none;border-radius:99px;transition:opacity .12s,background .12s}
#${ROOT_ID} .aqp-btn-skip{width:46px;color:var(--aqp-dim)}
#${ROOT_ID} .aqp-btn-send{width:61px;gap:3px;background:var(--aqp-blue);color:white;font-size:13px;font-weight:600}
.aqp-btn-send svg{opacity:.6}
.aqp-btn-send:hover:enabled{filter:brightness(.93)}
@media(max-height:540px){.aqp-question{max-height:40px}}
@media(max-width:420px){
  .aqp-header{padding-inline:8px;gap:1px}
  #${ROOT_ID} .aqp-mic{display:none}
  .aqp-footer{gap:2px}
}
@media(prefers-reduced-motion:reduce){
  #${ROOT_ID} *{animation:none;transition:none}
}
`;

  function ensureStyle() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS_TEXT;
    (document.head || document.documentElement).appendChild(style);
  }

  const api = { CSS_TEXT, ensureStyle };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiQuestionPopup = root.__antumiQuestionPopup || {};
    root.__antumiQuestionPopup.styles = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
