"use strict";

const path = require("node:path");
const { collectCollabSnapshot } = require("../lib/collectors/collab-collector.cjs");
const { getOrderedRendererFeatures } = require("../lib/manifest.cjs");
const { buildSharedBundle, buildOrderedFeatureBundles, buildDestroyScript } = require("../lib/runtime/bundle-loader.cjs");

const LIB_DIR = path.resolve(__dirname, "..", "lib");

function parseArgs(argv) {
  let port = Number(process.env.ANTUMI_CDP_PORT || 9222);
  let uninstall = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--uninstall" || argv[i] === "--eject") uninstall = true;
    else if (argv[i] === "--port" && argv[i + 1]) port = Number(argv[++i]);
  }
  return { port, uninstall };
}

function buildUninstallCode(features = getOrderedRendererFeatures()) {
  return `${buildDestroyScript(features)}'uninstalled';`;
}

function buildInjectCode(libDir = LIB_DIR, initialCollabData = collectCollabSnapshot(), features = getOrderedRendererFeatures()) {
  const ordered = buildOrderedFeatureBundles(libDir, features);
  return [
    `window.__antumiAgentHudInitialData=${JSON.stringify(initialCollabData)};`,
    buildSharedBundle(libDir),
    ...ordered.map((f) => f.code),
    `window.__antumiAgentHudPush&&window.__antumiAgentHudPush(window.__antumiAgentHudInitialData);`,
    `"injected";`
  ].filter(Boolean).join("\n;\n");
}

function evalViaCdp(wsUrl, expression) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const id = 1;
    const timer = setTimeout(() => { ws.close(); reject(new Error("CDP evaluate timeout")); }, 10000);
    ws.addEventListener("open", () => {
      ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: false, returnByValue: true } }));
    });
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id !== id) return;
      clearTimeout(timer);
      ws.close();
      if (msg.error || msg.result?.exceptionDetails) reject(new Error(JSON.stringify(msg.error || msg.result.exceptionDetails)));
      else resolve(msg.result?.result?.value);
    });
    ws.addEventListener("error", (err) => {
      clearTimeout(timer);
      reject(err instanceof Error ? err : new Error("CDP WebSocket error"));
    });
  });
}

async function main() {
  const { port, uninstall } = parseArgs(process.argv.slice(2));
  const res = await fetch(`http://127.0.0.1:${port}/json/list`);
  if (!res.ok) throw new Error(`无法连接 CDP 端口 ${port}: HTTP ${res.status}`);
  const targets = await res.json();
  const pages = targets.filter((t) =>
    t.type === "page" && t.webSocketDebuggerUrl &&
    (String(t.title || "").includes("Antumi") || String(t.url || "").startsWith("file://") || /^https?:\/\/(127\.0\.0\.1|localhost)/i.test(String(t.url || "")))
  );
  if (pages.length === 0) throw new Error(`端口 ${port} 未找到 Antumi 窗口，请用 --remote-debugging-port=${port} 启动 Antumi。`);

  const code = uninstall ? buildUninstallCode() : buildInjectCode(LIB_DIR);

  for (const p of pages) {
    const out = await evalViaCdp(p.webSocketDebuggerUrl, code);
    console.log(`[CDP] ${p.title || p.url} -> ${out}`);
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`[Antumi Effort Slider CDP] ${err.message}`);
    process.exit(1);
  });
}

module.exports = { parseArgs, buildUninstallCode, buildInjectCode };
