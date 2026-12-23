"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { getExtDir } = require("../shared/paths.cjs");
const geometry = require("./geometry.cjs");
const summaryMod = require("./summary.cjs");
const stateMod = require("./state.cjs");
const defaultHudBridge = require("../runtime/hud-bridge.cjs");
const { createDataService } = require("../runtime/data-service.cjs");

let controller = null;

function initDesktopOrb(options = {}) {
  const useSingleton = options.singleton !== false;
  if (useSingleton && controller) return controller;
  const electron = options.electron || require("electron");
  const { app, BrowserWindow, ipcMain, Menu, screen, nativeTheme } = electron;
  const extDir = getExtDir(options.extDir);
  const log = typeof options.log === "function" ? options.log : () => {};
  const hudBridge = options.hudBridge || defaultHudBridge;
  const onRefreshRequest = typeof options.onRefreshRequest === "function" ? options.onRefreshRequest : null;
  const ownsDataService = !options.dataService && !onRefreshRequest;
  const dataService = options.dataService || (ownsDataService ? createDataService({ log }) : null);
  const htmlPath = path.join(extDir, "desktop-orb", "orb.html");
  const preloadPath = path.join(extDir, "desktop-orb", "preload.cjs");

  let state = stateMod.loadOrbState(extDir);
  let orbWin = null;
  let expanded = false;
  let quitting = false;
  let lastSnapshot = dataService ? dataService.getCollabSnapshot() : null;
  let lastUsageSnap = dataService ? dataService.getUsageSnapshot() : null;
  let lastSummary = null;
  let pendingAlert = null;
  let readyTimer = null;

  const getMainWindows = () => BrowserWindow.getAllWindows().filter((w) => {
    if (!w || w.isDestroyed() || w === orbWin) return false;
    try {
      const url = w.webContents.getURL() || "";
      if (url.includes("desktop-orb/orb.html") || url.includes("desktop-orb.html")) return false;
      const b = w.getBounds();
      if (b.width <= 260 && b.height <= 260) return false;
    } catch {}
    return true;
  });

  const getPrimaryMainWindow = () => {
    const wins = getMainWindows();
    if (!wins.length) return null;
    return [...wins].sort((a, b) => {
      const ba = a.getBounds(), bb = b.getBounds();
      const visA = a.isVisible() ? 1 : 0, visB = b.isVisible() ? 1 : 0;
      return visA !== visB ? visB - visA : (bb.width * bb.height) - (ba.width * ba.height);
    })[0];
  };

  const setWinBoundsSafe = (bounds) => {
    if (!orbWin || orbWin.isDestroyed()) return;
    try {
      orbWin.setResizable(true);
      orbWin.setMinimumSize(36, 36);
      orbWin.setBounds(bounds, false);
      orbWin.setSize(bounds.width, bounds.height, false);
      orbWin.setPosition(bounds.x, bounds.y, false);
      orbWin.setResizable(false);
    } catch (err) {
      log(`setWinBoundsSafe error: ${err?.message || err}`);
    }
  };

  const getWorkAreaForPos = (pos) => {
    try {
      const pt = pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)
        ? { x: Math.round(pos.x + 30), y: Math.round(pos.y + 30) }
        : screen.getCursorScreenPoint();
      return (screen.getDisplayNearestPoint(pt) || screen.getPrimaryDisplay()).workArea;
    } catch {
      return { x: 0, y: 0, width: 1280, height: 720 };
    }
  };

  const applyCollapsedBounds = () => {
    if (!orbWin || orbWin.isDestroyed() || expanded) return;
    const wa = getWorkAreaForPos(state.pos);
    const dims = geometry.getCollapsedSize(state.style, state.pos, wa);
    state.pos = state.snapToEdge ? geometry.snapOrbToEdge(state.pos, wa, dims) : geometry.clampOrbPosition(state.pos, wa, dims);
    setWinBoundsSafe({ x: state.pos.x, y: state.pos.y, width: dims.width, height: dims.height });
    return dims;
  };

  const pushPayload = () => {
    if (!orbWin || orbWin.isDestroyed() || orbWin.webContents.isDestroyed()) return;
    const wa = getWorkAreaForPos(state.pos);
    const dims = geometry.getCollapsedSize(state.style, state.pos, wa);
    const summary = summaryMod.summarizeOrbState(lastSnapshot, Date.now(), lastUsageSnap);
    const alert = summaryMod.detectNewAlert(lastSummary, summary);
    if (alert) pendingAlert = alert;
    lastSummary = summary;
    try {
      orbWin.webContents.send("antumi-orb:data", {
        summary,
        dark: nativeTheme ? nativeTheme.shouldUseDarkColors : true,
        expanded,
        style: state.style,
        orient: dims.orient,
        hoverExpand: state.hoverExpand,
        onlyWhenBackground: state.onlyWhenBackground,
        alert: pendingAlert
      });
      pendingAlert = null;
    } catch {}
  };

  const unsubData = dataService
    ? dataService.subscribe(({ collab, usage }) => {
        if (collab && typeof collab === "object") lastSnapshot = collab;
        if (usage && typeof usage === "object") lastUsageSnap = usage;
        pushPayload();
      })
    : null;

  const refreshFromDb = (force) => {
    if (onRefreshRequest) {
      onRefreshRequest(!!force);
      return;
    }
    if (!dataService) return;
    dataService.refreshCollab(!!force);
    if (force) dataService.refreshUsage(true);
  };

  const broadcastDesktopMode = () => {
    void hudBridge.setDesktopMode(getMainWindows(), !!state.enabled);
  };

  const syncVisibility = () => {
    if (!orbWin || orbWin.isDestroyed()) return;
    if (!state.enabled) { if (orbWin.isVisible()) orbWin.hide(); return; }
    if (state.onlyWhenBackground) {
      const anyFocused = getMainWindows().some((w) => w.isVisible() && !w.isMinimized() && w.isFocused());
      if (anyFocused && !expanded) { if (orbWin.isVisible()) orbWin.hide(); }
      else if (!orbWin.isVisible()) orbWin.showInactive();
      return;
    }
    if (!orbWin.isVisible()) orbWin.showInactive();
  };

  const setExpanded = (nextExpanded) => {
    if (!orbWin || orbWin.isDestroyed()) return;
    const want = !!nextExpanded;
    if (expanded === want) return;
    expanded = want;
    const wa = getWorkAreaForPos(state.pos);
    const dims = geometry.getCollapsedSize(state.style, state.pos, wa);
    state.pos = geometry.clampOrbPosition(state.pos, wa, dims);
    if (expanded) {
      const { bounds, anchor } = geometry.computeExpandedBounds(state.pos, wa, geometry.PANEL_WIDTH, geometry.PANEL_HEIGHT, dims);
      setWinBoundsSafe(bounds);
      orbWin.focus();
      orbWin.webContents.send("antumi-orb:mode", { expanded: true, anchor, style: state.style, orient: dims.orient });
      refreshFromDb(true);
    } else {
      orbWin.webContents.send("antumi-orb:mode", { expanded: false, anchor: "bottom-right", style: state.style, orient: dims.orient });
      setWinBoundsSafe({ x: state.pos.x, y: state.pos.y, width: dims.width, height: dims.height });
      syncVisibility();
    }
    pushPayload();
  };

  const focusMainAndOpen = (target) => {
    setExpanded(false);
    const mainWin = getPrimaryMainWindow();
    if (!mainWin || mainWin.isDestroyed()) return;
    try {
      if (mainWin.isMinimized()) mainWin.restore();
      mainWin.show();
      mainWin.focus();
      if (target && Object.keys(target).length === 1 && target.openDrawer === true) {
        void hudBridge.openHud(mainWin, true);
      } else {
        void hudBridge.focusAgent(mainWin, target || {});
      }
    } catch {}
  };

  const destroyOrb = () => {
    if (readyTimer) { clearTimeout(readyTimer); readyTimer = null; }
    if (ownsDataService && dataService) dataService.stop();
    if (orbWin && !orbWin.isDestroyed()) { try { orbWin.destroy(); } catch {} }
    orbWin = null;
    expanded = false;
  };

  const createOrbWindow = () => {
    if (quitting || !state.enabled || (orbWin && !orbWin.isDestroyed())) return;
    if (!fs.existsSync(htmlPath) || !fs.existsSync(preloadPath)) return;

    const wa = getWorkAreaForPos(state.pos);
    const dims = geometry.getCollapsedSize(state.style, state.pos, wa);
    state.pos = state.snapToEdge ? geometry.snapOrbToEdge(state.pos, wa, dims) : geometry.clampOrbPosition(state.pos, wa, dims);

    orbWin = new BrowserWindow({
      x: state.pos.x, y: state.pos.y, width: dims.width, height: dims.height,
      frame: false, transparent: true, resizable: false, movable: false,
      minimizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, alwaysOnTop: true, hasShadow: false, focusable: true,
      show: false, backgroundColor: "#00000000",
      webPreferences: { preload: preloadPath, contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: false }
    });

    try { orbWin.setAlwaysOnTop(true, "screen-saver"); } catch { try { orbWin.setAlwaysOnTop(true); } catch {} }
    try { orbWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch {}

    orbWin.loadFile(htmlPath).catch((err) => log(`loadFile failed: ${err?.message || err}`));
    orbWin.once("ready-to-show", () => {
      log(`orb ready-to-show (${dims.width}x${dims.height} @ ${state.pos.x},${state.pos.y})`);
      syncVisibility();
      refreshFromDb(true);
    });
    orbWin.on("blur", () => { if (expanded) setExpanded(false); });
    orbWin.on("closed", () => { orbWin = null; expanded = false; });

    if (ownsDataService && dataService) dataService.start();
  };

  const bindMainWindow = (win) => {
    if (!win || win.isDestroyed() || win === orbWin || win.__antumiOrbBound) return;
    win.__antumiOrbBound = true;
    win.on("focus", syncVisibility);
    win.on("blur", syncVisibility);
    win.on("minimize", syncVisibility);
    win.on("restore", syncVisibility);
    win.on("closed", () => { setTimeout(() => { if (getMainWindows().length === 0) destroyOrb(); }, 60); });
  };

  ipcMain.on("antumi-orb:ready", () => refreshFromDb(true));
  ipcMain.on("antumi-orb:move", (_ev, pos) => {
    if (!orbWin || orbWin.isDestroyed() || expanded || !pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;
    state.pos = { x: Math.round(pos.x), y: Math.round(pos.y) };
    try { orbWin.setPosition(state.pos.x, state.pos.y, false); } catch {}
  });
  ipcMain.on("antumi-orb:drag-end", (_ev, pos) => {
    if (!orbWin || orbWin.isDestroyed()) return;
    const targetPos = pos || state.pos;
    const wa = getWorkAreaForPos(targetPos);
    const dims = geometry.getCollapsedSize(state.style, targetPos, wa);
    state.pos = state.snapToEdge ? geometry.snapOrbToEdge(targetPos, wa, dims) : geometry.clampOrbPosition(targetPos, wa, dims);
    stateMod.saveOrbState(extDir, state);
    if (!expanded) {
      setWinBoundsSafe({ x: state.pos.x, y: state.pos.y, width: dims.width, height: dims.height });
      pushPayload();
    }
  });
  ipcMain.on("antumi-orb:expand", (_ev, payload) => setExpanded(!!payload?.expanded));
  ipcMain.on("antumi-orb:style", (_ev, payload) => {
    state.style = payload?.style === "edge" ? "edge" : "orb";
    stateMod.saveOrbState(extDir, state);
    if (!expanded) applyCollapsedBounds();
    pushPayload();
  });
  ipcMain.on("antumi-orb:refresh", () => refreshFromDb(true));
  ipcMain.on("antumi-orb:focus-main", (_ev, target) => focusMainAndOpen(target));
  ipcMain.handle("antumi-orb:action", async (_ev, payload) => {
    const mainWin = getPrimaryMainWindow();
    const res = await hudBridge.performAction(mainWin, payload);
    if (res && res.ok) {
      setTimeout(() => refreshFromDb(true), 350);
      setTimeout(() => refreshFromDb(true), 1200);
    }
    return res;
  });

  ipcMain.on("antumi-orb:menu", () => {
    if (!orbWin || orbWin.isDestroyed()) return;
    const menu = Menu.buildFromTemplate([
      { label: "打开 Antumi 完整时间线", click: () => focusMainAndOpen({ openDrawer: true }) },
      { label: "立即刷新协同状态", click: () => refreshFromDb(true) },
      { type: "separator" },
      {
        label: "圆形悬浮球形态", type: "radio", checked: state.style !== "edge",
        click: () => { state.style = "orb"; stateMod.saveOrbState(extDir, state); if (!expanded) applyCollapsedBounds(); pushPayload(); }
      },
      {
        label: "简约边缘条形态", type: "radio", checked: state.style === "edge",
        click: () => { state.style = "edge"; stateMod.saveOrbState(extDir, state); if (!expanded) applyCollapsedBounds(); pushPayload(); }
      },
      { type: "separator" },
      {
        label: "自动磁吸贴边", type: "checkbox", checked: !!state.snapToEdge,
        click: (item) => { state.snapToEdge = !!item.checked; stateMod.saveOrbState(extDir, state); if (!expanded) applyCollapsedBounds(); }
      },
      {
        label: "悬停自动展开", type: "checkbox", checked: !!state.hoverExpand,
        click: (item) => { state.hoverExpand = !!item.checked; stateMod.saveOrbState(extDir, state); pushPayload(); }
      },
      {
        label: "仅在 Antumi 后台时显示", type: "checkbox", checked: !!state.onlyWhenBackground,
        click: (item) => { state.onlyWhenBackground = !!item.checked; stateMod.saveOrbState(extDir, state); syncVisibility(); pushPayload(); }
      },
      {
        label: "重置悬浮球位置",
        click: () => {
          const wa = getWorkAreaForPos(null);
          state.pos = geometry.clampOrbPosition(null, wa, geometry.getCollapsedSize(state.style, null, wa));
          stateMod.saveOrbState(extDir, state);
          if (expanded) setExpanded(false);
          else applyCollapsedBounds();
          pushPayload();
        }
      },
      { type: "separator" },
      {
        label: "隐藏桌面悬浮球",
        click: () => { state.enabled = false; stateMod.saveOrbState(extDir, state); destroyOrb(); broadcastDesktopMode(); }
      }
    ]);
    menu.popup({ window: orbWin });
  });

  app.on("browser-window-created", (_ev, win) => {
    setTimeout(() => {
      if (win === orbWin) return;
      bindMainWindow(win);
      if (state.enabled && !orbWin) createOrbWindow();
    }, 300);
  });
  app.on("before-quit", () => {
    quitting = true;
    destroyOrb();
    if (ownsDataService && dataService) dataService.destroy();
    else if (unsubData) unsubData();
  });
  if (nativeTheme && typeof nativeTheme.on === "function") nativeTheme.on("updated", pushPayload);
  app.whenReady().then(() => {
    if (quitting) return;
    for (const w of getMainWindows()) bindMainWindow(w);
    if (state.enabled) readyTimer = setTimeout(() => { readyTimer = null; createOrbWindow(); }, 800);
  });

  const inst = {
    pushSnapshot(snap, usageSnap) {
      if (snap && typeof snap === "object") lastSnapshot = snap;
      if (usageSnap && typeof usageSnap === "object") lastUsageSnap = usageSnap;
      pushPayload();
    },
    refresh() { refreshFromDb(true); },
    toggle() {
      state.enabled = !state.enabled;
      stateMod.saveOrbState(extDir, state);
      if (state.enabled) createOrbWindow();
      else destroyOrb();
      broadcastDesktopMode();
      return state.enabled;
    },
    setEnabled(flag) {
      state.enabled = !!flag;
      stateMod.saveOrbState(extDir, state);
      if (state.enabled) createOrbWindow();
      else destroyOrb();
      broadcastDesktopMode();
      return state.enabled;
    },
    isEnabled() { return !!state.enabled; },
    destroy() {
      quitting = true;
      destroyOrb();
      if (ownsDataService && dataService) dataService.destroy();
      else if (unsubData) unsubData();
    }
  };
  if (useSingleton) controller = inst;
  return inst;
}

module.exports = {
  ...geometry,
  ...summaryMod,
  ...stateMod,
  initDesktopOrb
};
