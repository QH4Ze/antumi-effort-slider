"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");
const { readFileFromAsar, patchFilesInAsar } = require("./asar-util.cjs");
const { getExtDir } = require("../lib/shared/paths.cjs");
const { ALL_DEPLOY_FILES, LEGACY_DEPLOY_FILES } = require("../lib/manifest.cjs");

const ROOT_DIR = path.resolve(__dirname, "..");
const LIB_DIR = path.join(ROOT_DIR, "lib");
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8"));

const MAIN_ENTRY = "out/main/index.js";
const PRELOAD_ENTRY = "out/preload/index.js";
const START_MARKER = "/* __ANTUMI_EFFORT_SLIDER_START__ */";
const END_MARKER = "/* __ANTUMI_EFFORT_SLIDER_END__ */";
const LEGACY_PRELOAD_START = "/* ANTUMI_EFFORT_SLIDER_START */";
const LEGACY_PRELOAD_END = "/* ANTUMI_EFFORT_SLIDER_END */";

function getExternalDir() {
  return getExtDir();
}

function findDefaultAsarPath() {
  if (process.env.ANTUMI_ASAR_PATH) return process.env.ANTUMI_ASAR_PATH;
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const candidates = process.platform === "win32"
    ? [
        path.join(localAppData, "Programs", "Antumi", "resources", "app.asar"),
        path.join(localAppData, "Antumi", "resources", "app.asar"),
        path.join(programFiles, "Antumi", "resources", "app.asar")
      ]
    : process.platform === "darwin"
      ? [
          "/Applications/Antumi.app/Contents/Resources/app.asar",
          path.join(os.homedir(), "Applications", "Antumi.app", "Contents", "Resources", "app.asar")
        ]
      : [
          "/opt/Antumi/resources/app.asar",
          "/usr/lib/antumi/resources/app.asar",
          path.join(os.homedir(), ".local", "share", "Antumi", "resources", "app.asar")
        ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

function buildLoaderBlock() {
  return [
    "",
    START_MARKER,
    `;(function(){try{const e=require("electron"),f=require("node:fs"),p=require("node:path"),o=require("node:os");`,
    `const extDir=p.join(process.env.ANTUMI_HOME||p.join(o.homedir(),".antumi"),"effort-slider");`,
    `const ml=p.join(extDir,"runtime","main-loader.cjs");`,
    `if(f.existsSync(ml)){const m=require(ml);if(m&&typeof m.initMainLoader==="function"){m.initMainLoader({electron:e,extDir});return;}}`,
    `}catch(err){try{const f=require("node:fs"),p=require("node:path"),o=require("node:os");f.appendFileSync(p.join(process.env.ANTUMI_HOME||p.join(o.homedir(),".antumi"),"effort-slider","main-loader.log"),"[boot] "+(err&&err.stack||err)+"\\n");}catch{}}})();`,
    END_MARKER,
    ""
  ].join("\n");
}

function stripLoaderBlock(src) {
  const start = src.indexOf(START_MARKER);
  if (start === -1) return src;
  const end = src.indexOf(END_MARKER, start);
  if (end === -1) return src;
  const before = src.slice(0, start).replace(/\r?\n$/, "");
  const after = src.slice(end + END_MARKER.length).replace(/^\r?\n/, "");
  return after ? `${before}\n${after}` : `${before}\n`;
}

function applyLoaderBlock(src) {
  return `${stripLoaderBlock(src).trimEnd()}\n${buildLoaderBlock()}`;
}

function isPatchedSource(src) {
  return src.includes(START_MARKER) && src.includes(END_MARKER);
}

function hasLegacyPreloadPatch(src) {
  return src.includes(LEGACY_PRELOAD_START) && src.includes(LEGACY_PRELOAD_END);
}

function stripLegacyPreloadBlock(src) {
  const start = src.indexOf(LEGACY_PRELOAD_START);
  if (start === -1) return src;
  const end = src.indexOf(LEGACY_PRELOAD_END, start);
  if (end === -1) return src;
  const before = src.slice(0, start).replace(/\r?\n$/, "");
  const after = src.slice(end + LEGACY_PRELOAD_END.length).replace(/^\r?\n/, "");
  return after ? `${before}\n${after}` : `${before}\n`;
}

function readOptionalAsarText(asarPath, relPath) {
  try { return readFileFromAsar(asarPath, relPath).toString("utf8"); } catch { return null; }
}

function deployExternalFiles(asarPath) {
  const extDir = getExternalDir();
  fs.mkdirSync(extDir, { recursive: true });
  for (const legacy of LEGACY_DEPLOY_FILES) {
    fs.rmSync(path.join(extDir, legacy), { force: true });
  }
  const deployedFiles = [];
  for (const rel of ALL_DEPLOY_FILES) {
    const src = path.join(LIB_DIR, rel);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(extDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    deployedFiles.push(rel);
  }
  fs.writeFileSync(path.join(extDir, "meta.json"), JSON.stringify({
    version: PKG.version,
    installedAt: new Date().toISOString(),
    asarPath,
    files: deployedFiles
  }, null, 2), "utf8");
  return {
    extDir,
    mainLoaderPath: path.join(extDir, "runtime", "main-loader.cjs"),
    deployedFiles
  };
}

function atomicReplaceOrStage(stagedPath, targetPath, waitLock) {
  try {
    fs.renameSync(stagedPath, targetPath);
    return { replaced: true, staged: false };
  } catch (err) {
    if (err && (err.code === "EBUSY" || err.code === "EPERM" || err.code === "EACCES")) {
      if (waitLock) {
        const helper = `const fs=require('node:fs');const s=${JSON.stringify(stagedPath)},t=${JSON.stringify(targetPath)};let n=0;const iv=setInterval(()=>{n++;if(!fs.existsSync(s)){clearInterval(iv);process.exit(0);}try{fs.renameSync(s,t);clearInterval(iv);process.exit(0);}catch{if(n>172800){clearInterval(iv);process.exit(1);}}},500);`;
        const child = spawn(process.execPath, ["-e", helper], { detached: true, stdio: "ignore", windowsHide: true });
        child.unref();
      }
      return { replaced: false, staged: true, stagedPath };
    }
    throw err;
  }
}

function installPatch(options = {}) {
  const asarPath = path.resolve(options.asarPath || findDefaultAsarPath());
  const dryRun = !!options.dryRun;
  const waitLock = options.waitLock !== false;
  if (!fs.existsSync(asarPath)) throw new Error(`未找到 Antumi app.asar: ${asarPath}`);

  const origBuf = readFileFromAsar(asarPath, MAIN_ENTRY);
  const origSrc = origBuf.toString("utf8");
  const alreadyPatched = isPatchedSource(origSrc);
  const nextSrc = applyLoaderBlock(origSrc);
  const nextBuf = Buffer.from(nextSrc, "utf8");
  const preloadSrc = readOptionalAsarText(asarPath, PRELOAD_ENTRY);
  const legacyPreloadPatched = !!(preloadSrc && hasLegacyPreloadPatch(preloadSrc));
  const bakPath = `${asarPath}.bak`;

  if (dryRun) {
    return {
      mode: "dry-run", asarPath, externalDir: getExternalDir(), alreadyPatched,
      legacyPreloadPatched, backupExists: fs.existsSync(bakPath),
      origBytes: origBuf.length, nextBytes: nextBuf.length, deployFileCount: ALL_DEPLOY_FILES.length
    };
  }

  const { extDir, mainLoaderPath, deployedFiles } = deployExternalFiles(asarPath);
  if (!fs.existsSync(bakPath) && !alreadyPatched) fs.copyFileSync(asarPath, bakPath);

  if (alreadyPatched && origSrc === nextSrc && !legacyPreloadPatched) {
    return {
      mode: "install", asarPath, backupPath: fs.existsSync(bakPath) ? bakPath : null,
      externalDir: extDir, mainLoaderPath, deployedFiles,
      alreadyPatched, cleanedLegacyPreload: false, replaced: true, staged: false, asarUnchanged: true
    };
  }

  const replacements = { [MAIN_ENTRY]: nextBuf };
  if (legacyPreloadPatched) replacements[PRELOAD_ENTRY] = Buffer.from(stripLegacyPreloadBlock(preloadSrc), "utf8");

  const stagedPath = `${asarPath}.effort-slider-staged`;
  patchFilesInAsar(asarPath, stagedPath, replacements);
  const res = atomicReplaceOrStage(stagedPath, asarPath, waitLock);
  return {
    mode: "install", asarPath, backupPath: fs.existsSync(bakPath) ? bakPath : null,
    externalDir: extDir, mainLoaderPath, deployedFiles,
    alreadyPatched, cleanedLegacyPreload: legacyPreloadPatched, ...res
  };
}

function uninstallPatch(options = {}) {
  const asarPath = path.resolve(options.asarPath || findDefaultAsarPath());
  const keepExternal = !!options.keepExternal;
  const waitLock = options.waitLock !== false;
  if (!fs.existsSync(asarPath)) throw new Error(`未找到 Antumi app.asar: ${asarPath}`);

  const bakPath = `${asarPath}.bak`;
  const stagedPath = `${asarPath}.effort-slider-restore`;
  let method = "strip";

  if (fs.existsSync(bakPath)) {
    fs.copyFileSync(bakPath, stagedPath);
    method = "backup";
  } else {
    const origSrc = readFileFromAsar(asarPath, MAIN_ENTRY).toString("utf8");
    const preloadSrc = readOptionalAsarText(asarPath, PRELOAD_ENTRY);
    const hasLegacy = !!(preloadSrc && hasLegacyPreloadPatch(preloadSrc));
    if (!isPatchedSource(origSrc) && !hasLegacy) {
      if (!keepExternal) fs.rmSync(getExternalDir(), { recursive: true, force: true });
      return { mode: "uninstall", asarPath, method: "none", alreadyClean: true, replaced: true };
    }
    const replacements = {};
    if (isPatchedSource(origSrc)) replacements[MAIN_ENTRY] = Buffer.from(stripLoaderBlock(origSrc), "utf8");
    if (hasLegacy) replacements[PRELOAD_ENTRY] = Buffer.from(stripLegacyPreloadBlock(preloadSrc), "utf8");
    patchFilesInAsar(asarPath, stagedPath, replacements);
  }

  const res = atomicReplaceOrStage(stagedPath, asarPath, waitLock);
  if (res.replaced && method === "backup") { try { fs.unlinkSync(bakPath); } catch {} }
  if (!keepExternal) fs.rmSync(getExternalDir(), { recursive: true, force: true });
  return { mode: "uninstall", asarPath, method, ...res };
}

function getStatus(options = {}) {
  const asarPath = path.resolve(options.asarPath || findDefaultAsarPath());
  const exists = fs.existsSync(asarPath);
  const extDir = getExternalDir();
  let patched = false;
  let legacyPreloadPatched = false;
  if (exists) {
    try { patched = isPatchedSource(readFileFromAsar(asarPath, MAIN_ENTRY).toString("utf8")); } catch {}
    const preloadSrc = readOptionalAsarText(asarPath, PRELOAD_ENTRY);
    legacyPreloadPatched = !!(preloadSrc && hasLegacyPreloadPatch(preloadSrc));
  }
  return {
    asarPath, asarExists: exists, patched, legacyPreloadPatched,
    backupExists: fs.existsSync(`${asarPath}.bak`),
    stagedExists: fs.existsSync(`${asarPath}.effort-slider-staged`),
    externalDir: extDir,
    externalMainLoaderExists: fs.existsSync(path.join(extDir, "runtime", "main-loader.cjs")),
    externalManifestExists: fs.existsSync(path.join(extDir, "manifest.cjs")),
    version: PKG.version
  };
}

function parseCliArgs(argv) {
  const cmd = argv[0] && !argv[0].startsWith("-") ? argv[0] : "install";
  const opts = { dryRun: false, keepExternal: false, waitLock: true, asarPath: null };
  for (let i = cmd === argv[0] ? 1 : 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--keep-external") opts.keepExternal = true;
    else if (a === "--no-wait") opts.waitLock = false;
    else if (a === "--asar" && argv[i + 1]) opts.asarPath = argv[++i];
  }
  return { cmd, opts };
}

if (require.main === module) {
  const { cmd, opts } = parseCliArgs(process.argv.slice(2));
  try {
    if (cmd === "status") {
      console.log(JSON.stringify(getStatus(opts), null, 2));
    } else if (cmd === "uninstall" || cmd === "restore") {
      const r = uninstallPatch(opts);
      console.log(r.replaced
        ? `[Antumi Effort Slider] 已还原 (${r.method}): ${r.asarPath}`
        : `[Antumi Effort Slider] app.asar 正被占用，已生成待还原文件并在关闭 Antumi 后自动替换: ${r.stagedPath}`);
    } else {
      const r = installPatch(opts);
      if (r.mode === "dry-run") {
        console.log(JSON.stringify(r, null, 2));
      } else if (r.replaced) {
        console.log(`[Antumi Effort Slider] 安装成功 v${PKG.version}\n  ASAR: ${r.asarPath}\n  外置模块目录: ${r.externalDir} (${r.deployedFiles.length} 个文件)\n  请重启 Antumi 生效。`);
      } else {
        console.log(`[Antumi Effort Slider] 外置模块已更新至 ${r.externalDir}。\n  检测到 Antumi 正在运行占用 app.asar，已生成待替换包并在后台等待：关闭 Antumi 后将自动完成替换，再次启动即可生效。`);
      }
    }
  } catch (err) {
    console.error(`[Antumi Effort Slider] 失败: ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  MAIN_ENTRY, PRELOAD_ENTRY, START_MARKER, END_MARKER, LEGACY_PRELOAD_START, LEGACY_PRELOAD_END,
  findDefaultAsarPath, getExternalDir, buildLoaderBlock, stripLoaderBlock, applyLoaderBlock,
  isPatchedSource, hasLegacyPreloadPatch, stripLegacyPreloadBlock, installPatch, uninstallPatch, getStatus
};
