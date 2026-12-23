import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const hudBridge = require("../lib/runtime/hud-bridge.cjs");
const { createDataService } = require("../lib/runtime/data-service.cjs");
const desktopOrb = require("../lib/desktop-orb/controller.cjs");
const mainLoader = require("../lib/runtime/main-loader.cjs");

function createMockWebContents(initialWindow = {}, opts = {}) {
  const sandbox = { window: { ...initialWindow } };
  sandbox.globalThis = sandbox;
  let destroyed = !!opts.destroyed;
  const executed = [];
  return {
    sandbox,
    executed,
    isDestroyed: () => destroyed,
    destroy() { destroyed = true; },
    getURL: () => opts.url || "file:///app/index.html",
    async executeJavaScript(code) {
      executed.push(code);
      if (opts.throwOnExec) throw new Error("exec boom");
      const val = await vm.runInNewContext(code, sandbox);
      return val && typeof val === "object" ? JSON.parse(JSON.stringify(val)) : val;
    }
  };
}

test("hud-bridge handles missing HUD globals, destroyed windows, and errors without crashing", async () => {
  assert.equal(await hudBridge.setDesktopMode(null, true), false);
  assert.equal(await hudBridge.openHud(null, true), false);
  assert.equal(await hudBridge.focusAgent(null, { highlightId: "x" }), false);
  assert.deepEqual(await hudBridge.performAction(null, { action: "cancel" }), { ok: false, error: "Antumi 主窗口未运行" });
  assert.equal(await hudBridge.pushSnapshot(null, { agentCalls: [] }), false);

  const destroyedWc = createMockWebContents({}, { destroyed: true });
  assert.equal(await hudBridge.setDesktopMode(destroyedWc, true), false);
  assert.deepEqual(await hudBridge.performAction({ isDestroyed: () => false, webContents: destroyedWc }, {}), { ok: false, error: "Antumi 主窗口未运行" });

  // Window alive, HUD not loaded
  const noHudWc = createMockWebContents({});
  assert.equal(await hudBridge.setDesktopMode(noHudWc, true), false);
  assert.equal(noHudWc.sandbox.window.__antumiDesktopOrbEnabled, true);
  assert.equal(await hudBridge.openHud(noHudWc, true), false);
  assert.equal(await hudBridge.focusAgent(noHudWc, { highlightId: "c1" }), false);
  assert.deepEqual(await hudBridge.performAction(noHudWc, { action: "reply" }), { ok: false, error: "协同控制接口尚未加载" });
  const snap = { version: 1, agentCalls: [{ id: "a1" }] };
  assert.equal(await hudBridge.pushSnapshot(noHudWc, snap), false);
  assert.deepEqual(JSON.parse(JSON.stringify(noHudWc.sandbox.window.__antumiAgentHudInitialData)), snap);

  // Fallback: focusAgent falls back to __antumiAgentHudOpen when __antumiAgentHudFocus is missing
  let openedFlag = null;
  const openOnlyWc = createMockWebContents({
    __antumiAgentHudOpen(flag) { openedFlag = flag; }
  });
  assert.equal(await hudBridge.focusAgent(openOnlyWc, { openDrawer: true }), true);
  assert.equal(openedFlag, true);

  // Full HUD present
  const calls = [];
  const fullWc = createMockWebContents({
    __antumiAgentHudSetDesktopMode(v) { calls.push(["desktop", v]); },
    __antumiAgentHudOpen(v) { calls.push(["open", v]); },
    __antumiAgentHudFocus(p) { calls.push(["focus", p]); },
    async __antumiAgentHudPerformAction(p) { calls.push(["action", p]); return { ok: true, id: p.callId }; },
    __antumiAgentHudPush(d) { calls.push(["push", d.version]); }
  });
  const win = { isDestroyed: () => false, webContents: fullWc };
  assert.equal(await hudBridge.setDesktopMode([win], false), true);
  assert.equal(await hudBridge.openHud(win, true), true);
  assert.equal(await hudBridge.focusAgent(win, { highlightId: "h1" }), true);
  assert.deepEqual(await hudBridge.performAction(win, { action: "reply", callId: "c9" }), { ok: true, id: "c9" });
  assert.equal(await hudBridge.pushSnapshot(win, { version: 2 }), true);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["desktop", false],
    ["open", true],
    ["focus", { highlightId: "h1" }],
    ["action", { action: "reply", callId: "c9" }],
    ["push", 2]
  ]);

  // Execution throws
  const brokenWc = createMockWebContents({}, { throwOnExec: true });
  assert.equal(await hudBridge.setDesktopMode(brokenWc, true), false);
  assert.deepEqual(await hudBridge.performAction(brokenWc, { action: "cancel" }), { ok: false, error: "exec boom" });
});

