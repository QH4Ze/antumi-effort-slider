"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("orbApi", {
  onData(cb) {
    if (typeof cb !== "function") return () => {};
    const handler = (_ev, payload) => { try { cb(payload); } catch {} };
    ipcRenderer.on("antumi-orb:data", handler);
    return () => ipcRenderer.removeListener("antumi-orb:data", handler);
  },
  onMode(cb) {
    if (typeof cb !== "function") return () => {};
    const handler = (_ev, payload) => { try { cb(payload); } catch {} };
    ipcRenderer.on("antumi-orb:mode", handler);
    return () => ipcRenderer.removeListener("antumi-orb:mode", handler);
  },
  ready() { ipcRenderer.send("antumi-orb:ready"); },
  move(x, y) { ipcRenderer.send("antumi-orb:move", { x, y }); },
  dragEnd(x, y) { ipcRenderer.send("antumi-orb:drag-end", { x, y }); },
  setExpanded(expanded) { ipcRenderer.send("antumi-orb:expand", { expanded: !!expanded }); },
  setStyle(style) { ipcRenderer.send("antumi-orb:style", { style }); },
  refresh() { ipcRenderer.send("antumi-orb:refresh"); },
  focusMain(target) { ipcRenderer.send("antumi-orb:focus-main", target || {}); },
  showMenu() { ipcRenderer.send("antumi-orb:menu"); },
  performAction(payload) { return ipcRenderer.invoke("antumi-orb:action", payload || {}); }
});
