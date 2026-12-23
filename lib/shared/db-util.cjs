"use strict";

const fs = require("node:fs");
const { getDbPath } = require("./paths.cjs");

function getDbSignature(customHome) {
  const dbPath = getDbPath(customHome);
  const parts = [];
  for (const p of [dbPath, `${dbPath}-wal`]) {
    try {
      const st = fs.statSync(p);
      parts.push(`${st.size}:${Math.floor(st.mtimeMs)}`);
    } catch {
      parts.push("0:0");
    }
  }
  return parts.join("|");
}

function loadSqlite() {
  try {
    return require("node:sqlite").DatabaseSync;
  } catch {
    return null;
  }
}

function safeJson(raw, fallback) {
  if (raw == null || raw === "") return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function clipText(raw, maxLen) {
  const s = String(raw || "").trim();
  if (!s) return "";
  return s.length <= maxLen ? s : `${s.slice(0, maxLen)}…`;
}

function projectNameFromPath(rawPath) {
  if (!rawPath || typeof rawPath !== "string") return "未分组";
  const cleaned = rawPath.trim().replace(/[\\/]+$/, "");
  if (!cleaned) return "未分组";
  const segs = cleaned.split(/[\\/]+/).filter(Boolean);
  return segs.length ? segs[segs.length - 1] : "未分组";
}

function resolveProjectName(projectPathsRaw, workspacePath) {
  const arr = Array.isArray(projectPathsRaw) ? projectPathsRaw : safeJson(projectPathsRaw, []);
  if (Array.isArray(arr) && arr.length && typeof arr[0] === "string" && arr[0].trim()) {
    return projectNameFromPath(arr[0]);
  }
  return projectNameFromPath(workspacePath);
}

module.exports = {
  getDbSignature,
  loadSqlite,
  safeJson,
  clipText,
  projectNameFromPath,
  resolveProjectName
};
