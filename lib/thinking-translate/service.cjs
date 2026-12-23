"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const core = require("./core.js");
const { ThinkingTranslateCache } = require("./cache.cjs");
const engine = require("./engine.cjs");

const MAX_CHANNELS = 20;

function defaultConfig() {
  return {
    version: 1,
    mode: "off",
    aiSource: "small-model",
    trigger: "on-finish",
    layout: "immersive",
    translateToolSummary: false,
    translateSessionTitle: false,
    style: "concise",
    activeChannelId: core.DEFAULT_CHANNEL_ID,
    channels: [{ ...core.DEFAULT_CHANNEL }]
  };
}

function defaultSecrets() {
  return { version: 1, channels: {}, customPrompt: "" };
}

function writeJsonAtomic(filePath, data, isSecret = false) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: "utf8", mode: isSecret ? 0o600 : 0o644 });
  fs.renameSync(tmp, filePath);
  if (isSecret) {
    try { fs.chmodSync(filePath, 0o600); } catch {}
  }
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function normalizeConfig(raw) {
  const base = defaultConfig();
  if (!raw || typeof raw !== "object") return base;
  const mode = core.VALID_MODES.includes(raw.mode) ? raw.mode : base.mode;
  const aiSource = core.VALID_AI_SOURCES.includes(raw.aiSource) ? raw.aiSource : base.aiSource;
  const trigger = core.VALID_TRIGGERS.includes(raw.trigger) ? raw.trigger : base.trigger;
  const layout = core.VALID_LAYOUTS.includes(raw.layout) ? raw.layout : base.layout;
  const style = core.VALID_STYLES.includes(raw.style) ? raw.style : base.style;
  const rawChannels = Array.isArray(raw.channels) ? raw.channels : [];
  const channels = [];
  const seen = new Set();
  for (const ch of rawChannels) {
    if (!ch || typeof ch !== "object") continue;
    const id = String(ch.id || "").trim().slice(0, 120);
    const name = String(ch.name || "").trim().slice(0, 120);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    channels.push({
      id,
      name,
      baseUrl: String(ch.baseUrl || "").trim().slice(0, 2048),
      model: String(ch.model || "").trim().slice(0, 200)
    });
    if (channels.length >= MAX_CHANNELS) break;
  }
  if (!channels.length) channels.push({ ...core.DEFAULT_CHANNEL });
  const activeChannelId = raw.activeChannelId && channels.some((c) => c.id === raw.activeChannelId)
    ? raw.activeChannelId
    : channels[0].id;
  return {
    version: 1,
    mode,
    aiSource,
    trigger,
    layout,
    translateToolSummary: Boolean(raw.translateToolSummary),
    translateSessionTitle: Boolean(raw.translateSessionTitle),
    style,
    activeChannelId,
    channels
  };
}

function normalizeSecrets(raw) {
  const base = defaultSecrets();
  if (!raw || typeof raw !== "object") return base;
  const channels = {};
  if (raw.channels && typeof raw.channels === "object") {
    for (const [id, key] of Object.entries(raw.channels)) {
      if (typeof key === "string" && key.trim()) channels[id] = key.trim();
    }
  }
  const customPrompt = typeof raw.customPrompt === "string" ? raw.customPrompt : "";
  return { version: 1, channels, customPrompt };
}

class ThinkingTranslateService {
  constructor(options = {}) {
    this.extDir = options.extDir;
    this.configPath = path.join(this.extDir, "thinking-translate.json");
    this.secretsPath = path.join(this.extDir, "thinking-translate-secrets.json");
    this.cache = options.cache || new ThinkingTranslateCache(path.join(this.extDir, "thinking-translate-cache.db"), {
      memoryOnly: Boolean(options.memoryCache)
    });
    this.electron = options.electron || null;
    this.antumiHome = options.antumiHome;
    this.fetchImpl = options.fetchImpl || engine.createRuntimeFetch({ electron: this.electron, antumiHome: this.antumiHome });
    this.proxyDetector = options.proxyDetector || (() => engine.detectProxySummary({ electron: this.electron, antumiHome: this.antumiHome }));
    this.config = normalizeConfig(readJsonSafe(this.configPath));
    this.secrets = normalizeSecrets(readJsonSafe(this.secretsPath));
    this.inFlight = new Map();
  }

  _channelKey(id) {
    const k = this.secrets.channels[id];
    return typeof k === "string" && k.trim() ? k.trim() : null;
  }

  _customPrompt() {
    const p = this.secrets.customPrompt;
    return typeof p === "string" && p.trim() ? p.trim() : null;
  }

