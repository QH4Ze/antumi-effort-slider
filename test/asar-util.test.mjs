import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const asarUtil = require("../tools/asar-util.cjs");
const patcher = require("../tools/patch-asar.cjs");

function withTempWorkspace(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-slider-test-"));
  const prevHome = process.env.ANTUMI_HOME;
  process.env.ANTUMI_HOME = path.join(dir, "antumi-home");
  const cleanup = () => {
    if (prevHome === undefined) delete process.env.ANTUMI_HOME;
    else process.env.ANTUMI_HOME = prevHome;
    fs.rmSync(dir, { recursive: true, force: true });
  };
  try {
    const res = fn(dir);
    if (res && typeof res.then === "function") return res.finally(cleanup);
    cleanup();
    return res;
  } catch (err) {
    cleanup();
    throw err;
  }
}

test("asar-util creates, reads, patches single file, and updates SHA-256 integrity", () => {
  withTempWorkspace((dir) => {
    const asarPath = path.join(dir, "app.asar");
    const patchedPath = path.join(dir, "app-patched.asar");
    asarUtil.createAsarFromFiles(asarPath, {
      "package.json": JSON.stringify({ name: "@antumi/desktop", main: "./out/main/index.js" }),
      "out/main/index.js": '"use strict";\nconst electron = require("electron");\nconsole.log("orig");\n',
      "out/renderer/index.html": "<!doctype html><html><body>Antumi</body></html>"
    });

    const origMain = asarUtil.readFileFromAsar(asarPath, "out/main/index.js").toString("utf8");
    assert.ok(origMain.includes('console.log("orig")'));

    const nextContent = Buffer.from(origMain + "\n// patched!\n", "utf8");
    asarUtil.patchSingleFileInAsar(asarPath, patchedPath, "out/main/index.js", nextContent);

    assert.equal(asarUtil.readFileFromAsar(patchedPath, "out/main/index.js").toString("utf8"), nextContent.toString("utf8"));
    assert.equal(asarUtil.readFileFromAsar(patchedPath, "out/renderer/index.html").toString("utf8"), "<!doctype html><html><body>Antumi</body></html>");

    const { header } = asarUtil.readAsarHeader(patchedPath);
    const entry = asarUtil.findEntry(header, "out/main/index.js");
    assert.equal(entry.size, nextContent.length);
    assert.deepEqual(entry.integrity, asarUtil.computeIntegrity(nextContent));
  });
});

test("patch-asar supports install, idempotent reinstall, backup restore, and strip fallback", () => {
  withTempWorkspace((dir) => {
    const asarPath = path.join(dir, "app.asar");
    const origMain = '"use strict";\nconst electron = require("electron");\n';
    asarUtil.createAsarFromFiles(asarPath, {
      "package.json": '{"name":"@antumi/desktop"}',
      "out/main/index.js": origMain
    });

    const r1 = patcher.installPatch({ asarPath, waitLock: false });
    assert.equal(r1.replaced, true);
    assert.equal(fs.existsSync(`${asarPath}.bak`), true);
    assert.equal(fs.existsSync(r1.clientPath), true);
    assert.equal(patcher.getStatus({ asarPath }).patched, true);

    const patchedMain1 = asarUtil.readFileFromAsar(asarPath, patcher.MAIN_ENTRY).toString("utf8");
    assert.equal(patchedMain1.split(patcher.START_MARKER).length - 1, 1);

    // Idempotent second install keeps single marker block and preserves original .bak
    const r2 = patcher.installPatch({ asarPath, waitLock: false });
    assert.equal(r2.alreadyPatched, true);
    const patchedMain2 = asarUtil.readFileFromAsar(asarPath, patcher.MAIN_ENTRY).toString("utf8");
    assert.equal(patchedMain2.split(patcher.START_MARKER).length - 1, 1);

    // Uninstall via backup
    const u1 = patcher.uninstallPatch({ asarPath, waitLock: false });
    assert.equal(u1.method, "backup");
    assert.equal(patcher.getStatus({ asarPath }).patched, false);
    assert.equal(asarUtil.readFileFromAsar(asarPath, patcher.MAIN_ENTRY).toString("utf8"), origMain);

    // Reinstall, delete .bak, then uninstall via marker stripping
    patcher.installPatch({ asarPath, waitLock: false });
    fs.unlinkSync(`${asarPath}.bak`);
    const u2 = patcher.uninstallPatch({ asarPath, waitLock: false });
    assert.equal(u2.method, "strip");
    assert.equal(patcher.getStatus({ asarPath }).patched, false);
    assert.equal(asarUtil.readFileFromAsar(asarPath, patcher.MAIN_ENTRY).toString("utf8").trim(), origMain.trim());
  });
});

