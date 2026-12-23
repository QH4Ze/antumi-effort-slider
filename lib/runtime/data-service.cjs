"use strict";

const defaultCollabCollector = require("../collectors/collab-collector.cjs");
const defaultUsageCollector = require("../collectors/usage-collector.cjs");

function createDataService(options = {}) {
  const collabCollector = options.collabCollector || defaultCollabCollector;
  const usageCollector = options.usageCollector || defaultUsageCollector;
  const collabIntervalMs = Number.isFinite(options.collabIntervalMs) ? options.collabIntervalMs : 3000;
  const usageIntervalMs = Number.isFinite(options.usageIntervalMs) ? options.usageIntervalMs : 30000;
  const log = typeof options.log === "function" ? options.log : () => {};

  const listeners = new Set();
  let lastCollabSig = "";
  let lastUsageSig = "";
  let lastCollabSnap = null;
  let lastUsageSnap = null;
  let collabTimer = null;
  let usageTimer = null;
  let destroyed = false;

  const emit = (type) => {
    const payload = { type, collab: lastCollabSnap, usage: lastUsageSnap };
    for (const fn of [...listeners]) {
      try {
        fn(payload);
      } catch (err) {
        log(`data-service listener error: ${err?.message || err}`);
      }
    }
  };

  const refreshCollab = (force = false) => {
    if (destroyed) return lastCollabSnap;
    try {
      const sig = collabCollector.getDbSignature();
      if (!force && sig === lastCollabSig && lastCollabSnap) return lastCollabSnap;
      lastCollabSig = sig;
      lastCollabSnap = collabCollector.collectCollabSnapshot();
      emit("collab");
    } catch (err) {
      log(`refreshCollab error: ${err?.message || err}`);
    }
    return lastCollabSnap;
  };

  const refreshUsage = (force = false) => {
    if (destroyed) return lastUsageSnap;
    try {
      const sig = usageCollector.getDbSignature();
      if (!force && sig === lastUsageSig && lastUsageSnap) return lastUsageSnap;
      lastUsageSig = sig;
      lastUsageSnap = usageCollector.collectUsageSnapshot();
      emit("usage");
    } catch (err) {
      log(`refreshUsage error: ${err?.message || err}`);
    }
    return lastUsageSnap;
  };

  const refreshAll = (force = false) => {
    refreshCollab(force);
    refreshUsage(force);
    return { collab: lastCollabSnap, usage: lastUsageSnap };
  };

  const start = () => {
    if (destroyed) return;
    if (!collabTimer && collabIntervalMs > 0) collabTimer = setInterval(() => refreshCollab(false), collabIntervalMs);
    if (!usageTimer && usageIntervalMs > 0) usageTimer = setInterval(() => refreshUsage(false), usageIntervalMs);
  };

  const stop = () => {
    if (collabTimer) { clearInterval(collabTimer); collabTimer = null; }
    if (usageTimer) { clearInterval(usageTimer); usageTimer = null; }
  };

  const subscribe = (listener, opts = {}) => {
    if (typeof listener !== "function") return () => {};
    listeners.add(listener);
    if (opts.immediate && (lastCollabSnap || lastUsageSnap)) {
      try { listener({ type: "cache", collab: lastCollabSnap, usage: lastUsageSnap }); } catch {}
    }
    return () => { listeners.delete(listener); };
  };

  const destroy = () => {
    destroyed = true;
    stop();
    listeners.clear();
  };

  return {
    start,
    stop,
    destroy,
    isRunning: () => !!(collabTimer || usageTimer),
    getTimerCount: () => (collabTimer ? 1 : 0) + (usageTimer ? 1 : 0),
    subscribe,
    refreshCollab,
    refreshUsage,
    refreshAll,
    getCollabSnapshot: () => lastCollabSnap,
    getUsageSnapshot: () => lastUsageSnap,
    getSnapshots: () => ({ collab: lastCollabSnap, usage: lastUsageSnap })
  };
}

module.exports = { createDataService };