test("data-service deduplicates by db signature, prevents duplicate timers, and cleans up on destroy", () => {
  let collabSig = "v1";
  let usageSig = "u1";
  let collabCollectCount = 0;
  let usageCollectCount = 0;

  const svc = createDataService({
    collabIntervalMs: 60000,
    usageIntervalMs: 60000,
    collabCollector: {
      getDbSignature: () => collabSig,
      collectCollabSnapshot: () => ({ seq: ++collabCollectCount })
    },
    usageCollector: {
      getDbSignature: () => usageSig,
      collectUsageSnapshot: () => ({ seq: ++usageCollectCount })
    }
  });

  const events = [];
  const unsub = svc.subscribe((ev) => events.push(ev));
  svc.subscribe(() => { throw new Error("isolated listener failure"); });

  svc.refreshCollab(false);
  svc.refreshCollab(false);
  assert.equal(collabCollectCount, 1);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "collab");
  assert.equal(svc.getCollabSnapshot().seq, 1);

  collabSig = "v2";
  svc.refreshCollab(false);
  assert.equal(collabCollectCount, 2);

  svc.refreshCollab(true);
  assert.equal(collabCollectCount, 3);

  svc.refreshUsage(false);
  svc.refreshUsage(false);
  assert.equal(usageCollectCount, 1);

  // Repeated start must not create duplicate timers
  svc.start();
  svc.start();
  svc.start();
  assert.equal(svc.isRunning(), true);
  assert.equal(svc.getTimerCount(), 2);

  unsub();
  svc.stop();
  assert.equal(svc.isRunning(), false);
  assert.equal(svc.getTimerCount(), 0);

  svc.destroy();
  svc.start();
  assert.equal(svc.isRunning(), false);
  const before = collabCollectCount;
  svc.refreshCollab(true);
  assert.equal(collabCollectCount, before);
});

