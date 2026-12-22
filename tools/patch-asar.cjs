"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { findEntry, readFileFromAsar, verifyAsarIntegrity, patchFilesInAsar } = require("./asar-util.cjs");

const ROOT_DIR = path.resolve(__dirname, "..");
const CLIENT_SRC = path.join(ROOT_DIR, "lib", "client.js");
const TOKEN_BOARD_SRC = path.join(ROOT_DIR, "lib", "token-board.js");
const COLLECTOR_SRC = path.join(ROOT_DIR, "lib", "usage-collector.cjs");
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8"));

const MAIN_ENTRY = "out/main/index.js";
const PRELOAD_ENTRY = "out/preload/index.js";
const START_MARKER = "/* __ANTUMI_EFFORT_SLIDER_START__ */";
const END_MARKER = "/* __ANTUMI_EFFORT_SLIDER_END__ */";
const LEGACY_PRELOAD_START = "/* ANTUMI_EFFORT_SLIDER_START */";
const LEGACY_PRELOAD_END = "/* ANTUMI_EFFORT_SLIDER_END */";
const STAGED_SUFFIX = ".effort-slider-staged";
const RESTORE_SUFFIX = ".effort-slider-restore";
const TASK_SUFFIX = ".effort-slider-task.json";
const LOADER_STATUS_FILE = "loader-status.json";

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
    `;(function(){const f=require("node:fs"),p=require("node:path"),o=require("node:os");`,
    `const extDir=()=>{const h=process.env.ANTUMI_HOME||p.join(o.homedir(),".antumi");return p.join(h,"effort-slider");};`,
    `const recordLog=(result,reason,stage)=>{try{const d=extDir();if(!f.existsSync(d))return;const lp=p.join(d,${JSON.stringify(LOADER_STATUS_FILE)});let prev={};try{prev=JSON.parse(f.readFileSync(lp,"utf8"));}catch{}const entry={time:new Date().toISOString(),stage:stage||"inject",result,reason:reason?String(reason):""};const hist=Array.isArray(prev.history)?prev.history.slice(-19):[];hist.push(entry);f.writeFileSync(lp,JSON.stringify({time:entry.time,stage:entry.stage,result:entry.result,reason:entry.reason,history:hist},null,2),"utf8");}catch{}};`,
    `try{const e=require("electron");`,
    `const readExt=(name)=>{const fp=p.join(extDir(),name);return f.existsSync(fp)?f.readFileSync(fp,"utf8"):null;};`,
    `const loadCollector=()=>{try{const fp=p.join(extDir(),"usage-collector.cjs");if(!f.existsSync(fp))return null;delete require.cache[fp];return require(fp);}catch(err){recordLog("error",err&&err.message||String(err),"collector");return null;}};`,
    `const shouldInject=(url)=>{if(!url)return false;if(url.startsWith("file://"))return true;if(/^https?:\\/\\/(127\\.0\\.0\\.1|localhost)(:\\d+)?\\//i.test(url))return true;return false;};`,
    `e.app.on("web-contents-created",(_ev,wc)=>{let lastSig="",iv=null;const pushUsage=(force)=>{try{if(wc.isDestroyed()||!shouldInject(wc.getURL()))return;const c=loadCollector();if(!c)return;const sig=c.getDbSignature();if(!force&&sig===lastSig)return;lastSig=sig;const snap=c.collectUsageSnapshot();wc.executeJavaScript("window.__antumiTokenBoardInitialData="+JSON.stringify(snap)+";window.__antumiTokenBoardPush&&window.__antumiTokenBoardPush(window.__antumiTokenBoardInitialData);",true).catch((err)=>recordLog("error",err&&err.message||String(err),"push-usage"));}catch(err){recordLog("error",err&&err.message||String(err),"push-usage");}};`,
    `wc.on("dom-ready",()=>{try{if(!shouldInject(wc.getURL()))return;const c1=readExt("client.js");if(!c1){recordLog("skipped","client.js not found","inject");return;}wc.executeJavaScript(c1,true).then(()=>recordLog("ok","","inject")).catch((err)=>recordLog("error",err&&err.message||String(err),"inject"));pushUsage(true);if(!iv)iv=setInterval(()=>pushUsage(false),30000);}catch(err){recordLog("error",err&&err.message||String(err),"dom-ready");}});`,
    `wc.on("console-message",(ev,lvl,msg)=>{try{const t=typeof lvl==="string"?lvl:(typeof ev?.message==="string"?ev.message:String(msg||""));if(t==="__ANTUMI_TOKEN_BOARD_REFRESH__"){pushUsage(true);setTimeout(()=>pushUsage(true),900);}}catch(err){recordLog("error",err&&err.message||String(err),"console-message");}});`,
    `wc.on("destroyed",()=>{if(iv){clearInterval(iv);iv=null;}});});`,
    `}catch(err){recordLog("error",err&&err.message||String(err),"boot");}})();`,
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

