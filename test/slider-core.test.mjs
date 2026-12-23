import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const core = require("../lib/effort-slider/core.js");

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

test("formatEffortLabel normalizes effort tiers to concise English labels", () => {
  assert.equal(core.formatEffortLabel({ value: "minimal", label: "极低" }), "Min");
  assert.equal(core.formatEffortLabel({ value: "low", label: "轻度" }), "Low");
  assert.equal(core.formatEffortLabel({ value: "medium", label: "中" }), "Mid");
  assert.equal(core.formatEffortLabel({ value: "medium", label: "Medium" }), "Mid");
  assert.equal(core.formatEffortLabel({ value: "high", label: "高" }), "High");
  assert.equal(core.formatEffortLabel({ value: "xhigh", label: "极高" }), "XHigh");
  assert.equal(core.formatEffortLabel({ value: "max", label: "最高" }), "Max");
  assert.equal(core.formatEffortLabel({ value: "ultra", label: "超高" }), "Ultra");
  assert.equal(core.formatEffortLabel({ value: "persistent", label: "持续" }), "Persistent");
  assert.equal(core.formatEffortLabel({ value: "default", label: "固定默认" }), "Default");
});

test("classifyEffortTier handles English, Chinese, persistent, and positional fallbacks", () => {
  assert.equal(core.classifyEffortTier({ value: "low", label: "低" }, 0, 4), "low");
  assert.equal(core.classifyEffortTier({ value: "low", label: "轻度" }, 0, 5), "low");
  assert.equal(core.classifyEffortTier({ value: "medium", label: "中" }, 1, 4), "medium");
  assert.equal(core.classifyEffortTier({ value: "high", label: "高" }, 2, 4), "high");
  assert.equal(core.classifyEffortTier({ value: "xhigh", label: "极高" }, 3, 4), "extra");
  assert.equal(core.classifyEffortTier({ value: "max", label: "Max" }, 3, 4), "extra");
  assert.equal(core.classifyEffortTier({ value: "persistent", label: "持续" }, 4, 5), "persistent");
  assert.equal(core.classifyEffortTier({ value: "tier3", label: "Level 3" }, 2, 3), "high");
});

test("splitEffortOptions separates persistent into standalone toggle while preserving raw indices", () => {
  const opts = [
    { value: "low", label: "轻度" },
    { value: "medium", label: "中" },
    { value: "high", label: "高" },
    { value: "persistent", label: "持续" }
  ];
  const s1 = core.splitEffortOptions(opts, 1);
  assert.equal(s1.sliderOptions.length, 3);
  assert.equal(s1.persistentOption?.value, "persistent");
  assert.equal(s1.persistentOption?.rawIndex, 3);
  assert.equal(s1.isPersistentActive, false);
  assert.equal(s1.sliderIndex, 1);

  const s2 = core.splitEffortOptions(opts, 3);
  assert.equal(s2.isPersistentActive, true);
  assert.equal(s2.sliderIndex, 2);

  const onlyPersistent = core.splitEffortOptions([{ value: "persistent", label: "持续" }], 0);
  assert.equal(onlyPersistent.sliderOptions.length, 1);
  assert.equal(onlyPersistent.persistentOption, null);
});

