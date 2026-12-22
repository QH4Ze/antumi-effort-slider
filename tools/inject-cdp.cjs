"use strict";

const fs = require("node:fs");
const path = require("node:path");

const CLIENT_SRC = path.resolve(__dirname, "..", "lib", "client.js");

function parseArgs(argv) {
  let port = Number(process.env.ANTUMI_CDP_PORT || 9222);
  let uninstall = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--uninstall" || argv[i] === "--eject") uninstall = true;
    else if (argv[i] === "--port" && argv[i + 1]) port = Number(argv[++i]);
  }
  return { port, uninstall };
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
      if (msg.error || msg.result?.exceptionDetails) {
        reject(new Error(JSON.stringify(msg.error || msg.result.exceptionDetails)));
      } else {
        resolve(msg.result?.result?.value);
      }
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
  if (pages.length === 0) {
    throw new Error(`端口 ${port} 未找到 Antumi 窗口，请用 --remote-debugging-port=${port} 启动 Antumi。`);
  }
  const code = uninstall
    ? "typeof window.__antumiEffortSliderDestroy==='function'?(window.__antumiEffortSliderDestroy(),'uninstalled'):'not-loaded'"
    : `${fs.readFileSync(CLIENT_SRC, "utf8")}\n"injected";`;
  for (const p of pages) {
    const out = await evalViaCdp(p.webSocketDebuggerUrl, code);
    console.log(`[CDP] ${p.title || p.url} -> ${out}`);
  }
}

main().catch((err) => {
  console.error(`[Antumi Effort Slider CDP] ${err.message}`);
  process.exit(1);
});
