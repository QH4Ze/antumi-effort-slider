"use strict";

const fs = require("node:fs");
const path = require("node:path");

const STATE_FILE = "orb-state.json";
const DEFAULT_ORB_STATE = Object.freeze({
  enabled: true,
  style: "orb",
  snapToEdge: true,
  hoverExpand: true,
  onlyWhenBackground: false,
  pos: null
});

function loadOrbState(extDir) {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(extDir, STATE_FILE), "utf8"));
    return {
      enabled: s.enabled !== false,
      style: s.style === "edge" ? "edge" : "orb",
      snapToEdge: s.snapToEdge !== false,
      hoverExpand: s.hoverExpand !== false,
      onlyWhenBackground: !!s.onlyWhenBackground,
      pos: s.pos && Number.isFinite(s.pos.x) && Number.isFinite(s.pos.y) ? { x: s.pos.x, y: s.pos.y } : null
    };
  } catch {
    return { ...DEFAULT_ORB_STATE };
  }
}

function saveOrbState(extDir, st) {
  try {
    fs.mkdirSync(extDir, { recursive: true });
    fs.writeFileSync(path.join(extDir, STATE_FILE), JSON.stringify({
      enabled: st.enabled !== false,
      style: st.style === "edge" ? "edge" : "orb",
      snapToEdge: st.snapToEdge !== false,
      hoverExpand: st.hoverExpand !== false,
      onlyWhenBackground: !!st.onlyWhenBackground,
      pos: st.pos || null
    }, null, 2), "utf8");
  } catch {}
}

module.exports = { STATE_FILE, DEFAULT_ORB_STATE, loadOrbState, saveOrbState };
