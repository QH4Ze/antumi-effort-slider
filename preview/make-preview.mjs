import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const clientJs = fs.readFileSync(path.join(rootDir, "lib", "client.js"), "utf8");
const tokenBoardJs = fs.readFileSync(path.join(rootDir, "lib", "token-board.js"), "utf8");
const outPath = path.join(__dirname, "index.html");

function buildDemoSnapshot() {
  const now = new Date();
  const projects = ["小程序", "Codex Enhanced", "Antumi", "比赛", "杂项"];
  const models = [
    "Gemini 4 Neon (Medium)",
    "Gemini Neon (High)",
    "Gemini 4 Neon (XHigh)",
    "Gemini Neon (XHigh)",
    "Gemini 4 Neon (High)",
    "Gemini 4 Hydrogen (Medium)",
    "Claude Opus 5.5 (High)",
    "GPT-6-Luna · Codex (Medium)"
  ];
  const rows = [];
  const sessions = [];
  for (let i = 29; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const day = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    const wave = (Math.sin(i * 0.7) + 1.15) * (i % 5 === 0 ? 1.8 : i % 3 === 0 ? 0.35 : 0.9);
    if (i % 7 === 4) continue;
    for (let k = 0; k < 3; k++) {
      const m = (i + k * 2) % models.length;
      const p = (i + k) % projects.length;
      const inp = Math.round(wave * (14 - k * 3.5) * 1e6 * (0.65 + ((i * 7 + k * 3) % 5) * 0.14));
      const out = Math.round(inp * 0.011);
      const cr = Math.round(inp * (0.91 + (k % 2) * 0.04));
      const n = Math.max(2, Math.round(inp / 115000));
      rows.push({ d: day, p, m, a: m >= 6 ? "claude" : "antigravity", in: inp, out, cr, cw: 0, n, sub: k === 2 ? Math.round((inp + out) * 0.25) : 0 });
      sessions.push([day, p, `demo-${day}-${p}-${k}`]);
    }
  }
  const nowMs = now.getTime();
  return {
    version: 1,
    generatedAt: nowMs,
    dbExists: true,
    projects,
    models,
    rows,
    sessions,
    quotas: [
      { agent: "antigravity", account: "default", windowKind: "session", group: null, used: 44, remaining: 56, resetAt: nowMs + 112 * 60000, identity: "demo@example.com" },
      { agent: "antigravity", account: "default", windowKind: "session", group: "Orchestrator (Neon)", used: 44, remaining: 56, resetAt: nowMs + 112 * 60000, identity: "demo@example.com" },
      { agent: "antigravity", account: "default", windowKind: "session", group: "Claude and GPT models", used: 0, remaining: 100, resetAt: nowMs + 297 * 60000, identity: "demo@example.com" },
      { agent: "codex", account: "default", windowKind: "weekly", group: null, used: 63, remaining: 37, resetAt: nowMs + 96 * 3600000, identity: "demo@example.com" }
    ]
  };
}
const demoSnapshotJson = JSON.stringify(buildDemoSnapshot());

