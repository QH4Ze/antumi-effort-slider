(function (root) {
  "use strict";

  function isDarkTheme() {
    if (typeof document === "undefined") return true;
    const html = document.documentElement;
    const explicit = html?.dataset?.theme || html?.getAttribute("data-color-scheme") || "";
    if (/dark/i.test(explicit)) return true;
    if (/light/i.test(explicit)) return false;
    try {
      const bg = getComputedStyle(document.body || html).backgroundColor || "";
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) return (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255 < 0.5;
    } catch {}
    return typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : true;
  }

  function detectThemeMode() {
    return isDarkTheme() ? "dark" : "light";
  }

  const api = { isDarkTheme, detectThemeMode };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiShared = root.__antumiShared || {};
    root.__antumiShared.theme = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