test("patch-asar strips legacy preload slider hook to prevent dual-mount style conflict", () => {
  withTempWorkspace((dir) => {
    const asarPath = path.join(dir, "app.asar");
    const origMain = '"use strict";\nconst electron = require("electron");\n';
    const cleanPreload = '"use strict";\nconst electron = require("electron");\n';
    const legacyPreload = `${cleanPreload}\n${patcher.LEGACY_PRELOAD_START}\nconsole.log("legacy");\n${patcher.LEGACY_PRELOAD_END}\n`;
    asarUtil.createAsarFromFiles(asarPath, {
      "package.json": '{"name":"@antumi/desktop"}',
      "out/main/index.js": origMain,
      "out/preload/index.js": legacyPreload
    });

    assert.equal(patcher.getStatus({ asarPath }).legacyPreloadPatched, true);
    const res = patcher.installPatch({ asarPath, waitLock: false });
    assert.equal(res.replaced, true);
    assert.equal(res.cleanedLegacyPreload, true);
    assert.equal(patcher.getStatus({ asarPath }).legacyPreloadPatched, false);
    const nextPreload = asarUtil.readFileFromAsar(asarPath, patcher.PRELOAD_ENTRY).toString("utf8");
    assert.equal(nextPreload.includes(patcher.LEGACY_PRELOAD_START), false);
    assert.equal(nextPreload.trim(), cleanPreload.trim());
  });
});

test("getStatus reports explicit errors for corrupted ASAR and detects staged/restore files", () => {
  withTempWorkspace((dir) => {
    const asarPath = path.join(dir, "app.asar");
    fs.writeFileSync(asarPath, "not-a-valid-asar", "utf8");
    const bad = patcher.getStatus({ asarPath });
    assert.equal(bad.status, "corrupted");
    assert.equal(bad.asarValid, false);
    assert.equal(bad.patched, false);
    assert.ok(typeof bad.error === "string" && bad.error.length > 0);

    asarUtil.createAsarFromFiles(asarPath, {
      "package.json": '{"name":"@antumi/desktop","version":"1.2.3"}',
      "out/main/index.js": '"use strict";\n'
    });
    fs.writeFileSync(`${asarPath}${patcher.STAGED_SUFFIX}`, "tmp");
    assert.equal(patcher.getStatus({ asarPath }).stagedExists, true);
    assert.equal(patcher.getStatus({ asarPath }).status, "orphaned");
    fs.unlinkSync(`${asarPath}${patcher.STAGED_SUFFIX}`);

    fs.writeFileSync(`${asarPath}${patcher.RESTORE_SUFFIX}`, "tmp");
    assert.equal(patcher.getStatus({ asarPath }).restoreExists, true);
    assert.equal(patcher.getStatus({ asarPath }).status, "orphaned");
  });
});

test("uninstallPatch aborts when current app.asar is corrupted without touching files", () => {
  withTempWorkspace((dir) => {
    const asarPath = path.join(dir, "app.asar");
    const bakPath = `${asarPath}.bak`;
    const extDir = patcher.getExternalDir();
    fs.mkdirSync(extDir, { recursive: true });
    fs.writeFileSync(path.join(extDir, "client.js"), "console.log(1);", "utf8");

    asarUtil.createAsarFromFiles(bakPath, {
      "package.json": '{"name":"@antumi/desktop","version":"1.0.0"}',
      "out/main/index.js": '"use strict";\n'
    });
    fs.writeFileSync(asarPath, "corrupted-bytes", "utf8");

    assert.throws(() => patcher.uninstallPatch({ asarPath, waitLock: false }), /已损坏|已中止/);
    assert.equal(fs.existsSync(extDir), true);
    assert.equal(fs.existsSync(bakPath), true);
    assert.equal(fs.existsSync(`${asarPath}${patcher.RESTORE_SUFFIX}`), false);
  });
});