const html = `<!doctype html>
<html lang="zh-CN" data-theme="dark">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Antumi Effort Slider · 交互预览</title>
<style>
  :root{--bg:#101218;--panel:#181b23;--border:rgba(255,255,255,.1);--text:#eef2f7;--sub:#94a3b8;--item-hover:rgba(255,255,255,.06);--accent:#6366f1}
  html[data-theme="light"]{--bg:#f4f6fb;--panel:#ffffff;--border:rgba(15,23,42,.12);--text:#151923;--sub:#64748b;--item-hover:rgba(15,23,42,.05)}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;background:var(--bg);color:var(--text);font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:28px 20px;display:flex;flex-direction:column;align-items:center;gap:20px}
  .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center}
  .pill{border:1px solid var(--border);background:var(--panel);color:var(--text);padding:6px 12px;border-radius:8px;cursor:pointer;font:inherit}
  .pill.is-on{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 18%,var(--panel))}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:20px;width:min(960px,100%)}
  .card{background:var(--panel);border:1px solid var(--border);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:12px;box-shadow:0 16px 36px rgba(0,0,0,.18)}
  .card h2{margin:0;font-size:13.5px;display:flex;justify-content:space-between;align-items:center}
  .hint{font-size:11.5px;color:var(--sub);margin:0}
  .menu{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:6px}
  .model-route-models{display:flex;flex-direction:column;gap:8px}
  .chat-picker-scroll{display:flex;flex-direction:column;gap:3px}
  .menu-item{display:flex;align-items:center;justify-content:space-between;width:100%;border:none;background:transparent;color:var(--text);padding:7px 10px;border-radius:8px;cursor:pointer;font:inherit;text-align:left}
  .menu-item:hover{background:var(--item-hover)}
  .menu-item[aria-checked="true"]{background:color-mix(in srgb,var(--accent) 15%,transparent);font-weight:600}
  .model-route-settings{padding-top:6px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:8px}
  .chat-picker-heading{font-size:11.5px;color:var(--sub);padding:2px 6px}
  .toolbar-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border:1px solid var(--border);border-radius:10px;background:rgba(128,136,155,.06);font-size:12px}
  .tool-button{border:1px solid var(--border);background:var(--panel);color:var(--text);padding:4px 10px;border-radius:7px;cursor:pointer;font:inherit;font-size:11.5px}
  .tool-button[aria-pressed="true"]{border-color:#38bdf8;color:#38bdf8;background:rgba(56,189,248,.14)}
  .log{width:min(960px,100%);background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:10px 14px;font-family:ui-monospace,Consolas,monospace;font-size:12px;color:var(--sub)}
</style>
</head>
<body>
  <div class="bar">
    <button class="pill is-on" id="themeBtn">切换主题：暗色</button>
    <button class="pill is-on" data-preset="codex">GPT-5.3 Astra (5档+持续+Fast · Codex)</button>
    <button class="pill" data-preset="claude">Claude Opus 4.6 (4档+Fast · Claude)</button>
    <button class="pill" data-preset="gemini">Gemini 2.5 Pro (4档 · Codex)</button>
    <button class="pill" data-preset="locked">单档锁定模型</button>
  </div>

  <section class="card" style="width:min(960px,100%)">
    <h2><span>0. 新建会话首页 · 每日 Token 用量统计表（.chat-draft-start）</span></h2>
    <p class="hint">支持 概览 / 模型（每日堆叠柱状图+趋势折线+悬浮明细） / 模型配额、按项目筛选与 全部 / 30 天 / 7 天 切换。</p>
    <div class="chat-draft-start" style="display:flex;flex-direction:column;align-items:center;gap:10px" data-atb-host="1"></div>
  </section>

  <div class="grid">
    <section class="card">
      <h2><span>1. 路由弹窗模拟（.model-route-settings）</span></h2>
      <p class="hint">右侧 ∞ 独立按钮切换持续模式，左上 ⚡ 按钮开启 Fast 模式粒子加速，右键打开设置。</p>
      <div class="menu model-route" role="menu">
        <div class="model-route-models">
          <div class="chat-picker-scroll" id="mockModelList"></div>
          <div class="model-route-settings" id="mockRouteSettings">
            <div class="model-route-setting" id="mockRouteSetting">
              <span id="mock-effort" class="model-route-setting-icon" aria-label="推理强度"></span>
              <div class="segmented" role="radiogroup" id="mockSegmented"></div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="card chat-options-bar">
      <h2><span>2. 工具栏独立推理弹窗（ChatPicker）</span></h2>
      <p class="hint">模拟拆分工具栏：与原生闪电速度按钮双向同步。</p>
      <div class="toolbar-row" id="mockToolbarRow">
        <span id="mockToolbarLabel">工具栏状态：—</span>
        <button type="button" class="tool-button chat-speed-toggle" id="mockSpeedToggle" aria-pressed="false" data-tooltip="Fast · 1.5 倍速度，用量更多">⚡ Fast</button>
      </div>
      <div class="menu" role="menu" aria-label="推理强度" id="mockStandaloneMenu">
        <div class="chat-picker-heading">推理强度</div>
      </div>
    </section>
  </div>

  <div class="log" id="logBox">事件日志：等待交互…（提示：点击右侧 ∞ 进入持续模式，点击左上 ⚡ 开启 Fast 粒子加速，右键滑条打开设置）</div>

  <script>
  const PRESETS = {
    codex: {
      model: "GPT-5.3 Astra",
      efforts: [
        { v: "low", l: "轻度" },
        { v: "medium", l: "中" },
        { v: "high", l: "高" },
        { v: "xhigh", l: "极高" },
        { v: "max", l: "Max" },
        { v: "persistent", l: "持续", d: "持续工作，可能连续跑数小时，用量会很大" }
      ],
      cur: "max",
      supportsFast: true
    },
    claude: {
      model: "Claude Opus 4.6",
      efforts: [
        { v: "low", l: "Low" },
        { v: "medium", l: "Medium" },
        { v: "high", l: "High" },
        { v: "max", l: "Max" }
      ],
      cur: "high",
      supportsFast: true
    },
    gemini: {
      model: "Gemini 2.5 Pro",
      efforts: [
        { v: "low", l: "Low" },
        { v: "medium", l: "Medium" },
        { v: "high", l: "High" },
        { v: "xhigh", l: "Extra" }
      ],
      cur: "xhigh",
      supportsFast: false
    },
    locked: {
      model: "GPT-OSS 120B",
      efforts: [{ v: "default", l: "固定默认" }],
      cur: "default",
      supportsFast: false
    }
  };

  let state = { preset: "codex", effort: "max", fast: false };
  const logBox = document.getElementById("logBox");
  const log = (msg) => { logBox.textContent = "事件日志：" + new Date().toLocaleTimeString() + " · " + msg; };

  function renderMockDom() {
    const p = PRESETS[state.preset];
    const list = document.getElementById("mockModelList");
    list.innerHTML = "";
    for (const [k, item] of Object.entries(PRESETS)) {
      const b = document.createElement("button");
      b.type = "button";
      b.role = "menuitemradio";
      b.className = "menu-item chat-picker-item";
      b.setAttribute("aria-checked", String(k === state.preset));
      b.innerHTML = '<span class="chat-picker-item-label">' + item.model + '</span>';
      b.onclick = () => switchPreset(k);
      list.appendChild(b);
    }

    const seg = document.getElementById("mockSegmented");
    seg.innerHTML = "";
    for (const ef of p.efforts) {
      const b = document.createElement("button");
      b.type = "button";
      b.role = "radio";
      b.dataset.value = ef.v;
      b.textContent = ef.l;
      if (ef.d) b.title = ef.d;
      b.setAttribute("aria-checked", String(ef.v === state.effort));
      b.onclick = () => {
        state.effort = ef.v;
        log("路由弹窗切换 -> " + p.model + " [" + ef.l + "]");
        renderMockDom();
      };
      seg.appendChild(b);
    }

    const routeSettings = document.getElementById("mockRouteSettings");
    routeSettings.querySelectorAll('.model-route-setting[data-tone="fast"]').forEach((n) => n.remove());
    if (p.supportsFast) {
      const fastRow = document.createElement("div");
      fastRow.className = "model-route-setting";
      fastRow.setAttribute("data-tone", "fast");
      if (state.fast) fastRow.setAttribute("data-on", "true");
      fastRow.innerHTML = '<span class="model-route-setting-label">Fast</span><label class="switch" title="1.5 倍速度，用量更多"><input type="checkbox" role="switch" /></label>';
      const input = fastRow.querySelector("input");
      input.checked = state.fast;
      input.addEventListener("change", () => {
        state.fast = input.checked;
        log("Fast 模式 -> " + (state.fast ? "已开启 (1.5x 粒子加速)" : "已关闭"));
        renderMockDom();
      });
      routeSettings.appendChild(fastRow);
    }

    const toolbarLabel = document.getElementById("mockToolbarLabel");
    const curOpt = p.efforts.find((e) => e.v === state.effort) || p.efforts[0];
    toolbarLabel.textContent = p.model + " · " + (curOpt?.l || "—") + (p.supportsFast && state.fast ? " · ⚡ Fast" : "");
    const speedBtn = document.getElementById("mockSpeedToggle");
    speedBtn.style.display = p.supportsFast ? "" : "none";
    speedBtn.setAttribute("aria-pressed", String(p.supportsFast && state.fast));
    speedBtn.onclick = () => {
      if (!p.supportsFast) return;
      state.fast = !state.fast;
      log("工具栏 Fast 切换 -> " + (state.fast ? "已开启 (1.5x 粒子加速)" : "已关闭"));
      renderMockDom();
    };

    const sm = document.getElementById("mockStandaloneMenu");
    sm.querySelectorAll('button[role="menuitemradio"]').forEach((n) => n.remove());
    for (const ef of p.efforts) {
      const b = document.createElement("button");
      b.type = "button";
      b.role = "menuitemradio";
      b.className = "menu-item chat-picker-item";
      b.dataset.value = ef.v;
      if (ef.d) b.title = ef.d;
      b.setAttribute("aria-checked", String(ef.v === state.effort));
      b.innerHTML = '<span class="chat-picker-item-label">' + ef.l + '</span>';
      b.onclick = () => {
        state.effort = ef.v;
        log("独立推理弹窗切换 -> " + p.model + " [" + ef.l + "]");
        renderMockDom();
      };
      sm.appendChild(b);
    }

    if (typeof window.__antumiEffortSliderScan === "function") window.__antumiEffortSliderScan();
  }

  function switchPreset(key) {
    state.preset = key;
    state.effort = PRESETS[key].cur;
    if (!PRESETS[key].supportsFast) state.fast = false;
    document.querySelectorAll("[data-preset]").forEach((b) => b.classList.toggle("is-on", b.dataset.preset === key));
    log("切换模型 -> " + PRESETS[key].model);
    renderMockDom();
  }

  document.querySelectorAll("[data-preset]").forEach((b) => b.addEventListener("click", () => switchPreset(b.dataset.preset)));
  const themeBtn = document.getElementById("themeBtn");
  themeBtn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    themeBtn.textContent = "切换主题：" + (next === "dark" ? "暗色" : "亮色");
  });

  renderMockDom();
  </script>
  <script>
window.__antumiTokenBoardInitialData = ${demoSnapshotJson};
${clientJs}
${tokenBoardJs}
  </script>
</body>
</html>
`;

fs.writeFileSync(outPath, html, "utf8");
console.log(`Generated preview: ${outPath} (${Buffer.byteLength(html)} bytes)`);
