(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiEffortSlider.core;

  const CSS_TEXT = `
.aes-section{--aes-g0:#38568e;--aes-g1:#5b8bf5;--aes-g2:#89b8ff;--aes-readout:#60a5fa;--aes-glow:rgba(96,165,250,.36);--aes-card-border:rgba(15,23,42,.11);--aes-card-bg:rgba(15,23,42,.035);--aes-track-bg:rgba(15,23,42,.08);--aes-track-border:rgba(15,23,42,.1);--aes-sub:rgba(71,85,105,.86);--aes-tick:rgba(15,23,42,.26);--aes-flow-mul:1;--aes-energy:.5;position:relative;display:flex;flex-direction:column;gap:8px;padding:9px 11px 10px;border-radius:12px;background:var(--aes-card-bg);border:1px solid var(--aes-card-border);box-shadow:0 0 0 0 transparent;transition:border-color .3s ease,box-shadow .35s ease,background .3s ease;user-select:none!important;-webkit-user-select:none!important;outline:none!important;box-sizing:border-box;min-width:228px;font-family:inherit;overflow:visible}
.aes-section.aes-dark{--aes-card-border:rgba(255,255,255,.09);--aes-card-bg:rgba(255,255,255,.028);--aes-track-bg:rgba(255,255,255,.065);--aes-track-border:rgba(255,255,255,.08);--aes-sub:rgba(226,232,240,.74);--aes-tick:rgba(255,255,255,.28)}
.aes-section.aes-inline{padding:8px 10px 9px;border-radius:11px;width:100%}
.aes-section.aes-menu-footer{margin-top:6px;border-radius:11px}
.aes-section *,.aes-section:focus,.aes-section:focus-visible,.aes-section:focus-within,.aes-section *:focus,.aes-section *:focus-visible{outline:none!important;user-select:none!important;-webkit-user-select:none!important}
.aes-header{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;line-height:1.25;padding:0 2px}
.aes-header-left{display:inline-flex;align-items:center;gap:6px;min-width:0}
.aes-title{display:inline-flex;align-items:center;gap:5px;color:var(--aes-sub);font-weight:500;letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aes-fast-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border-radius:999px;border:1px solid transparent;background:transparent;color:var(--aes-sub);cursor:pointer;flex-shrink:0;transition:color .2s ease,background .2s ease,border-color .2s ease,box-shadow .25s ease,transform .18s ease}
.aes-fast-btn.is-hidden{display:none}
.aes-fast-btn svg{width:13px;height:13px;display:block;transition:transform .22s cubic-bezier(.22,1,.36,1),filter .22s ease}
.aes-fast-btn:hover:not(:disabled){color:#38bdf8;background:rgba(56,189,248,.14);border-color:rgba(56,189,248,.32)}
.aes-fast-btn:active:not(:disabled){transform:scale(.9)}
.aes-fast-btn:disabled{cursor:not-allowed;opacity:.4}
.aes-fast-active .aes-fast-btn{color:#ffffff;background:linear-gradient(135deg,#0ea5e9 0%,#38bdf8 100%);border-color:rgba(125,211,252,.78);box-shadow:0 0 12px rgba(56,189,248,.65),inset 0 1px 0 rgba(255,255,255,.35)}
.aes-fast-active .aes-fast-btn svg{filter:drop-shadow(0 0 4px rgba(255,255,255,.85));transform:scale(1.06)}
.aes-fast-btn.is-pulse{animation:aesFastPulse .45s cubic-bezier(.22,1,.36,1)}
@keyframes aesFastPulse{0%{transform:scale(.86);box-shadow:0 0 0 0 rgba(56,189,248,.85)}55%{transform:scale(1.14);box-shadow:0 0 16px 4px rgba(56,189,248,.55)}100%{transform:scale(1);box-shadow:0 0 12px rgba(56,189,248,.65)}}
.aes-readout{position:relative;flex-shrink:0;text-align:right;white-space:nowrap;font-weight:650;font-size:12.5px;color:var(--aes-readout);letter-spacing:.01em;transition:color .25s ease,text-shadow .25s ease;perspective:260px}
.aes-tier-high .aes-readout,.aes-tier-extra .aes-readout,.aes-persistent-active .aes-readout{text-shadow:0 0 12px var(--aes-glow)}
.aes-readout-inner{display:inline-block;transform-origin:50% 50%}
.aes-readout-flip{animation:aesFlip .26s cubic-bezier(.22,1,.36,1)}
@keyframes aesFlip{0%{opacity:.15;transform:rotateX(-72deg) translateY(3px)}100%{opacity:1;transform:rotateX(0) translateY(0)}}
.aes-track-row{display:flex;align-items:center;gap:8px;width:100%}
.aes-track-wrap{position:relative;flex:1;min-width:0;height:30px;display:flex;align-items:center;cursor:pointer;touch-action:none}
.aes-locked .aes-track-wrap{cursor:not-allowed;opacity:.5}
.aes-persistent-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border-radius:50%;border:1px solid var(--aes-track-border);background:var(--aes-track-bg);color:var(--aes-sub);cursor:pointer;flex-shrink:0;transition:color .24s ease,background .26s ease,border-color .26s ease,box-shadow .3s ease,transform .2s cubic-bezier(.22,1,.36,1)}
.aes-persistent-btn.is-hidden{display:none}
.aes-persistent-btn svg{width:17px;height:17px;display:block;overflow:visible}
.aes-persistent-btn .aes-inf-base{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;opacity:.9}
.aes-persistent-btn .aes-inf-flow{fill:none;stroke:#c084fc;stroke-width:2.35;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:14 34;opacity:0;transition:opacity .25s ease}
.aes-persistent-btn:hover:not(:disabled){border-color:rgba(192,132,252,.55);color:#d8b4fe;transform:scale(1.05)}
.aes-persistent-btn:active:not(:disabled){transform:scale(.94)}
.aes-persistent-btn:disabled{cursor:not-allowed;opacity:.45}
.aes-persistent-active .aes-persistent-btn{background:radial-gradient(circle at 38% 30%,#ffffff 0%,#f5ecff 78%,#e9d5ff 100%);border-color:rgba(255,255,255,.92);color:#3b1d6e;box-shadow:0 0 14px rgba(192,108,255,.78),0 0 26px rgba(139,92,246,.45);animation:aesPersistentHalo 2.6s ease-in-out infinite}
.aes-persistent-active:not(.aes-dark) .aes-persistent-btn{background:linear-gradient(135deg,#6d28d9 0%,#a855f7 100%);border-color:rgba(168,85,247,.85);color:#ffffff;box-shadow:0 2px 14px rgba(139,92,246,.52)}
.aes-persistent-active .aes-persistent-btn .aes-inf-flow{opacity:1;stroke:#a855f7;animation:aesInfinityTrace 1.85s linear infinite}
.aes-persistent-active:not(.aes-dark) .aes-persistent-btn .aes-inf-flow{stroke:#f5d0fe}
@keyframes aesPersistentHalo{0%,100%{box-shadow:0 0 12px rgba(192,108,255,.68),0 0 22px rgba(139,92,246,.38)}50%{box-shadow:0 0 18px rgba(216,148,255,.92),0 0 32px rgba(168,85,247,.58)}}
@keyframes aesInfinityTrace{0%{stroke-dashoffset:48}100%{stroke-dashoffset:0}}
.aes-aura{position:absolute;left:0;top:50%;height:34px;border-radius:999px;transform:translateY(-50%);pointer-events:none;background:radial-gradient(ellipse at 72% 50%,var(--aes-glow),transparent 72%);filter:blur(10px);opacity:calc(.22 + var(--aes-energy) * .72);transition:opacity .3s ease,background .35s ease}
.aes-track{position:relative;width:100%;height:30px;border-radius:999px;background:var(--aes-track-bg);border:1px solid var(--aes-track-border);overflow:hidden;box-shadow:inset 0 1.5px 4px rgba(0,0,0,.22);box-sizing:border-box;transition:border-color .3s ease}
.aes-fill{position:absolute;left:0;top:0;bottom:0;border-radius:999px;background:linear-gradient(90deg,var(--aes-g0) 0%,var(--aes-g1) 58%,var(--aes-g2) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 0 16px var(--aes-glow);overflow:hidden;transition:box-shadow .3s ease,background .35s ease}
.aes-persistent-vortex{position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse 42% 110% at 96% 50%,rgba(232,180,255,.72) 0%,rgba(168,85,247,.34) 45%,transparent 78%),linear-gradient(90deg,rgba(24,14,48,.52) 0%,transparent 36%,rgba(216,148,255,.22) 100%);transition:opacity .32s ease}
.aes-persistent-active .aes-persistent-vortex{opacity:1;animation:aesVortexPulse 2.4s ease-in-out infinite}
@keyframes aesVortexPulse{0%,100%{opacity:.78;transform:scaleX(1)}50%{opacity:1;transform:scaleX(1.04)}}
.aes-nebula{position:absolute;inset:-40% -20%;pointer-events:none;background:radial-gradient(circle at 30% 45%,rgba(255,255,255,.28),transparent 46%),radial-gradient(circle at 75% 55%,rgba(232,180,255,.32),transparent 52%);mix-blend-mode:screen;opacity:calc(.35 + var(--aes-energy) * .55);animation:aesNebulaDrift 5.2s ease-in-out infinite alternate}
@keyframes aesNebulaDrift{0%{transform:translate3d(-12%, -4%, 0) scale(1)}50%{transform:translate3d(8%, 5%, 0) scale(1.08)}100%{transform:translate3d(18%, -3%, 0) scale(1.02)}}
.aes-shimmer{position:absolute;inset:0;pointer-events:none;background:linear-gradient(108deg,transparent 18%,rgba(255,255,255,.16) 44%,rgba(255,255,255,.36) 50%,rgba(255,255,255,.14) 56%,transparent 82%);transform:translate3d(-125%,0,0);opacity:calc(.25 + var(--aes-energy) * .65);animation:aesSweep 3.2s ease-in-out infinite}
@keyframes aesSweep{0%{transform:translate3d(-125%,0,0)}60%,100%{transform:translate3d(135%,0,0)}}
.aes-dust-layer{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.aes-dust{position:absolute;border-radius:50%;background:#ffffff;will-change:transform,opacity;transition:box-shadow .28s ease,border-radius .28s ease}
.aes-dust.is-bright{box-shadow:0 0 6px 1px rgba(255,255,255,.95),0 0 12px 2px var(--aes-glow)}
.aes-dust:not(.is-bright){box-shadow:0 0 4px rgba(255,255,255,.78)}
.aes-fast-active .aes-dust.is-flow{border-radius:999px;box-shadow:0 0 5px 1px rgba(255,255,255,.95),-5px 0 5px rgba(186,230,253,.72),-11px 0 9px var(--aes-glow)}
.aes-persistent-active .aes-dust.is-bright{box-shadow:0 0 7px 1.5px rgba(250,232,255,.98),0 0 14px 3px rgba(192,108,255,.78)}
.aes-persistent-active.aes-fast-active .aes-dust.is-flow{box-shadow:0 0 6px 1px rgba(250,232,255,.98),-6px 0 6px rgba(232,180,255,.8),-12px 0 10px rgba(192,108,255,.75)}
.aes-dust.is-flow{animation:aesStarFlow calc(var(--d,3s) * var(--aes-dur-mul,1)) linear infinite var(--dl,0s)}
.aes-dust.is-twinkle{animation:aesStarTwinkle calc(var(--d,2.4s) * var(--aes-dur-mul,1)) ease-in-out infinite var(--dl,0s)}
@keyframes aesStarFlow{0%{transform:translate3d(-12px,0,0) scale(.55);opacity:0}12%{opacity:var(--o,.88)}86%{opacity:var(--o,.88)}100%{transform:translate3d(var(--aes-track-w,260px),var(--dy,0px),0) scale(.92);opacity:0}}
@keyframes aesStarTwinkle{0%,100%{opacity:calc(var(--o,.8) * .18);transform:translate3d(0,0,0) scale(.65)}50%{opacity:var(--o,.95);transform:translate3d(8px,var(--dy,0px),0) scale(1.22)}}
.aes-claude-canvas{position:absolute;left:0;top:0;width:var(--aes-track-w,260px);height:100%;pointer-events:none;display:none}
.aes-skin-claude .aes-track{height:30px;border-radius:999px}
.aes-skin-claude .aes-fill{border-radius:999px}
.aes-skin-claude .aes-dust-layer,.aes-skin-claude .aes-nebula{display:none}
.aes-skin-claude:not(.aes-minimal):not(.aes-locked) .aes-claude-canvas,.aes-skin-claude.aes-persistent-active:not(.aes-minimal) .aes-claude-canvas,.aes-skin-claude.aes-fast-active:not(.aes-minimal) .aes-claude-canvas{display:block}
.aes-ticks{position:absolute;left:15px;right:15px;top:50%;transform:translateY(-50%);display:flex;justify-content:space-between;pointer-events:none;transition:opacity .22s ease}
.aes-persistent-active .aes-ticks{opacity:0}
.aes-tick{width:3.5px;height:3.5px;border-radius:50%;background:var(--aes-tick);transition:opacity .2s ease,transform .2s ease}
.aes-tick.is-covered{opacity:0;transform:scale(.4)}
.aes-knob{position:absolute;top:50%;left:0;width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 38% 32%,#ffffff 0%,#f8faff 76%,#e6ecfa 100%);box-shadow:0 1px 4px rgba(0,0,0,.3),0 0 12px rgba(255,255,255,.58),0 0 18px var(--aes-glow);transform:translate3d(-50%,-50%,0);pointer-events:none;will-change:transform,opacity;transition:box-shadow .22s ease,opacity .22s ease}
.aes-persistent-active .aes-knob{opacity:0}
.aes-dragging .aes-knob{box-shadow:0 2px 8px rgba(0,0,0,.38),0 0 16px rgba(255,255,255,.85),0 0 26px var(--aes-glow)}
.aes-skin-claude .aes-knob{width:22px;height:28px;border-radius:9px;background:linear-gradient(180deg,#ffffff 0%,#f3f4f8 100%);border:1px solid rgba(255,255,255,.92);box-shadow:0 2px 8px rgba(0,0,0,.32),0 0 14px var(--aes-glow)}
.aes-skin-claude:not(.aes-dark) .aes-knob{background:linear-gradient(180deg,#ffffff 0%,#f5f3ff 100%);border-color:rgba(124,99,230,.28);box-shadow:0 2px 8px rgba(76,61,143,.22),0 0 12px var(--aes-glow)}
.aes-skin-claude .aes-knob::after{content:"";position:absolute;left:50%;top:7px;bottom:7px;width:2.5px;border-radius:999px;transform:translateX(-50%);background:rgba(113,120,142,.45)}
.aes-labels{display:flex;justify-content:space-between;gap:4px;font-size:11px;line-height:1.1;color:var(--aes-sub);padding:0 2px}
.aes-labels.is-hidden{display:none}
.aes-label-btn{background:none;border:none;padding:2px 4px;border-radius:5px;font:inherit;color:inherit;cursor:pointer;transition:color .18s,background .18s;white-space:nowrap}
.aes-label-btn:hover:not(:disabled){color:var(--aes-readout);background:rgba(128,136,155,.12)}
.aes-label-btn.is-active{color:var(--aes-readout);font-weight:650}
.aes-label-btn:disabled{cursor:not-allowed;opacity:.6}
.aes-burst{position:absolute;inset:-4px;border-radius:14px;pointer-events:none;opacity:0;background:radial-gradient(circle at 84% 58%,var(--aes-glow),transparent 66%)}
.aes-burst.is-fire{animation:aesBurst .42s ease-out forwards}
@keyframes aesBurst{0%{opacity:.9;transform:scale(.98)}100%{opacity:0;transform:scale(1.03)}}
.aes-skin-codex.aes-tier-low{--aes-g0:#2d4c7a;--aes-g1:#4a86e8;--aes-g2:#78b7ff;--aes-readout:#60a5fa;--aes-glow:rgba(74,134,232,.34);--aes-flow-mul:1.55}
.aes-skin-codex.aes-tier-medium{--aes-g0:#3f58a8;--aes-g1:#6572f5;--aes-g2:#9880ff;--aes-readout:#7c9bff;--aes-glow:rgba(101,114,245,.44);--aes-flow-mul:1.15}
.aes-skin-codex.aes-tier-high{--aes-g0:#44347e;--aes-g1:#7c4dff;--aes-g2:#b678ff;--aes-readout:#9f7aea;--aes-glow:rgba(147,83,255,.56);--aes-flow-mul:.85}
.aes-skin-codex.aes-tier-extra{--aes-g0:#402a74;--aes-g1:#7e3af2;--aes-g2:#c074ff;--aes-readout:#b78bfa;--aes-glow:rgba(168,85,247,.68);--aes-flow-mul:.66}
.aes-skin-codex.aes-tier-high.aes-dark{--aes-card-border:rgba(139,92,246,.32);box-shadow:0 0 24px -10px rgba(139,92,246,.42)}
.aes-skin-codex.aes-tier-extra.aes-dark{--aes-card-border:rgba(168,85,247,.46);box-shadow:0 0 28px -8px rgba(168,85,247,.52)}
.aes-skin-codex.aes-tier-extra:not(.aes-dark){--aes-card-border:rgba(139,92,246,.36);box-shadow:0 4px 20px -10px rgba(139,92,246,.35)}
.aes-skin-claude.aes-tier-low{--aes-g0:#383660;--aes-g1:#585194;--aes-g2:#7e77bd;--aes-readout:#9ca3af;--aes-glow:rgba(139,130,214,.28)}
.aes-skin-claude.aes-tier-medium{--aes-g0:#433884;--aes-g1:#6d5cde;--aes-g2:#a695ff;--aes-readout:#b7a6ff;--aes-glow:rgba(139,118,246,.46)}
.aes-skin-claude.aes-tier-high{--aes-g0:#493892;--aes-g1:#7a60ee;--aes-g2:#bea7ff;--aes-readout:#c4b5fd;--aes-glow:rgba(167,139,250,.62)}
.aes-skin-claude.aes-tier-extra{--aes-g0:#4c2f9e;--aes-g1:#8b5cf6;--aes-g2:#d8b4fe;--aes-readout:#d8b4fe;--aes-glow:rgba(192,132,252,.74)}
.aes-skin-claude.aes-tier-high.aes-dark{--aes-card-border:rgba(167,139,250,.32);box-shadow:0 0 24px -10px rgba(139,92,246,.42)}
.aes-skin-claude.aes-tier-extra.aes-dark{--aes-card-border:rgba(192,132,252,.44);box-shadow:0 0 28px -8px rgba(168,85,247,.52)}
.aes-skin-claude:not(.aes-dark).aes-tier-low{--aes-readout:#64748b}
.aes-skin-claude:not(.aes-dark).aes-tier-medium{--aes-readout:#6355d8}
.aes-skin-claude:not(.aes-dark).aes-tier-high{--aes-readout:#6d4aff}
.aes-skin-claude:not(.aes-dark).aes-tier-extra{--aes-readout:#7c3aed}
.aes-section.aes-persistent-active{--aes-g0:#1e1338;--aes-g1:#5a2d9c;--aes-g2:#be6eff;--aes-readout:#d8b4fe;--aes-glow:rgba(192,108,255,.72)}
.aes-section.aes-persistent-active.aes-dark{--aes-card-border:rgba(192,108,255,.48);box-shadow:0 0 30px -8px rgba(168,85,247,.58)}
.aes-section.aes-persistent-active:not(.aes-dark){--aes-readout:#7c3aed;--aes-card-border:rgba(139,92,246,.42);box-shadow:0 4px 22px -10px rgba(139,92,246,.4)}
.aes-section.aes-fast-active.aes-dark:not(.aes-persistent-active){--aes-card-border:rgba(56,189,248,.38);box-shadow:0 0 24px -10px rgba(56,189,248,.46)}
.aes-minimal .aes-shimmer,.aes-minimal .aes-dust,.aes-minimal .aes-nebula,.aes-minimal .aes-burst,.aes-minimal .aes-persistent-vortex,.aes-minimal .aes-persistent-btn,.aes-minimal .aes-inf-flow,.aes-minimal .aes-fast-btn{animation:none!important}
body:has(button.chat-picker[data-kind="route"][aria-expanded="true"] ~ button.chat-picker[data-kind="route-model"]) .menu:has(> .model-route:not(.model-route-models)){
  width:fit-content;min-width:0;max-width:min(440px,calc(100vw - 24px));height:auto;max-height:min(420px,calc(100vh - 24px));
  & .model-route{flex-direction:row;align-items:stretch}
  & .model-route-agents{box-sizing:border-box;flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:3px;width:156px;padding:6px;border-bottom:0;border-right:1px solid var(--border);overflow-y:auto;min-height:0}
  & .model-route:not(:has(.model-route-providers))>.model-route-agents{border-right:0}
  & .model-route-agent{display:flex;align-items:center;justify-content:flex-start;gap:8px;width:100%;height:32px;padding:0 10px 0 8px;text-align:left;transform:none}
  & .model-route-agent:has(.model-route-agent-dot){padding-right:20px}
  & .model-route-agent :is(svg,.agent-mark,.agent-avatar){flex-shrink:0}
  & .model-route-agent::after{content:attr(aria-label);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:500;color:var(--text,inherit)}
  & .model-route-agent[aria-checked="true"]::after{font-weight:600}
  & .model-route-agent-dot{top:50%;right:7px;transform:translateY(-50%)}
  & .model-route-agent-name{display:none}
  & .model-route-body{flex:1 1 auto;min-width:0}
  & .model-route-providers{flex:1 1 auto;min-width:210px;max-width:260px;border-right:0}
  & .model-route-rail{flex:1 1 auto}
  & .model-route-body>.model-route-models{display:none}
  & .model-route-body:not(:has(>.model-route-providers)){display:none}
}
.menu>.model-route.model-route-models>.chat-picker-scroll{min-height:0}
.menu>.model-route.model-route-models>.model-route-settings:has(.aes-inline){padding:6px}
[data-aes-pane="effort"]>:not(.model-route-settings,.chat-picker-efforts,.aes-section):not(:has(.aes-section)){display:none!important}
[data-aes-pane="effort"]>.model-route-settings,[data-aes-pane="effort"]>.chat-picker-efforts{padding:0;border:0}
[data-aes-pane="models"]>:is(.model-route-settings,.chat-picker-efforts,.aes-section){display:none!important}
[data-aes-pane="models"]>.chat-picker-scroll{overflow-y:auto;min-height:0;max-height:min(45vh,340px)}
[data-aes-pane="models"] .chat-picker-item{border-radius:10px}
[data-aes-pane="models"] .chat-picker-item[aria-checked=true]:not(:has(svg))::after{content:"✓";margin-left:auto}
.menu:has(> .model-route-models[data-aes-pane]):not(.model-route){width:min(268px,calc(100vw - 24px))!important;border-radius:16px}
[data-aes-pane]>.aes-menu-footer{margin:0;width:100%}
[data-aes-pane] .aes-header{position:relative;justify-content:center}
[data-aes-pane] .aes-header-left{position:absolute;left:0;top:0}
[data-aes-pane] .aes-title{display:none}
.aes-model-toggle{display:flex;flex-direction:column;align-items:center;max-width:calc(100% - 60px);cursor:pointer;background:none;border:none;color:var(--aes-sub);font:inherit;line-height:17px;padding:3px 8px;border-radius:7px}
.aes-model-toggle:hover,.aes-section .aes-model-toggle:focus-visible{background:rgba(128,136,155,.14)}
.aes-model-toggle .aes-readout{font-size:14px}
.aes-model-name{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aes-model-name::after{content:" ▾";opacity:.75}
@media(prefers-reduced-motion:no-preference){
 [data-aes-pane="models"]>.chat-picker-scroll,[data-aes-pane="effort"] .aes-section{animation:aesPaneIn .17s ease-out;transform-origin:center bottom}
 @keyframes aesPaneIn{from{opacity:.2;transform:translateY(5px) scale(.97)}to{opacity:1;transform:none}}
}
.aes-hidden-native{display:none!important}
html[data-aes-hide-effort-trigger="1"] button.chat-picker:not([data-kind])[aria-label^="推理强度"],html[data-aes-hide-effort-trigger="1"] button.chat-picker:not([data-kind])[aria-label^="Reasoning effort" i],html[data-aes-hide-effort-trigger="1"] button.chat-speed-toggle:not(#mockSpeedToggle),html[data-aes-hide-effort-trigger="1"] button.chat-picker:not([data-kind])[aria-label^="速度"],html[data-aes-hide-effort-trigger="1"] button.chat-picker:not([data-kind])[aria-label^="Speed" i]{display:none!important}
button.chat-picker[data-kind="route-model"]:has(.aes-trigger-effort){max-width:290px}
.aes-trigger-effort{flex-shrink:0;margin-left:4px;font-size:inherit;line-height:inherit;font-weight:500;letter-spacing:.01em;white-space:nowrap;transition:color .2s ease,opacity .2s ease}
.aes-trigger-effort[data-tier="default"]{color:var(--text-muted,currentColor);opacity:.68;font-weight:400}
.aes-trigger-effort[data-tier="low"]{color:var(--text-muted,currentColor);opacity:.78;font-weight:450}
.aes-trigger-effort[data-tier="medium"]{color:#5b7cfa;font-weight:550}
.aes-trigger-effort[data-tier="high"]{color:#7c5cff;font-weight:600}
.aes-trigger-effort[data-tier="extra"]{color:#7c3aed;font-weight:650}
.aes-trigger-effort[data-tier="persistent"]{color:#7c3aed;font-weight:650}
.aes-trigger-effort.aes-dark[data-tier="default"]{color:rgba(203,213,225,.58);opacity:1}
.aes-trigger-effort.aes-dark[data-tier="low"]{color:rgba(203,213,225,.72);opacity:1}
.aes-trigger-effort.aes-dark[data-tier="medium"]{color:#7c9bff}
.aes-trigger-effort.aes-dark[data-tier="high"]{color:#a78bfa}
.aes-trigger-effort.aes-dark[data-tier="extra"]{color:#a882ff}
.aes-trigger-effort.aes-dark[data-tier="persistent"]{color:#d8b4fe;text-shadow:0 0 10px rgba(192,108,255,.45)}
.aes-settings-pop{position:fixed;margin:0;padding:12px;width:252px;border-radius:12px;border:1px solid rgba(128,136,155,.28);background:#1b1d24;color:#eef2f7;box-shadow:0 16px 40px rgba(0,0,0,.45);font-size:12px;line-height:1.4;z-index:2147483647;display:flex;flex-direction:column;gap:10px;box-sizing:border-box}
.aes-settings-pop.aes-light{background:#ffffff;color:#181c24;border-color:rgba(15,23,42,.14);box-shadow:0 12px 32px rgba(15,23,42,.18)}
.aes-settings-pop::backdrop{background:transparent}
.aes-set-head{display:flex;align-items:center;justify-content:space-between;font-weight:650;font-size:12.5px}
.aes-set-ver{font-size:10.5px;opacity:.55;font-weight:500}
.aes-set-row{display:flex;flex-direction:column;gap:5px}
.aes-set-row-inline{display:flex;align-items:center;justify-content:space-between;gap:8px}
.aes-set-label{font-size:11.5px;opacity:.78}
.aes-set-seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;padding:3px;border-radius:8px;background:rgba(128,136,155,.14)}
.aes-set-seg button{border:none;background:transparent;color:inherit;padding:4px 6px;border-radius:6px;font:inherit;font-size:11.5px;cursor:pointer;transition:background .15s,color .15s}
.aes-set-seg button.is-on{background:#7c3aed;color:#fff;font-weight:600}
.aes-set-actions{display:flex;gap:6px;padding-top:4px;border-top:1px solid rgba(128,136,155,.18)}
.aes-set-btn{flex:1;border:1px solid rgba(128,136,155,.26);background:transparent;color:inherit;padding:5px 8px;border-radius:7px;font:inherit;font-size:11.5px;cursor:pointer}
.aes-set-btn:hover{background:rgba(128,136,155,.14)}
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
    root.__antumiEffortSlider = root.__antumiEffortSlider || {};
    root.__antumiEffortSlider.styles = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
