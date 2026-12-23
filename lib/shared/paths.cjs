"use strict";

const path = require("node:path");
const os = require("node:os");

function getAntumiHome(customHome) {
  return customHome || process.env.ANTUMI_HOME || path.join(os.homedir(), ".antumi");
}

function getExtDir(customExtDir) {
  if (customExtDir) return customExtDir;
  return path.join(getAntumiHome(), "effort-slider");
}

function getDbPath(customHome) {
  return path.join(getAntumiHome(customHome), "antumi.db");
}

module.exports = { getAntumiHome, getExtDir, getDbPath };