  _publicChannel(ch) {
    const key = this._channelKey(ch.id);
    return {
      id: ch.id,
      name: ch.name,
      baseUrl: ch.baseUrl,
      model: ch.model,
      hasKey: Boolean(key),
      keyMask: key ? core.maskSecretKey(key) : null
    };
  }

  _saveConfig() {
    this.config = normalizeConfig(this.config);
    writeJsonAtomic(this.configPath, this.config, false);
  }

  _saveSecrets() {
    writeJsonAtomic(this.secretsPath, this.secrets, true);
  }

  getState() {
    const prompt = this._customPrompt();
    return {
      settings: {
        mode: this.config.mode,
        aiSource: this.config.aiSource,
        trigger: this.config.trigger,
        layout: this.config.layout,
        translateToolSummary: this.config.translateToolSummary,
        translateSessionTitle: this.config.translateSessionTitle,
        style: this.config.style,
        hasCustomPrompt: Boolean(prompt),
        customPromptMask: prompt ? core.maskCustomPrompt(prompt) : null,
        activeChannelId: this.config.activeChannelId,
        channels: this.config.channels.map((ch) => this._publicChannel(ch))
      },
      cacheCount: this.cache.count()
    };
  }

  updateSettings(patch = {}) {
    if (patch.activeChannelId && !this.config.channels.some((c) => c.id === patch.activeChannelId)) {
      throw new Error("所选渠道不存在");
    }
    if (patch.customPrompt !== undefined) {
      const value = typeof patch.customPrompt === "string" ? patch.customPrompt.trim().slice(0, 8000) : "";
      this.secrets.customPrompt = value;
      this._saveSecrets();
    }
    const next = { ...this.config };
    if (core.VALID_MODES.includes(patch.mode)) next.mode = patch.mode;
    if (core.VALID_AI_SOURCES.includes(patch.aiSource)) next.aiSource = patch.aiSource;
    if (core.VALID_TRIGGERS.includes(patch.trigger)) next.trigger = patch.trigger;
    if (core.VALID_LAYOUTS.includes(patch.layout)) next.layout = patch.layout;
    if (typeof patch.translateToolSummary === "boolean") next.translateToolSummary = patch.translateToolSummary;
    if (typeof patch.translateSessionTitle === "boolean") next.translateSessionTitle = patch.translateSessionTitle;
    if (core.VALID_STYLES.includes(patch.style)) next.style = patch.style;
    if (patch.activeChannelId !== undefined) next.activeChannelId = patch.activeChannelId;
    this.config = next;
    this._saveConfig();
    return this.getState();
  }

  saveChannel(input = {}) {
    const name = String(input.name || "").trim().slice(0, 120);
    if (!name) throw new Error("请填写渠道名称");
    const rawBaseUrl = String(input.baseUrl || "").trim();
    const baseUrl = rawBaseUrl ? engine.validateChannelBaseUrl(rawBaseUrl) : "";
    const model = String(input.model || "").trim().slice(0, 200);
    const existing = input.id ? this.config.channels.find((c) => c.id === input.id) || null : null;
    if (!existing && this.config.channels.length >= MAX_CHANNELS) {
      throw new Error(`最多支持保存 ${MAX_CHANNELS} 个渠道预设`);
    }
    const id = existing ? existing.id : (String(input.id || "").trim() || `ch-${crypto.randomUUID().slice(0, 8)}`);
    const givenKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
    const hadKey = existing ? Boolean(this._channelKey(existing.id)) : false;
    const urlChanged = existing !== null && existing.baseUrl !== "" && core.trimTrailingSlashes(existing.baseUrl) !== core.trimTrailingSlashes(baseUrl);
    if (urlChanged && hadKey && !givenKey) {
      throw new Error("修改接口地址后需重新填写 API Key，或先清除旧密钥");
    }
    if (givenKey) {
      this.secrets.channels[id] = givenKey;
      this._saveSecrets();
    }
    const updated = { id, name, baseUrl, model };
    this.config.channels = existing
      ? this.config.channels.map((c) => (c.id === id ? updated : c))
      : [...this.config.channels, updated];
    if (input.activate !== false) this.config.activeChannelId = id;
    this._saveConfig();
    return this.getState();
  }

  deleteChannel(id) {
    if (this.config.channels.length <= 1) throw new Error("至少保留一个渠道预设");
    const remaining = this.config.channels.filter((c) => c.id !== id);
    if (remaining.length === this.config.channels.length) throw new Error("渠道预设不存在");
    if (this.secrets.channels[id]) {
      delete this.secrets.channels[id];
      this._saveSecrets();
    }
    this.config.channels = remaining;
    if (this.config.activeChannelId === id) this.config.activeChannelId = remaining[0].id;
    this._saveConfig();
    return this.getState();
  }

