(function (root) {
  "use strict";

  const VERSION = "1.1.0";
  const STORAGE_KEY = "antumi.effortSlider.settings.v1";
  const STYLE_ID = "antumi-effort-slider-styles";
  const DEFAULT_SETTINGS = Object.freeze({
    skinMode: "auto",
    motion: "full",
    showTicks: true,
    showLabels: false,
    mountInModelMenu: true
  });

  function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }

  function pctFromIndex(index, count) {
    if (count <= 1) return 1;
    return clamp(index, 0, count - 1) / (count - 1);
  }

  function indexFromPct(pct, count) {
    if (count <= 1) return 0;
    return clamp(Math.round(clamp(pct, 0, 1) * (count - 1)), 0, count - 1);
  }

  function detentTargetIndex(pct, currentIndex, count) {
    if (count <= 1) return 0;
    const clamped = clamp(pct, 0, 1);
    const pos = clamped * (count - 1);
    const cur = clamp(currentIndex, 0, count - 1);
    const hyst = 1 / 3;
    let target = cur;
    while (target < count - 1 && pos >= target + 0.5 + hyst / 2) target++;
    while (target > 0 && pos <= target - 0.5 - hyst / 2) target--;
    return target;
  }

  function motionStep(state, targetPct, dtMs, motionMode) {
    const target = clamp(targetPct, 0, 1);
    if (motionMode === "minimal") return { pos: target, vel: 0, settled: true };
    const dt = clamp((dtMs || 16) / 1000, 0.001, 0.05);
    const omega = motionMode === "fast" ? 36 : 24;
    const x = state.pos - target;
    const v = state.vel;
    const exp = Math.exp(-omega * dt);
    const nextPos = target + (x + (v + omega * x) * dt) * exp;
    const nextVel = (v - omega * (v + omega * x) * dt) * exp;
    const settled = Math.abs(nextPos - target) < 0.0008 && Math.abs(nextVel) < 0.002;
    return settled ? { pos: target, vel: 0, settled: true } : { pos: clamp(nextPos, 0, 1), vel: nextVel, settled: false };
  }

  function detectSkinFamily(modelName, skinMode) {
    if (skinMode === "claude" || skinMode === "codex") return skinMode;
    const s = String(modelName || "").toLowerCase();
    return /\b(claude|opus|sonnet|haiku)\b|claude/i.test(s) ? "claude" : "codex";
  }

  function classifyEffortTier(option, index, count) {
    const raw = `${option?.value || ""} ${option?.label || ""}`.toLowerCase();
    if (/(xhigh|extra|max|ultra|极高|最高|极限|超高)/i.test(raw)) return "extra";
    if (/(\bhigh\b|高)/i.test(raw)) return "high";
    if (/(\bmedium\b|\bmed\b|\bnormal\b|\bbalanced\b|中|均衡|标准)/i.test(raw)) return "medium";
    if (/(\blow\b|\bmin\b|\bminimal\b|\bnone\b|\boff\b|低|极低|关闭|无)/i.test(raw)) return "low";
    if (count <= 1) return "medium";
    const ratio = index / (count - 1);
    if (ratio >= 0.99 && count >= 4) return "extra";
    if (ratio >= 0.66) return "high";
    if (ratio >= 0.33) return "medium";
    return "low";
  }

  function generateStardustSeeds(n = 28) {
    const phi = 0.6180339887498949;
    const out = [];
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) * phi) % 1;
      const y = ((i * 7 + 2) % 13) / 12;
      const bright = i % 5 === 0;
      const size = bright ? 2.4 + (i % 3) * 0.45 : 1.1 + ((i * 5) % 4) * 0.38;
      const delay = -((i * 0.43) % 4.6);
      const dur = 2.4 + ((i * 3) % 6) * 0.45;
      const dy = (((i * 11) % 7) - 3) * 1.6;
      const opacity = bright ? 0.96 : 0.48 + ((i * 3) % 5) * 0.1;
      const mode = i % 3 === 0 ? "twinkle" : "flow";
      out.push({ x, y, size, delay, dur, dy, opacity, bright, mode });
    }
    return out;
  }

  function isEffortOptionList(options) {
    if (!Array.isArray(options) || options.length === 0 || options.length > 8) return false;
    let hits = 0;
    for (const o of options) {
      const s = `${o?.value || ""} ${o?.label || ""}`.toLowerCase().trim();
      if (/^(none|off|minimal|min|low|medium|med|normal|high|xhigh|extra[_\s-]?high|max|auto|default|无|关闭|极低|低|中|高|极高|最高|自动|默认)$/.test(s) ||
          /(minimal|low|medium|high|xhigh|extra|max|推理|思考|极低|极高|最高)/i.test(s)) {
        hits++;
      }
    }
    return hits >= Math.min(2, options.length);
  }

  function parseSettings(raw) {
    try {
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (!parsed || typeof parsed !== "object") return { ...DEFAULT_SETTINGS };
      return {
        skinMode: ["auto", "codex", "claude"].includes(parsed.skinMode) ? parsed.skinMode : DEFAULT_SETTINGS.skinMode,
        motion: ["full", "fast", "minimal"].includes(parsed.motion) ? parsed.motion : DEFAULT_SETTINGS.motion,
        showTicks: typeof parsed.showTicks === "boolean" ? parsed.showTicks : DEFAULT_SETTINGS.showTicks,
        showLabels: typeof parsed.showLabels === "boolean" ? parsed.showLabels : DEFAULT_SETTINGS.showLabels,
        mountInModelMenu: typeof parsed.mountInModelMenu === "boolean" ? parsed.mountInModelMenu : DEFAULT_SETTINGS.mountInModelMenu
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  const core = {
    VERSION, STORAGE_KEY, DEFAULT_SETTINGS,
    clamp, pctFromIndex, indexFromPct, detentTargetIndex,
    motionStep, detectSkinFamily, classifyEffortTier,
    generateStardustSeeds, isEffortOptionList, parseSettings
  };

  if (typeof module !== "undefined" && module.exports) module.exports = core;
  if (root) root.__antumiEffortSliderCore = core;
  if (typeof window === "undefined" || typeof document === "undefined") return;

  if (typeof window.__antumiEffortSliderDestroy === "function") {
    try { window.__antumiEffortSliderDestroy(); } catch {}
  }

  const STARDUST = generateStardustSeeds(28);
  const diagLog = [];
  function trace(type, data) {
    diagLog.push({ ts: Date.now(), type, ...(data || {}) });
    if (diagLog.length > 200) diagLog.shift();
  }

  let settings = loadSettings();
  function loadSettings() {
    try { return parseSettings(localStorage.getItem(STORAGE_KEY)); }
    catch { return { ...DEFAULT_SETTINGS }; }
  }
  function saveSettings(patch) {
    settings = parseSettings({ ...settings, ...patch });
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch {}
    trace("settings", settings);
    refreshAllWidgets();
  }

  function isDarkTheme() {
    const html = document.documentElement;
    const explicit = html.dataset.theme || html.getAttribute("data-color-scheme") || "";
    if (/dark/i.test(explicit)) return true;
    if (/light/i.test(explicit)) return false;
    const bg = getComputedStyle(document.body || html).backgroundColor;
    const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (m) {
      const lum = (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255;
      return lum < 0.5;
    }
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function getReactFiber(el) {
    if (!el) return null;
    for (const k of Object.keys(el)) {
      if (k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$")) return el[k];
    }
    return null;
  }

  function getReactProps(el) {
    if (!el) return null;
    for (const k of Object.keys(el)) {
      if (k.startsWith("__reactProps$")) return el[k];
    }
    return null;
  }

  function findChatPickerFiberProps(el, maxDepth = 18) {
    let fiber = getReactFiber(el);
    for (let i = 0; i < maxDepth && fiber; i++, fiber = fiber.return) {
      const p = fiber.memoizedProps;
      if (p && Array.isArray(p.options) && typeof p.onChange === "function" && isEffortOptionList(p.options)) {
        return p;
      }
    }
    return null;
  }

  function findEffortButtonNear(node) {
    const scope = node?.closest?.(".chat-composer, .chat-dock, .chat-options-bar, form, main") || document;
    const buttons = [...scope.querySelectorAll("button.chat-picker")];
    for (const btn of buttons) {
      const p = findChatPickerFiberProps(btn);
      if (p) return { button: btn, props: p };
      const aria = `${btn.getAttribute("aria-label") || ""} ${btn.title || ""}`.toLowerCase();
      if (/(推理|思考|effort|reasoning)/i.test(aria)) {
        return { button: btn, props: findChatPickerFiberProps(btn) };
      }
    }
    return null;
  }

  function detectCurrentModelLabel(container) {
    if (container) {
      const activeItem = container.querySelector('.model-route-models [role="menuitemradio"][aria-checked="true"] .chat-picker-item-label, .chat-picker-scroll [role="menuitemradio"][aria-checked="true"] .chat-picker-item-label');
      if (activeItem?.textContent?.trim()) return activeItem.textContent.trim();
      const agentName = container.querySelector(".model-route-agent-name");
      if (agentName?.textContent?.trim()) return agentName.textContent.trim();
    }
    const modelBtn = document.querySelector('button.chat-picker[data-kind="route-model"] .chat-picker-value');
    if (modelBtn?.textContent?.trim()) return modelBtn.textContent.trim();
    const routeBtn = document.querySelector('button.chat-picker[data-kind="route"] .chat-picker-value');
    if (routeBtn?.textContent?.trim()) return routeBtn.textContent.trim();
    return "";
  }

  const CSS_TEXT = `
.aes-section{--aes-g0:#38568e;--aes-g1:#5b8bf5;--aes-g2:#89b8ff;--aes-readout:#60a5fa;--aes-glow:rgba(96,165,250,.36);--aes-card-border:rgba(15,23,42,.11);--aes-card-bg:rgba(15,23,42,.035);--aes-track-bg:rgba(15,23,42,.08);--aes-track-border:rgba(15,23,42,.1);--aes-sub:rgba(71,85,105,.86);--aes-tick:rgba(15,23,42,.26);--aes-flow-mul:1;--aes-energy:.5;position:relative;display:flex;flex-direction:column;gap:8px;padding:9px 11px 10px;border-radius:12px;background:var(--aes-card-bg);border:1px solid var(--aes-card-border);box-shadow:0 0 0 0 transparent;transition:border-color .3s ease,box-shadow .35s ease,background .3s ease;user-select:none!important;-webkit-user-select:none!important;outline:none!important;box-sizing:border-box;min-width:228px;font-family:inherit;overflow:visible}
.aes-section.aes-dark{--aes-card-border:rgba(255,255,255,.09);--aes-card-bg:rgba(255,255,255,.028);--aes-track-bg:rgba(255,255,255,.065);--aes-track-border:rgba(255,255,255,.08);--aes-sub:rgba(226,232,240,.74);--aes-tick:rgba(255,255,255,.28)}
.aes-section.aes-inline{padding:8px 10px 9px;border-radius:11px;width:100%}
.aes-section.aes-menu-footer{margin-top:6px;border-radius:11px}
.aes-section *,.aes-section:focus,.aes-section:focus-visible,.aes-section:focus-within,.aes-section *:focus,.aes-section *:focus-visible{outline:none!important;user-select:none!important;-webkit-user-select:none!important}
.aes-header{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;line-height:1.25;padding:0 2px}
.aes-title{display:inline-flex;align-items:center;gap:5px;color:var(--aes-sub);font-weight:500;letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aes-readout{position:relative;flex-shrink:0;text-align:right;white-space:nowrap;font-weight:650;font-size:12.5px;color:var(--aes-readout);letter-spacing:.01em;transition:color .25s ease,text-shadow .25s ease;perspective:260px}
.aes-tier-high .aes-readout,.aes-tier-extra .aes-readout{text-shadow:0 0 12px var(--aes-glow)}
.aes-readout-inner{display:inline-block;transform-origin:50% 50%}
.aes-readout-flip{animation:aesFlip .26s cubic-bezier(.22,1,.36,1)}
@keyframes aesFlip{0%{opacity:.15;transform:rotateX(-72deg) translateY(3px)}100%{opacity:1;transform:rotateX(0) translateY(0)}}
.aes-track-wrap{position:relative;height:30px;display:flex;align-items:center;cursor:pointer;touch-action:none}
.aes-locked .aes-track-wrap{cursor:not-allowed;opacity:.5}
.aes-aura{position:absolute;left:0;top:50%;height:34px;border-radius:999px;transform:translateY(-50%);pointer-events:none;background:radial-gradient(ellipse at 72% 50%,var(--aes-glow),transparent 72%);filter:blur(10px);opacity:calc(.22 + var(--aes-energy) * .72);transition:opacity .3s ease,background .35s ease}
.aes-track{position:relative;width:100%;height:30px;border-radius:999px;background:var(--aes-track-bg);border:1px solid var(--aes-track-border);overflow:hidden;box-shadow:inset 0 1.5px 4px rgba(0,0,0,.22);box-sizing:border-box}
.aes-fill{position:absolute;left:0;top:0;bottom:0;border-radius:999px;background:linear-gradient(90deg,var(--aes-g0) 0%,var(--aes-g1) 58%,var(--aes-g2) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 0 16px var(--aes-glow);overflow:hidden;transition:box-shadow .3s ease}
.aes-nebula{position:absolute;inset:-40% -20%;pointer-events:none;background:radial-gradient(circle at 30% 45%,rgba(255,255,255,.28),transparent 46%),radial-gradient(circle at 75% 55%,rgba(232,180,255,.32),transparent 52%);mix-blend-mode:screen;opacity:calc(.35 + var(--aes-energy) * .55);animation:aesNebulaDrift 5.2s ease-in-out infinite alternate}
@keyframes aesNebulaDrift{0%{transform:translate3d(-12%, -4%, 0) scale(1)}50%{transform:translate3d(8%, 5%, 0) scale(1.08)}100%{transform:translate3d(18%, -3%, 0) scale(1.02)}}
.aes-shimmer{position:absolute;inset:0;pointer-events:none;background:linear-gradient(108deg,transparent 18%,rgba(255,255,255,.16) 44%,rgba(255,255,255,.36) 50%,rgba(255,255,255,.14) 56%,transparent 82%);transform:translate3d(-125%,0,0);opacity:calc(.25 + var(--aes-energy) * .65);animation:aesSweep 3.2s ease-in-out infinite}
@keyframes aesSweep{0%{transform:translate3d(-125%,0,0)}60%,100%{transform:translate3d(135%,0,0)}}
.aes-dust-layer{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.aes-dust{position:absolute;border-radius:50%;background:#ffffff;will-change:transform,opacity}
.aes-dust.is-bright{box-shadow:0 0 6px 1px rgba(255,255,255,.95),0 0 12px 2px var(--aes-glow)}
.aes-dust:not(.is-bright){box-shadow:0 0 4px rgba(255,255,255,.78)}
.aes-dust.is-flow{animation:aesStarFlow var(--d,3s) linear infinite var(--dl,0s)}
.aes-dust.is-twinkle{animation:aesStarTwinkle var(--d,2.4s) ease-in-out infinite var(--dl,0s)}
@keyframes aesStarFlow{0%{transform:translate3d(-12px,0,0) scale(.55);opacity:0}12%{opacity:var(--o,.88)}86%{opacity:var(--o,.88)}100%{transform:translate3d(var(--aes-track-w,260px),var(--dy,0px),0) scale(.92);opacity:0}}
@keyframes aesStarTwinkle{0%,100%{opacity:calc(var(--o,.8) * .18);transform:translate3d(0,0,0) scale(.65)}50%{opacity:var(--o,.95);transform:translate3d(8px,var(--dy,0px),0) scale(1.22)}}
.aes-claude-canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:none;image-rendering:pixelated}
.aes-skin-claude .aes-track{height:30px;border-radius:11px}
.aes-skin-claude .aes-fill{border-radius:10px}
.aes-skin-claude .aes-dust-layer,.aes-skin-claude .aes-nebula{display:none}
.aes-skin-claude.aes-tier-high .aes-claude-canvas,.aes-skin-claude.aes-tier-extra .aes-claude-canvas{display:block}
.aes-ticks{position:absolute;left:15px;right:15px;top:50%;transform:translateY(-50%);display:flex;justify-content:space-between;pointer-events:none}
.aes-tick{width:3.5px;height:3.5px;border-radius:50%;background:var(--aes-tick);transition:opacity .2s ease,transform .2s ease}
.aes-tick.is-covered{opacity:0;transform:scale(.4)}
.aes-knob{position:absolute;top:50%;left:0;width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 38% 32%,#ffffff 0%,#f8faff 76%,#e6ecfa 100%);box-shadow:0 1px 4px rgba(0,0,0,.3),0 0 12px rgba(255,255,255,.58),0 0 18px var(--aes-glow);transform:translate3d(-50%,-50%,0);pointer-events:none;will-change:transform;transition:box-shadow .22s ease}
.aes-dragging .aes-knob{box-shadow:0 2px 8px rgba(0,0,0,.38),0 0 16px rgba(255,255,255,.85),0 0 26px var(--aes-glow)}
.aes-skin-claude .aes-knob{width:22px;height:26px;border-radius:7px;background:linear-gradient(180deg,#fff9f4 0%,#efe3d7 100%);border:1.5px solid rgba(193,95,60,.45);box-shadow:0 2px 8px rgba(0,0,0,.28),0 0 12px var(--aes-glow)}
.aes-skin-claude.aes-dark .aes-knob{background:linear-gradient(180deg,#443b36 0%,#292320 100%);border-color:rgba(232,143,104,.6)}
.aes-skin-claude .aes-knob::after{content:"";position:absolute;left:50%;top:5px;bottom:5px;width:2px;border-radius:2px;transform:translateX(-50%);background:rgba(193,95,60,.7);box-shadow:-4px 0 0 rgba(193,95,60,.28),4px 0 0 rgba(193,95,60,.28)}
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
.aes-skin-claude.aes-tier-low{--aes-g0:#8c634d;--aes-g1:#c98d6b;--aes-g2:#e4b192;--aes-readout:#d99b78;--aes-glow:rgba(201,141,107,.32)}
.aes-skin-claude.aes-tier-medium{--aes-g0:#8f4e35;--aes-g1:#d97757;--aes-g2:#ee9d78;--aes-readout:#e08663;--aes-glow:rgba(217,119,87,.42)}
.aes-skin-claude.aes-tier-high{--aes-g0:#7d3921;--aes-g1:#c95e3a;--aes-g2:#f59e0b;--aes-readout:#f08a5d;--aes-glow:rgba(234,119,65,.55)}
.aes-skin-claude.aes-tier-extra{--aes-g0:#7c2d12;--aes-g1:#ea580c;--aes-g2:#fb7185;--aes-readout:#fb7185;--aes-glow:rgba(244,63,94,.6)}
.aes-minimal .aes-shimmer,.aes-minimal .aes-dust,.aes-minimal .aes-nebula,.aes-minimal .aes-burst{animation:none!important}
.aes-hidden-native{display:none!important}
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
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement("style");
      el.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(el);
    }
    if (el.textContent !== CSS_TEXT) el.textContent = CSS_TEXT;
  }

  let settingsPopover = null;
  function closeSettingsPopover() {
    if (!settingsPopover) return;
    try { if (typeof settingsPopover.hidePopover === "function" && settingsPopover.matches(":popover-open")) settingsPopover.hidePopover(); } catch {}
    settingsPopover.remove();
    settingsPopover = null;
  }

  function openSettingsPopover(clientX, clientY) {
    closeSettingsPopover();
    const dark = isDarkTheme();
    const pop = document.createElement("div");
    pop.className = `aes-settings-pop${dark ? "" : " aes-light"}`;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Antumi Effort Slider 设置");
    const makeSeg = (label, key, items) => {
      const wrap = document.createElement("div");
      wrap.className = "aes-set-row";
      const lb = document.createElement("div");
      lb.className = "aes-set-label";
      lb.textContent = label;
      const seg = document.createElement("div");
      seg.className = "aes-set-seg";
      for (const [val, text] of items) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = text;
        if (settings[key] === val) b.classList.add("is-on");
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          saveSettings({ [key]: val });
          for (const sib of seg.children) sib.classList.remove("is-on");
          b.classList.add("is-on");
        });
        seg.appendChild(b);
      }
      wrap.append(lb, seg);
      return wrap;
    };
    const makeCheck = (label, key) => {
      const row = document.createElement("label");
      row.className = "aes-set-row-inline";
      const sp = document.createElement("span");
      sp.className = "aes-set-label";
      sp.textContent = label;
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = !!settings[key];
      cb.addEventListener("change", () => saveSettings({ [key]: cb.checked }));
      row.append(sp, cb);
      return row;
    };
    const head = document.createElement("div");
    head.className = "aes-set-head";
    head.innerHTML = `<span>推理滑条设置</span><span class="aes-set-ver">v${VERSION}</span>`;
    const actions = document.createElement("div");
    actions.className = "aes-set-actions";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "aes-set-btn";
    copyBtn.textContent = "复制诊断";
    copyBtn.addEventListener("click", () => {
      const payload = JSON.stringify({ version: VERSION, settings, widgets: activeWidgets.size, recent: diagLog.slice(-60) }, null, 2);
      navigator.clipboard?.writeText(payload).then(() => { copyBtn.textContent = "已复制"; setTimeout(() => { copyBtn.textContent = "复制诊断"; }, 1200); }).catch(() => {});
    });
    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "aes-set-btn";
    resetBtn.textContent = "恢复默认";
    resetBtn.addEventListener("click", () => {
      saveSettings({ ...DEFAULT_SETTINGS });
      closeSettingsPopover();
    });
    actions.append(copyBtn, resetBtn);
    pop.append(
      head,
      makeSeg("皮肤风格", "skinMode", [["auto", "自动"], ["codex", "Codex"], ["claude", "Claude"]]),
      makeSeg("动画强度", "motion", [["full", "完整"], ["fast", "快速"], ["minimal", "简洁"]]),
      makeCheck("显示轨道刻度点", "showTicks"),
      makeCheck("底部显示档位文字", "showLabels"),
      makeCheck("模型菜单底部挂载滑条", "mountInModelMenu"),
      actions
    );
    pop.addEventListener("pointerdown", (e) => e.stopPropagation());
    pop.addEventListener("click", (e) => e.stopPropagation());
    document.body.appendChild(pop);
    try {
      if (typeof pop.showPopover === "function") {
        pop.popover = "manual";
        pop.showPopover();
      }
    } catch {}
    const rect = pop.getBoundingClientRect();
    const x = clamp(clientX, 8, Math.max(8, window.innerWidth - rect.width - 8));
    const y = clamp(clientY, 8, Math.max(8, window.innerHeight - rect.height - 8));
    pop.style.left = `${x}px`;
    pop.style.top = `${y}px`;
    settingsPopover = pop;
  }

  function createClaudeMatrixEngine(canvas) {
    let rafId = 0;
    let running = false;
    let startTs = 0;
    const cols = 60, rows = 6;
    canvas.width = cols;
    canvas.height = rows;
    const ctx = canvas.getContext("2d");

    function frame(ts) {
      if (!running || !ctx || !canvas.isConnected) { rafId = 0; return; }
      const elapsed = ts - startTs;
      const intro = clamp(elapsed / 1600, 0, 1);
      const t = elapsed / 1000;
      ctx.clearRect(0, 0, cols, rows);
      for (let x = 0; x < cols; x++) {
        const nx = x / cols;
        if (nx > intro + 0.08) continue;
        for (let y = 0; y < rows; y++) {
          const wave = Math.sin(nx * 14 - t * 4.2 + y * 0.7) * 0.5 + 0.5;
          const bayer = (((x * 3 + y * 5) & 7) / 8);
          const front = 1 - clamp(Math.abs(nx - intro) * 6, 0, 1);
          const alpha = clamp((wave * 0.65 + front * 0.55 - bayer * 0.45), 0, 1);
          if (alpha > 0.16) {
            ctx.fillStyle = `rgba(255,244,230,${(alpha * 0.72).toFixed(2)})`;
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }
      rafId = requestAnimationFrame(frame);
    }

    return {
      start() {
        if (running) return;
        running = true;
        startTs = performance.now();
        rafId = requestAnimationFrame(frame);
      },
      stop() {
        running = false;
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        if (ctx) ctx.clearRect(0, 0, cols, rows);
      }
    };
  }

  const activeWidgets = new Set();

  function createSliderWidget(config) {
    let { options, currentIndex, disabled, modelName, variant, onSelect } = config;
    const rootEl = document.createElement("div");
    rootEl.className = `aes-section${variant === "inline" ? " aes-inline" : variant === "footer" ? " aes-menu-footer" : ""}`;
    rootEl.tabIndex = -1;
    rootEl.dataset.aesWidget = "1";

    const burstEl = document.createElement("div");
    burstEl.className = "aes-burst";

    const header = document.createElement("div");
    header.className = "aes-header";
    const title = document.createElement("span");
    title.className = "aes-title";
    title.textContent = "推理等级";

    const readout = document.createElement("span");
    readout.className = "aes-readout";
    const readoutInner = document.createElement("span");
    readoutInner.className = "aes-readout-inner";
    readout.appendChild(readoutInner);
    header.append(title, readout);

    const trackWrap = document.createElement("div");
    trackWrap.className = "aes-track-wrap";
    trackWrap.setAttribute("role", "slider");
    trackWrap.tabIndex = -1;

    const aura = document.createElement("div");
    aura.className = "aes-aura";

    const track = document.createElement("div");
    track.className = "aes-track";
    const fill = document.createElement("div");
    fill.className = "aes-fill";
    const nebula = document.createElement("div");
    nebula.className = "aes-nebula";
    const shimmer = document.createElement("div");
    shimmer.className = "aes-shimmer";
    const dustLayer = document.createElement("div");
    dustLayer.className = "aes-dust-layer";
    for (const s of STARDUST) {
      const dot = document.createElement("span");
      dot.className = `aes-dust ${s.mode === "flow" ? "is-flow" : "is-twinkle"}${s.bright ? " is-bright" : ""}`;
      dot.style.left = s.mode === "flow" ? "0px" : `${(6 + s.x * 86).toFixed(1)}%`;
      dot.style.top = `${(14 + s.y * 72).toFixed(1)}%`;
      dot.style.width = `${s.size.toFixed(1)}px`;
      dot.style.height = `${s.size.toFixed(1)}px`;
      dot.style.setProperty("--d", `${s.dur.toFixed(2)}s`);
      dot.style.setProperty("--dl", `${s.delay.toFixed(2)}s`);
      dot.style.setProperty("--dy", `${s.dy.toFixed(1)}px`);
      dot.style.setProperty("--o", s.opacity.toFixed(2));
      dustLayer.appendChild(dot);
    }
    const canvas = document.createElement("canvas");
    canvas.className = "aes-claude-canvas";
    const claudeEngine = createClaudeMatrixEngine(canvas);

    fill.append(nebula, shimmer, dustLayer, canvas);
    const ticks = document.createElement("div");
    ticks.className = "aes-ticks";
    track.append(fill, ticks);

    const knob = document.createElement("div");
    knob.className = "aes-knob";
    trackWrap.append(aura, track, knob);

    const labels = document.createElement("div");
    labels.className = "aes-labels";
    rootEl.append(burstEl, header, trackWrap, labels);

    const TRACK_PAD = 15;
    let phys = { pos: pctFromIndex(currentIndex, options.length), vel: 0, settled: true };
    let targetPct = phys.pos;
    let physRaf = 0;
    let lastTs = 0;
    let dragging = false;
    let activePointerId = null;
    let dragRect = null;
    let cachedWidth = 0;
    let lastTier = "";
    let pendingSync = null;
    let flipRaf = 0;
    let burstRaf = 0;

    function isLocked() { return !!disabled || options.length <= 1; }

    function stopPhysics() {
      if (physRaf) { cancelAnimationFrame(physRaf); physRaf = 0; }
      lastTs = 0;
    }

    function setAttrIfChanged(el, name, val) {
      if (el.getAttribute(name) !== val) el.setAttribute(name, val);
    }

    function renderGeometry(pct, vel) {
      const w = (dragging && dragRect?.width) || cachedWidth || trackWrap.clientWidth || 228;
      const usable = Math.max(1, w - TRACK_PAD * 2);
      const p = clamp(pct, 0, 1);
      const cx = TRACK_PAD + p * usable;
      const fillW = clamp(cx + TRACK_PAD, TRACK_PAD * 2, w);
      const trackWProp = `${Math.max(120, Math.round(w))}px`;
      if (rootEl.style.getPropertyValue("--aes-track-w") !== trackWProp) {
        rootEl.style.setProperty("--aes-track-w", trackWProp);
      }
      rootEl.style.setProperty("--aes-energy", p.toFixed(3));
      fill.style.width = `${fillW.toFixed(2)}px`;
      aura.style.width = `${fillW.toFixed(2)}px`;
      const stretch = dragging || settings.motion === "minimal" ? 0 : clamp(Math.abs(vel) * 0.024, 0, 0.08);
      knob.style.transform = stretch > 0.001
        ? `translate3d(${cx.toFixed(2)}px,-50%,0) translateX(-50%) scaleX(${(1 + stretch).toFixed(3)}) scaleY(${(1 - stretch * 0.45).toFixed(3)})`
        : `translate3d(${cx.toFixed(2)}px,-50%,0) translateX(-50%)`;
      const tickNodes = ticks.children;
      const count = tickNodes.length;
      for (let i = 0; i < count; i++) {
        const tp = count > 1 ? i / (count - 1) : 1;
        tickNodes[i].classList.toggle("is-covered", tp <= p + 0.04);
      }
    }

    function pumpPhysics(ts) {
      if (!rootEl.isConnected) { physRaf = 0; return; }
      const dt = lastTs ? ts - lastTs : 16;
      lastTs = ts;
      phys = motionStep(phys, targetPct, dt, settings.motion);
      renderGeometry(phys.pos, phys.vel);
      if (!phys.settled) {
        physRaf = requestAnimationFrame(pumpPhysics);
      } else {
        physRaf = 0;
        lastTs = 0;
      }
    }

    function animateTo(pct) {
      targetPct = clamp(pct, 0, 1);
      if (settings.motion === "minimal") {
        stopPhysics();
        phys = { pos: targetPct, vel: 0, settled: true };
        renderGeometry(phys.pos, 0);
        return;
      }
      if (!physRaf) {
        lastTs = 0;
        physRaf = requestAnimationFrame(pumpPhysics);
      }
    }

    function applyVisualState(animateReadout) {
      const idx = clamp(currentIndex, 0, Math.max(0, options.length - 1));
      const opt = options[idx] || { label: "—", value: "" };
      const skin = detectSkinFamily(modelName, settings.skinMode);
      const tier = classifyEffortTier(opt, idx, options.length);
      const dark = isDarkTheme();
      const locked = isLocked();

      rootEl.classList.toggle("aes-dark", dark);
      rootEl.classList.toggle("aes-locked", locked);
      rootEl.classList.toggle("aes-minimal", settings.motion === "minimal");
      rootEl.classList.toggle("aes-skin-codex", skin === "codex");
      rootEl.classList.toggle("aes-skin-claude", skin === "claude");
      if (lastTier !== tier) {
        if (lastTier) rootEl.classList.remove(`aes-tier-${lastTier}`);
        rootEl.classList.add(`aes-tier-${tier}`);
        lastTier = tier;
      }
      setAttrIfChanged(rootEl, "aria-disabled", locked ? "true" : "false");

      setAttrIfChanged(trackWrap, "aria-valuemin", "0");
      setAttrIfChanged(trackWrap, "aria-valuemax", String(Math.max(0, options.length - 1)));
      setAttrIfChanged(trackWrap, "aria-valuenow", String(idx));
      setAttrIfChanged(trackWrap, "aria-valuetext", opt.label || opt.value || "");

      const nextLabel = opt.label || opt.value || "—";
      if (readoutInner.textContent !== nextLabel) {
        readoutInner.textContent = nextLabel;
        if (animateReadout && settings.motion !== "minimal") {
          readoutInner.classList.remove("aes-readout-flip");
          if (flipRaf) cancelAnimationFrame(flipRaf);
          flipRaf = requestAnimationFrame(() => {
            flipRaf = 0;
            if (readoutInner.isConnected) readoutInner.classList.add("aes-readout-flip");
          });
        }
      }

      if (animateReadout && (tier === "high" || tier === "extra") && settings.motion !== "minimal") {
        burstEl.classList.remove("is-fire");
        if (burstRaf) cancelAnimationFrame(burstRaf);
        burstRaf = requestAnimationFrame(() => {
          burstRaf = 0;
          if (burstEl.isConnected) burstEl.classList.add("is-fire");
        });
      }

      if (skin === "claude" && (tier === "high" || tier === "extra") && settings.motion !== "minimal" && !locked) {
        claudeEngine.start();
      } else {
        claudeEngine.stop();
      }

      const nextTicksDisplay = settings.showTicks && options.length > 1 ? "flex" : "none";
      if (ticks.style.display !== nextTicksDisplay) ticks.style.display = nextTicksDisplay;
      labels.classList.toggle("is-hidden", !settings.showLabels || options.length <= 1);
      const labelNodes = labels.children;
      for (let i = 0; i < labelNodes.length; i++) {
        labelNodes[i].classList.toggle("is-active", i === idx);
        labelNodes[i].disabled = locked || !!options[i]?.disabled;
      }
    }

    function rebuildOptions() {
      ticks.innerHTML = "";
      labels.innerHTML = "";
      options.forEach((opt, i) => {
        const tk = document.createElement("span");
        tk.className = "aes-tick";
        ticks.appendChild(tk);

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "aes-label-btn";
        btn.tabIndex = -1;
        btn.textContent = opt.label || opt.value;
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (isLocked() || opt.disabled) return;
          commitIndex(i, true);
        });
        labels.appendChild(btn);
      });
    }

    function selectIndexDuringDrag(nextIdx, eventType) {
      const safe = clamp(nextIdx, 0, Math.max(0, options.length - 1));
      if (safe === currentIndex || options[safe]?.disabled) return;
      currentIndex = safe;
      pendingSync = { index: safe, expiresAt: performance.now() + 450 };
      applyVisualState(true);
      if (typeof onSelect === "function") {
        trace(eventType, { index: safe, value: options[safe]?.value, label: options[safe]?.label, modelName });
        onSelect(options[safe], safe);
      }
    }

    function commitIndex(nextIdx, animate) {
      const safe = clamp(nextIdx, 0, Math.max(0, options.length - 1));
      if (options[safe]?.disabled) return;
      const changed = safe !== currentIndex;
      currentIndex = safe;
      pendingSync = { index: safe, expiresAt: performance.now() + 450 };
      const snapPct = pctFromIndex(safe, options.length);
      if (animate) animateTo(snapPct);
      else {
        stopPhysics();
        phys = { pos: snapPct, vel: 0, settled: true };
        targetPct = snapPct;
        renderGeometry(snapPct, 0);
      }
      applyVisualState(changed);
      if (changed && typeof onSelect === "function") {
        trace("select", { index: safe, value: options[safe]?.value, label: options[safe]?.label, modelName });
        onSelect(options[safe], safe);
      }
    }

    function pctFromEvent(e) {
      const rect = dragRect || trackWrap.getBoundingClientRect();
      const usable = Math.max(1, rect.width - TRACK_PAD * 2);
      return clamp((e.clientX - rect.left - TRACK_PAD) / usable, 0, 1);
    }

    function moveDirectlyTo(pct) {
      stopPhysics();
      const p = clamp(pct, 0, 1);
      phys = { pos: p, vel: 0, settled: true };
      targetPct = p;
      renderGeometry(p, 0);
    }

    trackWrap.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || isLocked()) return;
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      activePointerId = e.pointerId;
      dragRect = trackWrap.getBoundingClientRect();
      cachedWidth = dragRect.width || cachedWidth;
      rootEl.classList.add("aes-dragging");
      try { trackWrap.setPointerCapture(e.pointerId); } catch {}
      const pct = pctFromEvent(e);
      moveDirectlyTo(pct);
      const next = indexFromPct(pct, options.length);
      if (next !== currentIndex) selectIndexDuringDrag(next, "select");
    });

    trackWrap.addEventListener("pointermove", (e) => {
      if (!dragging || e.pointerId !== activePointerId) return;
      e.preventDefault();
      e.stopPropagation();
      const pct = pctFromEvent(e);
      moveDirectlyTo(pct);
      const next = detentTargetIndex(pct, currentIndex, options.length);
      if (next !== currentIndex) selectIndexDuringDrag(next, "drag-switch");
    });

    function endDrag(e) {
      if (!dragging || (activePointerId !== null && e.pointerId !== activePointerId)) return;
      e.stopPropagation();
      dragging = false;
      dragRect = null;
      activePointerId = null;
      rootEl.classList.remove("aes-dragging");
      try { trackWrap.releasePointerCapture(e.pointerId); } catch {}
      pendingSync = { index: currentIndex, expiresAt: performance.now() + 450 };
      animateTo(pctFromIndex(currentIndex, options.length));
    }

    trackWrap.addEventListener("pointerup", endDrag);
    trackWrap.addEventListener("pointercancel", endDrag);

    rootEl.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openSettingsPopover(e.clientX, e.clientY);
    });

    rootEl.addEventListener("click", (e) => e.stopPropagation());
    rootEl.addEventListener("pointerdown", (e) => { if (e.button === 0) e.stopPropagation(); });

    const ro = new ResizeObserver((entries) => {
      const nw = entries[0]?.contentRect?.width || trackWrap.clientWidth || 0;
      if (nw > 0 && Math.abs(nw - cachedWidth) >= 0.5) {
        cachedWidth = nw;
        if (dragging) dragRect = trackWrap.getBoundingClientRect();
        if (!physRaf) renderGeometry(phys.pos, 0);
      }
    });
    ro.observe(trackWrap);

    rebuildOptions();
    applyVisualState(false);
    requestAnimationFrame(() => {
      cachedWidth = trackWrap.clientWidth || cachedWidth;
      renderGeometry(phys.pos, 0);
    });

    const handle = {
      el: rootEl,
      update(next) {
        const optsChanged = next.options.length !== options.length ||
          next.options.some((o, i) => o.value !== options[i]?.value || o.label !== options[i]?.label || !!o.disabled !== !!options[i]?.disabled);
        options = next.options;
        disabled = next.disabled;
        modelName = next.modelName;
        if (next.onSelect) onSelect = next.onSelect;
        if (optsChanged) {
          pendingSync = null;
          rebuildOptions();
        }
        const safeNext = clamp(next.currentIndex, 0, Math.max(0, options.length - 1));
        if (pendingSync) {
          if (safeNext === pendingSync.index || performance.now() > pendingSync.expiresAt) {
            pendingSync = null;
          }
        }
        if (!dragging && !pendingSync && safeNext !== currentIndex) {
          currentIndex = safeNext;
          animateTo(pctFromIndex(currentIndex, options.length));
        }
        applyVisualState(false);
        if (optsChanged) renderGeometry(phys.pos, phys.vel);
      },
      refresh() { applyVisualState(false); renderGeometry(phys.pos, 0); },
      destroy() {
        stopPhysics();
        if (flipRaf) cancelAnimationFrame(flipRaf);
        if (burstRaf) cancelAnimationFrame(burstRaf);
        claudeEngine.stop();
        ro.disconnect();
        if (rootEl.contains(document.activeElement)) {
          try { document.activeElement.blur(); } catch {}
        }
        activeWidgets.delete(handle);
        rootEl.remove();
      }
    };
    activeWidgets.add(handle);
    return handle;
  }

  function refreshAllWidgets() {
    for (const w of activeWidgets) {
      if (!w.el.isConnected) { w.destroy(); continue; }
      w.refresh();
    }
    scheduleScan();
  }

  const mountedMap = new WeakMap();

  function triggerNativeButton(btn) {
    if (!btn) return;
    const props = getReactProps(btn);
    if (props && typeof props.onClick === "function") {
      try { props.onClick({ preventDefault() {}, stopPropagation() {}, currentTarget: btn, target: btn }); return; } catch {}
    }
    btn.click();
  }

  function enhanceSegmentedSetting(settingEl) {
    const seg = settingEl.querySelector('.segmented[role="radiogroup"]');
    if (!seg) return;
    const buttons = [...seg.querySelectorAll('button[role="radio"]')];
    if (!buttons.length) return;
    const options = buttons.map((b, i) => ({
      value: b.dataset.value || b.textContent.trim() || String(i),
      label: b.textContent.trim() || String(i),
      disabled: b.disabled,
      _btn: b
    }));
    const currentIndex = Math.max(0, buttons.findIndex((b) => b.getAttribute("aria-checked") === "true"));
    const disabled = seg.getAttribute("aria-disabled") === "true" || buttons.every((b) => b.disabled);
    const modelName = detectCurrentModelLabel(settingEl.closest(".model-route, .menu"));
    seg.classList.add("aes-hidden-native");
    const icon = settingEl.querySelector(".model-route-setting-icon");
    if (icon) icon.classList.add("aes-hidden-native");
    const existing = mountedMap.get(settingEl);
    if (existing && existing.el.isConnected) {
      existing.update({ options, currentIndex, disabled, modelName, onSelect: (o) => triggerNativeButton(o._btn) });
      return;
    }
    const widget = createSliderWidget({
      options, currentIndex, disabled, modelName, variant: "inline",
      onSelect: (o) => triggerNativeButton(o._btn)
    });
    settingEl.appendChild(widget.el);
    mountedMap.set(settingEl, widget);
    trace("mount-route-setting", { count: options.length, modelName });
  }

  function enhanceChatModelEfforts(effortsEl) {
    const chips = [...effortsEl.querySelectorAll('button.chat-picker-chip[role="menuitemradio"]')];
    if (!chips.length) return;
    const options = chips.map((b, i) => ({
      value: b.textContent.trim() || String(i),
      label: b.textContent.trim() || String(i),
      disabled: b.disabled,
      _btn: b
    }));
    const currentIndex = Math.max(0, chips.findIndex((b) => b.getAttribute("aria-checked") === "true"));
    const disabled = chips.every((b) => b.disabled);
    const modelName = detectCurrentModelLabel(effortsEl.closest(".menu"));
    const heading = effortsEl.querySelector(".chat-picker-heading");
    const chipsWrap = effortsEl.querySelector(".chat-picker-chips");
    if (heading) heading.classList.add("aes-hidden-native");
    if (chipsWrap) chipsWrap.classList.add("aes-hidden-native");
    const existing = mountedMap.get(effortsEl);
    if (existing && existing.el.isConnected) {
      existing.update({ options, currentIndex, disabled, modelName, onSelect: (o) => triggerNativeButton(o._btn) });
      return;
    }
    const widget = createSliderWidget({
      options, currentIndex, disabled, modelName, variant: "inline",
      onSelect: (o) => triggerNativeButton(o._btn)
    });
    effortsEl.appendChild(widget.el);
    mountedMap.set(effortsEl, widget);
    trace("mount-model-picker-efforts", { count: options.length, modelName });
  }

  function enhanceStandaloneEffortMenu(menuEl) {
    if (menuEl.querySelector(".model-route-models, .model-route-settings, .chat-picker-efforts")) return;
    const items = [...menuEl.querySelectorAll('button[role="menuitemradio"].chat-picker-item')];
    if (items.length === 0 || items.length > 8) return;
    const heading = menuEl.querySelector(".chat-picker-heading")?.textContent?.trim() || "";
    const ariaLabel = menuEl.getAttribute("aria-label") || "";
    const domOptions = items.map((b, i) => ({
      value: b.querySelector(".chat-picker-item-label")?.textContent?.trim() || b.textContent.trim() || String(i),
      label: b.querySelector(".chat-picker-item-label")?.textContent?.trim() || b.textContent.trim() || String(i),
      disabled: b.disabled,
      _btn: b
    }));
    const looksEffortHeading = /(推理|思考|effort|reasoning)/i.test(`${heading} ${ariaLabel}`);
    if (!looksEffortHeading && !isEffortOptionList(domOptions)) return;

    const openBtn = document.querySelector('button.chat-picker[aria-expanded="true"]');
    const fiberProps = openBtn ? findChatPickerFiberProps(openBtn) : null;
    const options = fiberProps
      ? fiberProps.options.map((o) => ({ value: String(o.value), label: String(o.label || o.value), disabled: !!o.disabled }))
      : domOptions;
    const currentIndex = fiberProps
      ? Math.max(0, options.findIndex((o) => o.value === String(fiberProps.value ?? "")))
      : Math.max(0, items.findIndex((b) => b.getAttribute("aria-checked") === "true"));
    const disabled = fiberProps ? !!fiberProps.disabled : items.every((b) => b.disabled);
    const modelName = detectCurrentModelLabel(null);
    const onSelect = fiberProps
      ? (opt) => { try { fiberProps.onChange(opt.value); } catch {} }
      : (opt) => triggerNativeButton(opt._btn);

    const headingEl = menuEl.querySelector(".chat-picker-heading");
    if (headingEl) headingEl.classList.add("aes-hidden-native");
    for (const it of items) it.classList.add("aes-hidden-native");
    const existing = mountedMap.get(menuEl);
    if (existing && existing.el.isConnected) {
      existing.update({ options, currentIndex, disabled, modelName, onSelect });
      return;
    }
    const widget = createSliderWidget({ options, currentIndex, disabled, modelName, variant: "standalone", onSelect });
    menuEl.appendChild(widget.el);
    mountedMap.set(menuEl, widget);
    trace("mount-standalone-effort-menu", { count: options.length, hasFiber: !!fiberProps, modelName });
  }

  function enhanceSplitModelMenuFooter(menuEl) {
    const modelsBox = menuEl.querySelector(".model-route-models");
    if (!modelsBox || menuEl.querySelector(".model-route-settings, .chat-picker-efforts")) return;
    const existing = mountedMap.get(modelsBox);
    if (!settings.mountInModelMenu) {
      if (existing) { existing.destroy(); mountedMap.delete(modelsBox); }
      return;
    }
    const openModelBtn = document.querySelector('button.chat-picker[data-kind="route-model"][aria-expanded="true"]');
    const near = findEffortButtonNear(openModelBtn || document.body);
    if (!near?.props?.options?.length) {
      if (existing) { existing.destroy(); mountedMap.delete(modelsBox); }
      return;
    }
    const fp = near.props;
    const options = fp.options.map((o) => ({ value: String(o.value), label: String(o.label || o.value), disabled: !!o.disabled }));
    const currentIndex = Math.max(0, options.findIndex((o) => o.value === String(fp.value ?? "")));
    const disabled = !!fp.disabled;
    const modelName = detectCurrentModelLabel(menuEl);
    const onSelect = (opt) => { try { fp.onChange(opt.value); } catch {} };
    if (existing && existing.el.isConnected) {
      existing.update({ options, currentIndex, disabled, modelName, onSelect });
      return;
    }
    const widget = createSliderWidget({ options, currentIndex, disabled, modelName, variant: "footer", onSelect });
    modelsBox.appendChild(widget.el);
    mountedMap.set(modelsBox, widget);
    trace("mount-model-menu-footer", { count: options.length, modelName });
  }

  function scanDom() {
    ensureStyles();
    for (const w of [...activeWidgets]) {
      if (!w.el.isConnected) w.destroy();
    }
    document.querySelectorAll(".model-route-settings .model-route-setting").forEach((el) => {
      if (el.querySelector('[id$="-effort"], [aria-label*="推理"], [aria-label*="effort" i], [title*="推理"], [title*="effort" i]')) {
        enhanceSegmentedSetting(el);
      }
    });
    document.querySelectorAll(".chat-picker-efforts").forEach(enhanceChatModelEfforts);
    document.querySelectorAll('div.menu[role="menu"]').forEach((menu) => {
      enhanceStandaloneEffortMenu(menu);
      enhanceSplitModelMenuFooter(menu);
    });
  }

  let scanQueued = false;
  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      try { scanDom(); } catch (err) { trace("scan-error", { msg: String(err) }); }
    });
  }

  function isInternalMutation(m) {
    const t = m.target;
    if (!t || t.nodeType !== 1) return false;
    return !!(t.closest("[data-aes-widget]") || t.closest(".aes-settings-pop"));
  }

  const mo = new MutationObserver((records) => {
    for (let i = 0; i < records.length; i++) {
      if (!isInternalMutation(records[i])) { scheduleScan(); return; }
    }
  });
  mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-checked", "aria-disabled", "data-theme", "class"] });

  const onStorage = (e) => {
    if (e.key === STORAGE_KEY) { settings = loadSettings(); refreshAllWidgets(); }
  };
  const onDocPointerDown = (e) => {
    if (settingsPopover && !settingsPopover.contains(e.target)) closeSettingsPopover();
  };
  const onDocKeyDown = (e) => {
    if (e.key === "Escape") closeSettingsPopover();
  };

  window.addEventListener("storage", onStorage);
  document.addEventListener("pointerdown", onDocPointerDown, true);
  document.addEventListener("keydown", onDocKeyDown, true);

  window.__antumiEffortSliderDestroy = function destroy() {
    mo.disconnect();
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("pointerdown", onDocPointerDown, true);
    document.removeEventListener("keydown", onDocKeyDown, true);
    closeSettingsPopover();
    for (const w of [...activeWidgets]) w.destroy();
    document.querySelectorAll(".aes-hidden-native").forEach((el) => el.classList.remove("aes-hidden-native"));
    document.getElementById(STYLE_ID)?.remove();
    delete window.__antumiEffortSliderDestroy;
    delete window.__antumiEffortSliderScan;
  };
  window.__antumiEffortSliderScan = scanDom;

  trace("boot", { version: VERSION });
  scheduleScan();
})(typeof globalThis !== "undefined" ? globalThis : this);
