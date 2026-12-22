(function (root) {
  "use strict";

  const VERSION = "1.3.0";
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

  function isPersistentOption(option) {
    const raw = `${option?.value || ""} ${option?.label || ""}`.toLowerCase().trim();
    return /\bpersistent\b|持续/i.test(raw);
  }

  function splitEffortOptions(options, currentIndex) {
    if (!Array.isArray(options) || options.length === 0) {
      return { sliderOptions: [], persistentOption: null, isPersistentActive: false, sliderIndex: 0 };
    }
    const sliderOptions = [];
    let persistentOption = null;
    options.forEach((opt, rawIndex) => {
      const item = { ...opt, rawIndex };
      if (!persistentOption && isPersistentOption(opt)) persistentOption = item;
      else sliderOptions.push(item);
    });
    if (sliderOptions.length === 0 && persistentOption) {
      sliderOptions.push(persistentOption);
      persistentOption = null;
    }
    const safeRaw = clamp(currentIndex, 0, options.length - 1);
    const isPersistentActive = !!(persistentOption && safeRaw === persistentOption.rawIndex);
    const sliderIndex = isPersistentActive
      ? Math.max(0, sliderOptions.length - 1)
      : Math.max(0, sliderOptions.findIndex((o) => o.rawIndex === safeRaw));
    return { sliderOptions, persistentOption, isPersistentActive, sliderIndex };
  }

  function formatEffortLabel(option) {
    const val = String(option?.value || "").trim().toLowerCase();
    const lbl = String(option?.label || "").trim();
    const low = lbl.toLowerCase();
    const s = `${val} ${low}`;
    if (/\bpersistent\b|持续/i.test(s)) return "Persistent";
    if (/^(none|off)$/.test(val) || /^(无|关闭|none|off)$/i.test(low)) return "Off";
    if (/^(minimal|min)$/.test(val) || /^(极低|最低|minimal|min)$/i.test(low)) return "Min";
    if (/^low$/.test(val) || /^(低|轻度|low)$/i.test(low)) return "Low";
    if (/^(medium|med|mid|normal|balanced)$/.test(val) || /^(中|中等|标准|均衡|medium|med|mid|normal)$/i.test(low)) return "Mid";
    if (/^high$/.test(val) || /^(高|high)$/i.test(low)) return "High";
    if (/^(xhigh|extra[_\s-]?high|extra)$/.test(val) || /^(很高|极高|xhigh|extra\s*high|extra)$/i.test(low)) return "XHigh";
    if (/^(max|maximum)$/.test(val) || /^(最高|极限|max|maximum)$/i.test(low)) return "Max";
    if (/^ultra$/.test(val) || /^(超高|ultra)$/i.test(low)) return "Ultra";
    if (/^auto$/.test(val) || /^(自动|auto)$/i.test(low)) return "Auto";
    if (/^default$/.test(val) || /^(默认|固定默认|default)$/i.test(low)) return "Default";
    return lbl || String(option?.value || "—");
  }

  function classifyEffortTier(option, index, count) {
    if (isPersistentOption(option)) return "persistent";
    const raw = `${option?.value || ""} ${option?.label || ""}`.toLowerCase();
    if (/(xhigh|extra|max|ultra|极高|很高|最高|极限|超高)/i.test(raw)) return "extra";
    if (/(\bhigh\b|高)/i.test(raw)) return "high";
    if (/(\bmedium\b|\bmed\b|\bmid\b|\bnormal\b|\bbalanced\b|中|均衡|标准)/i.test(raw)) return "medium";
    if (/(\blow\b|\bmin\b|\bminimal\b|\bnone\b|\boff\b|低|极低|轻度|关闭|无)/i.test(raw)) return "low";
    if (count <= 1) return "medium";
    const ratio = index / (count - 1);
    if (ratio >= 0.99 && count >= 4) return "extra";
    if (ratio >= 0.66) return "high";
    if (ratio >= 0.33) return "medium";
    return "low";
  }

  function computeFlowSpeedMultiplier(tier, isFast, motionMode) {
    if (motionMode === "minimal") return 0;
    const baseMap = { low: 0.55, medium: 1.0, high: 1.65, extra: 2.35, persistent: 1.9 };
    const base = baseMap[tier] || 1.0;
    const motionMul = motionMode === "fast" ? 1.25 : 1.0;
    const fastMul = isFast ? 2.4 : 1.0;
    return Number((base * motionMul * fastMul).toFixed(3));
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
      if (/^(none|off|minimal|min|low|medium|med|mid|normal|high|xhigh|extra[_\s-]?high|max|maximum|ultra|persistent|auto|default|无|关闭|极低|轻度|低|中|高|很高|极高|最高|超高|持续|自动|默认)$/.test(s) ||
          /(minimal|low|medium|\bmid\b|high|xhigh|extra|max|ultra|persistent|推理|思考|轻度|极低|很高|极高|最高|超高|持续)/i.test(s)) {
        hits++;
      }
    }
    return hits >= Math.min(2, options.length);
  }

  function isSpeedOptionList(options) {
    if (!Array.isArray(options) || options.length < 2 || options.length > 6) return false;
    let hasBase = false;
    let hasFast = false;
    for (const o of options) {
      const s = `${o?.value || ""} ${o?.label || ""}`.toLowerCase().trim();
      if (/\b(default|standard|inherit)\b|标准|跟随默认/.test(s)) hasBase = true;
      if (/\b(fast|priority|turbo|flex|speed)\b|快速|极速|优先/.test(s)) hasFast = true;
    }
    return hasBase && hasFast;
  }

  function isStandaloneEffortTriggerMeta(meta) {
    if (!meta || meta.kind) return false;
    if (meta.hasEffortFiber) return true;
    const aria = String(meta.ariaLabel || "").trim();
    if (!aria || /(模型|model)/i.test(aria)) return false;
    return !!meta.hasLeadIcon && /(推理|思考|effort|reasoning)/i.test(aria);
  }

  function isStandaloneSpeedTriggerMeta(meta) {
    if (!meta || meta.kind) return false;
    if (meta.isSpeedToggle || meta.hasSpeedFiber) return true;
    const aria = String(meta.ariaLabel || "").trim();
    if (!aria || /(模型|model)/i.test(aria)) return false;
    return !!meta.hasLeadIcon && /^(速度|speed\b)/i.test(aria);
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

function chatMetrics(turn) {
  const models = turn?.metering?.models;
  const rows = models?.length ? models : [];
  const output = turn?.usage?.output ?? (rows.length ? rows.reduce((n,m)=>n+m.output,0) : null);
  const input = rows.reduce((n,m)=>n+m.input,0);
  const read = rows.reduce((n,m)=>n+m.cacheRead,0);
  const speed = Number.isFinite(output) && turn.durationMs > 0 ? (output*1000/turn.durationMs).toFixed(1) : "—";
  const cache = input > 0 && rows.every(m=>Number.isFinite(m.cacheRead)) ? (100*read/input).toFixed(1)+"%" : "—";
  return { speed, cache };
}
  const core = { chatMetrics,
    VERSION, STORAGE_KEY, DEFAULT_SETTINGS,
    clamp, pctFromIndex, indexFromPct, detentTargetIndex,
    motionStep, detectSkinFamily, isPersistentOption, splitEffortOptions,
    formatEffortLabel, classifyEffortTier, computeFlowSpeedMultiplier,
    generateStardustSeeds, isEffortOptionList, isSpeedOptionList, isStandaloneEffortTriggerMeta, isStandaloneSpeedTriggerMeta, parseSettings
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

  function isStandaloneEffortButton(btn, fiberProps) {
    if (!btn || !btn.matches?.("button.chat-picker")) return false;
    return isStandaloneEffortTriggerMeta({
      kind: btn.dataset?.kind || "",
      ariaLabel: btn.getAttribute("aria-label") || btn.title || "",
      hasLeadIcon: !!btn.querySelector(".chat-picker-lead-icon"),
      hasEffortFiber: !!fiberProps
    });
  }

  function isStandaloneSpeedButton(btn, fiberProps) {
    if (!btn || btn.id === "mockSpeedToggle") return false;
    const isToggle = !!btn.matches?.("button.chat-speed-toggle");
    if (!isToggle && !btn.matches?.("button.chat-picker")) return false;
    return isStandaloneSpeedTriggerMeta({
      kind: btn.dataset?.kind || "",
      ariaLabel: btn.getAttribute("aria-label") || btn.title || "",
      hasLeadIcon: !!btn.querySelector(".chat-picker-lead-icon"),
      isSpeedToggle: isToggle,
      hasSpeedFiber: !!fiberProps
    });
  }

  function findEffortButtonNear(node) {
    const scope = node?.closest?.(".chat-composer, .chat-dock, .chat-options-bar, form, main") || document;
    const buttons = [...scope.querySelectorAll("button.chat-picker")];
    for (const btn of buttons) {
      const p = findChatPickerFiberProps(btn);
      if (p && hostAllowsControl(btn)) return { button: btn, props: p };
    }
    return null;
  }

  function findSpeedPickerFiberProps(el, maxDepth = 18) {
    let fiber = getReactFiber(el);
    for (let i = 0; i < maxDepth && fiber; i++, fiber = fiber.return) {
      const p = fiber.memoizedProps;
      if (p && Array.isArray(p.options) && typeof p.onChange === "function" && isSpeedOptionList(p.options)) {
        return p;
      }
    }
    return null;
  }

  function inspectFastSettingRow(fastRow) {
    if (!fastRow) return null;
    const sw = fastRow.querySelector('input[type="checkbox"][role="switch"], input[type="checkbox"]');
    if (sw) {
      const active = !!sw.checked || fastRow.hasAttribute("data-on");
      const disabled = !!sw.disabled;
      const label = fastRow.querySelector(".model-route-setting-label")?.textContent?.trim() || "Fast";
      const desc = sw.closest("label")?.getAttribute("title") || sw.getAttribute("title") || "";
      const tooltip = desc ? `${label} · ${desc}` : label;
      return {
        available: true, active, disabled, label, tooltip, canHideNative: true, nativeEl: fastRow,
        onToggle: () => { if (!sw.disabled) sw.click(); }
      };
    }
    const seg = fastRow.querySelector('.segmented[role="radiogroup"]');
    if (seg) {
      const btns = [...seg.querySelectorAll('button[role="radio"]')];
      if (btns.length >= 2) {
        const defaultBtn = btns.find((b) => /^(default|standard|标准)$/i.test(b.dataset.value || b.textContent.trim())) || btns[0];
        const fastBtn = btns.find((b) => /(fast|priority|turbo|快速|极速)/i.test(`${b.dataset.value || ""} ${b.textContent}`))
          || btns.find((b) => b !== defaultBtn && !/^(inherit|跟随默认)$/i.test(b.dataset.value || b.textContent.trim()));
        if (fastBtn) {
          const active = fastRow.hasAttribute("data-on") || fastBtn.getAttribute("aria-checked") === "true";
          const disabled = seg.getAttribute("aria-disabled") === "true" || btns.every((b) => b.disabled);
          const label = fastBtn.textContent.trim() || "Fast";
          return {
            available: true, active, disabled, label, tooltip: label, canHideNative: false, nativeEl: fastRow,
            onToggle: () => {
              const target = active ? defaultBtn : fastBtn;
              if (target && !target.disabled) triggerNativeButton(target);
            }
          };
        }
      }
    }
    return null;
  }

  function hostAllowsControl(btn) {
    return !btn.closest("[hidden]") && btn.style.display !== "none" && btn.style.visibility !== "hidden";
  }

  function findSpeedControlNear(node) {
    const scope = node?.closest?.(".chat-composer, .chat-dock, .chat-options-bar, form, main") || document;
    const toggleBtn = [...scope.querySelectorAll("button.chat-speed-toggle")].find(hostAllowsControl);
    if (toggleBtn) {
      const active = toggleBtn.getAttribute("aria-pressed") === "true";
      const disabled = !!toggleBtn.disabled;
      const tooltip = toggleBtn.getAttribute("data-tooltip") || toggleBtn.getAttribute("aria-label") || toggleBtn.title || "Fast";
      return {
        available: true, active, disabled, label: "Fast", tooltip, canHideNative: false, nativeEl: toggleBtn,
        onToggle: () => { if (!toggleBtn.disabled) triggerNativeButton(toggleBtn); }
      };
    }
    const pickers = [...scope.querySelectorAll("button.chat-picker")];
    for (const btn of pickers) {
      if (!hostAllowsControl(btn)) continue;
      const p = findSpeedPickerFiberProps(btn);
      if (p) {
        const fastOpt = p.options.find((o) => /(fast|priority|turbo|快速|极速)/i.test(`${o?.value || ""} ${o?.label || ""}`))
          || p.options.find((o) => o?.value !== "default" && o?.value !== "inherit");
        if (!fastOpt) continue;
        const active = Boolean(p.value && p.value !== "default" && p.value !== "inherit");
        const label = fastOpt.label || "Fast";
        const tooltip = fastOpt.description ? `${label} · ${fastOpt.description}` : label;
        return {
          available: true, active, disabled: !!p.disabled, label, tooltip, canHideNative: false, nativeEl: btn,
          onToggle: () => { if (!p.disabled) { try { p.onChange(active ? "default" : fastOpt.value); } catch {} } }
        };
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
    let lastTs = 0;
    let phase = 0;
    let speedMul = 1;
    let tierName = "high";
    let persistentMode = false;
    const cols = 64, rows = 6, pitch = 4, padY = 2;
    canvas.width = cols * pitch;
    canvas.height = rows * pitch + padY * 2;
    const ctx = canvas.getContext("2d");

    function frame(ts) {
      if (!running || !ctx || !canvas.isConnected) { rafId = 0; return; }
      const dt = lastTs ? clamp((ts - lastTs) / 1000, 0.001, 0.08) : 0.016;
      lastTs = ts;
      const spd = Math.max(0.35, speedMul);
      phase += dt * 4.6 * spd;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const density = persistentMode ? 0.92 : tierName === "extra" ? 0.95 : tierName === "high" ? 0.85 : tierName === "medium" ? 0.62 : 0.35;
      const baseRgb = persistentMode ? "246,214,255" : "232,222,255";
      const scrollCols = phase * 3.1;

      for (let x = 0; x < cols; x++) {
        const nx = x / (cols - 1);
        const edgeBoost = 0.72 + nx * 0.38;
        for (let y = 0; y < rows; y++) {
          const sx = Math.floor(x - scrollCols + y * 2.3);
          const seed = (((sx * 374761393 + y * 668265263) >>> 0) % 1000) / 1000;
          const wave = Math.sin(nx * 13 - phase * 1.15 + y * 0.65) * 0.5 + 0.5;
          const twinkle = Math.sin(phase * 1.45 + x * 0.83 + y * 1.91) * 0.5 + 0.5;
          const spark = seed > 0.84 ? 0.42 : seed > 0.62 ? 0.18 : 0;
          const raw = (wave * 0.48 + twinkle * 0.32 + spark) * density * edgeBoost;
          const alpha = clamp(raw - 0.14, 0, 0.96);
          if (alpha > 0.09) {
            const bright = alpha > 0.66;
            ctx.fillStyle = bright
              ? `rgba(255,255,255,${alpha.toFixed(2)})`
              : `rgba(${baseRgb},${(alpha * 0.86).toFixed(2)})`;
            ctx.fillRect(x * pitch + 1, padY + y * pitch + 1, 2, 2);
          }
        }
      }
      rafId = requestAnimationFrame(frame);
    }

    return {
      setSpeed(mul) { speedMul = mul > 0 ? mul : 0.55; },
      setTier(t) { tierName = t || "medium"; },
      setPersistent(on) { persistentMode = !!on; },
      start() {
        if (running) return;
        running = true;
        lastTs = 0;
        rafId = requestAnimationFrame(frame);
      },
      stop() {
        running = false;
        lastTs = 0;
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };
  }

  const activeWidgets = new Set();

  function createSliderWidget(config) {
    let { options, currentIndex, disabled, modelName, variant, onSelect, fast } = config;
    let split = splitEffortOptions(options, currentIndex);
    let lastNonPersistentIndex = split.sliderIndex;
    let fastState = fast || null;
    let localFastActive = !!fastState?.active;
    let pendingFastSync = null;
    let pendingFastSyncTimer = 0;

    const rootEl = document.createElement("div");
    rootEl.className = `aes-section${variant === "inline" ? " aes-inline" : variant === "footer" ? " aes-menu-footer" : ""}`;
    rootEl.tabIndex = -1;
    rootEl.dataset.aesWidget = "1";

    const burstEl = document.createElement("div");
    burstEl.className = "aes-burst";

    const header = document.createElement("div");
    header.className = "aes-header";
    const headerLeft = document.createElement("div");
    headerLeft.className = "aes-header-left";
    const fastBtn = document.createElement("button");
    fastBtn.type = "button";
    fastBtn.className = "aes-fast-btn is-hidden";
    fastBtn.tabIndex = -1;
    fastBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.2 2.2L4.6 13.4c-.35.46-.02 1.1.56 1.1H11l-1.2 7.3c-.1.63.68 1 1.12.52L19.4 10.6c.35-.46.02-1.1-.56-1.1H13l1.32-6.78c.12-.62-.66-1.02-1.12-.52z"/></svg>';
    const title = document.createElement("span");
    title.className = "aes-title";
    title.textContent = "推理等级";
    headerLeft.append(fastBtn, title);

    const readout = document.createElement("span");
    readout.className = "aes-readout";
    const readoutInner = document.createElement("span");
    readoutInner.className = "aes-readout-inner";
    readout.appendChild(readoutInner);
    header.append(headerLeft, readout);

    const trackRow = document.createElement("div");
    trackRow.className = "aes-track-row";

    const trackWrap = document.createElement("div");
    trackWrap.className = "aes-track-wrap";
    trackWrap.setAttribute("role", "slider");
    trackWrap.setAttribute("aria-label", "推理等级");
    trackWrap.tabIndex = 0;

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
    const persistentVortex = document.createElement("div");
    persistentVortex.className = "aes-persistent-vortex";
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

    fill.append(nebula, shimmer, persistentVortex, dustLayer, canvas);
    const ticks = document.createElement("div");
    ticks.className = "aes-ticks";
    track.append(fill, ticks);

    const knob = document.createElement("div");
    knob.className = "aes-knob";
    trackWrap.append(aura, track, knob);

    const persistentBtn = document.createElement("button");
    persistentBtn.type = "button";
    persistentBtn.className = "aes-persistent-btn is-hidden";
    persistentBtn.tabIndex = -1;
    persistentBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="aes-inf-base" d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8z"/><path class="aes-inf-flow" d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8z"/></svg>';
    trackRow.append(trackWrap, persistentBtn);

    const labels = document.createElement("div");
    labels.className = "aes-labels";
    rootEl.append(burstEl, header, trackRow, labels);

    const TRACK_PAD = 15;
    let phys = { pos: split.isPersistentActive ? 1 : pctFromIndex(split.sliderIndex, split.sliderOptions.length), vel: 0, settled: true };
    let targetPct = phys.pos;
    let physRaf = 0;
    let lastTs = 0;
    let dragging = false;
    let activePointerId = null;
    let dragRect = null;
    let cachedWidth = 0;
    let lastTier = "";
    let pendingSync = null;
    let pendingSyncTimer = 0;
    let flipRaf = 0;
    let burstRaf = 0;
    let fastPulseRaf = 0;
    let lastFlowRate = -1;

    function clearPendingSync() {
      pendingSync = null;
      if (pendingSyncTimer) { clearTimeout(pendingSyncTimer); pendingSyncTimer = 0; }
    }

    function armPendingSync(index) {
      if (pendingSyncTimer) clearTimeout(pendingSyncTimer);
      pendingSync = { index, expiresAt: performance.now() + 450 };
      pendingSyncTimer = setTimeout(() => {
        pendingSyncTimer = 0;
        if (!rootEl.isConnected || !pendingSync) return;
        if (performance.now() >= pendingSync.expiresAt) {
          pendingSync = null;
          scheduleScan();
        }
      }, 455);
    }

    function clearPendingFastSync() {
      pendingFastSync = null;
      if (pendingFastSyncTimer) { clearTimeout(pendingFastSyncTimer); pendingFastSyncTimer = 0; }
    }

    function armPendingFastSync(active) {
      if (pendingFastSyncTimer) clearTimeout(pendingFastSyncTimer);
      pendingFastSync = { active, expiresAt: performance.now() + 450 };
      pendingFastSyncTimer = setTimeout(() => {
        pendingFastSyncTimer = 0;
        if (!rootEl.isConnected || !pendingFastSync) return;
        if (performance.now() >= pendingFastSync.expiresAt) {
          pendingFastSync = null;
          scheduleScan();
        }
      }, 455);
    }

    function isLocked() { return !!disabled || split.sliderOptions.length <= 1; }
    function isFastEnabled() { return !!(fastState?.available && localFastActive); }

    function stopPhysics() {
      if (physRaf) { cancelAnimationFrame(physRaf); physRaf = 0; }
      lastTs = 0;
    }

    function setAttrIfChanged(el, name, val) {
      if (el.getAttribute(name) !== val) el.setAttribute(name, val);
    }

    function syncFlowSpeed(tier) {
      const rate = computeFlowSpeedMultiplier(tier, isFastEnabled(), settings.motion);
      if (rootEl.dataset.aesFlowRate !== String(rate)) rootEl.dataset.aesFlowRate = String(rate);
      claudeEngine.setSpeed(rate > 0 ? rate : 1);
      if (rate === lastFlowRate) return;
      lastFlowRate = rate;
      if (rate <= 0) return;
      let appliedWaapi = false;
      const animTargets = [dustLayer, shimmer, nebula];
      for (const container of animTargets) {
        if (typeof container.getAnimations === "function") {
          const anims = container.getAnimations({ subtree: true });
          if (anims.length > 0) {
            appliedWaapi = true;
            for (let i = 0; i < anims.length; i++) {
              const a = anims[i];
              const mult = container === dustLayer ? rate : Math.min(rate, 2.2);
              try {
                if (typeof a.updatePlaybackRate === "function") a.updatePlaybackRate(mult);
                else a.playbackRate = mult;
              } catch {}
            }
          }
        }
      }
      if (!appliedWaapi) {
        rootEl.style.setProperty("--aes-dur-mul", (1 / rate).toFixed(3));
      } else if (rootEl.style.getPropertyValue("--aes-dur-mul") !== "1") {
        rootEl.style.setProperty("--aes-dur-mul", "1");
      }
    }

    function renderGeometry(pct, vel) {
      const w = (dragging && dragRect?.width) || cachedWidth || trackWrap.clientWidth || 228;
      const usable = Math.max(1, w - TRACK_PAD * 2);
      const p = clamp(pct, 0, 1);
      const cx = TRACK_PAD + p * usable;
      const fillW = split.isPersistentActive && !dragging ? w : clamp(cx + TRACK_PAD, TRACK_PAD * 2, w);
      const trackWProp = `${Math.max(120, Math.round(w))}px`;
      if (rootEl.style.getPropertyValue("--aes-track-w") !== trackWProp) {
        rootEl.style.setProperty("--aes-track-w", trackWProp);
      }
      rootEl.style.setProperty("--aes-energy", (split.isPersistentActive ? 1 : p).toFixed(3));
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
        tickNodes[i].classList.toggle("is-covered", split.isPersistentActive || tp <= p + 0.04);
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
      split = splitEffortOptions(options, currentIndex);
      if (!split.isPersistentActive) lastNonPersistentIndex = split.sliderIndex;
      const idx = clamp(currentIndex, 0, Math.max(0, options.length - 1));
      const opt = options[idx] || { label: "—", value: "" };
      const skin = detectSkinFamily(modelName, settings.skinMode);
      const tier = split.isPersistentActive
        ? "persistent"
        : classifyEffortTier(opt, split.sliderIndex, split.sliderOptions.length);
      const dark = isDarkTheme();
      const locked = isLocked();
      const fastOn = isFastEnabled();

      rootEl.classList.toggle("aes-dark", dark);
      rootEl.classList.toggle("aes-locked", locked);
      rootEl.classList.toggle("aes-minimal", settings.motion === "minimal");
      rootEl.classList.toggle("aes-skin-codex", skin === "codex");
      rootEl.classList.toggle("aes-skin-claude", skin === "claude");
      rootEl.classList.toggle("aes-persistent-active", split.isPersistentActive);
      rootEl.classList.toggle("aes-fast-active", fastOn);
      if (lastTier !== tier) {
        if (lastTier) rootEl.classList.remove(`aes-tier-${lastTier}`);
        rootEl.classList.add(`aes-tier-${tier}`);
        lastTier = tier;
      }
      setAttrIfChanged(rootEl, "aria-disabled", locked ? "true" : "false");

      const nextLabel = formatEffortLabel(opt);
      trackWrap.tabIndex = locked ? -1 : 0;
      setAttrIfChanged(trackWrap, "aria-disabled", locked ? "true" : "false");
      setAttrIfChanged(trackWrap, "aria-valuemin", "0");
      setAttrIfChanged(trackWrap, "aria-valuemax", String(Math.max(0, split.sliderOptions.length - 1)));
      setAttrIfChanged(trackWrap, "aria-valuenow", String(split.sliderIndex));
      setAttrIfChanged(trackWrap, "aria-valuetext", nextLabel);

      const hasPersistent = !!split.persistentOption;
      persistentBtn.classList.toggle("is-hidden", !hasPersistent);
      if (hasPersistent) {
        const pOpt = split.persistentOption;
        const pLabel = formatEffortLabel(pOpt);
        const pTip = pOpt.description ? `${pLabel} · ${pOpt.description}` : pLabel;
        setAttrIfChanged(persistentBtn, "aria-pressed", split.isPersistentActive ? "true" : "false");
        setAttrIfChanged(persistentBtn, "aria-label", pLabel);
        setAttrIfChanged(persistentBtn, "title", pTip);
        persistentBtn.disabled = !!disabled || !!pOpt.disabled;
      }

      const hasFast = !!fastState?.available;
      fastBtn.classList.toggle("is-hidden", !hasFast);
      if (hasFast) {
        const fTip = `${fastState.tooltip || fastState.label || "Fast"}${fastOn ? "（已开启）" : ""}`;
        setAttrIfChanged(fastBtn, "aria-pressed", fastOn ? "true" : "false");
        setAttrIfChanged(fastBtn, "aria-label", fTip);
        setAttrIfChanged(fastBtn, "title", fTip);
        fastBtn.disabled = !!disabled || !!fastState.disabled;
      }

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

      if (animateReadout && (tier === "high" || tier === "extra" || tier === "persistent") && settings.motion !== "minimal") {
        burstEl.classList.remove("is-fire");
        if (burstRaf) cancelAnimationFrame(burstRaf);
        burstRaf = requestAnimationFrame(() => {
          burstRaf = 0;
          if (burstEl.isConnected) burstEl.classList.add("is-fire");
        });
      }

      syncFlowSpeed(tier);
      claudeEngine.setTier(tier);
      claudeEngine.setPersistent(split.isPersistentActive);
      if (skin === "claude" && settings.motion !== "minimal" && (!locked || split.isPersistentActive || fastOn)) {
        claudeEngine.start();
      } else {
        claudeEngine.stop();
      }

      const nextTicksDisplay = settings.showTicks && split.sliderOptions.length > 1 ? "flex" : "none";
      if (ticks.style.display !== nextTicksDisplay) ticks.style.display = nextTicksDisplay;
      labels.classList.toggle("is-hidden", !settings.showLabels || split.sliderOptions.length <= 1);
      const labelNodes = labels.children;
      for (let i = 0; i < labelNodes.length; i++) {
        labelNodes[i].classList.toggle("is-active", !split.isPersistentActive && i === split.sliderIndex);
        labelNodes[i].disabled = locked || !!split.sliderOptions[i]?.disabled;
      }
    }

    function rebuildOptions() {
      split = splitEffortOptions(options, currentIndex);
      ticks.innerHTML = "";
      labels.innerHTML = "";
      split.sliderOptions.forEach((opt) => {
        const tk = document.createElement("span");
        tk.className = "aes-tick";
        ticks.appendChild(tk);

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "aes-label-btn";
        btn.tabIndex = -1;
        btn.textContent = formatEffortLabel(opt);
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (isLocked() || opt.disabled) return;
          commitIndex(opt.rawIndex, true);
        });
        labels.appendChild(btn);
      });
    }

    function selectIndexDuringDrag(nextSliderIdx, eventType) {
      const safeSlider = clamp(nextSliderIdx, 0, Math.max(0, split.sliderOptions.length - 1));
      const targetOpt = split.sliderOptions[safeSlider];
      if (!targetOpt || targetOpt.disabled) return;
      const safeRaw = targetOpt.rawIndex;
      if (safeRaw === currentIndex) return;
      currentIndex = safeRaw;
      armPendingSync(safeRaw);
      applyVisualState(true);
      if (typeof onSelect === "function") {
        trace(eventType, { index: safeRaw, value: options[safeRaw]?.value, label: options[safeRaw]?.label, modelName });
        onSelect(options[safeRaw], safeRaw);
      }
    }

    function commitIndex(nextRawIdx, animate) {
      const safe = clamp(nextRawIdx, 0, Math.max(0, options.length - 1));
      if (options[safe]?.disabled) return;
      const changed = safe !== currentIndex;
      currentIndex = safe;
      split = splitEffortOptions(options, currentIndex);
      if (changed) armPendingSync(safe);
      const snapPct = split.isPersistentActive ? 1 : pctFromIndex(split.sliderIndex, split.sliderOptions.length);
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

    persistentBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!split.persistentOption || disabled || split.persistentOption.disabled) return;
      if (split.isPersistentActive) {
        const restoreIdx = clamp(lastNonPersistentIndex, 0, Math.max(0, split.sliderOptions.length - 1));
        const target = split.sliderOptions[restoreIdx];
        if (target) commitIndex(target.rawIndex, true);
      } else {
        lastNonPersistentIndex = split.sliderIndex;
        commitIndex(split.persistentOption.rawIndex, true);
      }
    });

    fastBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!fastState?.available || disabled || fastState.disabled) return;
      const nextOn = !localFastActive;
      localFastActive = nextOn;
      armPendingFastSync(nextOn);
      lastFlowRate = -1;
      applyVisualState(false);
      if (nextOn && settings.motion !== "minimal") {
        fastBtn.classList.remove("is-pulse");
        if (fastPulseRaf) cancelAnimationFrame(fastPulseRaf);
        fastPulseRaf = requestAnimationFrame(() => {
          fastPulseRaf = 0;
          if (fastBtn.isConnected) fastBtn.classList.add("is-pulse");
        });
      }
      trace("fast-toggle", { active: nextOn, modelName });
      if (typeof fastState.onToggle === "function") fastState.onToggle(nextOn);
    });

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
      const next = indexFromPct(pct, split.sliderOptions.length);
      if (split.isPersistentActive || next !== split.sliderIndex) selectIndexDuringDrag(next, "select");
    });

    trackWrap.addEventListener("pointermove", (e) => {
      if (!dragging || e.pointerId !== activePointerId) return;
      e.preventDefault();
      e.stopPropagation();
      const pct = pctFromEvent(e);
      moveDirectlyTo(pct);
      const next = detentTargetIndex(pct, split.sliderIndex, split.sliderOptions.length);
      if (split.isPersistentActive || next !== split.sliderIndex) selectIndexDuringDrag(next, "drag-switch");
    });

    function endDrag(e) {
      if (!dragging || (activePointerId !== null && e.pointerId !== activePointerId)) return;
      e.stopPropagation();
      dragging = false;
      dragRect = null;
      activePointerId = null;
      rootEl.classList.remove("aes-dragging");
      try { trackWrap.releasePointerCapture(e.pointerId); } catch {}
      if (!pendingSync) scheduleScan();
      animateTo(split.isPersistentActive ? 1 : pctFromIndex(split.sliderIndex, split.sliderOptions.length));
    }

    trackWrap.addEventListener("pointerup", endDrag);
    trackWrap.addEventListener("pointercancel", endDrag);

    function findEnabledSliderOption(startIdx, step) {
      const list = split.sliderOptions;
      for (let i = startIdx; i >= 0 && i < list.length; i += step) {
        if (!list[i]?.disabled) return list[i];
      }
      return null;
    }

    trackWrap.addEventListener("keydown", (e) => {
      if (isLocked() || e.isComposing || !split.sliderOptions.length) return;
      let target = null;
      if (e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "PageUp") {
        const from = split.isPersistentActive ? split.sliderOptions.length - 1 : split.sliderIndex + 1;
        target = findEnabledSliderOption(from, 1) || (split.isPersistentActive ? findEnabledSliderOption(split.sliderOptions.length - 1, -1) : null);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowDown" || e.key === "PageDown") {
        const from = split.isPersistentActive ? split.sliderOptions.length - 1 : split.sliderIndex - 1;
        target = findEnabledSliderOption(from, -1);
      } else if (e.key === "Home") {
        target = findEnabledSliderOption(0, 1);
      } else if (e.key === "End") {
        target = findEnabledSliderOption(split.sliderOptions.length - 1, -1);
      } else {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (target) commitIndex(target.rawIndex, true);
    });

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
      lastFlowRate = -1;
      syncFlowSpeed(lastTier || "medium");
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
        fastState = next.fast || null;
        if (next.onSelect) onSelect = next.onSelect;
        if (optsChanged) {
          clearPendingSync();
          currentIndex = clamp(next.currentIndex, 0, Math.max(0, options.length - 1));
          rebuildOptions();
          const nextPct = split.isPersistentActive ? 1 : pctFromIndex(split.sliderIndex, split.sliderOptions.length);
          stopPhysics();
          phys = { pos: nextPct, vel: 0, settled: true };
          targetPct = nextPct;
        }
        const safeNext = clamp(next.currentIndex, 0, Math.max(0, options.length - 1));
        if (pendingSync) {
          if (safeNext === pendingSync.index || performance.now() >= pendingSync.expiresAt) {
            clearPendingSync();
          }
        }
        if (!dragging && !pendingSync && safeNext !== currentIndex) {
          currentIndex = safeNext;
          split = splitEffortOptions(options, currentIndex);
          animateTo(split.isPersistentActive ? 1 : pctFromIndex(split.sliderIndex, split.sliderOptions.length));
        }
        const nextFastActive = !!fastState?.active;
        if (pendingFastSync) {
          if (nextFastActive === pendingFastSync.active || performance.now() >= pendingFastSync.expiresAt) {
            clearPendingFastSync();
          }
        }
        if (!pendingFastSync && nextFastActive !== localFastActive) {
          localFastActive = nextFastActive;
          lastFlowRate = -1;
        }
        applyVisualState(false);
        if (optsChanged) renderGeometry(phys.pos, phys.vel);
      },
      refresh() { lastFlowRate = -1; applyVisualState(false); renderGeometry(phys.pos, 0); },
      destroy() {
        stopPhysics();
        clearPendingSync();
        clearPendingFastSync();
        if (flipRaf) cancelAnimationFrame(flipRaf);
        if (burstRaf) cancelAnimationFrame(burstRaf);
        if (fastPulseRaf) cancelAnimationFrame(fastPulseRaf);
        claudeEngine.stop();
        ro.disconnect();
        if (rootEl.contains(document.activeElement)) {
          try { document.activeElement.blur(); } catch {}
        }
        handle.releasePane?.();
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
      description: b.getAttribute("title") || "",
      disabled: b.disabled,
      _btn: b
    }));
    const currentIndex = Math.max(0, buttons.findIndex((b) => b.getAttribute("aria-checked") === "true"));
    const disabled = seg.getAttribute("aria-disabled") === "true" || buttons.every((b) => b.disabled);
    const modelName = detectCurrentModelLabel(settingEl.closest(".model-route, .menu"));
    const settingsBox = settingEl.closest(".model-route-settings");
    const fastRow = settingsBox?.querySelector('.model-route-setting[data-tone="fast"]') || null;
    const fast = inspectFastSettingRow(fastRow);
    if (fast?.canHideNative && fast.nativeEl) fast.nativeEl.classList.toggle("aes-hidden-native", true);
    seg.classList.toggle("aes-hidden-native", true);
    const icon = settingEl.querySelector(".model-route-setting-icon");
    if (icon) icon.classList.toggle("aes-hidden-native", true);
    const existing = mountedMap.get(settingEl);
    if (existing && existing.el.isConnected) {
      existing.update({ options, currentIndex, disabled, modelName, fast, onSelect: (o) => triggerNativeButton(o._btn) });
      return;
    }
    const widget = createSliderWidget({
      options, currentIndex, disabled, modelName, fast, variant: "inline",
      onSelect: (o) => triggerNativeButton(o._btn)
    });
    settingEl.appendChild(widget.el);
    mountedMap.set(settingEl, widget);
    trace("mount-route-setting", { count: options.length, modelName, hasFast: !!fast?.available });
  }

  function enhanceChatModelEfforts(effortsEl) {
    const chips = [...effortsEl.querySelectorAll('button.chat-picker-chip[role="menuitemradio"]')];
    if (!chips.length) return;
    const options = chips.map((b, i) => ({
      value: b.dataset.value || b.textContent.trim() || String(i),
      label: b.textContent.trim() || String(i),
      description: b.getAttribute("title") || "",
      disabled: b.disabled,
      _btn: b
    }));
    const currentIndex = Math.max(0, chips.findIndex((b) => b.getAttribute("aria-checked") === "true"));
    const disabled = chips.every((b) => b.disabled);
    const modelName = detectCurrentModelLabel(effortsEl.closest(".menu"));
    const fast = findSpeedControlNear(effortsEl);
    const heading = effortsEl.querySelector(".chat-picker-heading");
    const chipsWrap = effortsEl.querySelector(".chat-picker-chips");
    if (heading) heading.classList.toggle("aes-hidden-native", true);
    if (chipsWrap) chipsWrap.classList.toggle("aes-hidden-native", true);
    const existing = mountedMap.get(effortsEl);
    if (existing && existing.el.isConnected) {
      existing.update({ options, currentIndex, disabled, modelName, fast, onSelect: (o) => triggerNativeButton(o._btn) });
      return;
    }
    const widget = createSliderWidget({
      options, currentIndex, disabled, modelName, fast, variant: "inline",
      onSelect: (o) => triggerNativeButton(o._btn)
    });
    effortsEl.appendChild(widget.el);
    mountedMap.set(effortsEl, widget);
    trace("mount-model-picker-efforts", { count: options.length, modelName, hasFast: !!fast?.available });
  }

  function enhanceStandaloneEffortMenu(menuEl) {
    if (menuEl.querySelector(".model-route-models, .model-route-settings, .chat-picker-efforts")) return;
    const items = [...menuEl.querySelectorAll('button[role="menuitemradio"].chat-picker-item')];
    if (items.length === 0 || items.length > 8) return;
    const heading = menuEl.querySelector(".chat-picker-heading")?.textContent?.trim() || "";
    const ariaLabel = menuEl.getAttribute("aria-label") || "";
    const domOptions = items.map((b, i) => ({
      value: b.dataset.value || b.querySelector(".chat-picker-item-label")?.textContent?.trim() || b.textContent.trim() || String(i),
      label: b.querySelector(".chat-picker-item-label")?.textContent?.trim() || b.textContent.trim() || String(i),
      description: b.querySelector(".chat-picker-item-desc, .menu-item-desc")?.textContent?.trim() || b.getAttribute("title") || "",
      disabled: b.disabled,
      _btn: b
    }));
    const looksEffortHeading = /(推理|思考|effort|reasoning)/i.test(`${heading} ${ariaLabel}`);
    if (!looksEffortHeading && !isEffortOptionList(domOptions)) return;

    const openBtn = document.querySelector('button.chat-picker[aria-expanded="true"]');
    const fiberProps = openBtn ? findChatPickerFiberProps(openBtn) : null;
    const options = fiberProps
      ? fiberProps.options.map((o) => ({ value: String(o.value), label: String(o.label || o.value), description: o.description || "", disabled: !!o.disabled }))
      : domOptions;
    const currentIndex = fiberProps
      ? Math.max(0, options.findIndex((o) => o.value === String(fiberProps.value ?? "")))
      : Math.max(0, items.findIndex((b) => b.getAttribute("aria-checked") === "true"));
    const disabled = fiberProps ? !!fiberProps.disabled : items.every((b) => b.disabled);
    const modelName = detectCurrentModelLabel(null);
    const fast = findSpeedControlNear(openBtn || menuEl);
    const onSelect = fiberProps
      ? (opt) => { try { fiberProps.onChange(opt.value); } catch {} }
      : (opt) => triggerNativeButton(opt._btn);

    const headingEl = menuEl.querySelector(".chat-picker-heading");
    if (headingEl) headingEl.classList.toggle("aes-hidden-native", true);
    for (const it of items) it.classList.toggle("aes-hidden-native", true);
    const existing = mountedMap.get(menuEl);
    if (existing && existing.el.isConnected) {
      existing.update({ options, currentIndex, disabled, modelName, fast, onSelect });
      return;
    }
    const widget = createSliderWidget({ options, currentIndex, disabled, modelName, fast, variant: "standalone", onSelect });
    menuEl.appendChild(widget.el);
    mountedMap.set(menuEl, widget);
    trace("mount-standalone-effort-menu", { count: options.length, hasFiber: !!fiberProps, modelName, hasFast: !!fast?.available });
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
    const options = fp.options.map((o) => ({ value: String(o.value), label: String(o.label || o.value), description: o.description || "", disabled: !!o.disabled }));
    const currentIndex = Math.max(0, options.findIndex((o) => o.value === String(fp.value ?? "")));
    const disabled = !!fp.disabled;
    const modelName = detectCurrentModelLabel(menuEl);
    const fast = findSpeedControlNear(openModelBtn || document.body);
    const onSelect = (opt) => { try { fp.onChange(opt.value); } catch {} };
    if (existing && existing.el.isConnected) {
      existing.update({ options, currentIndex, disabled, modelName, fast, onSelect });
      return;
    }
    const widget = createSliderWidget({ options, currentIndex, disabled, modelName, fast, variant: "footer", onSelect });
    modelsBox.appendChild(widget.el);
    mountedMap.set(modelsBox, widget);
    trace("mount-model-menu-footer", { count: options.length, modelName, hasFast: !!fast?.available });
  }

  function cleanupLegacySlider() {
    let hadLegacy = false;
    const legacy = window.__ANTUMI_EFFORT_SLIDER_ACTIVE__;
    if (legacy && typeof legacy.destroy === "function") {
      hadLegacy = true;
      try { legacy.destroy(); } catch {}
    }
    const stray = document.querySelectorAll(".aces-section, .aces-set");
    if (stray.length) {
      hadLegacy = true;
      stray.forEach((el) => el.remove());
    }
    const enhanced = document.querySelectorAll(".aces-enhanced");
    if (enhanced.length) {
      hadLegacy = true;
      enhanced.forEach((el) => el.classList.remove("aces-enhanced"));
    }
    if (hadLegacy) {
      document.querySelectorAll(".chat-picker-suffix").forEach((el) => {
        if (el.style.color) el.style.color = "";
      });
      trace("cleanup-legacy-slider");
    }
  }

  function syncNativeEffortTriggers() {
    const hidden = new Set();
    if (settings.mountInModelMenu) {
      for (const model of document.querySelectorAll('button.chat-picker[data-kind="route-model"]')) {
        if (model.disabled || !hostAllowsControl(model)) continue;
        const effort = findEffortButtonNear(model);
        if (!effort?.props?.options?.length || effort.props.disabled) continue;
        if (isStandaloneEffortButton(effort.button, effort.props)) hidden.add(effort.button);
        const fast = findSpeedControlNear(model);
        if (fast?.available && isStandaloneSpeedButton(fast.nativeEl, true)) {
          hidden.add(fast.nativeEl);
        }
      }
    }
    for (const btn of document.querySelectorAll("[data-aes-replaced]")) {
      if (!hidden.has(btn)) {
        btn.removeAttribute("data-aes-replaced");
        btn.classList.remove("aes-hidden-native");
      }
    }
    for (const btn of hidden) {
      if (!btn.dataset.aesReplaced) btn.dataset.aesReplaced = "1";
      btn.classList.toggle("aes-hidden-native", true);
    }
  }

  function bindModelPane(widget) {
    const root = widget.el;
    const box = root.closest(".model-route-models") || root.closest(".chat-picker-efforts")?.closest(".menu");
    const list = box?.querySelector(":scope > .chat-picker-scroll");
    if (!list || !settings.mountInModelMenu) {
      widget.releasePane?.();
      return;
    }
    const name = detectCurrentModelLabel(box) || "切换模型";
    if (widget.modelList !== list) {
      widget.releasePane?.();
      const readout = root.querySelector(".aes-readout");
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "aes-model-toggle";
      const label = document.createElement("span");
      label.className = "aes-model-name";
      readout.replaceWith(toggle);
      toggle.append(readout, label);
      function showModels(open) {
        box.dataset.aesPane = open ? "models" : "effort";
        toggle.setAttribute("aria-expanded", String(open));
        if (open) {
          const item = list.querySelector('[aria-checked="true"]') || list.querySelector("button");
          (item || box.querySelector("input"))?.focus({ preventScroll: true });
          item?.scrollIntoView({ block: "nearest" });
        } else {
          toggle.focus({ preventScroll: true });
        }
      }
      toggle.onclick = () => showModels(true);
      const pick = (event) => {
        if (event.target.closest('[role="menuitemradio"]:not(:disabled):not([aria-disabled="true"])')) showModels(false);
      };
      const key = (event) => {
        if (box.dataset.aesPane !== "models" || event.isComposing) return;
        if (event.key === "Enter" && event.target.matches("input") && list.querySelector('[role="menuitemradio"]')) {
          requestAnimationFrame(() => {
            if (widget.modelList === list && box.isConnected) showModels(false);
          });
          return;
        }
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        showModels(false);
      };
      list.addEventListener("click", pick, true);
      box.addEventListener("keydown", key, true);
      widget.modelList = list;
      widget.releasePane = () => {
        list.removeEventListener("click", pick, true);
        box.removeEventListener("keydown", key, true);
        delete box.dataset.aesPane;
        toggle.replaceWith(readout);
        widget.modelList = widget.releasePane = null;
      };
      box.dataset.aesPane = "effort";
      if (box.contains(document.activeElement) && !root.contains(document.activeElement)) toggle.focus({ preventScroll: true });
    }
    const label = root.querySelector(".aes-model-name");
    if (label.textContent !== name) {
      label.textContent = name;
      label.parentNode.setAttribute("aria-label", "切换模型：" + name);
    }
  }

