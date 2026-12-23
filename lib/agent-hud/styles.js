(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiAgentHud.core;

  const CSS_TEXT = `
@keyframes aah-pulse{0%,100%{opacity:.55;transform:scale(1)}50%{opacity:1;transform:scale(1.06)}}
@keyframes aah-spin{to{transform:rotate(360deg)}}
.aah-root{--aah-bg:rgba(17,20,27,.94);--aah-surface:rgba(24,28,38,.94);--aah-card:rgba(255,255,255,.035);--aah-border:rgba(255,255,255,.11);--aah-border-soft:rgba(255,255,255,.07);--aah-text:#f1f5f9;--aah-sub:#94a3b8;--aah-muted:#64748b;--aah-hover:rgba(255,255,255,.06);--aah-pill-shadow:0 10px 30px rgba(0,0,0,.42);--aah-drawer-shadow:-12px 0 38px rgba(0,0,0,.48);--aah-glow:#64748b;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:12px;line-height:1.45;color:var(--aah-text)}
.aah-root.is-light{--aah-bg:rgba(255,255,255,.95);--aah-surface:rgba(248,250,252,.96);--aah-card:rgba(15,23,42,.03);--aah-border:rgba(15,23,42,.12);--aah-border-soft:rgba(15,23,42,.07);--aah-text:#0f172a;--aah-sub:#475569;--aah-muted:#64748b;--aah-hover:rgba(15,23,42,.05);--aah-pill-shadow:0 8px 24px rgba(15,23,42,.15);--aah-drawer-shadow:-10px 0 32px rgba(15,23,42,.16)}
.aah-root *{box-sizing:border-box}
.aah-pill{position:fixed;width:max-content;max-width:calc(100vw - 16px);z-index:2147483000;display:inline-flex;align-items:center;gap:8px;padding:5px 11px 5px 8px;border-radius:999px;background:var(--aah-bg);border:1px solid var(--aah-border);box-shadow:var(--aah-pill-shadow),0 0 0 1px color-mix(in srgb,var(--aah-glow) 28%,transparent),0 0 18px color-mix(in srgb,var(--aah-glow) 30%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);cursor:grab;user-select:none;transition:box-shadow .25s ease,transform .15s ease,border-color .2s ease}
.aah-pill.is-dragging{cursor:grabbing;transform:scale(1.03)}
.aah-pill.is-mini{padding:6px;gap:0}
.aah-pill.is-hidden{display:none!important}
.aah-pill[data-tone="running"]{--aah-glow:#22c55e;border-color:rgba(34,197,94,.42)}
.aah-pill[data-tone="awaiting"]{--aah-glow:#f59e0b;border-color:rgba(245,158,11,.48)}
.aah-pill[data-tone="error"]{--aah-glow:#ef4444;border-color:rgba(239,68,68,.52)}
.aah-pill[data-tone="idle"]{--aah-glow:#64748b}
.aah-dot-live{width:8px;height:8px;border-radius:50%;background:var(--aah-glow);box-shadow:0 0 8px var(--aah-glow);flex-shrink:0}
.aah-pill[data-tone="running"] .aah-dot-live,.aah-pill[data-tone="awaiting"] .aah-dot-live,.aah-pill[data-tone="error"] .aah-dot-live{animation:aah-pulse 2.2s ease-in-out infinite}
.aah-avatars{display:inline-flex;align-items:center}
.aah-av{width:20px;height:20px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:9.5px;font-weight:700;letter-spacing:-.02em;border:1.5px solid var(--aah-bg);margin-left:-4px;position:relative;flex-shrink:0;overflow:hidden}
.aah-av-img{width:100%;height:100%;display:block;object-fit:cover;border-radius:50%}
.aah-av:first-child{margin-left:0}
.aah-av.is-running::after{content:"";position:absolute;inset:-2px;border-radius:50%;border:1.5px solid transparent;border-top-color:currentColor;animation:aah-spin 1.1s linear infinite}
.aah-pill-stat{font-size:11.5px;font-weight:600;color:var(--aah-text);white-space:nowrap;font-variant-numeric:tabular-nums}
.aah-pill-chev{font-size:10px;color:var(--aah-sub);margin-left:-2px}
.aah-popover{position:fixed;z-index:2147483001;width:max-content;min-width:min(220px,100vw - 16px);max-width:min(400px,100vw - 16px);overflow-y:auto;scrollbar-width:thin;padding:8px;border-radius:12px;background:var(--aah-bg);border:1px solid var(--aah-border);box-shadow:var(--aah-pill-shadow);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);display:none;flex-direction:column;gap:4px}
.aah-popover.is-open{display:flex}
.aah-popover>*{flex-shrink:0}
.aah-pop-head{display:flex;align-items:center;justify-content:space-between;padding:2px 6px 4px;font-size:11px;color:var(--aah-sub);border-bottom:1px solid var(--aah-border-soft)}
.aah-pop-item{border:none;background:transparent;color:var(--aah-text);text-align:left;padding:6px 7px;border-radius:8px;cursor:pointer;display:flex;align-items:flex-start;gap:8px;width:100%;font:inherit;transition:background .12s}
.aah-pop-item:hover{background:var(--aah-hover)}
.aah-pop-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.aah-pop-top{display:flex;align-items:center;justify-content:space-between;gap:6px}
.aah-pop-title{font-weight:600;font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aah-pop-sub{font-size:10.5px;color:var(--aah-sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aah-ctx{position:fixed;z-index:2147483005;min-width:142px;padding:4px;border-radius:10px;background:var(--aah-bg);border:1px solid var(--aah-border);box-shadow:var(--aah-pill-shadow);display:none;flex-direction:column;gap:2px}
.aah-ctx.is-open{display:flex}
.aah-ctx button{border:none;background:transparent;color:var(--aah-text);padding:6px 10px;border-radius:6px;text-align:left;font:inherit;font-size:11.5px;cursor:pointer}
.aah-ctx button:hover{background:var(--aah-hover)}
.aah-drawer{position:fixed;top:8px;right:0;width:max-content;min-width:min(340px,96vw);max-width:min(560px,96vw);max-height:calc(100vh - 16px);border-radius:14px 0 0 14px;overflow:hidden;z-index:2147483002;background:var(--aah-bg);border-left:1px solid var(--aah-border);box-shadow:var(--aah-drawer-shadow);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);display:flex;flex-direction:column;transform:translateX(104%);transition:transform .22s cubic-bezier(.22,1,.36,1)}
.aah-drawer.is-open{transform:translateX(0)}
.aah-d-head{flex-wrap:wrap;padding:12px 14px 10px;border-bottom:1px solid var(--aah-border-soft);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-shrink:0}
.aah-d-title-wrap{min-width:0;flex:1 1 110px;display:flex;flex-direction:column;gap:1px}
.aah-d-title{font-size:13.5px;font-weight:700;color:var(--aah-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aah-d-sub{font-size:11px;color:var(--aah-sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aah-d-actions{display:inline-flex;align-items:center;gap:5px;flex-shrink:0}
.aah-seg{display:inline-flex;padding:2px;border-radius:8px;background:var(--aah-card);border:1px solid var(--aah-border-soft)}
.aah-seg-btn{border:none;background:transparent;color:var(--aah-sub);padding:3px 8px;border-radius:6px;font:inherit;font-size:11px;font-weight:500;cursor:pointer;white-space:nowrap}
.aah-seg-btn.is-active{background:rgba(59,130,246,.22);color:var(--aah-text);font-weight:650}
.aah-icon-btn{border:1px solid var(--aah-border-soft);background:transparent;color:var(--aah-sub);width:26px;height:26px;border-radius:7px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;font-size:12px}
.aah-icon-btn:hover{background:var(--aah-hover);color:var(--aah-text)}
.aah-filters{display:flex;align-items:center;gap:6px;padding:8px 14px;border-bottom:1px solid var(--aah-border-soft);flex-shrink:0;overflow-x:auto}
.aah-filter{border:none;background:transparent;color:var(--aah-sub);padding:4px 8px;border-radius:7px;font:inherit;font-size:11.5px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.aah-filter:hover{background:var(--aah-hover);color:var(--aah-text)}
.aah-filter.is-active{background:var(--aah-hover);color:var(--aah-text);font-weight:650}
.aah-filter-n{font-size:10.5px;opacity:.75;font-variant-numeric:tabular-nums}
.aah-body{flex:0 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding:10px 12px 18px 8px;scrollbar-width:thin;scrollbar-color:rgba(148,163,184,.28) transparent}
.aah-timeline{position:relative;display:flex;flex-direction:column}
.aah-svg{position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.aah-row{position:relative;display:flex;align-items:flex-start;gap:8px;padding:7px 4px 10px 0;min-height:54px}
.aah-row.is-highlight .aah-card{border-color:rgba(56,189,248,.65);background:rgba(56,189,248,.09)}
.aah-rail-spacer{flex-shrink:0;position:relative;min-height:24px}
.aah-node-dot{position:absolute;top:11px;width:20px;height:20px;border-radius:50%;transform:translate(-50%,-50%);display:inline-flex;align-items:center;justify-content:center;font-size:9px;font-weight:750;border:2px solid var(--aah-bg);z-index:2;box-shadow:0 0 0 1px rgba(255,255,255,.12)}
.aah-fold-btn{position:absolute;top:24px;transform:translate(-50%,0);z-index:3;border:1px solid var(--aah-border);background:var(--aah-surface);color:var(--aah-text);font:inherit;font-size:10px;font-weight:700;padding:1px 5px;border-radius:999px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.35)}
.aah-fold-btn:hover{border-color:#38bdf8;color:#38bdf8}
.aah-card{flex:1;min-width:0;padding:7px 10px;border-radius:10px;background:var(--aah-card);border:1px solid var(--aah-border-soft);display:flex;flex-direction:column;gap:4px;transition:border-color .15s,background .15s}
.aah-card:hover{border-color:var(--aah-border)}
.aah-c-head{display:flex;align-items:center;justify-content:space-between;gap:6px}
.aah-c-title{font-size:12px;font-weight:650;color:var(--aah-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aah-c-time{font-size:10.5px;color:var(--aah-muted);font-variant-numeric:tabular-nums;flex-shrink:0}
.aah-c-sub{font-size:10.5px;color:var(--aah-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aah-c-text{font-size:11.5px;color:var(--aah-sub);white-space:pre-wrap;word-break:break-word;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.aah-c-text.is-expanded{display:block;-webkit-line-clamp:unset;max-height:320px;overflow-y:auto}
.aah-c-meta{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-top:2px}
.aah-status{font-size:10.5px;font-weight:600;padding:1px 6px;border-radius:999px}
.aah-status.is-done{color:#34d399;background:rgba(16,185,129,.14)}
.aah-status.is-running{color:#38bdf8;background:rgba(56,189,248,.16)}
.aah-status.is-awaiting{color:#fbbf24;background:rgba(245,158,11,.18)}
.aah-status.is-error{color:#f87171;background:rgba(239,68,68,.18)}
.aah-status.is-cancelled,.aah-status.is-idle{color:var(--aah-muted);background:rgba(148,163,184,.14)}
.aah-link-btn{border:none;background:transparent;color:#60a5fa;padding:1px 4px;border-radius:5px;font:inherit;font-size:11px;cursor:pointer}
.aah-link-btn:hover{background:rgba(96,165,250,.14);text-decoration:underline}
.aah-cancel-btn{border:1px solid rgba(239,68,68,.35);background:rgba(239,68,68,.1);color:#f87171;padding:1px 7px;border-radius:6px;font:inherit;font-size:10.5px;font-weight:600;cursor:pointer}
.aah-cancel-btn:hover{background:rgba(239,68,68,.2)}
.aah-cancel-btn.is-armed{background:#ef4444;color:#fff;border-color:#ef4444}
.aah-q-box{margin-top:4px;padding:7px 8px;border-radius:8px;background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.28);display:flex;flex-direction:column;gap:6px}
.aah-q-text{font-size:11.5px;color:var(--aah-text);font-weight:500}
.aah-q-opts{display:flex;flex-wrap:wrap;gap:4px}
.aah-q-opt{border:1px solid var(--aah-border);background:var(--aah-surface);color:var(--aah-text);padding:3px 8px;border-radius:6px;font:inherit;font-size:11px;cursor:pointer}
.aah-q-opt:hover{border-color:#f59e0b;color:#fbbf24}
.aah-q-form{display:flex;gap:5px}
.aah-q-input{flex:1;min-width:0;border:1px solid var(--aah-border);background:var(--aah-surface);color:var(--aah-text);padding:4px 8px;border-radius:7px;font:inherit;font-size:11.5px;outline:none}
.aah-q-input:focus{border-color:#38bdf8}
.aah-q-send{border:none;background:#2563eb;color:#fff;padding:4px 10px;border-radius:7px;font:inherit;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap}
.aah-q-send:disabled{opacity:.5;cursor:not-allowed}
.aah-empty{padding:18px 12px;text-align:center;color:var(--aah-muted);display:flex;flex-direction:column;align-items:center;gap:10px}
.aah-empty-btn{border:1px solid var(--aah-border);background:var(--aah-surface);color:var(--aah-text);padding:5px 12px;border-radius:8px;font:inherit;font-size:11.5px;cursor:pointer}
.aah-toast{position:fixed;bottom:18px;right:18px;z-index:2147483010;padding:7px 12px;border-radius:9px;background:rgba(15,23,42,.95);color:#f8fafc;border:1px solid rgba(255,255,255,.15);font-size:11.5px;box-shadow:0 10px 26px rgba(0,0,0,.4);opacity:0;pointer-events:none;transition:opacity .18s ease}
.aah-toast.is-show{opacity:1}
`;

  function ensureStyles() {
    if (typeof document === "undefined") return;
    let el = document.getElementById(core.STYLE_ID);
    if (!el) {
      el = document.createElement("style");
      el.id = core.STYLE_ID;
      (document.head || document.documentElement).appendChild(el);
    }
    if (el.textContent !== CSS_TEXT) el.textContent = CSS_TEXT;
  }

  const api = { CSS_TEXT, ensureStyles };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiAgentHud = root.__antumiAgentHud || {};
    root.__antumiAgentHud.styles = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
