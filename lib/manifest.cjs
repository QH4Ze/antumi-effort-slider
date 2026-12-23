"use strict";

const SHARED_RENDERER_FILES = [
  "shared/theme.js",
  "shared/agent-meta.js",
  "shared/model-icons.js",
  "shared/collab-status.js",
  "shared/composer-bridge.js"
];

const RENDERER_FEATURES = [
  {
    id: "effortSlider",
    name: "推理等级滑条",
    order: 10,
    destroyGlobal: "__antumiEffortSliderDestroy",
    files: [
      "effort-slider/core.js",
      "effort-slider/styles.js",
      "effort-slider/dom-adapter.js",
      "effort-slider/claude-matrix.js",
      "effort-slider/settings-popover.js",
      "effort-slider/widget.js",
      "effort-slider/index.js"
    ]
  },
  {
    id: "agentHud",
    name: "多智能体协同面板",
    order: 20,
    destroyGlobal: "__antumiAgentHudDestroy",
    files: [
      "agent-hud/core.js",
      "agent-hud/styles.js",
      "agent-hud/rpc-bridge.js",
      "agent-hud/timeline-view.js",
      "agent-hud/pill-view.js",
      "agent-hud/index.js"
    ]
  },
  {
    id: "questionPopup",
    name: "问题选择弹窗",
    order: 30,
    destroyGlobal: "__antumiQuestionPopupDestroy",
    files: [
      "question-popup/parser.js",
      "question-popup/styles.js",
      "question-popup/composer-bridge.js",
      "question-popup/popup-view.js",
      "question-popup/index.js"
    ]
  },
  {
    id: "quickUndo",
    name: "快捷撤回",
    order: 40,
    destroyGlobal: "__antumiQuickUndoDestroy",
    files: [
      "quick-undo/core.js",
      "quick-undo/styles.js",
      "quick-undo/index.js"
    ]
  },
  {
    id: "thinkingTranslate",
    name: "思考链转译与润色",
    order: 50,
    destroyGlobal: "__antumiThinkingTranslateDestroy",
    files: [
      "thinking-translate/core.js",
      "thinking-translate/styles.js",
      "thinking-translate/bridge.js",
      "thinking-translate/settings-view.js",
      "thinking-translate/index.js"
    ]
  }
];

function getOrderedRendererFeatures(features = RENDERER_FEATURES) {
  return [...features].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

const FEATURE_RENDERER_FILES = Object.fromEntries(
  getOrderedRendererFeatures().map((f) => [f.id, f.files])
);

const MAIN_PROCESS_FILES = [
  "manifest.cjs",
  "shared/paths.cjs",
  "shared/db-util.cjs",
  "collectors/usage-collector.cjs",
  "collectors/collab-collector.cjs",
  "desktop-orb/geometry.cjs",
  "desktop-orb/summary.cjs",
  "desktop-orb/state.cjs",
  "desktop-orb/controller.cjs",
  "desktop-orb/preload.cjs",
  "desktop-orb/orb.html",
  "desktop-orb/orb.css",
  "desktop-orb/orb-renderer.js",
  "runtime/bundle-loader.cjs",
  "runtime/hud-bridge.cjs",
  "runtime/data-service.cjs",
  "runtime/main-loader.cjs",
  "thinking-translate/cache.cjs",
  "thinking-translate/engine.cjs",
  "thinking-translate/service.cjs",
  "thinking-translate/server.cjs"
];

const LEGACY_DEPLOY_FILES = [
  "client.js",
  "token-board.js",
  "agent-hud.js",
  "question-popup.js",
  "usage-collector.cjs",
  "collab-collector.cjs",
  "main-loader.cjs",
  "desktop-orb.cjs",
  "desktop-orb-preload.cjs",
  "desktop-orb.html"
];

const ALL_DEPLOY_FILES = [...new Set([
  ...MAIN_PROCESS_FILES,
  ...SHARED_RENDERER_FILES,
  ...getOrderedRendererFeatures().flatMap((f) => f.files)
])];

module.exports = {
  SHARED_RENDERER_FILES,
  RENDERER_FEATURES,
  getOrderedRendererFeatures,
  FEATURE_RENDERER_FILES,
  MAIN_PROCESS_FILES,
  LEGACY_DEPLOY_FILES,
  ALL_DEPLOY_FILES
};