  clearChannelKey(id) {
    if (!this.config.channels.some((c) => c.id === id)) throw new Error("渠道预设不存在");
    if (this.secrets.channels[id]) {
      delete this.secrets.channels[id];
      this._saveSecrets();
    }
    return this.getState();
  }

  _resolveChannelCreds(channelId, baseUrl, apiKey, model) {
    const targetId = channelId || this.config.activeChannelId;
    const saved = targetId ? this.config.channels.find((c) => c.id === targetId) || null : null;
    const resolvedBaseUrl = String(baseUrl !== undefined ? baseUrl : (saved?.baseUrl || "")).trim();
    const resolvedModel = String(model !== undefined ? model : (saved?.model || "")).trim();
    const givenKey = typeof apiKey === "string" ? apiKey.trim() : "";
    if (givenKey) return { baseUrl: resolvedBaseUrl, apiKey: givenKey, model: resolvedModel };
    if (saved && (!saved.baseUrl || core.trimTrailingSlashes(saved.baseUrl) === core.trimTrailingSlashes(resolvedBaseUrl))) {
      return { baseUrl: resolvedBaseUrl, apiKey: this._channelKey(saved.id) || "", model: resolvedModel };
    }
    return { baseUrl: resolvedBaseUrl, apiKey: "", model: resolvedModel };
  }

  async fetchModels(params = {}) {
    const creds = this._resolveChannelCreds(params.channelId, params.baseUrl, params.apiKey);
    return engine.fetchCustomModels(creds.baseUrl, creds.apiKey, this.fetchImpl);
  }

  async testChannel(params = {}) {
    const creds = this._resolveChannelCreds(params.channelId, params.baseUrl, params.apiKey, params.model);
    return engine.testCustomChannel({ baseUrl: creds.baseUrl, apiKey: creds.apiKey, model: creds.model, fetchImpl: this.fetchImpl });
  }

  clearCache() {
    const cacheCount = this.cache.clear();
    return { cacheCount, state: this.getState() };
  }

  _styleSignature(kind) {
    if (kind !== "reasoning" || this.config.mode !== "ai") return "";
    if (this.config.style !== "custom") return this.config.style;
    const prompt = this._customPrompt() || "";
    return `custom:${crypto.createHash("sha256").update(prompt).digest("hex").slice(0, 16)}`;
  }

  _buildCacheKey(kind, engineSig, styleSig, to, sourceText) {
    return crypto.createHash("sha256").update(`${kind}\n${engineSig}\n${styleSig}\n${to}\n${sourceText}`).digest("hex");
  }

  _activeEngineContext() {
    if (this.config.mode === "machine") {
      return { engine: "machine", signature: "machine", model: null };
    }
    if (this.config.aiSource === "small-model") {
      return { engine: "small-model", signature: "small-model", model: null };
    }
    const active = this.config.channels.find((c) => c.id === this.config.activeChannelId) || this.config.channels[0];
    if (!active) throw new Error("未配置 OpenAI 兼容渠道");
    const baseUrl = engine.validateChannelBaseUrl(active.baseUrl);
    const model = active.model.trim();
    if (!model) throw new Error("请先在渠道设置中填写模型 ID");
    const apiKey = this._channelKey(active.id) || "";
    return {
      engine: "custom",
      signature: `custom:${active.id}:${baseUrl}:${model}`,
      model,
      channel: { id: active.id, baseUrl, apiKey, model }
    };
  }

  cacheLookup(params = {}) {
    const kind = params.kind || "reasoning";
    const to = core.normalizeLanguage(params.to);
    const engineSig = String(params.engineSignature || "small-model");
    const styleSig = String(params.styleSignature || "");
    const text = String(params.text || "");
    if (!text) return { hit: false, text: null, model: null, cacheCount: this.cache.count() };
    const key = this._buildCacheKey(kind, engineSig, styleSig, to, text);
    const hit = this.cache.get(key);
    return hit
      ? { hit: true, text: hit.translated, model: hit.model, cacheCount: this.cache.count() }
      : { hit: false, text: null, model: null, cacheCount: this.cache.count() };
  }

  cacheStore(params = {}) {
    const kind = params.kind || "reasoning";
    const to = core.normalizeLanguage(params.to);
    const engineSig = String(params.engineSignature || "small-model");
    const styleSig = String(params.styleSignature || "");
    const text = String(params.text || "");
    const translated = String(params.translated || "");
    if (text && translated) {
      const key = this._buildCacheKey(kind, engineSig, styleSig, to, text);
      this.cache.set(key, kind, to, translated, params.model || null);
    }
    return { cacheCount: this.cache.count() };
  }

