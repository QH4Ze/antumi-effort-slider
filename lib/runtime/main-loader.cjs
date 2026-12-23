"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { getExtDir } = require("../shared/paths.cjs");
const { getOrderedRendererFeatures } = require("../manifest.cjs");
const desktopOrb = require("../desktop-orb/controller.cjs");
const bundleLoader = require("./bundle-loader.cjs");
const defaultHudBridge = require("./hud-bridge.cjs");
const { createDataService } = require("./data-service.cjs");
const { createThinkingTranslateServer } = require("../thinking-translate/server.cjs");

function appendLog(extDir, msg) {
  try {
    fs.appendFileSync(path.join(extDir, "main-loader.log"), `[${new Date().toISOString()}] ${msg}\n`, "utf8");
  } catch {}
}

function shouldInjectUrl(url) {
  if (!url) return false;
  const s = String(url);
  if (s.includes("desktop-orb.html") || s.includes("desktop-orb/orb.html") || s.includes("desktop-orb\\orb.html")) return false;
  if (s.includes("pet") && s.startsWith("file://")) return false;
  if (s.startsWith("file://")) return true;
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(s);
}

let initialized = false;

function initMainLoader(options = {}) {
  const useSingleton = options.singleton !== false;
  if (useSingleton && initialized) return;
  if (useSingleton) initialized = true;

  const electron = options.electron || require("electron");
  const extDir = getExtDir(options.extDir);
  const hudBridge = options.hudBridge || defaultHudBridge;
  appendLog(extDir, `initMainLoader start (node=${process.versions.node}, electron=${process.versions.electron || "n/a"})`);

  const trackedContents = new Set();
  const dataService = options.dataService || createDataService({
    log: (m) => appendLog(extDir, m)
  });
  const translateServer = options.translateServer !== undefined
    ? options.translateServer
    : createThinkingTranslateServer({
        extDir,
        electron,
        log: (m) => appendLog(extDir, `[translate] ${m}`)
      });
  let orb = null;

  const pushTranslateBridgeToWc = (wc, info) => {
    if (!info || !wc || wc.isDestroyed() || !shouldInjectUrl(wc.getURL())) return;
    const script = `(function(){const c=${JSON.stringify(info)};window.__antumiThinkingTranslateBridge=c;if(typeof window.__antumiThinkingTranslateSetBridge==="function"){window.__antumiThinkingTranslateSetBridge(c);return true;}return false;})()`;
    wc.executeJavaScript(script, true).catch(() => {});
  };

  if (translateServer && typeof translateServer.start === "function") {
    Promise.resolve(translateServer.start()).then((info) => {
      if (!info) return;
      for (const wc of [...trackedContents]) {
        if (wc.isDestroyed()) { trackedContents.delete(wc); continue; }
        pushTranslateBridgeToWc(wc, info);
      }
    }).catch((err) => appendLog(extDir, `thinking-translate server start error: ${err?.message || err}`));
  }

  const pushCollabToWc = (wc, snap) => {
    if (!snap || !wc || wc.isDestroyed() || !shouldInjectUrl(wc.getURL())) return;
    void hudBridge.pushSnapshot(wc, snap);
  };

  dataService.subscribe(({ type, collab }) => {
    if (type !== "collab" || !collab) return;
    for (const wc of [...trackedContents]) {
      if (wc.isDestroyed()) { trackedContents.delete(wc); continue; }
      pushCollabToWc(wc, collab);
    }
  });

  try {
    orb = desktopOrb.initDesktopOrb({
      electron,
      extDir,
      dataService,
      hudBridge,
      singleton: useSingleton,
      log: (m) => appendLog(extDir, `[orb] ${m}`)
    });
    appendLog(extDir, "desktop-orb initialized");
  } catch (err) {
    appendLog(extDir, `desktop-orb init error: ${err?.message || err}`);
  }

  electron.app.on("before-quit", () => {
    dataService.destroy();
    try { translateServer?.stop?.(); } catch {}
  });

  electron.app.on("web-contents-created", (_ev, wc) => {
    wc.on("dom-ready", () => {
      try {
        if (!shouldInjectUrl(wc.getURL())) return;
        trackedContents.add(wc);
        dataService.start();

        const orbEnabled = !!(orb && typeof orb.isEnabled === "function" && orb.isEnabled());
        void hudBridge.setDesktopMode(wc, orbEnabled);

        const translateInfo = translateServer?.getBridgeInfo?.();
        if (translateInfo) pushTranslateBridgeToWc(wc, translateInfo);

        const sharedCode = bundleLoader.buildSharedBundle(extDir);
        if (sharedCode) {
          wc.executeJavaScript(sharedCode, true).catch((err) => appendLog(extDir, `inject shared failed: ${err?.message || err}`));
        }
        for (const feature of getOrderedRendererFeatures()) {
          const code = bundleLoader.buildFeatureBundle(extDir, feature.id);
          if (code) {
            wc.executeJavaScript(code, true).catch((err) => appendLog(extDir, `inject ${feature.id} failed: ${err?.message || err}`));
          }
        }

        dataService.refreshAll(true);
      } catch (err) {
        appendLog(extDir, `dom-ready error: ${err?.message || err}`);
      }
    });

    wc.on("console-message", (ev, lvl, msg) => {
      try {
        const t = typeof lvl === "string" ? lvl : (typeof ev?.message === "string" ? ev.message : String(msg || ""));
        if (t === "__ANTUMI_AGENT_HUD_REFRESH__") {
          dataService.refreshCollab(true);
          setTimeout(() => dataService.refreshCollab(true), 600);
        } else if (t === "__ANTUMI_DESKTOP_ORB_TOGGLE__") {
          orb?.toggle();
        }
      } catch {}
    });

    wc.on("destroyed", () => {
      trackedContents.delete(wc);
    });
  });

  return { dataService, orb, trackedContents, translateServer };
}

module.exports = { shouldInjectUrl, initMainLoader };
