import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const asarUtil = require("../tools/asar-util.cjs");
const patcher = require("../tools/patch-asar.cjs");
const manifest = require("../lib/manifest.cjs");

function withTempWorkspace(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-slider-test-"));
  const prevHome = process.env.ANTUMI_HOME;
  process.env.ANTUMI_HOME = path.join(dir, "antumi-home");
  try {
    return fn(dir);
  } finally {
    if (prevHome === undefined) delete process.env.ANTUMI_HOME;
    else process.env.ANTUMI_HOME = prevHome;
    fs.rmSync(dir, { recursive: true, force: true });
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

    const extDir = patcher.getExternalDir();
    fs.mkdirSync(extDir, { recursive: true });
    fs.writeFileSync(path.join(extDir, "client.js"), "// legacy", "utf8");

    const r1 = patcher.installPatch({ asarPath, waitLock: false });
    assert.equal(r1.replaced, true);
    assert.equal(fs.existsSync(`${asarPath}.bak`), true);
    assert.equal(fs.existsSync(r1.mainLoaderPath), true);
    assert.equal(fs.existsSync(path.join(extDir, "client.js")), false);
    assert.equal(r1.deployedFiles.length, manifest.ALL_DEPLOY_FILES.length);
    assert.equal(patcher.getStatus({ asarPath }).patched, true);
    assert.equal(patcher.getStatus({ asarPath }).externalMainLoaderExists, true);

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
