import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const core = require("../lib/client.js");

test("pctFromIndex & indexFromPct map multi-step efforts cleanly", () => {
  assert.equal(core.pctFromIndex(0, 3), 0);
  assert.equal(core.pctFromIndex(1, 3), 0.5);
  assert.equal(core.pctFromIndex(2, 3), 1);
  assert.equal(core.pctFromIndex(0, 1), 1);
  assert.equal(core.indexFromPct(0, 4), 0);
  assert.equal(core.indexFromPct(0.34, 4), 1);
  assert.equal(core.indexFromPct(0.67, 4), 2);
  assert.equal(core.indexFromPct(1, 4), 3);
});

test("detentTargetIndex enforces 1/3 hysteresis band without jitter", () => {
  // 3 steps: indices 0, 1, 2 -> step positions 0, 1, 2; threshold from 0->1 is 0.5 + 1/6 = 2/3 -> pct = 1/3
  assert.equal(core.detentTargetIndex(0.30, 0, 3), 0);
  assert.equal(core.detentTargetIndex(0.34, 0, 3), 1);
  // Stepping back from 1->0 needs pos <= 1 - 0.5 - 1/6 = 1/3 -> pct <= 1/6 (~0.1667)
  assert.equal(core.detentTargetIndex(0.20, 1, 3), 1);
  assert.equal(core.detentTargetIndex(0.16, 1, 3), 0);
  // Jump directly across multiple steps
  assert.equal(core.detentTargetIndex(0.95, 0, 4), 3);
  assert.equal(core.detentTargetIndex(0.05, 3, 4), 0);
});

test("motionStep converges monotonically without overshoot", () => {
  let state = { pos: 0, vel: 0, settled: false };
  for (let i = 0; i < 60; i++) {
    state = core.motionStep(state, 1, 16, "full");
    assert.ok(state.pos >= 0 && state.pos <= 1, `out of range: ${state.pos}`);
  }
  assert.equal(state.settled, true);
  assert.equal(state.pos, 1);

  const instant = core.motionStep({ pos: 0.1, vel: 0, settled: false }, 0.9, 16, "minimal");
  assert.equal(instant.settled, true);
  assert.equal(instant.pos, 0.9);
});

test("detectSkinFamily switches Claude vs Codex and respects manual override", () => {
  assert.equal(core.detectSkinFamily("Claude Opus 4.6", "auto"), "claude");
  assert.equal(core.detectSkinFamily("sonnet-4.5", "auto"), "claude");
  assert.equal(core.detectSkinFamily("Gemini 2.5 Pro", "auto"), "codex");
  assert.equal(core.detectSkinFamily("GPT-5.4 Codex", "auto"), "codex");
  assert.equal(core.detectSkinFamily("Gemini 2.5 Pro", "claude"), "claude");
  assert.equal(core.detectSkinFamily("Claude Opus 4.6", "codex"), "codex");
});

test("classifyEffortTier handles English, Chinese, and positional fallbacks", () => {
  assert.equal(core.classifyEffortTier({ value: "low", label: "低" }, 0, 4), "low");
  assert.equal(core.classifyEffortTier({ value: "medium", label: "中" }, 1, 4), "medium");
  assert.equal(core.classifyEffortTier({ value: "high", label: "高" }, 2, 4), "high");
  assert.equal(core.classifyEffortTier({ value: "xhigh", label: "极高" }, 3, 4), "extra");
  assert.equal(core.classifyEffortTier({ value: "max", label: "Max" }, 3, 4), "extra");
  assert.equal(core.classifyEffortTier({ value: "tier3", label: "Level 3" }, 2, 3), "high");
});

test("generateStardustSeeds produces deterministic normalized particles with flow/twinkle modes", () => {
  const seeds = core.generateStardustSeeds(28);
  assert.equal(seeds.length, 28);
  for (const s of seeds) {
    assert.ok(s.x >= 0 && s.x <= 1);
    assert.ok(s.y >= 0 && s.y <= 1);
    assert.ok(s.size > 0 && s.dur > 0);
    assert.ok(s.mode === "flow" || s.mode === "twinkle");
  }
});

test("isEffortOptionList distinguishes effort lists from model lists", () => {
  assert.equal(core.isEffortOptionList([{ value: "low", label: "低" }, { value: "medium", label: "中" }, { value: "high", label: "高" }]), true);
  assert.equal(core.isEffortOptionList([{ value: "gpt-5", label: "GPT-5" }, { value: "claude-sonnet", label: "Claude Sonnet" }]), false);
});

test("parseSettings validates and falls back safely", () => {
  const s = core.parseSettings(JSON.stringify({ skinMode: "claude", motion: "fast", showTicks: false, showLabels: true, mountInModelMenu: false }));
  assert.deepEqual(s, { skinMode: "claude", motion: "fast", showTicks: false, showLabels: true, mountInModelMenu: false });
  assert.deepEqual(core.parseSettings("not-json"), core.DEFAULT_SETTINGS);
  assert.deepEqual(core.parseSettings({ skinMode: "bad", motion: "bad" }), core.DEFAULT_SETTINGS);
});