test("uninstallPatch rejects corrupted, version-mismatched, or patched .bak and falls back to strip", () => {
  withTempWorkspace((dir) => {
    const asarPath = path.join(dir, "app.asar");
    const bakPath = `${asarPath}.bak`;
    const origMain = '"use strict";\nconsole.log("v2");\n';
    asarUtil.createAsarFromFiles(asarPath, {
      "package.json": '{"name":"@antumi/desktop","version":"2.0.0"}',
      "out/main/index.js": origMain,
      "out/preload/index.js": '"use strict";\n'
    });
    patcher.installPatch({ asarPath, waitLock: false });

    // 1) Corrupted .bak
    fs.writeFileSync(bakPath, "bad-bak-data", "utf8");
    const rCorrupt = patcher.uninstallPatch({ asarPath, waitLock: false });
    assert.equal(rCorrupt.method, "strip");
    assert.match(rCorrupt.backupSkippedReason, /完整性/);
    assert.equal(patcher.getStatus({ asarPath }).patched, false);

    // 2) Version-mismatched .bak
    patcher.installPatch({ asarPath, waitLock: false });
    asarUtil.createAsarFromFiles(bakPath, {
      "package.json": '{"name":"@antumi/desktop","version":"1.0.0"}',
      "out/main/index.js": '"use strict";\nconsole.log("v1");\n'
    });
    const rVer = patcher.uninstallPatch({ asarPath, waitLock: false });
    assert.equal(rVer.method, "strip");
    assert.match(rVer.backupSkippedReason, /版本不匹配/);
    assert.equal(asarUtil.readFileFromAsar(asarPath, patcher.MAIN_ENTRY).toString("utf8").trim(), origMain.trim());

    // 3) .bak containing legacy preload marker
    patcher.installPatch({ asarPath, waitLock: false });
    asarUtil.createAsarFromFiles(bakPath, {
      "package.json": '{"name":"@antumi/desktop","version":"2.0.0"}',
      "out/main/index.js": origMain,
      "out/preload/index.js": `${patcher.LEGACY_PRELOAD_START}\n${patcher.LEGACY_PRELOAD_END}\n`
    });
    const rMarked = patcher.uninstallPatch({ asarPath, waitLock: false });
    assert.equal(rMarked.method, "strip");
    assert.match(rMarked.backupSkippedReason, /补丁标记/);
    assert.equal(patcher.getStatus({ asarPath }).patched, false);
  });
});

test("uninstallPatch keeps external dir when replace is staged due to EBUSY", () => {
  withTempWorkspace((dir) => {
    const asarPath = path.join(dir, "app.asar");
    asarUtil.createAsarFromFiles(asarPath, {
      "package.json": '{"name":"@antumi/desktop","version":"1.0.0"}',
      "out/main/index.js": '"use strict";\n'
    });
    patcher.installPatch({ asarPath, waitLock: false });

    const origRename = fs.renameSync;
    fs.renameSync = (src, dst) => {
      if (dst === asarPath) {
        const err = new Error("busy");
        err.code = "EBUSY";
        throw err;
      }
      return origRename(src, dst);
    };
    try {
      const res = patcher.uninstallPatch({ asarPath, waitLock: false });
      assert.equal(res.replaced, false);
      assert.equal(res.staged, true);
      assert.equal(fs.existsSync(patcher.getExternalDir()), true);
      assert.equal(fs.existsSync(`${asarPath}.bak`), true);
      assert.equal(fs.existsSync(patcher.getTaskFilePath(asarPath)), true);
      assert.equal(patcher.getStatus({ asarPath }).status, "pending-uninstall");
    } finally {
      fs.renameSync = origRename;
    }
  });
});

test("atomicReplaceOrStage invalidates older taskId and aborts stale replacement", () => {
  withTempWorkspace((dir) => {
    const targetPath = path.join(dir, "app.asar");
    const stagedOld = `${targetPath}${patcher.STAGED_SUFFIX}`;
    const stagedNew = `${targetPath}${patcher.RESTORE_SUFFIX}`;
    fs.writeFileSync(targetPath, "original", "utf8");
    fs.writeFileSync(stagedOld, "old-payload", "utf8");
    fs.writeFileSync(stagedNew, "new-payload", "utf8");

    patcher.writeTaskRecord(targetPath, {
      taskId: "task-old",
      pid: process.pid,
      timestamp: new Date().toISOString(),
      action: "install",
      stagedPath: stagedOld,
      targetPath
    });
    assert.equal(patcher.isTaskRecordValid(targetPath, "task-old", "install", stagedOld), true);

    patcher.writeTaskRecord(targetPath, {
      taskId: "task-new",
      pid: process.pid,
      timestamp: new Date().toISOString(),
      action: "uninstall",
      stagedPath: stagedNew,
      targetPath
    });
    assert.equal(patcher.isTaskRecordValid(targetPath, "task-old", "install", stagedOld), false);

    const aborted = patcher.atomicReplaceOrStage(stagedOld, targetPath, false, {
      action: "install",
      taskId: "task-old",
      skipWriteTask: true
    });
    assert.equal(aborted.replaced, false);
    assert.equal(aborted.aborted, true);
    assert.equal(fs.readFileSync(stagedNew, "utf8"), "new-payload");
    assert.equal(patcher.readTaskRecord(targetPath).taskId, "task-new");
    assert.equal(fs.readFileSync(targetPath, "utf8"), "original");
  });
});

