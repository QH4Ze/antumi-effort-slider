"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { loadSqlite } = require("../shared/db-util.cjs");

const MAX_CACHE_ROWS = 5000;
const EVICT_BATCH = 500;

class ThinkingTranslateCache {
  constructor(filePath, options = {}) {
    this.filePath = filePath;
    this.memoryOnly = !!options.memoryOnly;
    this.db = null;
    this.mem = new Map();
    this.useMemory = this.memoryOnly;
  }

  _ensureDb() {
    if (this.useMemory) return null;
    if (this.db) return this.db;
    const DatabaseSync = loadSqlite();
    if (!DatabaseSync) {
      this.useMemory = true;
      return null;
    }
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const db = new DatabaseSync(this.filePath);
      db.exec("PRAGMA busy_timeout = 5000");
      db.exec(`CREATE TABLE IF NOT EXISTS thinking_translations (
        cache_key TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        target_lang TEXT NOT NULL,
        translated TEXT NOT NULL,
        model TEXT,
        created_at INTEGER NOT NULL,
        last_used_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS thinking_translations_used ON thinking_translations(last_used_at);`);
      this.db = db;
      return db;
    } catch {
      this.useMemory = true;
      return null;
    }
  }

  get(cacheKey) {
    const db = this._ensureDb();
    if (!db) {
      const hit = this.mem.get(cacheKey);
      if (!hit) return null;
      hit.lastUsedAt = Date.now();
      return { translated: hit.translated, model: hit.model };
    }
    const row = db.prepare("SELECT translated, model FROM thinking_translations WHERE cache_key = ?").get(cacheKey);
    if (!row || typeof row.translated !== "string") return null;
    db.prepare("UPDATE thinking_translations SET last_used_at = ? WHERE cache_key = ?").run(Date.now(), cacheKey);
    return { translated: row.translated, model: typeof row.model === "string" ? row.model : null };
  }

  set(cacheKey, kind, targetLang, translated, model) {
    const now = Date.now();
    const db = this._ensureDb();
    if (!db) {
      this.mem.set(cacheKey, { kind, targetLang, translated, model: model || null, lastUsedAt: now });
      if (this.mem.size > MAX_CACHE_ROWS) {
        const entries = [...this.mem.entries()].sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);
        for (const [k] of entries.slice(0, EVICT_BATCH)) this.mem.delete(k);
      }
      return;
    }
    db.prepare(`INSERT INTO thinking_translations (cache_key, kind, target_lang, translated, model, created_at, last_used_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET translated = excluded.translated, model = excluded.model, last_used_at = excluded.last_used_at`)
      .run(cacheKey, kind, targetLang, translated, model || null, now, now);
    if (this.count() > MAX_CACHE_ROWS) {
      db.prepare("DELETE FROM thinking_translations WHERE cache_key IN (SELECT cache_key FROM thinking_translations ORDER BY last_used_at ASC LIMIT ?)")
        .run(EVICT_BATCH);
    }
  }

  count() {
    if (!this.useMemory && !this.db && !fs.existsSync(this.filePath)) return 0;
    const db = this._ensureDb();
    if (!db) return this.mem.size;
    const row = db.prepare("SELECT COUNT(*) AS total FROM thinking_translations").get();
    return Number(row?.total ?? 0);
  }

  clear() {
    if (!this.useMemory && !this.db && !fs.existsSync(this.filePath)) return 0;
    const db = this._ensureDb();
    if (!db) {
      this.mem.clear();
      return 0;
    }
    db.exec("DELETE FROM thinking_translations");
    return 0;
  }

  close() {
    if (this.db) {
      try { this.db.close(); } catch {}
      this.db = null;
    }
  }
}

module.exports = { ThinkingTranslateCache, MAX_CACHE_ROWS, EVICT_BATCH };
