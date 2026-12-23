(function (root) {
  "use strict";

  const VERSION = "2.0.1";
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
    const pos = clamp(pct, 0, 1) * (count - 1);
    let target = clamp(currentIndex, 0, count - 1);
    const hyst = 1 / 3;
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
    return /\b(claude|opus|sonnet|haiku)\b|claude/i.test(String(modelName || "").toLowerCase()) ? "claude" : "codex";
  }

  function isPersistentOption(option) {
    return /\bpersistent\b|持续/i.test(`${option?.value || ""} ${option?.label || ""}`.toLowerCase().trim());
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
    if (/\bpersistent\b|持续/i.test(`${val} ${low}`)) return "Persistent";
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

  function resolveTriggerEffortBadge(options, value, fallbackLabel) {
    const isDefaultLike = (v, l) => /^(default|auto|默认|固定默认|自动)$/i.test(String(v || "").trim()) || /^(default|auto|默认|固定默认|自动)$/i.test(String(l || "").trim());
    const valStr = value === undefined || value === null ? "" : String(value).trim();
    if (Array.isArray(options) && options.length > 0) {
      let idx = valStr ? options.findIndex((o) => String(o?.value ?? "").trim() === valStr) : -1;
      if (idx === -1 && !valStr) idx = options.findIndex((o) => String(o?.value ?? "").trim() === "");
      if (idx >= 0) {
        const opt = options[idx];
        const label = String(opt?.label || "").trim() || formatEffortLabel(opt);
        if (!label) return null;
        return { label, tier: isDefaultLike(opt?.value, label) ? "default" : classifyEffortTier(opt, idx, options.length) };
      }
    }
    const fb = String(fallbackLabel || "").trim();
    if (!fb) return null;
    const tier = isDefaultLike("", fb) ? "default" : classifyEffortTier({ value: valStr, label: fb }, 0, Array.isArray(options) && options.length > 0 ? options.length : 4);
    return { label: fb, tier };
  }

  function computeFlowSpeedMultiplier(tier, isFast, motionMode) {
    if (motionMode === "minimal") return 0;
    const base = { low: 0.55, medium: 1.0, high: 1.65, extra: 2.35, persistent: 1.9 }[tier] || 1.0;
    return Number((base * (motionMode === "fast" ? 1.25 : 1.0) * (isFast ? 2.4 : 1.0)).toFixed(3));
  }

  function generateStardustSeeds(n = 28) {
    const phi = 0.6180339887498949;
    const out = [];
    for (let i = 0; i < n; i++) {
      const bright = i % 5 === 0;
      out.push({
        x: ((i + 0.5) * phi) % 1,
        y: ((i * 7 + 2) % 13) / 12,
        size: bright ? 2.4 + (i % 3) * 0.45 : 1.1 + ((i * 5) % 4) * 0.38,
        delay: -((i * 0.43) % 4.6),
        dur: 2.4 + ((i * 3) % 6) * 0.45,
        dy: (((i * 11) % 7) - 3) * 1.6,
        opacity: bright ? 0.96 : 0.48 + ((i * 3) % 5) * 0.1,
        bright,
        mode: i % 3 === 0 ? "twinkle" : "flow"
      });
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
    const rows = Array.isArray(models) && models.length ? models : [];
    const output = turn?.usage?.output ?? (rows.length ? rows.reduce((n, m) => n + (Number(m?.output) || 0), 0) : null);
    const input = rows.reduce((n, m) => n + (Number(m?.input) || 0), 0);
    const read = rows.reduce((n, m) => n + (Number(m?.cacheRead) || 0), 0);
    const speed = Number.isFinite(output) && turn?.durationMs > 0 ? (output * 1000 / turn.durationMs).toFixed(1) : "—";
    const cache = input > 0 && rows.every((m) => Number.isFinite(m?.cacheRead)) ? `${(100 * read / input).toFixed(1)}%` : "—";
    return { speed, cache };
  }

  const core = {
    VERSION, STORAGE_KEY, STYLE_ID, DEFAULT_SETTINGS,
    clamp, pctFromIndex, indexFromPct, detentTargetIndex,
    motionStep, detectSkinFamily, isPersistentOption, splitEffortOptions,
    formatEffortLabel, classifyEffortTier, resolveTriggerEffortBadge, computeFlowSpeedMultiplier,
    generateStardustSeeds, isEffortOptionList, isSpeedOptionList,
    isStandaloneEffortTriggerMeta, isStandaloneSpeedTriggerMeta, parseSettings, chatMetrics
  };

  if (typeof module !== "undefined" && module.exports) module.exports = core;
  if (root) {
    root.__antumiEffortSliderCore = core;
    root.__antumiEffortSlider = root.__antumiEffortSlider || {};
    root.__antumiEffortSlider.core = core;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
