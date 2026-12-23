(function (root) {
  "use strict";

  const AGENT_THEMES = Object.freeze({
    antigravity: { label: "Antigravity", short: "AG", color: "#38bdf8", bg: "rgba(56,189,248,.18)" },
    codex: { label: "Codex", short: "CD", color: "#22c55e", bg: "rgba(34,197,94,.18)" },
    claude: { label: "Claude", short: "CL", color: "#f97316", bg: "rgba(249,115,22,.18)" },
    deepseek: { label: "DeepSeek", short: "DS", color: "#818cf8", bg: "rgba(129,140,248,.18)" },
    gemini: { label: "Gemini", short: "GM", color: "#60a5fa", bg: "rgba(96,165,250,.18)" },
    kimi: { label: "Kimi", short: "KM", color: "#fb7185", bg: "rgba(251,113,133,.18)" },
    opencode: { label: "OpenCode", short: "OC", color: "#14b8a6", bg: "rgba(20,184,166,.18)" },
    cursor: { label: "Cursor", short: "CR", color: "#eab308", bg: "rgba(234,179,8,.18)" },
    squad: { label: "团队", short: "SQ", color: "#a855f7", bg: "rgba(168,85,247,.18)" },
    task: { label: "任务", short: "TK", color: "#06b6d4", bg: "rgba(6,182,212,.18)" },
    user: { label: "你", short: "你", color: "#94a3b8", bg: "rgba(148,163,184,.18)" },
    unknown: { label: "Agent", short: "AI", color: "#94a3b8", bg: "rgba(148,163,184,.18)" }
  });

  function normAgentKey(raw) {
    const s = String(raw || "").toLowerCase().trim();
    if (!s) return "unknown";
    if (s.includes("antigravity") || s === "agy") return "antigravity";
    if (s.includes("codex") || s.includes("openai") || s.includes("gpt")) return "codex";
    if (s.includes("claude") || s.includes("anthropic")) return "claude";
    if (s.includes("deepseek") || s.includes("dsh")) return "deepseek";
    if (s.includes("gemini")) return "gemini";
    if (s.includes("kimi")) return "kimi";
    if (s.includes("opencode")) return "opencode";
    if (s.includes("cursor")) return "cursor";
    if (s.includes("squad")) return "squad";
    if (s.includes("task")) return "task";
    if (s === "user") return "user";
    return s;
  }

  function getAgentMeta(rawAgent) {
    const s = String(rawAgent || "").toLowerCase().trim();
    if (!s) return AGENT_THEMES.unknown;
    if (AGENT_THEMES[s]) return AGENT_THEMES[s];
    const key = normAgentKey(s);
    if (AGENT_THEMES[key]) return AGENT_THEMES[key];
    const clean = String(rawAgent).trim();
    return { label: clean, short: clean.slice(0, 2).toUpperCase(), color: "#94a3b8", bg: "rgba(148,163,184,.18)" };
  }

  const api = { AGENT_THEMES, normAgentKey, getAgentMeta };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiShared = root.__antumiShared || {};
    root.__antumiShared.agentMeta = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
