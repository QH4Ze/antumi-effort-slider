"use strict";

const ORB_SIZE = 76;
const EDGE_LONG = 176;
const EDGE_SHORT = 56;
const PANEL_WIDTH = 368;
const PANEL_HEIGHT = 480;
const EDGE_MARGIN = 10;
const SNAP_THRESHOLD = 32;

function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }

function getCollapsedSize(style, pos, workArea) {
  if (style !== "edge") return { width: ORB_SIZE, height: ORB_SIZE, orient: "orb" };
  const wa = workArea || { x: 0, y: 0, width: 1280, height: 720 };
  if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
    return { width: EDGE_SHORT, height: EDGE_LONG, orient: "vertical" };
  }
  const minH = Math.min(Math.abs(pos.x - wa.x), Math.abs(wa.x + wa.width - (pos.x + EDGE_SHORT)));
  const minV = Math.min(Math.abs(pos.y - wa.y), Math.abs(wa.y + wa.height - (pos.y + EDGE_SHORT)));
  return minV < minH
    ? { width: EDGE_LONG, height: EDGE_SHORT, orient: "horizontal" }
    : { width: EDGE_SHORT, height: EDGE_LONG, orient: "vertical" };
}

function clampOrbPosition(pos, workArea, sizeOrDims = ORB_SIZE) {
  const wa = workArea || { x: 0, y: 0, width: 1280, height: 720 };
  const w = typeof sizeOrDims === "object" ? sizeOrDims.width : sizeOrDims;
  const h = typeof sizeOrDims === "object" ? sizeOrDims.height : sizeOrDims;
  const minX = wa.x + 4;
  const minY = wa.y + 4;
  const maxX = Math.max(minX, wa.x + wa.width - w - 4);
  const maxY = Math.max(minY, wa.y + wa.height - h - 4);
  if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
    return {
      x: Math.max(minX, wa.x + wa.width - w - EDGE_MARGIN - 6),
      y: Math.max(minY, wa.y + Math.round((wa.height - h) * 0.72))
    };
  }
  return { x: Math.round(clamp(pos.x, minX, maxX)), y: Math.round(clamp(pos.y, minY, maxY)) };
}

function snapOrbToEdge(pos, workArea, sizeOrDims = ORB_SIZE, threshold = SNAP_THRESHOLD) {
  const wa = workArea || { x: 0, y: 0, width: 1280, height: 720 };
  const w = typeof sizeOrDims === "object" ? sizeOrDims.width : sizeOrDims;
  const h = typeof sizeOrDims === "object" ? sizeOrDims.height : sizeOrDims;
  const safe = clampOrbPosition(pos, wa, { width: w, height: h });
  const dLeft = safe.x - wa.x;
  const dRight = (wa.x + wa.width) - (safe.x + w);
  const dTop = safe.y - wa.y;
  const dBottom = (wa.y + wa.height) - (safe.y + h);
  let { x, y } = safe;
  const best = Math.min(dLeft, dRight, dTop, dBottom);
  if (best <= threshold) {
    if (best === dLeft) x = wa.x + EDGE_MARGIN;
    else if (best === dRight) x = wa.x + wa.width - w - EDGE_MARGIN;
    else if (best === dTop) y = wa.y + EDGE_MARGIN;
    else y = wa.y + wa.height - h - EDGE_MARGIN;
  }
  return clampOrbPosition({ x, y }, wa, { width: w, height: h });
}

function computeExpandedBounds(orbPos, workArea, panelW = PANEL_WIDTH, panelH = PANEL_HEIGHT, collapsedDims = ORB_SIZE) {
  const wa = workArea || { x: 0, y: 0, width: 1280, height: 720 };
  const cw = typeof collapsedDims === "object" ? collapsedDims.width : collapsedDims;
  const ch = typeof collapsedDims === "object" ? collapsedDims.height : collapsedDims;
  const safeOrb = clampOrbPosition(orbPos, wa, { width: cw, height: ch });
  const openLeft = safeOrb.x + cw / 2 > wa.x + wa.width / 2;
  const openUp = safeOrb.y + ch / 2 > wa.y + wa.height / 2;
  const rawX = openLeft ? safeOrb.x + cw - panelW : safeOrb.x;
  const rawY = openUp ? safeOrb.y + ch - panelH : safeOrb.y;
  return {
    bounds: {
      x: Math.round(clamp(rawX, wa.x + 6, Math.max(wa.x + 6, wa.x + wa.width - panelW - 6))),
      y: Math.round(clamp(rawY, wa.y + 6, Math.max(wa.y + 6, wa.y + wa.height - panelH - 6))),
      width: panelW,
      height: panelH
    },
    anchor: `${openUp ? "bottom" : "top"}-${openLeft ? "right" : "left"}`
  };
}

module.exports = {
  ORB_SIZE, EDGE_LONG, EDGE_SHORT, PANEL_WIDTH, PANEL_HEIGHT, EDGE_MARGIN, SNAP_THRESHOLD,
  clamp, getCollapsedSize, clampOrbPosition, snapOrbToEdge, computeExpandedBounds
};
