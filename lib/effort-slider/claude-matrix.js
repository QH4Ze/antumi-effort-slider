(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiEffortSlider.core;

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
      const dt = lastTs ? core.clamp((ts - lastTs) / 1000, 0.001, 0.08) : 0.016;
      lastTs = ts;
      phase += dt * 4.6 * Math.max(0.35, speedMul);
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
          const alpha = core.clamp((wave * 0.48 + twinkle * 0.32 + spark) * density * edgeBoost - 0.14, 0, 0.96);
          if (alpha > 0.09) {
            ctx.fillStyle = alpha > 0.66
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

  const api = { createClaudeMatrixEngine };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiEffortSlider = root.__antumiEffortSlider || {};
    root.__antumiEffortSlider.claudeMatrix = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