test("main-loader shares a single data-service with desktop-orb and prevents duplicate polling across dom-ready", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-runtime-test-"));
  try {
    const app = new EventEmitter();
    app.whenReady = () => Promise.resolve();
    const ipcHandlers = new Map();
    const ipcMain = {
      on() {},
      handle(ch, fn) { ipcHandlers.set(ch, fn); }
    };
    const fakeMainWc = new EventEmitter();
    fakeMainWc.isDestroyed = () => false;
    fakeMainWc.getURL = () => "file:///app/index.html";
    fakeMainWc.executed = [];
    fakeMainWc.executeJavaScript = async (code) => { fakeMainWc.executed.push(code); return true; };

    const mainWin = {
      isDestroyed: () => false,
      isVisible: () => true,
      isMinimized: () => false,
      isFocused: () => true,
      getBounds: () => ({ x: 0, y: 0, width: 1200, height: 800 }),
      webContents: fakeMainWc,
      on() {}
    };

    const BrowserWindow = function () {};
    BrowserWindow.getAllWindows = () => [mainWin];

    const electron = {
      app,
      BrowserWindow,
      ipcMain,
      Menu: { buildFromTemplate: () => ({ popup() {} }) },
      screen: { getCursorScreenPoint: () => ({ x: 100, y: 100 }), getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }), getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
      nativeTheme: { shouldUseDarkColors: true, on() {} }
    };

    let collabReads = 0;
    const sharedDataService = createDataService({
      collabIntervalMs: 60000,
      usageIntervalMs: 60000,
      collabCollector: { getDbSignature: () => "s1", collectCollabSnapshot: () => ({ seq: ++collabReads, agentCalls: [] }) },
      usageCollector: { getDbSignature: () => "u1", collectUsageSnapshot: () => ({ quotas: [] }) }
    });

    const rt = mainLoader.initMainLoader({
      electron,
      extDir: tmpDir,
      dataService: sharedDataService,
      singleton: false
    });

    app.emit("web-contents-created", {}, fakeMainWc);
    fakeMainWc.emit("dom-ready");
    fakeMainWc.emit("dom-ready");

    assert.equal(rt.dataService, sharedDataService);
    assert.equal(sharedDataService.getTimerCount(), 2);

    // Calling orb refresh routes through shared data-service
    const beforeRefresh = collabReads;
    rt.orb.refresh();
    assert.equal(collabReads, beforeRefresh + 1);

    // Hiding orb must NOT stop main-loader's shared data-service
    rt.orb.setEnabled(false);
    assert.equal(sharedDataService.isRunning(), true);

    app.emit("before-quit");
    assert.equal(sharedDataService.isRunning(), false);
    assert.equal(sharedDataService.getTimerCount(), 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("desktop-orb action IPC degrades gracefully via hud-bridge when HUD is absent", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-orb-hud-test-"));
  try {
    const app = new EventEmitter();
    app.whenReady = () => Promise.resolve();
    const ipcHandlers = new Map();
    const ipcMain = {
      on() {},
      handle(ch, fn) { ipcHandlers.set(ch, fn); }
    };
    const noHudWc = createMockWebContents({});
    const mainWin = {
      isDestroyed: () => false,
      isVisible: () => true,
      isMinimized: () => false,
      isFocused: () => true,
      getBounds: () => ({ x: 0, y: 0, width: 1200, height: 800 }),
      webContents: noHudWc,
      on() {}
    };
    const BrowserWindow = function () {};
    BrowserWindow.getAllWindows = () => [mainWin];

    const electron = {
      app,
      BrowserWindow,
      ipcMain,
      Menu: { buildFromTemplate: () => ({ popup() {} }) },
      screen: { getCursorScreenPoint: () => ({ x: 100, y: 100 }), getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }), getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
      nativeTheme: { shouldUseDarkColors: true, on() {} }
    };

    const orb = desktopOrb.initDesktopOrb({ electron, extDir: tmpDir, singleton: false });
    const handler = ipcHandlers.get("antumi-orb:action");
    assert.equal(typeof handler, "function");
    const res = await handler({}, { action: "cancel", callId: "c1" });
    assert.deepEqual(res, { ok: false, error: "协同控制接口尚未加载" });
    orb.destroy();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("desktop-orb standalone mode delegates polling to internal data-service and cleans up on destroy", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-orb-standalone-"));
  try {
    const orbDir = path.join(tmpDir, "desktop-orb");
    fs.mkdirSync(orbDir, { recursive: true });
    fs.writeFileSync(path.join(orbDir, "orb.html"), "<html></html>", "utf8");
    fs.writeFileSync(path.join(orbDir, "preload.cjs"), "", "utf8");

    const app = new EventEmitter();
    app.whenReady = () => Promise.resolve();
    const ipcMain = { on() {}, handle() {} };
    let createdWins = 0;
    class FakeBrowserWindow extends EventEmitter {
      constructor() {
        super();
        createdWins++;
        this._destroyed = false;
        this._visible = false;
        this.webContents = { isDestroyed: () => this._destroyed, send() {} };
      }
      isDestroyed() { return this._destroyed; }
      isVisible() { return this._visible; }
      showInactive() { this._visible = true; }
      hide() { this._visible = false; }
      setAlwaysOnTop() {}
      setVisibleOnAllWorkspaces() {}
      setResizable() {}
      setMinimumSize() {}
      setBounds() {}
      setSize() {}
      setPosition() {}
      loadFile() { return Promise.resolve(); }
      destroy() { this._destroyed = true; }
    }
    FakeBrowserWindow.getAllWindows = () => [];

    const electron = {
      app,
      BrowserWindow: FakeBrowserWindow,
      ipcMain,
      Menu: { buildFromTemplate: () => ({ popup() {} }) },
      screen: { getCursorScreenPoint: () => ({ x: 100, y: 100 }), getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }), getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
      nativeTheme: { shouldUseDarkColors: true, on() {} }
    };

    const orb = desktopOrb.initDesktopOrb({ electron, extDir: tmpDir, singleton: false });
    orb.setEnabled(false);
    orb.setEnabled(true);
    assert.equal(createdWins, 1);
    orb.destroy();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
