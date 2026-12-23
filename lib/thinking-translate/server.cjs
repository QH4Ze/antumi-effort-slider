"use strict";

const http = require("node:http");
const crypto = require("node:crypto");
const { ThinkingTranslateService } = require("./service.cjs");

const MAX_BODY_BYTES = 512 * 1024;
const TOKEN_HEADER = "x-antumi-translate-token";
const WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

function isAllowedOrigin(origin) {
  if (!origin || origin === "null") return true;
  if (origin.startsWith("file://")) return true;
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin);
}

function safeTokenEqual(given, expected) {
  const a = Buffer.from(String(given || ""), "utf8");
  const b = Buffer.from(String(expected || ""), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function encodeWsFrame(opcode, payloadBuf) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(String(payloadBuf || ""), "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("请求体过大"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("无效的 JSON 请求体"));
      }
    });
    req.on("error", reject);
  });
}

function createThinkingTranslateServer(options = {}) {
  const service = options.service || new ThinkingTranslateService({
    extDir: options.extDir,
    electron: options.electron,
    antumiHome: options.antumiHome,
    fetchImpl: options.fetchImpl,
    proxyDetector: options.proxyDetector,
    memoryCache: options.memoryCache
  });
  const log = typeof options.log === "function" ? options.log : () => {};
  const token = crypto.randomBytes(24).toString("hex");
  const sockets = new Set();
  let server = null;
  let baseUrl = null;
  let wsUrl = null;
  let startPromise = null;

  async function dispatchAction(action, body = {}, onChunk) {
    switch (action) {
      case "getState": return service.getState();
      case "updateSettings": return service.updateSettings(body);
      case "saveChannel": return service.saveChannel(body);
      case "deleteChannel": return service.deleteChannel(body.id);
      case "clearChannelKey": return service.clearChannelKey(body.id);
      case "fetchModels": return service.fetchModels(body);
      case "testChannel": return service.testChannel(body);
      case "clearCache": return service.clearCache();
      case "cacheLookup": return service.cacheLookup(body);
      case "cacheStore": return service.cacheStore(body);
      case "translateBatch": return service.translateBatch(body);
      case "diagnose": return service.diagnose(body);
      case "translate": return service.translate(body, onChunk);
      default: throw new Error(`未知接口动作: ${action}`);
    }
  }

  const PATH_ACTION = {
    "/api/settings": "updateSettings",
    "/api/channel/save": "saveChannel",
    "/api/channel/delete": "deleteChannel",
    "/api/channel/clear-key": "clearChannelKey",
    "/api/channel/models": "fetchModels",
    "/api/channel/test": "testChannel",
    "/api/cache/clear": "clearCache",
    "/api/cache/lookup": "cacheLookup",
    "/api/cache/store": "cacheStore",
    "/api/translate-batch": "translateBatch",
    "/api/diagnose": "diagnose"
  };

  function applyCors(req, res) {
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin)) return false;
    if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", `Content-Type, ${TOKEN_HEADER}`);
    res.setHeader("Vary", "Origin");
    return true;
  }

  function sendJson(res, status, payload) {
    if (res.writableEnded) return;
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(payload));
  }

  async function handleRequest(req, res) {
    if (!applyCors(req, res)) return sendJson(res, 403, { error: "禁止跨域访问" });
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (!safeTokenEqual(req.headers[TOKEN_HEADER], token)) {
      return sendJson(res, 401, { error: "未授权的本地桥接请求" });
    }
    const urlPath = (req.url || "").split("?")[0];
    try {
      if (req.method === "GET" && urlPath === "/api/state") {
        return sendJson(res, 200, service.getState());
      }
      if (req.method !== "POST") return sendJson(res, 404, { error: "未找到接口" });
      const body = await readJsonBody(req);

      if (urlPath === "/api/translate") {
        if (body.stream) {
          res.writeHead(200, {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-store",
            Connection: "keep-alive"
          });
          const emit = (event, data) => {
            if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
          };
          try {
            const result = await service.translate(body, (delta, text) => emit("chunk", { delta, text }));
            emit("done", result);
          } catch (err) {
            emit("error", { error: err instanceof Error ? err.message : String(err) });
          } finally {
            if (!res.writableEnded) res.end();
          }
          return;
        }
        return sendJson(res, 200, await service.translate(body));
      }

      const action = PATH_ACTION[urlPath];
      if (!action) return sendJson(res, 404, { error: "未找到接口" });
      return sendJson(res, 200, await dispatchAction(action, body));
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
  }

  function rejectUpgrade(socket, statusLine) {
    try { socket.write(`HTTP/1.1 ${statusLine}\r\nConnection: close\r\n\r\n`); } catch {}
    try { socket.destroy(); } catch {}
  }

  function handleUpgrade(req, socket, head) {
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin)) return rejectUpgrade(socket, "403 Forbidden");
    let parsedUrl;
    try { parsedUrl = new URL(req.url || "/", "http://127.0.0.1"); } catch { return rejectUpgrade(socket, "400 Bad Request"); }
    const givenToken = parsedUrl.searchParams.get("token") || req.headers[TOKEN_HEADER] || "";
    if (!safeTokenEqual(givenToken, token)) return rejectUpgrade(socket, "401 Unauthorized");

    const wsKey = req.headers["sec-websocket-key"];
    if (!wsKey || typeof wsKey !== "string") return rejectUpgrade(socket, "400 Bad Request");
    const accept = crypto.createHash("sha1").update(wsKey.trim() + WS_MAGIC).digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
      "Upgrade: websocket\r\n" +
      "Connection: Upgrade\r\n" +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    sockets.add(socket);
    const sendWsJson = (obj) => {
      if (socket.destroyed || !socket.writable) return;
      try { socket.write(encodeWsFrame(0x1, JSON.stringify(obj))); } catch {}
    };

    let buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
    let fragChunks = [];

    const onTextMessage = async (rawText) => {
      let msg;
      try { msg = JSON.parse(rawText); } catch { return; }
      const id = msg && msg.id != null ? String(msg.id) : "";
      const action = typeof msg?.action === "string" ? msg.action : "";
      const params = msg && typeof msg.params === "object" && msg.params !== null ? msg.params : {};
      if (!id || !action) return;
      try {
        const result = await dispatchAction(
          action,
          params,
          params.stream ? (delta, text) => sendWsJson({ id, event: "chunk", delta, text }) : undefined
        );
        sendWsJson({ id, ok: true, result });
      } catch (err) {
        sendWsJson({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    };

    const drainFrames = () => {
      while (buf.length >= 2) {
        const b0 = buf[0];
        const b1 = buf[1];
        const fin = (b0 & 0x80) !== 0;
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let len = b1 & 0x7f;
        let offset = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          offset = 4;
        } else if (len === 127) {
          if (buf.length < 10) return;
          const big = buf.readBigUInt64BE(2);
          if (big > BigInt(MAX_BODY_BYTES)) { socket.destroy(); return; }
          len = Number(big);
          offset = 10;
        }
        if (len > MAX_BODY_BYTES) { socket.destroy(); return; }
        const maskLen = masked ? 4 : 0;
        if (buf.length < offset + maskLen + len) return;
        const payload = Buffer.allocUnsafe(len);
        if (masked) {
          const mask = buf.subarray(offset, offset + 4);
          const src = buf.subarray(offset + 4, offset + 4 + len);
          for (let i = 0; i < len; i++) payload[i] = src[i] ^ mask[i & 3];
        } else {
          buf.copy(payload, 0, offset, offset + len);
        }
        buf = buf.subarray(offset + maskLen + len);

        if (opcode === 0x8) {
          try { socket.write(encodeWsFrame(0x8, Buffer.alloc(0))); } catch {}
          socket.end();
          return;
        }
        if (opcode === 0x9) {
          try { socket.write(encodeWsFrame(0xA, payload)); } catch {}
          continue;
        }
        if (opcode === 0xA) continue;
        if (opcode === 0x1 || opcode === 0x0) {
          fragChunks.push(payload);
          const total = fragChunks.reduce((n, c) => n + c.length, 0);
          if (total > MAX_BODY_BYTES) { socket.destroy(); return; }
          if (fin) {
            const full = fragChunks.length === 1 ? fragChunks[0] : Buffer.concat(fragChunks);
            fragChunks = [];
            void onTextMessage(full.toString("utf8"));
          }
        }
      }
    };

    socket.on("data", (chunk) => {
      buf = buf.length ? Buffer.concat([buf, chunk]) : Buffer.from(chunk);
      drainFrames();
    });
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => { sockets.delete(socket); try { socket.destroy(); } catch {} });
    if (buf.length) drainFrames();
  }

  function start() {
    if (startPromise) return startPromise;
    startPromise = new Promise((resolve, reject) => {
      server = http.createServer((req, res) => { void handleRequest(req, res); });
      server.on("upgrade", (req, socket, head) => { handleUpgrade(req, socket, head); });
      server.on("error", (err) => {
        log(`thinking-translate server error: ${err?.message || err}`);
        reject(err);
      });
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        wsUrl = `ws://127.0.0.1:${addr.port}`;
        if (typeof server.unref === "function") server.unref();
        log(`thinking-translate server listening on ${wsUrl}`);
        resolve({ baseUrl, wsUrl, token });
      });
    });
    return startPromise;
  }

  function stop() {
    startPromise = null;
    baseUrl = null;
    wsUrl = null;
    for (const s of [...sockets]) {
      try { s.destroy(); } catch {}
    }
    sockets.clear();
    if (server) {
      try { server.close(); } catch {}
      server = null;
    }
    service.close();
  }

  function getBridgeInfo() {
    return baseUrl ? { baseUrl, wsUrl, token } : null;
  }

  return { start, stop, getBridgeInfo, service, token };
}

module.exports = { createThinkingTranslateServer, TOKEN_HEADER };