test("computeFlowSpeedMultiplier scales strictly with effort tier, accelerates in fast mode, and halts in minimal", () => {
  const low = core.computeFlowSpeedMultiplier("low", false, "full");
  const med = core.computeFlowSpeedMultiplier("medium", false, "full");
  const high = core.computeFlowSpeedMultiplier("high", false, "full");
  const extra = core.computeFlowSpeedMultiplier("extra", false, "full");
  assert.ok(low < med && med < high && high < extra, `expected strictly increasing speed: ${low}, ${med}, ${high}, ${extra}`);
  const fast = core.computeFlowSpeedMultiplier("high", true, "full");
  assert.ok(fast > high * 2, `expected fast (${fast}) > 2x high (${high})`);
  assert.equal(core.computeFlowSpeedMultiplier("extra", true, "minimal"), 0);
  assert.ok(core.computeFlowSpeedMultiplier("persistent", true, "full") > core.computeFlowSpeedMultiplier("persistent", false, "full"));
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

test("isEffortOptionList & isSpeedOptionList classify effort vs speed vs model lists", () => {
  assert.equal(core.isEffortOptionList([{ value: "low", label: "轻度" }, { value: "medium", label: "中" }, { value: "persistent", label: "持续" }]), true);
  assert.equal(core.isEffortOptionList([{ value: "gpt-5", label: "GPT-5" }, { value: "claude-sonnet", label: "Claude Sonnet" }]), false);
  assert.equal(core.isSpeedOptionList([{ value: "default", label: "Standard" }, { value: "fast", label: "Fast" }]), true);
  assert.equal(core.isSpeedOptionList([{ value: "low", label: "Low" }, { value: "high", label: "High" }]), false);
});

test("isStandaloneEffortTriggerMeta matches only standalone effort button and excludes model/speed pickers", () => {
  assert.equal(core.isStandaloneEffortTriggerMeta({ kind: "", ariaLabel: "推理强度：默认", hasLeadIcon: true, hasEffortFiber: true }), true);
  assert.equal(core.isStandaloneEffortTriggerMeta({ kind: "", ariaLabel: "Reasoning effort: Default", hasLeadIcon: true, hasEffortFiber: false }), true);
  assert.equal(core.isStandaloneEffortTriggerMeta({ kind: "route-model", ariaLabel: "推理强度：默认", hasLeadIcon: true, hasEffortFiber: true }), false);
  assert.equal(core.isStandaloneEffortTriggerMeta({ kind: "", ariaLabel: "模型：GPT-5，推理强度：高", hasLeadIcon: true, hasEffortFiber: false }), false);
  assert.equal(core.isStandaloneEffortTriggerMeta({ kind: "", ariaLabel: "速度：标准", hasLeadIcon: true, hasEffortFiber: false }), false);
});

test("isStandaloneSpeedTriggerMeta matches speed toggle & picker while excluding model/effort pickers", () => {
  assert.equal(core.isStandaloneSpeedTriggerMeta({ kind: "", ariaLabel: "速度：标准", hasLeadIcon: false, isSpeedToggle: true, hasSpeedFiber: false }), true);
  assert.equal(core.isStandaloneSpeedTriggerMeta({ kind: "", ariaLabel: "Speed: Standard", hasLeadIcon: true, isSpeedToggle: false, hasSpeedFiber: true }), true);
  assert.equal(core.isStandaloneSpeedTriggerMeta({ kind: "", ariaLabel: "速度：快速", hasLeadIcon: true, isSpeedToggle: false, hasSpeedFiber: false }), true);
  assert.equal(core.isStandaloneSpeedTriggerMeta({ kind: "route", ariaLabel: "速度：标准", hasLeadIcon: true, isSpeedToggle: true, hasSpeedFiber: true }), false);
  assert.equal(core.isStandaloneSpeedTriggerMeta({ kind: "", ariaLabel: "模型：GPT-5", hasLeadIcon: true, isSpeedToggle: false, hasSpeedFiber: false }), false);
});

test("resolveTriggerEffortBadge formats selected effort label and tier with safe fallbacks", () => {
  const zhOpts = [
    { value: "low", label: "轻度" },
    { value: "medium", label: "中" },
    { value: "high", label: "高" },
    { value: "xhigh", label: "极高" },
    { value: "persistent", label: "持续" }
  ];
  assert.deepEqual(core.resolveTriggerEffortBadge(zhOpts, "low", "默认"), { label: "轻度", tier: "low" });
  assert.deepEqual(core.resolveTriggerEffortBadge(zhOpts, "medium", "默认"), { label: "中", tier: "medium" });
  assert.deepEqual(core.resolveTriggerEffortBadge(zhOpts, "high", "默认"), { label: "高", tier: "high" });
  assert.deepEqual(core.resolveTriggerEffortBadge(zhOpts, "xhigh", "默认"), { label: "极高", tier: "extra" });
  assert.deepEqual(core.resolveTriggerEffortBadge(zhOpts, "persistent", "默认"), { label: "持续", tier: "persistent" });
  assert.deepEqual(core.resolveTriggerEffortBadge(zhOpts, "", "默认"), { label: "默认", tier: "default" });

  const enOpts = [
    { value: "low", label: "Low" },
    { value: "high", label: "High" },
    { value: "xhigh", label: "Extra High" }
  ];
  assert.deepEqual(core.resolveTriggerEffortBadge(enOpts, "xhigh", "Default"), { label: "Extra High", tier: "extra" });
  assert.deepEqual(core.resolveTriggerEffortBadge(null, "", "高"), { label: "高", tier: "high" });
  assert.equal(core.resolveTriggerEffortBadge(null, "", ""), null);
});

test("parseSettings validates and falls back safely", () => {
  const s = core.parseSettings(JSON.stringify({ skinMode: "claude", motion: "fast", showTicks: false, showLabels: true, mountInModelMenu: false }));
  assert.deepEqual(s, { skinMode: "claude", motion: "fast", showTicks: false, showLabels: true, mountInModelMenu: false });
  assert.deepEqual(core.parseSettings("not-json"), core.DEFAULT_SETTINGS);
  assert.deepEqual(core.parseSettings({ skinMode: "bad", motion: "bad" }), core.DEFAULT_SETTINGS);
});

test("chatMetrics calculates output speed and cache hit rate with safe fallbacks", () => {
  assert.deepEqual(core.chatMetrics(null), { speed: "—", cache: "—" });
  assert.deepEqual(core.chatMetrics({
    durationMs: 2000,
    usage: { output: 260 },
    metering: { models: [{ input: 1000, output: 260, cacheRead: 940 }] }
  }), { speed: "130.0", cache: "94.0%" });
  assert.deepEqual(core.chatMetrics({
    durationMs: 4000,
    metering: { models: [{ input: 500, output: 200, cacheRead: 250 }, { input: 500, output: 200, cacheRead: 250 }] }
  }), { speed: "100.0", cache: "50.0%" });
  assert.deepEqual(core.chatMetrics({
    durationMs: 1000,
    usage: { output: 50 },
    metering: { models: [{ input: 100, output: 50 }] }
  }), { speed: "50.0", cache: "—" });
});
