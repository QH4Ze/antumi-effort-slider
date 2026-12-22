"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");
const { readFileFromAsar, patchSingleFileInAsar } = require("./asar-util.cjs");

const ROOT_DIR = path.resolve(__dirname, "..");
const CLIENT_SRC = path.join(ROOT_DIR, "lib", "client.js");
const TOKEN_BOARD_SRC = path.join(ROOT_DIR, "lib", "token-board.js");
const COLLECTOR_SRC = path.join(ROOT_DIR, "lib", "usage-collector.cjs");
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8"));

const MAIN_ENTRY = "out/main/index.js";
const START_MARKER = "/* __ANTUMI_EFFORT_SLIDER_START__ */";
const END_MARKER = "/* __ANTUMI_EFFORT_SLIDER_END__ */";

function getExternalDir() {
  const antumiHome = process.env.ANTUMI_HOME || path.join(os.homedir(), ".antumi");
  return path.join(antumiHome, "effort-slider");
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
    `const extDir=()=>{const h=process.env.ANTUMI_HOME||p.join(o.homedir(),".antumi");return p.join(h,"effort-slider");};`,
    `const readExt=(name)=>{const fp=p.join(extDir(),name);return f.existsSync(fp)?f.readFileSync(fp,"utf8"):null;};`,
    `const loadCollector=()=>{try{const fp=p.join(extDir(),"usage-collector.cjs");if(!f.existsSync(fp))return null;delete require.cache[fp];return require(fp);}catch{return null;}};`,
    `const shouldInject=(url)=>{if(!url)return false;if(url.startsWith("file://"))return true;if(/^https?:\\/\\/(127\\.0\\.0\\.1|localhost)(:\\d+)?\\//i.test(url))return true;return false;};`,
    `e.app.on("web-contents-created",(_ev,wc)=>{let lastSig="",iv=null;const pushUsage=(force)=>{try{if(wc.isDestroyed()||!shouldInject(wc.getURL()))return;const c=loadCollector();if(!c)return;const sig=c.getDbSignature();if(!force&&sig===lastSig)return;lastSig=sig;const snap=c.collectUsageSnapshot();wc.executeJavaScript("window.__antumiTokenBoardInitialData="+JSON.stringify(snap)+";window.__antumiTokenBoardPush&&window.__antumiTokenBoardPush(window.__antumiTokenBoardInitialData);",true).catch(()=>{});}catch{}};`,
    `wc.on("dom-ready",()=>{try{if(!shouldInject(wc.getURL()))return;const c1=readExt("client.js");if(c1)wc.executeJavaScript(c1,true).catch(()=>{});const c2=readExt("token-board.js");if(c2)wc.executeJavaScript(c2,true).catch(()=>{});pushUsage(true);if(!iv)iv=setInterval(()=>pushUsage(false),30000);}catch{}});`,
    `wc.on("console-message",(ev,lvl,msg)=>{try{const t=typeof lvl==="string"?lvl:(typeof ev?.message==="string"?ev.message:String(msg||""));if(t==="__ANTUMI_TOKEN_BOARD_REFRESH__"){pushUsage(true);setTimeout(()=>pushUsage(true),900);}}catch{}});`,
    `wc.on("destroyed",()=>{if(iv){clearInterval(iv);iv=null;}});});`,
    `}catch{}})();`,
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
  const clean = stripLoaderBlock(src).trimEnd();
  return `${clean}\n${buildLoaderBlock()}`;
}

function isPatchedSource(src) {
  return src.includes(START_MARKER) && src.includes(END_MARKER);
}

function deployExternalFiles(asarPath) {
  const extDir = getExternalDir();
  fs.mkdirSync(extDir, { recursive: true });
  const dstClient = path.join(extDir, "client.js");
  fs.copyFileSync(CLIENT_SRC, dstClient);
  const dstBoard = path.join(extDir, "token-board.js");
  if (fs.existsSync(TOKEN_BOARD_SRC)) fs.copyFileSync(TOKEN_BOARD_SRC, dstBoard);
  const dstCollector = path.join(extDir, "usage-collector.cjs");
  if (fs.existsSync(COLLECTOR_SRC)) fs.copyFileSync(COLLECTOR_SRC, dstCollector);
  fs.writeFileSync(path.join(extDir, "meta.json"), JSON.stringify({
    version: PKG.version,
    installedAt: new Date().toISOString(),
    asarPath
  }, null, 2), "utf8");
  return { extDir, dstClient, dstBoard, dstCollector };
}