  async translate(params = {}, onChunk) {
    if (this.config.mode === "off") throw new Error("思考转译当前已关闭");
    const kind = params.kind || "reasoning";
    const text = String(params.text || "");
    const to = core.normalizeLanguage(params.to);
    if (!text.trim()) throw new Error("待转译文本为空");

    const engineKind = this.config.mode === "machine" ? "machine" : this.config.aiSource;
    if (kind === "session-title" && core.shouldSkipSessionTitle(text, to)) {
      return { text, cached: true, engine: engineKind, model: null, cacheCount: this.cache.count() };
    }
    if (kind === "reasoning" && !core.needsThinkingTranslation(text, to, 4)) {
      return { text, cached: true, engine: engineKind, model: null, cacheCount: this.cache.count() };
    }
    const protectedInfo = kind === "reasoning" ? null : core.protectToolSummary(text);
    if (protectedInfo && kind === "tool-summary" && (!protectedInfo.translatable || !core.needsThinkingTranslation(protectedInfo.masked, to, 2))) {
      return { text, cached: true, engine: engineKind, model: null, cacheCount: this.cache.count() };
    }

    const ctx = this._activeEngineContext();
    if (ctx.engine === "small-model") {
      throw new Error("Antumi 小模型模式需由渲染层通过 Antumi RPC 执行");
    }
    const styleSig = this._styleSignature(kind);
    const cacheKey = this._buildCacheKey(kind, ctx.signature, styleSig, to, text);
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return { text: cached.translated, cached: true, engine: ctx.engine, model: cached.model, cacheCount: this.cache.count() };
    }

    const runWork = async () => {
      const payloadText = protectedInfo ? protectedInfo.masked : text;
      let translated;
      if (ctx.engine === "machine") {
        translated = await engine.translateMachine(payloadText, to, this.fetchImpl);
      } else {
        const prompts = kind === "reasoning"
          ? engine.buildReasoningPrompts(payloadText, to, this.config.style, this._customPrompt())
          : engine.buildBatchPrompts(kind, [{ key: "0", text: payloadText }], to);
        const raw = await engine.requestCustomChannel({
          baseUrl: ctx.channel.baseUrl,
          apiKey: ctx.channel.apiKey,
          model: ctx.channel.model,
          system: prompts.system,
          user: prompts.user,
          stream: Boolean(params.stream && kind === "reasoning" && typeof onChunk === "function"),
          onChunk: kind === "reasoning" ? onChunk : undefined,
          fetchImpl: this.fetchImpl
        });
        translated = kind === "reasoning" ? raw.trim() : (engine.parseBatchJson(raw)["0"] || text);
      }
      const restored = protectedInfo ? core.restoreProtected(translated, protectedInfo.tokens, text) : translated;
      this.cache.set(cacheKey, kind, to, restored, ctx.model);
      return { text: restored, model: ctx.model };
    };

