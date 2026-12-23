import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const core = require("../lib/thinking-translate/core.js");
const { ThinkingTranslateCache } = require("../lib/thinking-translate/cache.cjs");
const engine = require("../lib/thinking-translate/engine.cjs");
const { ThinkingTranslateService } = require("../lib/thinking-translate/service.cjs");
const { createThinkingTranslateServer, TOKEN_HEADER } = require("../lib/thinking-translate/server.cjs");
const bridgeMod = require("../lib/thinking-translate/bridge.js");
const bundleLoader = require("../lib/runtime/bundle-loader.cjs");

function makeStreamResponse(chunks, contentType = "text/event-stream") {
  let idx = 0;
  const enc = new TextEncoder();
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    headers: { get: (name) => (String(name).toLowerCase() === "content-type" ? contentType : null) },
    body: {
      getReader() {
        return {
          async read() {
            if (idx >= chunks.length) return { value: undefined, done: true };
            return { value: enc.encode(chunks[idx++]), done: false };
          },
          releaseLock() {}
        };
      }
    },
    async json() { return {}; },
    async text() { return chunks.join(""); }
  };
}

function makeJsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: { get: (name) => (String(name).toLowerCase() === "content-type" ? "application/json" : null) },
    body: null,
    async json() { return data; },
    async text() { return typeof data === "string" ? data : JSON.stringify(data); }
  };
}

test("thinking-translate core protects paths/flags/exit-codes, aligns bilingual paragraphs, and masks secrets", () => {
  assert.equal(core.needsThinkingTranslation("Inspect the cache implementation and check edge cases.", "zh-CN"), true);
  assert.equal(core.needsThinkingTranslation("已经检查完缓存逻辑，无需重复翻译。", "zh-CN"), false);

  const orig = "Inspect C:\\Users\\dev\\app.ts:12-30 with --dry-run and exit code 1";
  const prot = core.protectToolSummary(orig);
  assert.equal(prot.translatable, true);
  assert.ok(prot.tokens.includes("C:\\Users\\dev\\app.ts:12-30"));
  assert.ok(prot.tokens.includes("--dry-run"));
  assert.ok(prot.tokens.some((t) => /exit code 1/i.test(t)));

  const restored = core.restoreProtected(prot.masked.replace("Inspect", "检查").replace("with", "使用").replace("and", "并返回"), prot.tokens, orig);
  assert.ok(restored.includes("C:\\Users\\dev\\app.ts:12-30"));
  assert.ok(restored.includes("--dry-run"));
  assert.equal(core.restoreProtected("占位符丢失", prot.tokens, orig), orig);

  assert.equal(core.shouldSkipSessionTitle("2026-12-23 12:30:00", "zh-CN"), true);
  assert.equal(core.shouldSkipSessionTitle("lib/runtime/main-loader.cjs", "zh-CN"), true);
  assert.equal(core.shouldSkipSessionTitle("Fix streaming translation bridge", "zh-CN"), false);

  const pairs = core.alignBilingualParagraphs("Para one.\n\nPara two.", "第一段。\n\n第二段。");
  assert.deepEqual(pairs, [
    { source: "Para one.", translated: "第一段。" },
    { source: "Para two.", translated: "第二段。" }
  ]);
  const fallbackPairs = core.alignBilingualParagraphs("A\n\nB", "合并译文");
  assert.equal(fallbackPairs.length, 1);

  assert.equal(core.maskSecretKey("sk-1234567890VnBY"), "sk-••••VnBY");
  assert.equal(core.maskSecretKey("short"), "••••");
  assert.equal(core.maskCustomPrompt("简洁翻译"), "4 字");
  assert.ok(core.maskCustomPrompt("请保留技术术语并采用极简工程风格输出中文").includes("••••"));

  assert.equal(core.shouldAutoTranslateReasoning({ mode: "off", trigger: "on-finish", streaming: false, wasStreaming: true, isLatest: true, open: true, hasEntry: false, needsTranslate: true }), false);
  assert.equal(core.shouldAutoTranslateReasoning({ mode: "machine", trigger: "on-expand", streaming: false, wasStreaming: true, isLatest: true, open: false, hasEntry: false, needsTranslate: true }), false);
  assert.equal(core.shouldAutoTranslateReasoning({ mode: "machine", trigger: "on-finish", streaming: false, wasStreaming: false, isLatest: true, open: false, hasEntry: false, needsTranslate: true }), true);
});