function atomicReplaceOrStage(stagedPath, targetPath, waitLock) {
  try {
    fs.renameSync(stagedPath, targetPath);
    return { replaced: true, staged: false };
  } catch (err) {
    if (err && (err.code === "EBUSY" || err.code === "EPERM" || err.code === "EACCES")) {
      if (waitLock) {
        const helper = `const fs=require('node:fs');const s=${JSON.stringify(stagedPath)},t=${JSON.stringify(targetPath)};let n=0;const iv=setInterval(()=>{n++;try{fs.renameSync(s,t);clearInterval(iv);process.exit(0);}catch{if(n>3600){clearInterval(iv);process.exit(1);}}},500);`;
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
  const bakPath = `${asarPath}.bak`;

  if (dryRun) {
    return {
      mode: "dry-run",
      asarPath,
      externalDir: getExternalDir(),
      alreadyPatched,
      backupExists: fs.existsSync(bakPath),
      origBytes: origBuf.length,
      nextBytes: nextBuf.length
    };
  }

  const { extDir, dstClient } = deployExternalFiles(asarPath);
  if (!fs.existsSync(bakPath) && !alreadyPatched) {
    fs.copyFileSync(asarPath, bakPath);
  }

  const stagedPath = `${asarPath}.effort-slider-staged`;
  patchSingleFileInAsar(asarPath, stagedPath, MAIN_ENTRY, nextBuf);
  const res = atomicReplaceOrStage(stagedPath, asarPath, waitLock);
  return {
    mode: "install",
    asarPath,
    backupPath: fs.existsSync(bakPath) ? bakPath : null,
    externalDir: extDir,
    clientPath: dstClient,
    alreadyPatched,
    ...res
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
    if (!isPatchedSource(origSrc)) {
      if (!keepExternal) fs.rmSync(getExternalDir(), { recursive: true, force: true });
      return { mode: "uninstall", asarPath, method: "none", alreadyClean: true, replaced: true };
    }
    const cleanBuf = Buffer.from(stripLoaderBlock(origSrc), "utf8");
    patchSingleFileInAsar(asarPath, stagedPath, MAIN_ENTRY, cleanBuf);
  }

  const res = atomicReplaceOrStage(stagedPath, asarPath, waitLock);
  if (res.replaced && method === "backup") {
    try { fs.unlinkSync(bakPath); } catch {}
  }
  if (!keepExternal) fs.rmSync(getExternalDir(), { recursive: true, force: true });
  return { mode: "uninstall", asarPath, method, ...res };
}

function getStatus(options = {}) {
  const asarPath = path.resolve(options.asarPath || findDefaultAsarPath());
  const exists = fs.existsSync(asarPath);
  const extDir = getExternalDir();
  const extClient = path.join(extDir, "client.js");
  let patched = false;
  if (exists) {
    try { patched = isPatchedSource(readFileFromAsar(asarPath, MAIN_ENTRY).toString("utf8")); } catch {}
  }
  return {
    asarPath,
    asarExists: exists,
    patched,
    backupExists: fs.existsSync(`${asarPath}.bak`),
    stagedExists: fs.existsSync(`${asarPath}.effort-slider-staged`),
    externalDir: extDir,
    externalClientExists: fs.existsSync(extClient),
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
    else if (a === "--asar" && argv[i + 1]) { opts.asarPath = argv[++i]; }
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
        console.log(`[Antumi Effort Slider] 安装成功 v${PKG.version}\n  ASAR: ${r.asarPath}\n  外置脚本: ${r.clientPath}\n  请重启 Antumi 生效。`);
      } else {
        console.log(`[Antumi Effort Slider] 外置脚本已更新至 ${r.clientPath}。\n  检测到 Antumi 正在运行占用 app.asar，已生成待替换包并在后台等待：关闭 Antumi 后将自动完成替换，再次启动即可生效。`);
      }
    }
  } catch (err) {
    console.error(`[Antumi Effort Slider] 失败: ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  MAIN_ENTRY,
  START_MARKER,
  END_MARKER,
  findDefaultAsarPath,
  getExternalDir,
  buildLoaderBlock,
  stripLoaderBlock,
  applyLoaderBlock,
  isPatchedSource,
  installPatch,
  uninstallPatch,
  getStatus
};