test("buildLoaderBlock captures injection errors and writes loader-status.json", async () => {
  await withTempWorkspace(async () => {
    const extDir = patcher.getExternalDir();
    fs.mkdirSync(extDir, { recursive: true });
    fs.writeFileSync(path.join(extDir, "client.js"), "window.__ok = true;", "utf8");

    const handlers = {};
    const wcHandlers = {};
    const fakeElectron = {
      app: { on(ev, fn) { handlers[ev] = fn; } }
    };
    const fakeWc = {
      isDestroyed: () => false,
      getURL: () => "file:///app/index.html",
      on(ev, fn) { wcHandlers[ev] = fn; },
      executeJavaScript: () => Promise.reject(new Error("CSP blocked eval"))
    };

    const code = patcher.buildLoaderBlock();
    vm.runInNewContext(code, {
      require: (id) => (id === "electron" ? fakeElectron : require(id)),
      process,
      setInterval: () => 1,
      clearInterval: () => {},
      setTimeout: () => 1
    });
    handlers["web-contents-created"]({}, fakeWc);
    wcHandlers["dom-ready"]();
    await new Promise((r) => setTimeout(r, 30));

    const logPath = path.join(extDir, patcher.LOADER_STATUS_FILE);
    assert.equal(fs.existsSync(logPath), true);
    const log = JSON.parse(fs.readFileSync(logPath, "utf8"));
    assert.equal(log.result, "error");
    assert.match(log.reason, /CSP blocked eval/);
    assert.ok(typeof log.time === "string" && log.time.length > 0);
  });
});

function fixture(dir, main = "fresh") {
  const asarPath = path.join(dir, "app.asar");
  asarUtil.createAsarFromFiles(asarPath, {
    "package.json": '{"name":"antumi","version":"1.0.0"}',
    [patcher.MAIN_ENTRY]: main
  });
  return asarPath;
}

test("same-version stale backup cannot roll back clean or patched builds", () => {
  withTempWorkspace(dir => {
    const asarPath = fixture(dir, "older");
    fs.copyFileSync(asarPath, asarPath + ".bak");
    fixture(dir);
    const clean = fs.readFileSync(asarPath);
    assert.equal(patcher.uninstallPatch({ asarPath }).alreadyClean, true);
    assert.deepEqual(fs.readFileSync(asarPath), clean);
    patcher.installPatch({ asarPath });
    assert.equal(patcher.uninstallPatch({ asarPath }).method, "strip");
    assert.equal(asarUtil.readFileFromAsar(asarPath, patcher.MAIN_ENTRY).toString().trim(), "fresh");
    fs.unlinkSync(asarPath + ".bak");
    patcher.installPatch({ asarPath });
    fixture(dir, patcher.applyLoaderBlock("updated"));
    assert.equal(patcher.uninstallPatch({ asarPath }).method, "strip");
    assert.equal(asarUtil.readFileFromAsar(asarPath, patcher.MAIN_ENTRY).toString().trim(), "updated");
  });
});

test("invalid block sizes fail immediately", () => {
  withTempWorkspace(dir => {
    const file = fixture(dir);
    const { header, baseOffset } = asarUtil.readAsarHeader(file);
    const body = fs.readFileSync(file).subarray(baseOffset);
    for (const size of [-1, 0, 1.5, null]) {
      header.files["package.json"].integrity.blockSize = size;
      fs.writeFileSync(file, Buffer.concat([asarUtil.encodeHeader(header), body]));
      assert.throws(() => asarUtil.verifyAsarIntegrity(file), /blockSize/);
    }
  });
});