    const existing = !params.stream ? this.inFlight.get(cacheKey) : undefined;
    const work = existing || runWork();
    if (!existing) {
      this.inFlight.set(cacheKey, work);
      work.finally(() => {
        if (this.inFlight.get(cacheKey) === work) this.inFlight.delete(cacheKey);
      });
    }
    const outcome = await work;
    return { text: outcome.text, cached: false, engine: ctx.engine, model: outcome.model, cacheCount: this.cache.count() };
  }

  async translateBatch(params = {}) {
    const kind = params.kind === "session-title" ? "session-title" : "tool-summary";
    const items = Array.isArray(params.items) ? params.items.slice(0, 20) : [];
    const to = core.normalizeLanguage(params.to);
    const results = {};
    if (this.config.mode === "off" || items.length === 0) {
      for (const it of items) results[it.key] = it.text;
      return { results, cacheCount: this.cache.count() };
    }
    const ctx = this._activeEngineContext();
    if (ctx.engine === "small-model") {
      throw new Error("Antumi 小模型模式需由渲染层通过 Antumi RPC 执行");
    }
    const pending = [];
    for (const item of items) {
      const rawText = String(item.text || "");
      if (kind === "session-title" && core.shouldSkipSessionTitle(rawText, to)) {
        results[item.key] = rawText;
        continue;
      }
      const info = core.protectToolSummary(rawText);
      if (kind === "tool-summary" && (!info.translatable || !core.needsThinkingTranslation(info.masked, to, 2))) {
        results[item.key] = rawText;
        continue;
      }
      const cacheKey = this._buildCacheKey(kind, ctx.signature, "", to, rawText);
      const hit = this.cache.get(cacheKey);
      if (hit) {
        results[item.key] = hit.translated;
        continue;
      }
      pending.push({ key: item.key, original: rawText, masked: info.masked, tokens: info.tokens, cacheKey });
    }

    if (pending.length > 0) {
      if (ctx.engine === "machine") {
        for (const item of pending) {
          try {
            const raw = await engine.translateMachine(item.masked, to, this.fetchImpl);
            const restored = core.restoreProtected(raw, item.tokens, item.original);
            this.cache.set(item.cacheKey, kind, to, restored, null);
            results[item.key] = restored;
          } catch {
            results[item.key] = item.original;
          }
        }
      } else {
        const prompts = engine.buildBatchPrompts(kind, pending.map((i) => ({ key: i.key, text: i.masked })), to);
        try {
          const rawReply = await engine.requestCustomChannel({
            baseUrl: ctx.channel.baseUrl,
            apiKey: ctx.channel.apiKey,
            model: ctx.channel.model,
            system: prompts.system,
            user: prompts.user,
            stream: false,
            fetchImpl: this.fetchImpl
          });
          const parsed = engine.parseBatchJson(rawReply);
          for (const item of pending) {
            const candidate = parsed[item.key];
            if (!candidate) { results[item.key] = item.original; continue; }
            const restored = core.restoreProtected(candidate, item.tokens, item.original);
            this.cache.set(item.cacheKey, kind, to, restored, ctx.model);
            results[item.key] = restored;
          }
        } catch {
          for (const item of pending) results[item.key] = item.original;
        }
      }
    }
    return { results, cacheCount: this.cache.count() };
  }

  async diagnose(params = {}) {
    const to = core.normalizeLanguage(params.to);
    const conversationHasReasoning = params.conversationHasReasoning || "no-conversation";
    const proxy = await this.proxyDetector().catch(() => ({
      effectiveProxy: null, source: "direct", ok: true, message: "当前直连（未检测到生效代理）"
    }));

    if (this.config.mode === "off") {
      return {
        conversationHasReasoning,
        proxy,
        engine: { mode: "off", aiSource: this.config.aiSource, label: "已关闭", ok: true, latencyMs: null, message: "思考转译当前处于关闭状态" }
      };
    }

    if (this.config.mode === "machine") {
      const started = Date.now();
      try {
        const translated = await engine.translateMachine("Checking connection.", to, this.fetchImpl);
        return {
          conversationHasReasoning,
          proxy,
          engine: { mode: "machine", aiSource: this.config.aiSource, label: "免费机器翻译", ok: true, latencyMs: Date.now() - started, message: `连通正常（测试译文：${translated}）` }
        };
      } catch (err) {
        return {
          conversationHasReasoning,
          proxy,
          engine: { mode: "machine", aiSource: this.config.aiSource, label: "免费机器翻译", ok: false, latencyMs: Date.now() - started, message: err instanceof Error ? err.message : String(err) }
        };
      }
    }

    if (this.config.aiSource === "small-model") {
      const sm = params.smallModelStatus;
      if (sm && sm.ok) {
        return {
          conversationHasReasoning,
          proxy,
          engine: { mode: "ai", aiSource: "small-model", label: sm.label || "Antumi 小模型", ok: true, latencyMs: null, message: sm.message || "Antumi 原生小模型 RPC 就绪" }
        };
      }
      return {
        conversationHasReasoning,
        proxy,
        engine: { mode: "ai", aiSource: "small-model", label: "Antumi 小模型", ok: false, latencyMs: null, message: (sm && sm.message) || "未检测到可用的 Antumi 翻译 RPC，请先连接 Antumi Core 并打开任一会话" }
      };
    }

    const active = this.config.channels.find((c) => c.id === this.config.activeChannelId) || this.config.channels[0];
    if (!active) {
      return {
        conversationHasReasoning,
        proxy,
        engine: { mode: "ai", aiSource: "custom", label: "自定义渠道", ok: false, latencyMs: null, message: "尚未配置 OpenAI 兼容渠道" }
      };
    }
    const test = await this.testChannel({ channelId: active.id });
    return {
      conversationHasReasoning,
      proxy,
      engine: {
        mode: "ai",
        aiSource: "custom",
        label: `${active.name}${active.model ? ` · ${active.model}` : ""}`,
        ok: test.ok,
        latencyMs: test.latencyMs,
        message: test.ok ? `连通正常（${test.latencyMs}ms，回复：${test.reply || ""}）` : (test.message || "测试失败")
      }
    };
  }

  close() {
    this.cache.close();
  }
}

module.exports = { ThinkingTranslateService, MAX_CHANNELS };
