"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { SHARED_RENDERER_FILES, FEATURE_RENDERER_FILES, getOrderedRendererFeatures } = require("../manifest.cjs");

function readFilesBundle(baseDir, relPaths) {
  const parts = [];
  for (const rel of relPaths) {
    const fp = path.join(baseDir, rel);
    if (fs.existsSync(fp)) parts.push(fs.readFileSync(fp, "utf8"));
  }
  return parts.join("\n;\n");
}

function buildSharedBundle(baseDir) {
  return readFilesBundle(baseDir, SHARED_RENDERER_FILES);
}

function buildFeatureBundle(baseDir, featureKey) {
  const files = FEATURE_RENDERER_FILES[featureKey];
  if (!files) throw new Error(`Unknown renderer feature: ${featureKey}`);
  return readFilesBundle(baseDir, files);
}

function buildOrderedFeatureBundles(baseDir, features = getOrderedRendererFeatures()) {
  return getOrderedRendererFeatures(features).map((f) => ({
    id: f.id,
    name: f.name,
    order: f.order,
    destroyGlobal: f.destroyGlobal,
    code: readFilesBundle(baseDir, f.files)
  }));
}

function buildAllRendererBundle(baseDir, features = getOrderedRendererFeatures()) {
  const ordered = getOrderedRendererFeatures(features);
  const all = [...SHARED_RENDERER_FILES, ...ordered.flatMap((f) => f.files)];
  return readFilesBundle(baseDir, all);
}

function buildDestroyScript(features = getOrderedRendererFeatures()) {
  return [...getOrderedRendererFeatures(features)]
    .reverse()
    .filter((f) => f && f.destroyGlobal)
    .map((f) => `typeof window[${JSON.stringify(f.destroyGlobal)}]==="function"&&window[${JSON.stringify(f.destroyGlobal)}]();`)
    .join("");
}

function buildInlineOrbHtml(baseDir) {
  const orbDir = path.join(baseDir, "desktop-orb");
  let html = fs.readFileSync(path.join(orbDir, "orb.html"), "utf8");
  html = html.replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/gi, (_m, href) => {
    const cssPath = path.resolve(orbDir, href);
    const css = fs.existsSync(cssPath) ? fs.readFileSync(cssPath, "utf8") : "";
    return `<style>\n${css}\n</style>`;
  });
  html = html.replace(/<script\s+src="([^"]+)"><\/script>/gi, (_m, src) => {
    const jsPath = path.resolve(orbDir, src);
    const js = fs.existsSync(jsPath) ? fs.readFileSync(jsPath, "utf8") : "";
    return `<script>\n${js.replace(/<\/script>/gi, "<\\/script>")}\n</script>`;
  });
  return html;
}

module.exports = {
  readFilesBundle,
  buildSharedBundle,
  buildFeatureBundle,
  buildOrderedFeatureBundles,
  buildAllRendererBundle,
  buildDestroyScript,
  buildInlineOrbHtml
};