test("short writes complete; ENOSPC discards only the partial stage", () => {
  withTempWorkspace(dir => {
    const file = fixture(dir);
    const original = fs.readFileSync(file);
    const write = fs.writeSync;
    try {
      fs.writeSync = (fd, buf, start, len) => write(fd, buf, start, Math.min(len, 13));
      asarUtil.patchFilesInAsar(file, file + ".copy", { [patcher.MAIN_ENTRY]: Buffer.from("next") });
      assert.equal(asarUtil.verifyAsarIntegrity(file + ".copy").valid, true);
      fs.writeSync = () => { throw Object.assign(new Error("disk full"), { code: "ENOSPC" }); };
      assert.throws(() => patcher.installPatch({ asarPath: file }), /disk full/);
    } finally { fs.writeSync = write; }
    assert.deepEqual(fs.readFileSync(file), original);
    assert.equal(fs.readdirSync(dir).some(f => f.includes(patcher.STAGED_SUFFIX)), false);
    assert.equal(patcher.getStatus({ asarPath: file }).status, "unpatched");
  });
});

function failRename(target, code, fn) {
  const rename = fs.renameSync;
  fs.renameSync = (src, dst) => {
    if (dst === target) throw Object.assign(new Error(code), { code });
    return rename(src, dst);
  };
  try { return fn(); } finally { fs.renameSync = rename; }
}

test("EIO restores existing external scripts and reports failure", () => {
  withTempWorkspace(dir => {
    const asarPath = fixture(dir);
    const { clientPath } = patcher.installPatch({ asarPath });
    const before = fs.readFileSync(asarPath);
    fs.writeFileSync(clientPath, "old");
    assert.throws(() => failRename(asarPath, "EIO", () => patcher.installPatch({ asarPath })), /EIO/);
    assert.equal(fs.readFileSync(clientPath, "utf8"), "old");
    assert.deepEqual(fs.readFileSync(asarPath), before);
    const status = patcher.getStatus({ asarPath });
    assert.equal(status.status, "failed");
    assert.match(status.taskError, /EIO/);
    assert.equal(status.pendingTask, null);
  });
});

test("detached worker waits for lock and commits a complete stage", () => {
  return withTempWorkspace(async dir => {
    const asarPath = fixture(dir);
    const res = failRename(asarPath, "EBUSY", () => patcher.installPatch({ asarPath }));
    assert.equal(res.staged, true);
    const lock = patcher.getTaskFilePath(asarPath) + ".lock";
    fs.mkdirSync(lock);
    try {
      assert.throws(() => patcher.uninstallPatch({ asarPath }), { code: "LOCKED" });
      await new Promise(resolve => setTimeout(resolve, 800));
      assert.equal(patcher.getStatus({ asarPath }).status, "pending-install");
    } finally { fs.rmdirSync(lock); }
    for (let i = 0; i < 60 && fs.existsSync(res.taskFile); i++) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(patcher.getStatus({ asarPath }).status, "patched");
    assert.ok(fs.existsSync(res.clientPath));
    assert.equal(patcher.uninstallPatch({ asarPath }).method, "backup");
  });
});

test("superseding an install isolates payloads and clean uninstall cancels the latest", () => {
  withTempWorkspace(dir => {
    const asarPath = fixture(dir);
    const stage = () => failRename(asarPath, "EBUSY", () => patcher.installPatch({ asarPath, waitLock: false }));
    const first = stage();
    const second = stage();
    assert.notEqual(first.stagedPath, second.stagedPath);
    assert.equal(fs.existsSync(first.stagedPath), false);
    assert.ok(asarUtil.verifyAsarIntegrity(second.stagedPath).valid);
    assert.equal(patcher.getStatus({ asarPath }).pendingTask.taskId, second.taskId);
    assert.equal(patcher.uninstallPatch({ asarPath }).alreadyClean, true);
    assert.equal(fs.existsSync(second.stagedPath), false);
    assert.equal(patcher.getStatus({ asarPath }).status, "unpatched");
  });
});

test("worker refuses a changed stage and keeps the prior installation", () => {
  return withTempWorkspace(async dir => {
    const asarPath = fixture(dir);
    const { externalDir } = patcher.installPatch({ asarPath });
    const custom = path.join(externalDir, "custom.txt");
    fs.writeFileSync(custom, "retain");
    patcher.installPatch({ asarPath });
    assert.equal(fs.readFileSync(custom, "utf8"), "retain");
    const before = fs.readFileSync(asarPath);
    const res = failRename(asarPath, "EBUSY", () => patcher.uninstallPatch({ asarPath }));
    fs.appendFileSync(res.stagedPath, "changed");
    for (let i = 0; i < 60 && fs.existsSync(res.stagedPath); i++) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const status = patcher.getStatus({ asarPath });
    assert.equal(status.status, "failed");
    assert.ok(status.taskError);
    assert.deepEqual(fs.readFileSync(asarPath), before);
    assert.equal(fs.readFileSync(custom, "utf8"), "retain");
  });
});