test("thinking-translate cache persists rows in standalone sqlite and cleans up on close", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-tt-cache-"));
  const dbPath = path.join(tmpDir, "thinking-translate-cache.db");
  try {
    const cache = new ThinkingTranslateCache(dbPath);
    assert.equal(cache.count(), 0);
    assert.equal(fs.existsSync(dbPath), false);

    cache.set("k1", "reasoning", "zh-CN", "译文一", "gpt-4o-mini");
    cache.set("k2", "tool-summary", "zh-CN", "译文二", null);
    assert.equal(cache.count(), 2);
    assert.deepEqual(cache.get("k1"), { translated: "译文一", model: "gpt-4o-mini" });
    cache.close();

    const reopened = new ThinkingTranslateCache(dbPath);
    assert.equal(reopened.count(), 2);
    assert.deepEqual(reopened.get("k2"), { translated: "译文二", model: null });
    assert.equal(reopened.clear(), 0);
    assert.equal(reopened.count(), 0);
    reopened.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("thinking-translate engine handles machine fallback, OpenAI SSE streaming, model listing, and proxy resolution", async () => {
  const calls = [];
  const fallbackFetch = async (url) => {
    calls.push(url);
    if (url.includes("translate.googleapis.com")) return makeJsonResponse("rate limited", 429);
    return makeJsonResponse({ responseData: { translatedText: "备用译文" } });
  };
  const fallbackOut = await engine.translateMachine("Hello world", "zh-CN", fallbackFetch);
  assert.equal(fallbackOut, "备用译文");
  assert.equal(calls.length, 2);

  const chunks = [];
  const sseFetch = async (url, init) => {
    assert.ok(url.endsWith("/chat/completions"));
    assert.equal(init.headers.authorization, "Bearer sk-secret-123456");
    return makeStreamResponse([
      'data: {"choices":[{"delta":{"content":"第一"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"部分"}}]}\n\n',
      "data: [DONE]\n\n"
    ]);
  };
  const streamed = await engine.requestCustomChannel({
    baseUrl: "https://api.example.com/v1/",
    apiKey: "sk-secret-123456",
    model: "deepseek-chat",
    system: "sys",
    user: "usr",
    stream: true,
    onChunk: (delta, acc) => chunks.push({ delta, acc }),
    fetchImpl: sseFetch
  });
  assert.equal(streamed, "第一部分");
  assert.ok(chunks.length >= 1);
  assert.equal(chunks[chunks.length - 1].acc, "第一部分");

  const modelsRes = await engine.fetchCustomModels("https://api.example.com/v1", "sk-secret", async () =>
    makeJsonResponse({ data: [{ id: "gpt-4o-mini" }, { id: "claude-haiku" }, { id: "gpt-4o-mini" }] })
  );
  assert.deepEqual(modelsRes, { ok: true, models: ["claude-haiku", "gpt-4o-mini"], message: null });

  const envProxy = engine.resolveExplicitProxy("https://api.openai.com/v1", {
    env: { HTTPS_PROXY: "http://user:pass@127.0.0.1:7890", NO_PROXY: "internal.local" },
    proxyConfig: null
  });
  assert.equal(envProxy.proxyUrl, "http://user:pass@127.0.0.1:7890");
  assert.equal(envProxy.source, "env");
  assert.equal(engine.redactError("failed via http://alice:secret@127.0.0.1:7890 with sk-abc", "sk-abc"), "failed via http://***@127.0.0.1:7890 with ***");

  const bypassed = engine.resolveExplicitProxy("https://svc.internal.local/v1", {
    env: { HTTPS_PROXY: "http://127.0.0.1:7890", NO_PROXY: "internal.local" },
    proxyConfig: null
  });
  assert.equal(bypassed.proxyUrl, null);

  const seenThinkingFlags = [];
  const strictFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    seenThinkingFlags.push(Boolean(body.thinking));
    if (body.thinking) return makeJsonResponse({ error: "unknown field thinking" }, 400);
    return makeJsonResponse({ choices: [{ message: { content: "自动降级成功" } }] });
  };
  const fallbackText = await engine.requestCustomChannel({
    baseUrl: "https://strict-openai.example.com/v1",
    apiKey: "sk-strict",
    model: "gpt-4o-mini",
    system: "sys",
    user: "usr",
    stream: false,
    fetchImpl: strictFetch
  });
  assert.equal(fallbackText, "自动降级成功");
  assert.deepEqual(seenThinkingFlags, [true, false]);
  await engine.requestCustomChannel({
    baseUrl: "https://strict-openai.example.com/v1",
    apiKey: "sk-strict",
    model: "gpt-4o-mini",
    system: "sys",
    user: "usr2",
    stream: false,
    fetchImpl: strictFetch
  });
  assert.deepEqual(seenThinkingFlags, [true, false, false]);
});

test("thinking-translate service isolates secrets, blocks key forwarding on baseUrl change, and caches translations", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-tt-svc-"));
  let upstreamCount = 0;
  try {
    const svc = new ThinkingTranslateService({
      extDir: tmpDir,
      fetchImpl: async (url) => {
        upstreamCount++;
        if (url.includes("translate.googleapis.com")) return makeJsonResponse([[["检查完成。", "Check completed."]]]);
        return makeJsonResponse({ choices: [{ message: { content: "连接检测通过。" } }] });
      },
      proxyDetector: async () => ({ effectiveProxy: null, source: "direct", ok: true, message: "直连" })
    });

    const saved = svc.saveChannel({
      id: "default",
      name: "主力渠道",
      baseUrl: "https://api.example.com/v1",
      model: "gpt-4o-mini",
      apiKey: "sk-super-secret-9999"
    });
    assert.equal(saved.settings.channels[0].hasKey, true);
    assert.equal(saved.settings.channels[0].keyMask, "sk-••••9999");

    const cfgRaw = fs.readFileSync(path.join(tmpDir, "thinking-translate.json"), "utf8");
    assert.equal(cfgRaw.includes("sk-super-secret-9999"), false);

    assert.throws(() => svc.saveChannel({
      id: "default",
      name: "主力渠道",
      baseUrl: "https://evil.example.com/v1",
      model: "gpt-4o-mini"
    }), /修改接口地址后需重新填写 API Key/);

    svc.updateSettings({ mode: "machine", customPrompt: "只保留关键结论，输出简洁中文" });
    const st = svc.getState();
    assert.equal(st.settings.hasCustomPrompt, true);
    assert.equal(fs.readFileSync(path.join(tmpDir, "thinking-translate.json"), "utf8").includes("只保留关键结论"), false);

    const first = await svc.translate({ kind: "reasoning", text: "Check completed with all tests passing.", to: "zh-CN" });
    assert.equal(first.cached, false);
    assert.equal(first.text, "检查完成。");
    const second = await svc.translate({ kind: "reasoning", text: "Check completed with all tests passing.", to: "zh-CN" });
    assert.equal(second.cached, true);
    assert.equal(upstreamCount, 1);

    const batch = await svc.translateBatch({
      kind: "tool-summary",
      to: "zh-CN",
      items: [
        { key: "0", text: "Read lib/manifest.cjs and verify entries" },
        { key: "1", text: "lib/manifest.cjs" }
      ]
    });
    assert.equal(batch.results["1"], "lib/manifest.cjs");
    assert.equal(batch.results["0"], "Read lib/manifest.cjs and verify entries");

    const svcPreserve = new ThinkingTranslateService({
      extDir: tmpDir,
      memoryCache: true,
      fetchImpl: async () => makeJsonResponse([[["读取 ⟪T0⟫ 并校验条目", "Read ⟪T0⟫ and verify entries"]]])
    });
    svcPreserve.updateSettings({ mode: "machine" });
    const restoredBatch = await svcPreserve.translateBatch({
      kind: "tool-summary",
      to: "zh-CN",
      items: [{ key: "0", text: "Read lib/manifest.cjs and verify entries" }]
    });
    assert.equal(restoredBatch.results["0"], "读取 lib/manifest.cjs 并校验条目");
    svcPreserve.close();

    const diag = await svc.diagnose({ to: "zh-CN", conversationHasReasoning: "no-text" });
    assert.equal(diag.conversationHasReasoning, "no-text");
    assert.equal(diag.engine.ok, true);

    svc.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("thinking-translate local HTTP/SSE bridge enforces token/origin auth and streams chunks", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-tt-srv-"));
  const srv = createThinkingTranslateServer({
    extDir: tmpDir,
    fetchImpl: async () => makeStreamResponse([
      'data: {"choices":[{"delta":{"content":"思考"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"译文"}}]}\n\n',
      "data: [DONE]\n\n"
    ]),
    proxyDetector: async () => ({ effectiveProxy: null, source: "direct", ok: true, message: "直连" })
  });
  try {
    const info = await srv.start();
    assert.ok(info.baseUrl.startsWith("http://127.0.0.1:"));

    const unauth = await fetch(`${info.baseUrl}/api/state`);
    assert.equal(unauth.status, 401);

    const badOrigin = await fetch(`${info.baseUrl}/api/state`, {
      headers: { Origin: "https://evil.example", [TOKEN_HEADER]: info.token }
    });
    assert.equal(badOrigin.status, 403);

    const headers = { "Content-Type": "application/json", [TOKEN_HEADER]: info.token };
    await fetch(`${info.baseUrl}/api/channel/save`, {
      method: "POST",
      headers,
      body: JSON.stringify({ id: "default", name: "主力", baseUrl: "https://api.example.com/v1", model: "gpt-4o-mini", apiKey: "sk-test-123456" })
    });
    const setRes = await fetch(`${info.baseUrl}/api/settings`, {
      method: "POST",
      headers,
      body: JSON.stringify({ mode: "ai", aiSource: "custom" })
    });
    assert.equal(setRes.status, 200);

    const sseRes = await fetch(`${info.baseUrl}/api/translate`, {
      method: "POST",
      headers,
      body: JSON.stringify({ kind: "reasoning", text: "Let us inspect the network layer and test streaming.", to: "zh-CN", stream: true })
    });
    assert.equal(sseRes.status, 200);
    assert.ok((sseRes.headers.get("content-type") || "").includes("text/event-stream"));
    const bodyText = await sseRes.text();
    assert.ok(bodyText.includes("event: chunk"));
    assert.ok(bodyText.includes("event: done"));
    assert.ok(bodyText.includes("思考译文"));
  } finally {
    srv.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("thinking-translate WebSocket bridge complies with ws://127.0.0.1:* CSP, rejects bad token, and streams chunks", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-tt-ws-"));
  const srv = createThinkingTranslateServer({
    extDir: tmpDir,
    fetchImpl: async () => makeStreamResponse([
      'data: {"choices":[{"delta":{"content":"通过 WebSocket "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"实时流式输出长段中文思考译文，验证超过 126 字节的扩展帧长度编码与 UTF-8 完整性。"}}]}\n\n',
      "data: [DONE]\n\n"
    ]),
    proxyDetector: async () => ({ effectiveProxy: null, source: "direct", ok: true, message: "直连" })
  });
  let client = null;
  try {
    const info = await srv.start();
    assert.ok(info.wsUrl.startsWith("ws://127.0.0.1:"));

    await assert.rejects(async () => {
      const badClient = bridgeMod.createClient();
      badClient.setBridgeConfig({ wsUrl: info.wsUrl, token: "wrong-token" });
      try { await badClient.getState(); } finally { badClient.close(); }
    });

    client = bridgeMod.createClient();
    client.setBridgeConfig(info);
    const initial = await client.getState();
    assert.equal(initial.settings.mode, "off");

    const updated = await client.updateSettings({ mode: "ai", aiSource: "custom", layout: "bilingual" });
    assert.equal(updated.settings.mode, "ai");
    assert.equal(updated.settings.layout, "bilingual");

    await client.saveChannel({
      id: "default",
      name: "WS 测试渠道",
      baseUrl: "https://api.example.com/v1",
      model: "gpt-4o-mini",
      apiKey: "sk-ws-secret-4321"
    });

    const receivedChunks = [];
    const res = await client.translateReasoning(
      { text: "Verify RFC 6455 framing with long Chinese UTF-8 payload and streaming chunks over localhost websocket.", to: "zh-CN" },
      updated.settings,
      (delta, text) => receivedChunks.push({ delta, text })
    );
    assert.ok(receivedChunks.length >= 1);
    assert.ok(res.text.includes("通过 WebSocket 实时流式输出长段中文思考译文"));
    assert.equal(res.cacheCount, 1);
  } finally {
    client?.close();
    srv.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("thinking-translate renderer bundle compiles cleanly and registers destroy/scan globals", () => {
  const libDir = path.resolve("lib");
  const code = `${bundleLoader.buildSharedBundle(libDir)}\n;\n${bundleLoader.buildFeatureBundle(libDir, "thinkingTranslate")}`;
  assert.doesNotThrow(() => new vm.Script(code, { filename: "thinkingTranslate.bundle.js" }));

  const removed = [];
  const attrs = new Map();
  const fakeStyle = { id: "", textContent: "", remove() { removed.push("style"); } };
  const fakeDoc = {
    documentElement: { appendChild() {}, dataset: {} },
    head: { appendChild() {} },
    body: {},
    createElement() { return fakeStyle; },
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
  const timers = [];
  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Map,
    Set,
    WeakMap,
    Promise,
    TextDecoder,
    localStorage: { getItem: () => null, setItem() {} },
    document: fakeDoc,
    MutationObserver: class { observe() {} disconnect() { removed.push("mo"); } },
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() { removed.push("interval"); },
    addEventListener() {},
    removeEventListener() { removed.push("storage"); }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  vm.runInNewContext(code, sandbox);
  assert.equal(typeof sandbox.window.__antumiThinkingTranslateDestroy, "function");
  assert.equal(typeof sandbox.window.__antumiThinkingTranslateScan, "function");
  assert.equal(typeof sandbox.window.__antumiThinkingTranslateSetBridge, "function");
  assert.equal(typeof sandbox.window.__antumiThinkingTranslateGetState, "function");

  sandbox.window.__antumiThinkingTranslateDestroy();
  assert.equal(sandbox.window.__antumiThinkingTranslateDestroy, undefined);
  assert.ok(removed.includes("mo"));
  assert.ok(removed.includes("interval"));
  assert.ok(removed.includes("storage"));
  assert.equal(attrs.size, 0);
});

test("thinking-translate small-model bridge borrows supported agent conversation when antigravity rejects one-off requests", async () => {
  const bridge = require("../lib/thinking-translate/bridge.js");
  const prevHud = globalThis.__antumiAgentHud;
  try {
    const calledIds = [];
    const fakeRpc = {
      on() {},
      async call(method, params) {
        if (method === "conversations.list") {
          return [
            { id: "conv-agy", agent: "antigravity" },
            { id: "conv-codex", agent: "codex" }
          ];
        }
        if (method === "conversations.translate") {
          calledIds.push(params.id);
          if (params.id === "conv-agy") throw new Error("antigravity takes no one-off requests");
          return { text: "借用 Codex 小模型转译成功", model: "gpt-5-mini" };
        }
        throw new Error(`unexpected rpc: ${method}`);
      }
    };
    globalThis.__antumiAgentHud = { rpcBridge: { findAntumiRpc: () => fakeRpc } };

    const client = bridge.createClient();
    const res = await client.translateReasoning(
      { text: "Distinction discovered between patch and plugin.", to: "zh-CN", conversationId: "conv-agy" },
      { mode: "ai", aiSource: "small-model" }
    );
    assert.equal(res.text, "借用 Codex 小模型转译成功");
    assert.equal(res.model, "gpt-5-mini");
    assert.deepEqual(calledIds, ["conv-codex"]);

    const agyOnlyRpc = {
      on() {},
      async call(method, params) {
        if (method === "conversations.list") return [{ id: "conv-agy", agent: "antigravity" }];
        if (method === "conversations.translate") throw new Error("antigravity takes no one-off requests");
        throw new Error(`unexpected rpc: ${method}`);
      }
    };
    globalThis.__antumiAgentHud = { rpcBridge: { findAntumiRpc: () => agyOnlyRpc } };
    const client2 = bridge.createClient();
    await assert.rejects(
      () => client2.translateReasoning(
        { text: "Distinction discovered.", to: "zh-CN", conversationId: "conv-agy" },
        { mode: "ai", aiSource: "small-model" }
      ),
      /不支持 Antumi 内置小模型直译/
    );

    const recentCalls = [];
    const recentRpc = {
      on() {},
      async call(method, params) {
        if (method === "conversations.list") {
          return [
            { id: "conv-agy", agent: "antigravity", updatedAt: 3000 },
            { id: "conv-claude-old", agent: "claude", updatedAt: 1000 },
            { id: "conv-codex-new", agent: "codex", updatedAt: 2500 }
          ];
        }
        if (method === "conversations.translate") {
          recentCalls.push(params.id);
          return { text: "优先选中最近活跃的 Codex", model: "gpt-6-luna" };
        }
        throw new Error(`unexpected rpc: ${method}`);
      }
    };
    globalThis.__antumiAgentHud = { rpcBridge: { findAntumiRpc: () => recentRpc } };
    const client3 = bridge.createClient();
    const res3 = await client3.translateReasoning(
      { text: "Repository path requires inspection.", to: "zh-CN", conversationId: "conv-agy" },
      { mode: "ai", aiSource: "small-model" }
    );
    assert.equal(res3.text, "优先选中最近活跃的 Codex");
    assert.deepEqual(recentCalls, ["conv-codex-new"]);

    const fallbackCalls = [];
    const timeoutRpc = {
      on() {},
      async call(method, params) {
        if (method === "conversations.list") {
          return [
            { id: "conv-agy", agent: "antigravity", updatedAt: 3000 },
            { id: "conv-claude-hang", agent: "claude", updatedAt: 2800 },
            { id: "conv-codex-ok", agent: "codex", updatedAt: 2000 }
          ];
        }
        if (method === "conversations.translate") {
          fallbackCalls.push(params.id);
          if (params.id === "conv-claude-hang") return new Promise(() => {});
          return { text: "超时后自动回退到 Codex", model: "gpt-6-luna" };
        }
        throw new Error(`unexpected rpc: ${method}`);
      }
    };
    globalThis.__antumiAgentHud = { rpcBridge: { findAntumiRpc: () => timeoutRpc } };
    const client4 = bridge.createClient({ smallModelTimeoutMs: 40 });
    const res4 = await client4.translateReasoning(
      { text: "Existing documentation should contain guidelines.", to: "zh-CN", conversationId: "conv-agy" },
      { mode: "ai", aiSource: "small-model" }
    );
    assert.equal(res4.text, "超时后自动回退到 Codex");
    assert.deepEqual(fallbackCalls, ["conv-claude-hang", "conv-codex-ok"]);

    fallbackCalls.length = 0;
    const res5 = await client4.translateReasoning(
      { text: "Second request should skip cooled claude directly.", to: "zh-CN", conversationId: "conv-agy" },
      { mode: "ai", aiSource: "small-model" }
    );
    assert.equal(res5.text, "超时后自动回退到 Codex");
    assert.deepEqual(fallbackCalls, ["conv-codex-ok"]);
  } finally {
    if (prevHud === undefined) delete globalThis.__antumiAgentHud;
    else globalThis.__antumiAgentHud = prevHud;
  }
});