function getTaskFilePath(asarPath) {
  return `${asarPath}${TASK_SUFFIX}`;
}

function readTaskRecord(asarPath) {
  const fp = getTaskFilePath(asarPath);
  if (!fs.existsSync(fp)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(fp, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : { invalid: true, error: "任务记录格式无效" };
  } catch (err) {
    return { invalid: true, error: err.message };
  }
}

function writeTaskRecord(asarPath, record) {
  const fp = getTaskFilePath(asarPath);
  const data = JSON.stringify(record, null, 2);
  const tmp = `${fp}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, data, "utf8");
    fs.renameSync(tmp, fp);
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

function isTaskRecordValid(asarPath, taskId, expectedAction, expectedStagedPath) {
  const cur = readTaskRecord(asarPath);
  return !!(
    cur && !cur.invalid &&
    cur.taskId === taskId &&
    (!expectedAction || cur.action === expectedAction) &&
    (!expectedStagedPath || cur.stagedPath === expectedStagedPath)
  );
}

function clearTaskRecordIfMatch(asarPath, taskId) {
  if (!isTaskRecordValid(asarPath, taskId)) return;
  try { fs.unlinkSync(getTaskFilePath(asarPath)); } catch {}
}

function inspectAsarPackage(asarPath) {
  const { header } = verifyAsarIntegrity(asarPath);
  const mainBuf = readFileFromAsar(asarPath, MAIN_ENTRY);
  const mainSrc = mainBuf.toString("utf8");
  const preloadEntry = findEntry(header, PRELOAD_ENTRY);
  const preloadSrc = preloadEntry && !preloadEntry.files && !preloadEntry.unpacked
    ? readFileFromAsar(asarPath, PRELOAD_ENTRY).toString("utf8")
    : null;
  const pkgEntry = findEntry(header, "package.json");
  let pkg = null;
  if (pkgEntry && !pkgEntry.files && !pkgEntry.unpacked) {
    pkg = JSON.parse(readFileFromAsar(asarPath, "package.json").toString("utf8"));
  }
  return {
    mainBuf,
    mainSrc,
    preloadSrc,
    pkg,
    name: typeof pkg?.name === "string" ? pkg.name : null,
    version: typeof pkg?.version === "string" ? pkg.version : null,
    patched: isPatchedSource(mainSrc),
    hasMainMarker: mainSrc.includes(START_MARKER) || mainSrc.includes(END_MARKER),
    legacyPreloadPatched: !!(preloadSrc && hasLegacyPreloadPatch(preloadSrc)),
    hasLegacyMarker: !!(preloadSrc && (preloadSrc.includes(LEGACY_PRELOAD_START) || preloadSrc.includes(LEGACY_PRELOAD_END)))
  };
}

function validateBackupForRestore(bakPath, curInfo) {
  let bakInfo;
  try {
    bakInfo = inspectAsarPackage(bakPath);
  } catch (err) {
    return { valid: false, reason: `备份 ASAR 完整性校验失败: ${err.message}` };
  }
  if (curInfo.name && bakInfo.name && curInfo.name !== bakInfo.name) {
    return { valid: false, reason: `备份包名不匹配 (bak=${bakInfo.name}, current=${curInfo.name})` };
  }
  if (curInfo.version && (!bakInfo.version || bakInfo.version !== curInfo.version)) {
    return { valid: false, reason: `备份版本不匹配 (bak=${bakInfo.version || "未知"}, current=${curInfo.version})` };
  }
  if (bakInfo.hasMainMarker || bakInfo.hasLegacyMarker) {
    return { valid: false, reason: "备份仍包含新旧补丁标记" };
  }
  return { valid: true, info: bakInfo };
}

function readLoaderStatus(extDir) {
  const fp = path.join(extDir, LOADER_STATUS_FILE);
  if (!fs.existsSync(fp)) return null;
  try {
    return JSON.parse(fs.readFileSync(fp, "utf8"));
  } catch (err) {
    return { result: "error", reason: `loader-status.json 解析失败: ${err.message}` };
  }
}

function deployExternalFiles(asarPath, extDir, originalHash, patchedHash) {
  fs.mkdirSync(extDir, { recursive: true });
  // 目录交换时保留历史日志和用户文件，不复用旧的脚本或符号链接目标。
  const current = getExternalDir();
  const managed = new Set(["client.js", "token-board.js", "usage-collector.cjs", "meta.json"]);
  if (fs.existsSync(current)) {
    for (const name of fs.readdirSync(current)) {
      if (!managed.has(name.toLowerCase())) {
        fs.cpSync(path.join(current, name), path.join(extDir, name), { recursive: true, verbatimSymlinks: true });
      }
    }
  }
  const dstClient = path.join(extDir, "client.js");
  const clientCode = fs.readFileSync(CLIENT_SRC, "utf8");
  const boardCode = fs.existsSync(TOKEN_BOARD_SRC) ? fs.readFileSync(TOKEN_BOARD_SRC, "utf8") : "";
  fs.writeFileSync(dstClient, boardCode ? `${clientCode}\n;\n${boardCode}` : clientCode, "utf8");
  const dstBoard = path.join(extDir, "token-board.js");
  if (boardCode) fs.writeFileSync(dstBoard, boardCode, "utf8");
  const dstCollector = path.join(extDir, "usage-collector.cjs");
  if (fs.existsSync(COLLECTOR_SRC)) fs.copyFileSync(COLLECTOR_SRC, dstCollector);
  fs.writeFileSync(path.join(extDir, "meta.json"), JSON.stringify({
    version: PKG.version,
    originalHash, patchedHash,
    installedAt: new Date().toISOString(),
    asarPath
  }, null, 2), "utf8");
  return { extDir, dstClient, dstBoard, dstCollector };
}

function fileHash(file) {
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null))) hash.update(buf.subarray(0, n));
    return hash.digest("hex");
  } finally {
    fs.closeSync(fd);
  }
}

function withLock(target, fn) {
  const lock = getTaskFilePath(target) + ".lock";
  try {
    fs.mkdirSync(lock);
  } catch (err) {
    if (err.code === "EEXIST") throw Object.assign(new Error("任务锁已占用: " + lock), { code: "LOCKED" });
    throw err;
  }
  try { return fn(); } finally { fs.rmdirSync(lock); }
}

function discardStage(target, rec) {
  if (!rec || !/^[a-f0-9-]{36}$/.test(rec.taskId)) return;
  const suffix = rec.action === "install" ? STAGED_SUFFIX : RESTORE_SUFFIX;
  const file = target + suffix + "." + rec.taskId;
  if (file !== rec.stagedPath) return;
  fs.rmSync(file, { force: true });
  if (rec.action === "install") fs.rmSync(getExternalDir() + "." + rec.taskId, { recursive: true, force: true });
}

function failTask(rec, err) {
  if (!isTaskRecordValid(rec.targetPath, rec.taskId)) return;
  rec.state = err.code === "ETIMEDOUT" ? "timeout" : "failed";
  rec.error = (err.code || "ERROR") + ": " + err.message;
  rec.lastAttempt = new Date().toISOString();
  writeTaskRecord(rec.targetPath, rec);
  discardStage(rec.targetPath, rec);
}

function commitStage(rec, opts) {
  const { targetPath, stagedPath, taskId } = rec;
  if (!isTaskRecordValid(targetPath, taskId, rec.action, stagedPath)) return false;
  const ext = getExternalDir();
  const previous = ext + ".old." + taskId;
  let moved = false;
  let deployed = false;
  try {
    if (opts.deploy) {
      if (fs.existsSync(ext)) {
        fs.renameSync(ext, previous);
        moved = true;
      }
      fs.renameSync(ext + "." + taskId, ext);
      deployed = true;
    }
    fs.renameSync(stagedPath, targetPath);
  } catch (err) {
    try {
      if (deployed) fs.renameSync(ext, ext + "." + taskId);
      if (moved) fs.renameSync(previous, ext);
    } catch (rollback) {
      throw new Error("外置目录回滚失败: " + previous + ": " + rollback.message);
    }
    throw err;
  }
  clearTaskRecordIfMatch(targetPath, taskId);
  try {
    if (moved) fs.rmSync(previous, { recursive: true, force: true });
    if (opts.cleanupBackupPath) fs.unlinkSync(opts.cleanupBackupPath);
    if (opts.cleanupExternalDir) fs.rmSync(ext, { recursive: true, force: true });
  } catch (err) { console.warn("替换成功，清理失败:", err.message); }
  return true;
}

function busy(err) {
  return ["EBUSY", "EPERM", "EACCES"].includes(err.code);
}

// 网络安装脚本退出时会删除源码目录，后台进程必须能独立完成替换。
function retryWorker(rec, opts) {
  const deadline = Date.now() + 1800000;
  const { targetPath, stagedPath, taskId } = rec;
  const timer = setInterval(() => {
    try {
      withLock(targetPath, () => {
        if (!isTaskRecordValid(targetPath, taskId, rec.action, stagedPath)) return clearInterval(timer);
        try {
          if (Date.now() >= deadline) throw Object.assign(new Error("替换超时"), { code: "ETIMEDOUT" });
          for (const [file, stamp] of [[targetPath, rec.sourceStamp], [stagedPath, rec.stageStamp]]) {
            if (fileStamp(file) !== stamp) throw new Error("等待期间文件已改变: " + file);
          }
          commitStage(rec, opts);
          clearInterval(timer);
        } catch (err) {
          if (busy(err)) return;
          clearInterval(timer);
          failTask(rec, err);
        }
      });
    } catch (err) {
      if (err.code !== "LOCKED" || Date.now() > deadline + 60000) throw err;
    }
  }, 500);
}

function fileStamp(file) {
  const st = fs.statSync(file, { bigint: true });
  return [st.dev, st.ino, st.size, st.ctimeNs, st.mtimeNs].join(":");
}

function startWorker(rec, opts) {
  const deps = [getExternalDir, getTaskFilePath, readTaskRecord, writeTaskRecord, isTaskRecordValid,
    clearTaskRecordIfMatch, discardStage, withLock, failTask, commitStage, fileStamp, busy, retryWorker];
  const code = [
    'const fs=require("node:fs"),os=require("node:os"),path=require("node:path");',
    'const {TASK_SUFFIX,STAGED_SUFFIX,RESTORE_SUFFIX,rec,opts}=JSON.parse(process.argv[1]);',
    ...deps.map(fn => fn.toString()),
    'retryWorker(rec, opts);'
  ].join("\n");
  const input = JSON.stringify({ TASK_SUFFIX, STAGED_SUFFIX, RESTORE_SUFFIX, rec, opts });
  const child = spawn(process.execPath, ["-e", code, input], { detached: true, stdio: "ignore", windowsHide: true });
  child.once("error", err => {
    try { withLock(rec.targetPath, () => failTask(rec, err)); } catch (e) { console.error(e.message); }
  });
  if (!child.pid) throw new Error("后台助手启动失败");
  child.unref();
  rec.worker = true;
  rec.pid = child.pid;
  writeTaskRecord(rec.targetPath, rec);
}

function atomicReplaceOrStage(stagedPath, targetPath, waitLock, opts = {}) {
  return withLock(targetPath, () => replaceLocked(stagedPath, targetPath, waitLock, opts));
}

function replaceLocked(stagedPath, targetPath, waitLock, opts) {
  const { action = stagedPath.endsWith(RESTORE_SUFFIX) ? "uninstall" : "install", taskId = crypto.randomUUID() } = opts;
  const rec = { taskId, action, stagedPath, targetPath, pid: process.pid, timestamp: new Date().toISOString() };
  if (opts.skipWriteTask && !isTaskRecordValid(targetPath, taskId, action, stagedPath)) {
    return { replaced: false, staged: false, aborted: true, reason: "task-invalidated", taskId };
  }
  inspectAsarPackage(stagedPath);
  rec.sourceStamp = fileStamp(targetPath);
  if (opts.sourceStamp && opts.sourceStamp !== rec.sourceStamp) throw new Error("准备期间目标 ASAR 已改变");
  rec.stageStamp = fileStamp(stagedPath);
  const old = readTaskRecord(targetPath);
  writeTaskRecord(targetPath, rec);
  try {
    if (old?.taskId !== taskId) discardStage(targetPath, old);
    try {
      if (!commitStage(rec, opts)) throw new Error("任务已失效");
      return { replaced: true, staged: false, taskId };
    } catch (err) {
      if (!busy(err)) throw err;
      if (waitLock) startWorker(rec, opts);
      return { replaced: false, staged: true, stagedPath, taskId, taskFile: getTaskFilePath(targetPath) };
    }
  } catch (err) {
    failTask(rec, err);
    throw err;
  }
}

function runPatch(options, action, run) {
  const target = path.resolve(options.asarPath || findDefaultAsarPath());
  if (options.dryRun && action === "install") return run(options);
  return withLock(target, () => {
    const taskId = crypto.randomUUID();
    const stagedPath = target + (action === "install" ? STAGED_SUFFIX : RESTORE_SUFFIX) + "." + taskId;
    try {
      return run({ ...options, asarPath: target, taskId, stagedPath, sourceStamp: fileStamp(target) });
    } catch (err) {
      discardStage(target, { taskId, stagedPath, action });
      throw err;
    }
  });
}

function installPatch(options = {}) {
  return runPatch(options, "install", installLocked);
}

function uninstallPatch(options = {}) {
  return runPatch(options, "uninstall", uninstallLocked);
}

function readBinding(asarPath) {
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(getExternalDir(), "meta.json"), "utf8"));
    if (meta.asarPath === asarPath && meta.patchedHash === fileHash(asarPath)) return meta.originalHash;
  } catch {}
  return null;
}

function installLocked(options = {}) {
  const asarPath = path.resolve(options.asarPath || findDefaultAsarPath());
  const dryRun = !!options.dryRun;
  const waitLock = options.waitLock !== false;
  if (!fs.existsSync(asarPath)) throw new Error(`未找到 Antumi app.asar: ${asarPath}`);

  let curInfo;
  try {
    curInfo = inspectAsarPackage(asarPath);
  } catch (err) {
    throw new Error(`当前 app.asar 已损坏，已中止写入: ${err.message}`);
  }

  const origBuf = curInfo.mainBuf;
  const origSrc = curInfo.mainSrc;
  const alreadyPatched = curInfo.patched;
  const nextSrc = applyLoaderBlock(origSrc);
  const nextBuf = Buffer.from(nextSrc, "utf8");
  const preloadSrc = curInfo.preloadSrc;
  const legacyPreloadPatched = curInfo.legacyPreloadPatched;
  const bakPath = `${asarPath}.bak`;

  if (dryRun) {
    return {
      mode: "dry-run",
      asarPath,
      externalDir: getExternalDir(),
      alreadyPatched,
      legacyPreloadPatched,
      backupExists: fs.existsSync(bakPath),
      origBytes: origBuf.length,
      nextBytes: nextBuf.length
    };
  }

  const extDir = getExternalDir();
  const dstClient = path.join(extDir, "client.js");
  if (!fs.existsSync(bakPath) && !alreadyPatched && !legacyPreloadPatched) {
    try {
      fs.copyFileSync(asarPath, bakPath, fs.constants.COPYFILE_EXCL);
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
    }
  }

  const replacements = { [MAIN_ENTRY]: nextBuf };
  if (legacyPreloadPatched) {
    replacements[PRELOAD_ENTRY] = Buffer.from(stripLegacyPreloadBlock(preloadSrc), "utf8");
  }

  const { stagedPath, taskId } = options;
  patchFilesInAsar(asarPath, stagedPath, replacements);
  const originalHash = alreadyPatched || legacyPreloadPatched ? readBinding(asarPath) : fileHash(asarPath);
  deployExternalFiles(asarPath, extDir + "." + taskId, originalHash, fileHash(stagedPath));
  const res = replaceLocked(stagedPath, asarPath, waitLock, { action: "install", taskId, sourceStamp: options.sourceStamp, deploy: true });
  return {
    mode: "install",
    asarPath,
    backupPath: fs.existsSync(bakPath) ? bakPath : null,
    externalDir: extDir,
    clientPath: dstClient,
    alreadyPatched,
    cleanedLegacyPreload: legacyPreloadPatched,
    ...res
  };
}

function uninstallLocked(options = {}) {
  const asarPath = path.resolve(options.asarPath || findDefaultAsarPath());
  const keepExternal = !!options.keepExternal;
  const waitLock = options.waitLock !== false;
  if (!fs.existsSync(asarPath)) throw new Error(`未找到 Antumi app.asar: ${asarPath}`);

  let curInfo;
  try {
    curInfo = inspectAsarPackage(asarPath);
  } catch (err) {
    throw new Error(`当前 app.asar 已损坏，已中止写入: ${err.message}`);
  }

  const bakPath = `${asarPath}.bak`;
  const { stagedPath, taskId } = options;
  let method = "strip";
  let backupSkippedReason = null;
  if (!curInfo.patched && !curInfo.legacyPreloadPatched) {
    const old = readTaskRecord(asarPath);
    fs.rmSync(getTaskFilePath(asarPath), { force: true });
    discardStage(asarPath, old);
    if (!keepExternal) fs.rmSync(getExternalDir(), { recursive: true, force: true });
    return { mode: "uninstall", asarPath, method: "none", alreadyClean: true, replaced: false };
  }
  if (fs.existsSync(bakPath)) {
    const check = validateBackupForRestore(bakPath, curInfo);
    if (!check.valid) backupSkippedReason = check.reason;
    else if (readBinding(asarPath) !== fileHash(bakPath)) backupSkippedReason = "备份与当前构建不匹配";
    else {
      fs.copyFileSync(bakPath, stagedPath);
      method = "backup";
    }
  }
  if (method !== "backup") {
    const replacements = {};
    if (curInfo.patched) replacements[MAIN_ENTRY] = Buffer.from(stripLoaderBlock(curInfo.mainSrc), "utf8");
    if (curInfo.legacyPreloadPatched) replacements[PRELOAD_ENTRY] = Buffer.from(stripLegacyPreloadBlock(curInfo.preloadSrc), "utf8");
    patchFilesInAsar(asarPath, stagedPath, replacements);
  }

  const res = replaceLocked(stagedPath, asarPath, waitLock, {
    taskId,
    sourceStamp: options.sourceStamp,
    action: "uninstall",
    cleanupBackupPath: method === "backup" ? bakPath : null,
    cleanupExternalDir: !keepExternal ? getExternalDir() : null
  });
  return {
    mode: "uninstall",
    asarPath,
    method,
    ...(backupSkippedReason ? { backupSkippedReason } : {}),
    ...res
  };
}

function getStatus(options = {}) {
  const asarPath = path.resolve(options.asarPath || findDefaultAsarPath());
  const exists = fs.existsSync(asarPath);
  const extDir = getExternalDir();
  const extClient = path.join(extDir, "client.js");
  const record = readTaskRecord(asarPath);
  let taskError = record?.error || null;
  if (record?.worker && !taskError && Number.isSafeInteger(record.pid) && record.pid > 0) {
    try { process.kill(record.pid, 0); } catch (err) {
      if (err.code === "ESRCH") taskError = "后台助手已退出";
    }
  }
  const failed = ["failed", "timeout"].includes(record?.state) || !!taskError;
  const suffix = record?.action === "install" ? STAGED_SUFFIX : RESTORE_SUFFIX;
  const expected = asarPath + suffix;
  const valid = record?.targetPath === asarPath && record.taskId && ["install", "uninstall"].includes(record.action)
    && [expected, expected + "." + record.taskId].includes(record.stagedPath) && fs.existsSync(record.stagedPath);
  const pendingTask = valid && !failed ? record : null;
  const dir = path.dirname(asarPath);
  const names = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  function stages(suffix) {
    const prefix = path.basename(asarPath) + suffix;
    return names.filter(name => name === prefix || (name.startsWith(prefix + ".") &&
      /^[a-f0-9-]{36}$/.test(name.slice(prefix.length + 1)))).map(name => path.join(dir, name));
  }
  const installs = stages(STAGED_SUFFIX);
  const restores = stages(RESTORE_SUFFIX);
  const stagedExists = installs.length > 0;
  const restoreExists = restores.length > 0;
  const orphanedFiles = [...installs, ...restores].filter(file => file !== pendingTask?.stagedPath);
  const backupExists = fs.existsSync(asarPath + ".bak");

  let asarValid = false;
  let error = null;
  let appVersion = null;
  let patched = false;
  let legacyPreloadPatched = false;

  if (exists) {
    try {
      const info = inspectAsarPackage(asarPath);
      asarValid = true;
      appVersion = info.version;
      patched = info.patched;
      legacyPreloadPatched = info.legacyPreloadPatched;
    } catch (err) {
      error = err.message;
    }
  } else {
    error = `未找到 Antumi app.asar: ${asarPath}`;
  }

  const status = !exists
    ? "missing"
    : !asarValid
      ? "corrupted"
      : failed ? (record.state === "timeout" ? "timeout" : "failed")
      : pendingTask ? "pending-" + pendingTask.action
      : record || stagedExists || restoreExists ? "orphaned"
      : patched ? "patched" : "unpatched";

  return {
    status,
    asarPath,
    asarExists: exists,
    asarValid,
    error,
    appVersion,
    patched,
    legacyPreloadPatched,
    backupExists,
    stagedExists,
    restoreExists,
    pendingTask,
    taskError,
    orphanedFiles,
    externalDir: extDir,
    externalClientExists: fs.existsSync(extClient),
    loaderStatus: readLoaderStatus(extDir),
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
      if (r.staged && !opts.waitLock) console.log("仅暂存，未启动后台助手: " + r.stagedPath);
      else console.log(r.replaced || r.alreadyClean
        ? `[Antumi Effort Slider] 已还原 (${r.method}): ${r.asarPath}`
        : `[Antumi Effort Slider] app.asar 正被占用，已生成待还原文件并在关闭 Antumi 后自动替换: ${r.stagedPath}`);
    } else {
      const r = installPatch(opts);
      if (r.mode === "dry-run") {
        console.log(JSON.stringify(r, null, 2));
      } else if (r.staged && !opts.waitLock) {
        console.log("仅暂存，未启动后台助手: " + r.stagedPath);
      } else if (r.replaced) {
        console.log(`[Antumi Effort Slider] 安装成功 v${PKG.version}\n  ASAR: ${r.asarPath}\n  外置脚本: ${r.clientPath}\n  请重启 Antumi 生效。`);
      } else {
        console.log(`[Antumi Effort Slider] 外置脚本已暂存，目标路径为 ${r.clientPath}。\n  检测到 Antumi 正在运行占用 app.asar，已生成待替换包并在后台等待：关闭 Antumi 后将自动完成替换，再次启动即可生效。`);
      }
    }
  } catch (err) {
    console.error(`[Antumi Effort Slider] 失败: ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  MAIN_ENTRY,
  PRELOAD_ENTRY,
  START_MARKER,
  END_MARKER,
  LEGACY_PRELOAD_START,
  LEGACY_PRELOAD_END,
  STAGED_SUFFIX,
  RESTORE_SUFFIX,
  TASK_SUFFIX,
  LOADER_STATUS_FILE,
  findDefaultAsarPath,
  getExternalDir,
  getTaskFilePath,
  readTaskRecord,
  writeTaskRecord,
  isTaskRecordValid,
  inspectAsarPackage,
  validateBackupForRestore,
  atomicReplaceOrStage,
  buildLoaderBlock,
  stripLoaderBlock,
  applyLoaderBlock,
  isPatchedSource,
  hasLegacyPreloadPatch,
  stripLegacyPreloadBlock,
  installPatch,
  uninstallPatch,
  getStatus
};
