import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const manifest = require("../lib/manifest.cjs");
const paths = require("../lib/shared/paths.cjs");
const dbUtil = require("../lib/shared/db-util.cjs");
const agentMeta = require("../lib/shared/agent-meta.js");
const modelIcons = require("../lib/shared/model-icons.js");
const collabStatus = require("../lib/shared/collab-status.js");
const bundleLoader = require("../lib/runtime/bundle-loader.cjs");
const injectCdp = require("../tools/inject-cdp.cjs");

const LIB_DIR = path.resolve("lib");

function walkFiles(dir, prefix = "") {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walkFiles(path.join(dir, entry.name), rel));
    else out.push(rel);
  }
  return out.sort();
}

test("manifest deploy files match all files under lib/ and contain no duplicates", () => {
  assert.equal(new Set(manifest.ALL_DEPLOY_FILES).size, manifest.ALL_DEPLOY_FILES.length);
  for (const rel of manifest.ALL_DEPLOY_FILES) {
    assert.equal(fs.existsSync(path.join(LIB_DIR, rel)), true, `missing deploy file: lib/${rel}`);
  }
  const diskFiles = walkFiles(LIB_DIR);
  const deploySet = new Set(manifest.ALL_DEPLOY_FILES);
  const untracked = diskFiles.filter((f) => !deploySet.has(f));
  assert.deepEqual(untracked, []);
});

test("manifest renderer registry declares metadata, ordering, and drives CDP inject/uninstall scripts", () => {
  const ordered = manifest.getOrderedRendererFeatures();
  assert.ok(ordered.length >= 4);
  for (let i = 0; i < ordered.length; i++) {
    const f = ordered[i];
    assert.ok(f.id && typeof f.id === "string");
    assert.ok(f.name && typeof f.name === "string");
    assert.equal(typeof f.order, "number");
    assert.ok(f.destroyGlobal && typeof f.destroyGlobal === "string");
    assert.ok(Array.isArray(f.files) && f.files.length > 0);
    if (i > 0) assert.ok(f.order >= ordered[i - 1].order);
  }

  const destroyScript = bundleLoader.buildDestroyScript();
  for (const f of ordered) {
    assert.ok(destroyScript.includes(f.destroyGlobal), `missing destroy hook ${f.destroyGlobal}`);
  }
  assert.ok(destroyScript.indexOf(ordered[ordered.length - 1].destroyGlobal) < destroyScript.indexOf(ordered[0].destroyGlobal));

  const customFeatures = [
    { id: "second", name: "Second", order: 20, destroyGlobal: "__destroySecond", files: [] },
    { id: "first", name: "First", order: 10, destroyGlobal: "__destroyFirst", files: [] }
  ];
  const uninstallCode = injectCdp.buildUninstallCode(customFeatures);
  assert.ok(uninstallCode.includes("__destroySecond"));
  assert.ok(uninstallCode.includes("__destroyFirst"));
  assert.ok(uninstallCode.indexOf("__destroySecond") < uninstallCode.indexOf("__destroyFirst"));

  const injectCode = injectCdp.buildInjectCode(LIB_DIR, { version: 1, agentCalls: [] });
  assert.doesNotThrow(() => new vm.Script(injectCode, { filename: "cdp-inject.js" }));
  assert.doesNotThrow(() => new vm.Script(injectCdp.buildUninstallCode(), { filename: "cdp-uninstall.js" }));
});

test("shared helpers normalize paths, json, agent meta, icons, and collab states", () => {
  assert.equal(dbUtil.projectNameFromPath("C:\\work\\Antumi\\"), "Antumi");
  assert.equal(dbUtil.projectNameFromPath(""), "未分组");
  assert.deepEqual(dbUtil.safeJson('{"a":1}', {}), { a: 1 });
  assert.deepEqual(dbUtil.safeJson("bad", { fallback: true }), { fallback: true });
  assert.equal(dbUtil.clipText("abcdef", 4), "abcd…");
  assert.ok(paths.getDbPath("C:\\tmp\\home").endsWith("antumi.db"));

  assert.equal(agentMeta.normAgentKey("Claude Opus 4.6"), "claude");
  assert.equal(agentMeta.normAgentKey("GPT-5.3"), "codex");
  assert.ok(modelIcons.getModelIconUri("codex").startsWith("data:image/svg+xml"));
  assert.equal(modelIcons.getAgentVisual("claude").color, "#f97316");
  assert.equal(collabStatus.toneColor("awaiting"), "#f59e0b");
  assert.equal(collabStatus.escapeHtml('<a&"b">'), "&lt;a&amp;&quot;b&quot;&gt;");
});

test("bundle-loader assembles valid renderer scripts and self-contained orb html", () => {
  const shared = bundleLoader.buildSharedBundle(LIB_DIR);
  assert.doesNotThrow(() => new vm.Script(shared, { filename: "shared.bundle.js" }));
  for (const key of Object.keys(manifest.FEATURE_RENDERER_FILES)) {
    const code = `${shared}\n;\n${bundleLoader.buildFeatureBundle(LIB_DIR, key)}`;
    assert.doesNotThrow(() => new vm.Script(code, { filename: `${key}.bundle.js` }));
  }

  const orbHtml = bundleLoader.buildInlineOrbHtml(LIB_DIR);
  assert.equal(/<link\s+rel="stylesheet"/i.test(orbHtml), false);
  assert.equal(/<script\s+src=/i.test(orbHtml), false);
  const scripts = [...orbHtml.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  assert.ok(scripts.length >= 4);
  for (const s of scripts) assert.doesNotThrow(() => new vm.Script(s));
});