function refreshMetrics() {
  document.querySelectorAll(".chat-view[data-conversation-id] .chat-input-card .chat-options").forEach(bar=>{
    let f = getReactFiber(bar);
    // DOM nodes may still point at the previous React tree.
    let top = f;
    while (top?.return) top = top.return;
    if (top?.alternate && top.stateNode?.current === top.alternate) f = f.alternate;
    while (f && f.type?.name !== "ConversationChat") f = f.return;
    const spacer = bar.querySelector(":scope > .chat-dock-spacer");
    let strip = bar.querySelector(":scope > .aes-metrics");
    if (!f || !spacer) { strip?.remove(); return; }
    let turn;
    for (let h=f.memoizedState; h && !turn; h=h.next) {
      const items = h.memoizedState?.[0];
      if (Array.isArray(items)) turn = items.findLast(i=>i?.kind==="turn");
    }
    const {speed,cache} = chatMetrics(turn);
    if (!strip) {
      strip = document.createElement("div");
      strip.className = "aes-metrics";
      strip.style.cssText = "display:flex;align-items:center;min-width:0;flex-wrap:wrap;white-space:nowrap;gap:2px 6px;margin-inline-start:4px;font:inherit";
      strip.innerHTML = '<span></span><span></span>';
    }
    if (spacer.previousElementSibling !== strip) spacer.before(strip);
    const [rate,hit] = strip.children;
    const set = (el,text)=>{ if(el.textContent!==text) el.textContent=text; };
    set(rate,speed+" tok/s");
    rate.title="最近一轮输出 Token ÷ 整轮耗时（含工具等待）";
    set(hit,"·  缓存 "+cache);
    hit.title="最近一轮缓存读取量 ÷ 输入量";
  });
}
  const metricsTimer = setInterval(refreshMetrics, 1000);
  function scanDom() {
    ensureStyles();
    syncNativeEffortTriggers();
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
    activeWidgets.forEach(bindModelPane);
  }

  let destroyed = false;
  let scanQueued = false;
  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      if (destroyed) return;
      try { scanDom(); } catch (err) { trace("scan-error", { msg: String(err) }); }
    });
  }

  function isInternalMutation(m) {
    const t = m.target;
    if (!t || t.nodeType !== 1) return false;
    if (t.closest("[data-aes-widget], .aes-settings-pop, [data-atb-card], .atb-tooltip")) return true;
    if (m.attributeName === "style" && !t.matches(".chat-picker, .chat-speed-toggle")) return true;
    if (t.closest(".menu, .chat-picker, .chat-speed-toggle, .model-route-settings, .chat-picker-efforts")) return false;
    if (m.type === "attributes") return t !== document.documentElement && t !== document.body;
    const relevant = ".menu, .chat-picker, .chat-speed-toggle, .model-route-settings, .chat-picker-efforts, [data-aes-widget]";
    return ![...m.addedNodes, ...m.removedNodes].some(n =>
      n.nodeType === 1 && (n.matches(relevant) || n.querySelector(relevant)));
  }

  const mo = new MutationObserver((records) => {
    for (let i = 0; i < records.length; i++) {
      if (!isInternalMutation(records[i])) { scheduleScan(); return; }
    }
  });
  mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-checked", "aria-disabled", "aria-pressed", "data-on", "data-theme", "data-color-scheme", "class", "disabled", "hidden", "style", "aria-expanded"] });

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
    destroyed = true;
    clearInterval(metricsTimer);
    document.querySelectorAll(".aes-metrics").forEach(el=>el.remove());
    mo.disconnect();
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("pointerdown", onDocPointerDown, true);
    document.removeEventListener("keydown", onDocKeyDown, true);
    closeSettingsPopover();
    for (const w of [...activeWidgets]) w.destroy();
    document.querySelectorAll("[data-aes-replaced]").forEach(el => el.removeAttribute("data-aes-replaced"));
    document.querySelectorAll(".aes-hidden-native").forEach((el) => el.classList.remove("aes-hidden-native"));
    document.getElementById(STYLE_ID)?.remove();
    delete window.__antumiEffortSliderDestroy;
    delete window.__antumiEffortSliderScan;
  };
  window.__antumiEffortSliderScan = scanDom;

  cleanupLegacySlider();
  trace("boot", { version: VERSION });
  scheduleScan();
})(typeof globalThis !== "undefined" ? globalThis : this);
