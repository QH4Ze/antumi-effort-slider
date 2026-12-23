(function (root) {
  "use strict";

  const svgUri = (s) => `data:image/svg+xml;utf8,${encodeURIComponent(s)}`;

  const MODEL_ICONS = Object.freeze({
    antigravity: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="ag" x1="0" y1="0" x2="0.15" y2="1"><stop offset="0%" stop-color="#ef4444"/><stop offset="28%" stop-color="#f59e0b"/><stop offset="55%" stop-color="#10b981"/><stop offset="80%" stop-color="#3b82f6"/><stop offset="100%" stop-color="#6366f1"/></linearGradient></defs><rect width="32" height="32" rx="16" fill="#fff"/><path d="M7.5 24c3.6-2.4 5.2-13.5 8.5-15.5 3.3 2 4.9 13.1 8.5 15.5-2.8-1-4.8-6.4-8.5-6.4s-5.7 5.4-8.5 6.4z" fill="url(#ag)"/></svg>'),
    codex: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><path fill="#18181b" d="M23.5 14.2a4.6 4.6 0 0 0-.4-3.8 4.7 4.7 0 0 0-5-2.2 4.6 4.6 0 0 0-3.5-1.5 4.7 4.7 0 0 0-4.5 3.2 4.6 4.6 0 0 0-3.1 2.2 4.7 4.7 0 0 0 .6 5.5 4.6 4.6 0 0 0 .4 3.8 4.7 4.7 0 0 0 5 2.2 4.6 4.6 0 0 0 3.5 1.5 4.7 4.7 0 0 0 4.5-3.2 4.6 4.6 0 0 0 3.1-2.2 4.7 4.7 0 0 0-.6-5.5zm-7 9.6a3.5 3.5 0 0 1-2.2-.8l.1-.1 3.7-2.1a.6.6 0 0 0 .3-.5v-5.2l1.6.9v4.3a3.5 3.5 0 0 1-3.5 3.5zm-7.5-3.2a3.5 3.5 0 0 1-.4-2.3l.1.1 3.7 2.1a.6.6 0 0 0 .6 0l4.5-2.6v1.8l-3.7 2.1a3.5 3.5 0 0 1-4.8-1.2zm-1-8.1a3.5 3.5 0 0 1 1.8-1.5v4.4a.6.6 0 0 0 .3.5l4.5 2.6-1.6.9-3.7-2.1a3.5 3.5 0 0 1-1.3-4.8zm12.8 3-4.5-2.6 1.6-.9 3.7 2.1a3.5 3.5 0 0 1-.5 6.3V16a.6.6 0 0 0-.3-.5zm1.5-2.4-.1-.1-3.7-2.1a.6.6 0 0 0-.6 0l-4.5 2.6v-1.8l3.7-2.1a3.5 3.5 0 0 1 5.2 3.4zm-9.8 3.2-1.6-.9v-4.3a3.5 3.5 0 0 1 5.7-2.7l-.1.1-3.7 2.1a.6.6 0 0 0-.3.5v5.2zm.9-1.8 2-1.2 2 1.2v2.3l-2 1.2-2-1.2v-2.3z"/></svg>'),
    claude: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><g stroke="#d97757" stroke-width="2" stroke-linecap="round"><line x1="16" y1="6.5" x2="16" y2="25.5"/><line x1="6.5" y1="16" x2="25.5" y2="16"/><line x1="9.2" y1="9.2" x2="22.8" y2="22.8"/><line x1="22.8" y1="9.2" x2="9.2" y2="22.8"/><line x1="11.5" y1="7.6" x2="20.5" y2="24.4"/><line x1="24.4" y1="11.5" x2="7.6" y2="20.5"/></g></svg>'),
    gemini: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="gm" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e3a8a"/><stop offset="55%" stop-color="#312e81"/><stop offset="100%" stop-color="#581c87"/></linearGradient></defs><rect width="32" height="32" rx="16" fill="#fff"/><rect x="5" y="5" width="22" height="22" rx="6" fill="url(#gm)"/><path d="M12 11.5l6.5 4.5-6.5 4.5" fill="none" stroke="#60a5fa" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'),
    codebuddy: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><rect x="5.5" y="5.5" width="21" height="21" rx="6" fill="#18181b"/><path d="M11 21c1-3.5 3.5-5.5 6.5-5.5 2 0 3.5 1 4.5 2.5l-2.5 3.5h-8.5z" fill="#fff"/><circle cx="14.5" cy="12" r="2.2" fill="#fff"/><path d="M19.5 10.5l3 2.5-3 2.5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'),
    codearts: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="ca" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#3b82f6"/><stop offset="45%" stop-color="#a855f7"/><stop offset="75%" stop-color="#f97316"/><stop offset="100%" stop-color="#10b981"/></linearGradient></defs><rect width="32" height="32" rx="16" fill="#fff"/><path d="M10 9.5h12l-6 6.5 6 6.5H10l6-6.5z" fill="none" stroke="url(#ca)" stroke-width="2.8" stroke-linejoin="round"/></svg>'),
    trae: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><rect x="6" y="8.5" width="20" height="15" rx="3.5" fill="#18181b"/><rect x="8.5" y="11" width="15" height="10" rx="2" fill="#fff"/><circle cx="13" cy="16" r="1.6" fill="#18181b"/><circle cx="19" cy="16" r="1.6" fill="#18181b"/></svg>'),
    omp: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><path d="M8.5 11.5h15M13 11.5v11.5M19 11.5v11.5" fill="none" stroke="#18181b" stroke-width="2.6" stroke-linecap="round"/></svg>'),
    hermes: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><path d="M10.5 8.5v15M21.5 8.5v15M10.5 16h11" fill="none" stroke="#18181b" stroke-width="3.2" stroke-linecap="square"/></svg>'),
    workbuddy: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><circle cx="16" cy="16" r="10.5" fill="#10b981"/><path d="M9.5 18.5l8-8M13.5 22.5l8-8" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></svg>'),
    minimax: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><path d="M9 22.5V10.5l7 7.5 7-7.5v12" fill="none" stroke="#18181b" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'),
    cursor: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><polygon points="16,6 25,11 25,21 16,26 7,21 7,11" fill="#18181b"/><polygon points="16,6 25,11 16,16 7,11" fill="#3f3f46"/><polygon points="16,16 25,11 25,21 16,26" fill="#e4e4e7"/></svg>'),
    opencode: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><rect x="9" y="7" width="14" height="18" rx="1.5" fill="#18181b"/><rect x="12.5" y="10.5" width="7" height="11" fill="#a1a1aa"/><rect x="12.5" y="15.5" width="7" height="6" fill="#e4e4e7"/></svg>'),
    pi: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><rect x="9" y="8" width="5" height="5" fill="#18181b"/><rect x="14" y="8" width="5" height="5" fill="#18181b"/><rect x="19" y="13" width="4" height="5" fill="#18181b"/><rect x="9" y="13" width="5" height="5" fill="#18181b"/><rect x="9" y="18" width="5" height="6" fill="#18181b"/><rect x="14" y="18" width="5" height="4" fill="#18181b"/></svg>'),
    deepseek: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><path d="M7.5 18.5c2-5.5 7.5-8 13-5.5-1.3 1.2-1.7 2.6-1.1 4.1 1.6.4 3-.1 4.1-1.2-.9 4.5-5.3 7-10.5 6.5-2.6-.2-4.6-1.5-5.5-3.9z" fill="#4f46e5"/><circle cx="17" cy="15" r="1.2" fill="#fff"/></svg>'),
    zcode: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><path d="M9.5 10h13l-13 12h13" fill="none" stroke="#18181b" stroke-width="3" stroke-linecap="square" stroke-linejoin="round"/></svg>'),
    kimi: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><path d="M10.5 9.5v13M20 9.5l-7 6.5 7.5 6.5" fill="none" stroke="#18181b" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="22.5" cy="9.5" r="1.8" fill="#18181b"/></svg>'),
    qoder: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><circle cx="14" cy="15.5" r="5.5" fill="none" stroke="#18181b" stroke-width="2.1"/><circle cx="18" cy="16.5" r="5.5" fill="none" stroke="#18181b" stroke-width="2.1"/></svg>'),
    kiro: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><path d="M10 15a6 6 0 0 1 12 0v8l-3-2-3 2-3-2-3 2z" fill="#18181b"/><circle cx="14" cy="15" r="1.2" fill="#fff"/><circle cx="18" cy="15" r="1.2" fill="#fff"/></svg>'),
    doubao: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="db" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#dbeafe"/><stop offset="100%" stop-color="#bfdbfe"/></linearGradient></defs><rect width="32" height="32" rx="16" fill="url(#db)"/><circle cx="16" cy="13.5" r="5" fill="#1f2937"/><circle cx="16" cy="14" r="3.6" fill="#fde68a"/><path d="M9.5 25c1.2-4 3.8-6 6.5-6s5.3 2 6.5 6" fill="#3b82f6"/></svg>'),
    xiaohuanxiong: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><circle cx="10.5" cy="11" r="2.6" fill="#1e3a8a"/><circle cx="21.5" cy="11" r="2.6" fill="#1e3a8a"/><ellipse cx="16" cy="17" rx="8" ry="6.2" fill="#e2e8f0" stroke="#1e3a8a" stroke-width="1.6"/><ellipse cx="13" cy="16.5" rx="2.3" ry="1.6" fill="#1e3a8a"/><ellipse cx="19" cy="16.5" rx="2.3" ry="1.6" fill="#1e3a8a"/><circle cx="13" cy="16.5" r=".7" fill="#fff"/><circle cx="19" cy="16.5" r=".7" fill="#fff"/><circle cx="16" cy="19.2" r="1.1" fill="#1e3a8a"/></svg>'),
    penguin: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#fff"/><ellipse cx="16" cy="17" rx="6.2" ry="7.8" fill="#18181b"/><ellipse cx="16" cy="18.2" rx="3.8" ry="5.2" fill="#fff"/><circle cx="14.4" cy="12.5" r=".9" fill="#fff"/><circle cx="17.6" cy="12.5" r=".9" fill="#fff"/><polygon points="15,14 17,14 16,15.5" fill="#f59e0b"/></svg>'),
    squad: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#9333ea"/><circle cx="16" cy="12" r="3" fill="#fff"/><circle cx="10.2" cy="19.5" r="2.5" fill="#e9d5ff"/><circle cx="21.8" cy="19.5" r="2.5" fill="#e9d5ff"/><path d="M12.2 18l2.5-3.8M19.8 18l-2.5-3.8" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>'),
    task: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#0891b2"/><path d="M10.5 16.5l3.6 3.6 7.4-7.8" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'),
    default: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#475569"/><path d="M16 8.5l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2z" fill="#fff"/></svg>')
  });

  const VISUAL_RULES = [
    [["antigravity"], MODEL_ICONS.antigravity, "#38bdf8", "rgba(56,189,248,.22)"],
    [["codex", "openai", "gpt"], MODEL_ICONS.codex, "#22c55e", "rgba(34,197,94,.22)"],
    [["claude", "anthropic"], MODEL_ICONS.claude, "#f97316", "rgba(249,115,22,.22)"],
    [["gemini"], MODEL_ICONS.gemini, "#60a5fa", "rgba(96,165,250,.22)"],
    [["codebuddy"], MODEL_ICONS.codebuddy, "#94a3b8", "rgba(148,163,184,.22)"],
    [["codearts"], MODEL_ICONS.codearts, "#a855f7", "rgba(168,85,247,.22)"],
    [["trae"], MODEL_ICONS.trae, "#64748b", "rgba(100,116,139,.22)"],
    [["omp"], MODEL_ICONS.omp, "#64748b", "rgba(100,116,139,.22)"],
    [["hermes"], MODEL_ICONS.hermes, "#64748b", "rgba(100,116,139,.22)"],
    [["workbuddy"], MODEL_ICONS.workbuddy, "#10b981", "rgba(16,185,129,.22)"],
    [["minimax", "mcode"], MODEL_ICONS.minimax, "#64748b", "rgba(100,116,139,.22)"],
    [["cursor"], MODEL_ICONS.cursor, "#94a3b8", "rgba(148,163,184,.22)"],
    [["opencode"], MODEL_ICONS.opencode, "#14b8a6", "rgba(20,184,166,.22)"],
    [["deepseek", "dsh"], MODEL_ICONS.deepseek, "#818cf8", "rgba(129,140,248,.22)"],
    [["zcode"], MODEL_ICONS.zcode, "#64748b", "rgba(100,116,139,.22)"],
    [["kimi"], MODEL_ICONS.kimi, "#fb7185", "rgba(251,113,133,.22)"],
    [["qoder"], MODEL_ICONS.qoder, "#64748b", "rgba(100,116,139,.22)"],
    [["kiro"], MODEL_ICONS.kiro, "#64748b", "rgba(100,116,139,.22)"],
    [["doubao", "豆包"], MODEL_ICONS.doubao, "#3b82f6", "rgba(59,130,246,.22)"],
    [["xiaohuanxiong", "box-agent", "小浣熊"], MODEL_ICONS.xiaohuanxiong, "#1d4ed8", "rgba(29,78,216,.22)"],
    [["penguin"], MODEL_ICONS.penguin, "#64748b", "rgba(100,116,139,.22)"],
    [["squad"], MODEL_ICONS.squad, "#a855f7", "rgba(168,85,247,.22)"],
    [["task"], MODEL_ICONS.task, "#06b6d4", "rgba(6,182,212,.22)"]
  ];

  function getAgentVisual(raw) {
    const s = String(raw || "").toLowerCase();
    for (const [keys, icon, color, bg] of VISUAL_RULES) {
      if (keys.some((k) => s.includes(k))) return { icon, color, bg };
    }
    if (s === "pi" || s.includes("pi-coding")) return { icon: MODEL_ICONS.pi, color: "#64748b", bg: "rgba(100,116,139,.22)" };
    return { icon: MODEL_ICONS.default, color: "#94a3b8", bg: "rgba(148,163,184,.22)" };
  }

  function getModelIconUri(raw) {
    return getAgentVisual(raw).icon;
  }

  const api = { MODEL_ICONS, getAgentVisual, getModelIconUri };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiShared = root.__antumiShared || {};
    root.__antumiShared.modelIcons = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
