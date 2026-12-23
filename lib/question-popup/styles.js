(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const parser = isNode ? require("./parser.js") : root.__antumiQuestionPopup.parser;
  const { ROOT_ID, STYLE_ID } = parser;

  const CSS_TEXT = `
#${ROOT_ID}{position:fixed;z-index:99990;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;box-sizing:border-box}
#${ROOT_ID} *{box-sizing:border-box}
.aqp-card{pointer-events:auto;width:100%;background:#212120;color:#f2f1ed;border:1px solid rgba(255,255,255,.11);border-radius:18px;box-shadow:0 14px 38px rgba(0,0,0,.48),0 1px 0 rgba(255,255,255,.04) inset;overflow:hidden;animation:aqpSlideIn 170ms cubic-bezier(.16,1,.3,1)}
#${ROOT_ID}[data-theme="light"] .aqp-card{background:#fff;color:#1c1c1a;border-color:rgba(0,0,0,.11);box-shadow:0 14px 36px rgba(15,23,42,.14)}
@keyframes aqpSlideIn{from{opacity:0;transform:translateY(8px) scale(.992)}to{opacity:1;transform:translateY(0) scale(1)}}
.aqp-card[data-minimized="true"]{border-radius:13px}
.aqp-card[data-minimized="true"] .aqp-header,.aqp-card[data-minimized="true"] .aqp-question,.aqp-card[data-minimized="true"] .aqp-options,.aqp-card[data-minimized="true"] .aqp-footer{display:none}
.aqp-header{display:flex;align-items:center;justify-content:space-between;padding:13px 14px 6px 18px}
.aqp-header-title{display:inline-flex;align-items:center;gap:7px;font-size:13px;font-weight:500;color:#9e9d98;user-select:none}
#${ROOT_ID}[data-theme="light"] .aqp-header-title{color:#6b6a65}
.aqp-header-actions{flex:0 0 auto;display:inline-flex;align-items:center;gap:4px}
.aqp-icon-btn,.aqp-close{width:26px;height:26px;border:none;border-radius:8px;background:transparent;color:#9e9d98;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background 120ms ease,color 120ms ease}
.aqp-icon-btn:hover,.aqp-close:hover{background:rgba(255,255,255,.08);color:#f2f1ed}
#${ROOT_ID}[data-theme="light"] .aqp-icon-btn:hover,#${ROOT_ID}[data-theme="light"] .aqp-close:hover{background:rgba(0,0,0,.06);color:#1c1c1a}
.aqp-mini-bar{display:none;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px 10px 14px;cursor:pointer;user-select:none;transition:background 120ms ease}
.aqp-card[data-minimized="true"] .aqp-mini-bar{display:flex}
.aqp-mini-bar:hover{background:rgba(255,255,255,.03)}
#${ROOT_ID}[data-theme="light"] .aqp-mini-bar:hover{background:rgba(0,0,0,.025)}
.aqp-mini-main{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:9px}
.aqp-mini-icon{flex:0 0 auto;position:relative;width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;color:#a8a7a2}
#${ROOT_ID}[data-theme="light"] .aqp-mini-icon{color:#6b6a65}
.aqp-mini-dot{position:absolute;top:0;right:-1px;width:6px;height:6px;border-radius:50%;background:#4c8bf5;box-shadow:0 0 0 1.5px #212120}
#${ROOT_ID}[data-theme="light"] .aqp-mini-dot{box-shadow:0 0 0 1.5px #fff}
.aqp-mini-question{flex:1 1 auto;min-width:0;font-size:14px;font-weight:500;line-height:1.35;color:#f3f2ee;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ROOT_ID}[data-theme="light"] .aqp-mini-question{color:#171715}
.aqp-question{padding:2px 18px 12px;font-size:15px;font-weight:600;line-height:1.5;color:#f3f2ee;max-height:96px;overflow-y:auto;word-break:break-word}
#${ROOT_ID}[data-theme="light"] .aqp-question{color:#171715}
.aqp-options{display:flex;flex-direction:column;gap:4px;padding:0 12px 10px;max-height:268px;overflow-y:auto}
.aqp-option{width:100%;display:flex;align-items:flex-start;gap:12px;padding:8px 10px;border-radius:11px;border:1px solid transparent;background:transparent;color:inherit;text-align:left;cursor:pointer;font:inherit;transition:background 120ms ease,border-color 120ms ease}
.aqp-option:hover{background:rgba(255,255,255,.055)}
#${ROOT_ID}[data-theme="light"] .aqp-option:hover{background:rgba(0,0,0,.045)}
.aqp-option[data-selected="true"]{background:rgba(255,255,255,.095);border-color:rgba(255,255,255,.22)}
#${ROOT_ID}[data-theme="light"] .aqp-option[data-selected="true"]{background:rgba(15,23,42,.07);border-color:rgba(15,23,42,.24)}
.aqp-badge{flex:0 0 auto;min-width:24px;height:24px;padding:0 6px;border-radius:6px;background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.12);color:#a8a7a2;font-size:12px;font-weight:600;line-height:22px;text-align:center;transition:background 120ms ease,color 120ms ease,border-color 120ms ease}
#${ROOT_ID}[data-theme="light"] .aqp-badge{background:rgba(0,0,0,.045);border-color:rgba(0,0,0,.12);color:#5c5b57}
.aqp-option[data-selected="true"] .aqp-badge{background:#ecebe6;border-color:#ecebe6;color:#191918}
#${ROOT_ID}[data-theme="light"] .aqp-option[data-selected="true"] .aqp-badge{background:#1c1c1a;border-color:#1c1c1a;color:#fff}
.aqp-option-body{flex:1 1 auto;min-width:0;padding-top:2px;display:flex;flex-direction:column;gap:2px}
.aqp-option-title{font-size:14px;font-weight:500;line-height:1.4;color:#ecebe6;word-break:break-word}
#${ROOT_ID}[data-theme="light"] .aqp-option-title{color:#1f1f1d}
.aqp-option-desc{font-size:12.5px;line-height:1.4;color:#9b9a95;word-break:break-word}
#${ROOT_ID}[data-theme="light"] .aqp-option-desc{color:#6b6a65}
.aqp-footer{display:flex;align-items:center;gap:10px;padding:10px 14px 13px 18px;border-top:1px solid rgba(255,255,255,.06)}
#${ROOT_ID}[data-theme="light"] .aqp-footer{border-top-color:rgba(0,0,0,.07)}
.aqp-input-wrap{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:9px;color:#8e8d88}
.aqp-custom-input{width:100%;border:none;outline:none;background:transparent;color:#f2f1ed;font-size:13.5px;line-height:1.4;font-family:inherit}
.aqp-custom-input::placeholder{color:#7c7b76}
#${ROOT_ID}[data-theme="light"] .aqp-custom-input{color:#1c1c1a}
#${ROOT_ID}[data-theme="light"] .aqp-custom-input::placeholder{color:#8b8a84}
.aqp-actions{flex:0 0 auto;display:inline-flex;align-items:center;gap:8px}
.aqp-btn{height:32px;border:none;border-radius:999px;font-size:13px;font-weight:500;font-family:inherit;cursor:pointer;transition:background 120ms ease,opacity 120ms ease,color 120ms ease}
.aqp-btn-skip{padding:0 14px;background:rgba(255,255,255,.08);color:#d6d5d0}
.aqp-btn-skip:hover{background:rgba(255,255,255,.14);color:#fff}
#${ROOT_ID}[data-theme="light"] .aqp-btn-skip{background:rgba(0,0,0,.06);color:#44433f}
#${ROOT_ID}[data-theme="light"] .aqp-btn-skip:hover{background:rgba(0,0,0,.11);color:#111110}
.aqp-btn-send{padding:0 16px;background:#ecebe6;color:#1a1a19;font-weight:600}
.aqp-btn-send:hover:not(:disabled){background:#fff}
.aqp-btn-send:disabled{background:rgba(255,255,255,.16);color:rgba(255,255,255,.42);cursor:not-allowed}
#${ROOT_ID}[data-theme="light"] .aqp-btn-send{background:#1c1c1a;color:#fff}
#${ROOT_ID}[data-theme="light"] .aqp-btn-send:disabled{background:rgba(0,0,0,.14);color:rgba(0,0,0,.36)}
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
