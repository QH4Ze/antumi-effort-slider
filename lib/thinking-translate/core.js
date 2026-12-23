(function (root) {
  "use strict";

  const DEFAULT_CHANNEL_ID = "default";
  const DEFAULT_CHANNEL = {
    id: DEFAULT_CHANNEL_ID,
    name: "OpenAI 兼容主力渠道",
    baseUrl: "",
    model: ""
  };
  const VALID_MODES = ["off", "machine", "ai"];
  const VALID_AI_SOURCES = ["small-model", "custom"];
  const VALID_TRIGGERS = ["on-finish", "on-expand"];
  const VALID_LAYOUTS = ["immersive", "bilingual"];
  const VALID_STYLES = ["engineering", "concise", "custom"];
  const VALID_LANGUAGES = ["zh-CN", "zh-TW", "en", "ja", "ko"];
  const LANGUAGE_NAMES = {
    "zh-CN": "简体中文",
    "zh-TW": "繁体中文",
    en: "English",
    ja: "日本語",
    ko: "한국어"
  };

  const PLACEHOLDER_PREFIX = "⟪T";
  const PLACEHOLDER_SUFFIX = "⟫";
  const PROTECT_PATTERNS = [
    /`[^`\n]+`/g,
    /https?:\/\/[^\s)>,;]+/g,
    /\b(?:exit(?:\s+code)?|status)\s*[:=]?\s*-?\d+\b/gi,
    /[A-Za-z]:\\(?:[^\\/:*?"<>|\s]+\\)*[^\\/:*?"<>|\s]+(?::\d+(?:-\d+)?)?/g,
    /(?<![\w./-])(?:~|\.{1,2})?\/(?:[\w.@-]+\/)*[\w.@-]+(?:#L\d+(?:-L?\d+)?|:\d+(?:-\d+)?)?/g,
    /\b(?:[\w.-]+\/)+[\w.-]+(?:#L\d+(?:-L?\d+)?|:\d+(?:-\d+)?)?\b/g,
    /\b[\w.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|json|md|css|scss|html|yml|yaml|toml|py|rs|go|java|kt|c|cpp|h|hpp|sh|bash|zsh|ps1|sql|txt|lock|xml|svg|png|jpg|jpeg|webp|vue|svelte|env)\b(?:#L\d+(?:-L?\d+)?|:\d+(?:-\d+)?)?/gi,
    /\blines?\s+\d+(?:\s*[-–]\s*\d+)?\b/gi,
    /\bL\d+(?:-L?\d+)?\b/g,
    /(?:^|(?<=\s))--?[a-zA-Z][a-zA-Z0-9_-]*(?:=[^\s]+)?/g,
    /\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?Z?)?\b/g,
    /\b\d{2}:\d{2}:\d{2}\b/g
  ];
  const PURE_TIMESTAMP_RE = /^[\s[\]()·:-]*(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?)?|\d{1,2}:\d{2}(?::\d{2})?)[\s[\]()·:-]*$/;
  const PURE_PATH_RE = /^(?:[A-Za-z]:\\|~?\/|\.{1,2}\/)[^\s]+$/;
  const PURE_FILE_RE = /^[\w.-]+\.[a-zA-Z0-9]{1,8}$/;

  function normalizeLanguage(to) {
    return VALID_LANGUAGES.includes(to) ? to : "zh-CN";
  }

  function readAntumiTranslateTo() {
    try {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem("antumi.preferences") : null;
      if (!raw) return "zh-CN";
      const parsed = JSON.parse(raw);
      return normalizeLanguage(parsed && parsed.translateTo);
    } catch {
      return "zh-CN";
    }
  }

  function countScripts(text) {
    const prose = String(text || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`[^`]*`/g, " ")
      .replace(/⟪T\d+⟫/g, " ")
      .replace(/https?:\/\/\S+/g, " ")
      .replace(/[A-Za-z]:\\[\w.\\/-]+/g, " ")
      .replace(/(?:~|\.{1,2})?\/[\w./-]+/g, " ");
    return {
      han: (prose.match(/\p{Script=Han}/gu) || []).length,
      kana: (prose.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu) || []).length,
      hangul: (prose.match(/\p{Script=Hangul}/gu) || []).length,
      latin: (prose.match(/[A-Za-z]{2,}/g) || []).length
    };
  }

  function needsThinkingTranslation(text, to, minUnits = 4) {
    const lang = normalizeLanguage(to);
    const { han, kana, hangul, latin } = countScripts(text);
    const total = han + kana + hangul + latin;
    if (total < minUnits) return false;
    switch (lang) {
      case "zh-CN":
      case "zh-TW":
        return (han - kana) / total < 0.5 || kana / total > 0.1;
      case "ja":
        return kana / total < 0.05;
      case "ko":
        return hangul / total < 0.3;
      case "en":
        return latin / total < 0.6;
      default:
        return false;
    }
  }

  function protectToolSummary(text) {
    const tokens = [];
    let masked = String(text || "");
    for (const pattern of PROTECT_PATTERNS) {
      masked = masked.replace(pattern, (match) => {
        if (match.includes(PLACEHOLDER_PREFIX)) return match;
        const id = tokens.length;
        tokens.push(match);
        return `${PLACEHOLDER_PREFIX}${id}${PLACEHOLDER_SUFFIX}`;
      });
    }
    const residual = masked.replace(/⟪T\d+⟫/g, " ").trim();
    const words = residual.match(/[A-Za-z]{2,}/g) || [];
    return { masked, tokens, translatable: words.length >= 2 };
  }

  function restoreProtected(translated, tokens, original) {
    const src = String(original || "");
    const dst = String(translated || "");
    if (!tokens || tokens.length === 0) return dst.trim() || src;
    for (let i = 0; i < tokens.length; i++) {
      if (!dst.includes(`${PLACEHOLDER_PREFIX}${i}${PLACEHOLDER_SUFFIX}`)) return src;
    }
    let output = dst;
    for (let i = 0; i < tokens.length; i++) {
      output = output.split(`${PLACEHOLDER_PREFIX}${i}${PLACEHOLDER_SUFFIX}`).join(tokens[i] || "");
    }
    if (/⟪T\d+⟫/.test(output)) return src;
    return output.trim() || src;
  }

  function shouldSkipSessionTitle(title, to) {
    const trimmed = String(title || "").trim();
    if (!trimmed) return true;
    if (PURE_TIMESTAMP_RE.test(trimmed) || PURE_PATH_RE.test(trimmed) || PURE_FILE_RE.test(trimmed)) return true;
    const protectedTitle = protectToolSummary(trimmed);
    const residual = protectedTitle.masked.replace(/⟪T\d+⟫/g, " ").trim();
    if (!residual) return true;
    return !needsThinkingTranslation(residual, to, 2);
  }

  function alignBilingualParagraphs(source, translated) {
    const src = String(source || "").split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean);
    const dst = String(translated || "").split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean);
    if (src.length === 0 || dst.length === 0) {
      return [{ source: String(source || "").trim(), translated: String(translated || "").trim() }];
    }
    if (src.length === dst.length) {
      return src.map((part, idx) => ({ source: part, translated: dst[idx] || "" }));
    }
    return [{ source: String(source || "").trim(), translated: String(translated || "").trim() }];
  }

  function maskSecretKey(raw) {
    const key = String(raw || "").trim();
    if (key.length <= 8) return "••••";
    const prefixMatch = /^[a-zA-Z0-9]{1,4}-/.exec(key);
    const prefix = prefixMatch ? prefixMatch[0] : key.slice(0, 3);
    return `${prefix}••••${key.slice(-4)}`;
  }

  function maskCustomPrompt(raw) {
    const compact = String(raw || "").replace(/\s+/g, " ").trim();
    const chars = [...compact];
    if (chars.length <= 12) return `${chars.length} 字`;
    return `${chars.slice(0, 6).join("")}••••${chars.slice(-4).join("")}`;
  }

  function hashText(str) {
    const s = String(str || "");
    let h1 = 0x811c9dc5;
    let h2 = 0x1000193;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    }
    return `${h1.toString(36)}_${h2.toString(36)}_${s.length}`;
  }

  function thinkingSettingsSignature(settings, to) {
    const lang = normalizeLanguage(to);
    if (!settings) return `none|${lang}`;
    const channels = Array.isArray(settings.channels) ? settings.channels : [];
    const ch = channels.find((item) => item.id === settings.activeChannelId) || channels[0];
    return [
      settings.mode || "off",
      settings.aiSource || "small-model",
      settings.style || "concise",
      settings.customPromptMask || "",
      ch ? ch.id : "",
      ch ? ch.baseUrl : "",
      ch ? ch.model : "",
      lang
    ].join("|");
  }

  function shouldAutoTranslateReasoning(params) {
    if (!params || params.mode === "off" || params.streaming || params.hasEntry || !params.needsTranslate) return false;
    if (params.open) return true;
    if (params.trigger === "on-finish" && (params.wasStreaming || params.isLatest)) return true;
    return false;
  }

  function sanitizeProxyErrorMessage(text) {
    return String(text || "").replace(/([a-z][a-z0-9+.-]*:\/\/)([^\s/]*@)/gi, "$1***@");
  }

  function trimTrailingSlashes(url) {
    return String(url || "").trim().replace(/\/+$/, "");
  }

  const api = {
    DEFAULT_CHANNEL_ID,
    DEFAULT_CHANNEL,
    VALID_MODES,
    VALID_AI_SOURCES,
    VALID_TRIGGERS,
    VALID_LAYOUTS,
    VALID_STYLES,
    VALID_LANGUAGES,
    LANGUAGE_NAMES,
    normalizeLanguage,
    readAntumiTranslateTo,
    needsThinkingTranslation,
    protectToolSummary,
    restoreProtected,
    shouldSkipSessionTitle,
    alignBilingualParagraphs,
    maskSecretKey,
    maskCustomPrompt,
    hashText,
    thinkingSettingsSignature,
    shouldAutoTranslateReasoning,
    sanitizeProxyErrorMessage,
    trimTrailingSlashes
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiThinkingTranslate = root.__antumiThinkingTranslate || {};
    root.__antumiThinkingTranslate.core = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
