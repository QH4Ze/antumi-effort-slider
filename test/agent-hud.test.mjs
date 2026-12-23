import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";

const require = createRequire(import.meta.url);
const hud = require("../lib/agent-hud/core.js");
const collector = require("../lib/collectors/collab-collector.cjs");
const orb = require("../lib/desktop-orb/controller.cjs");
const mainLoader = require("../lib/runtime/main-loader.cjs");
import vm from "node:vm";

test("agent-hud formatters, agent themes, and state classification work accurately", () => {
  assert.equal(hud.getAgentMeta("antigravity").short, "AG");
  assert.equal(hud.getAgentMeta("codex").short, "CD");
  assert.equal(hud.getAgentMeta("claude-opus").short, "CL");
  assert.equal(hud.getAgentMeta("deepseek").short, "DS");

  assert.equal(hud.formatDuration(400), "<1s");
  assert.equal(hud.formatDuration(42000), "42s");
  assert.equal(hud.formatDuration(120000), "2 分钟");
  assert.equal(hud.formatDuration(3900000), "1小时5分");

  assert.equal(hud.classifyState("running", null, "", []), "running");
  assert.equal(hud.classifyState("awaiting", null, "", []), "awaiting");
  assert.equal(hud.classifyState("running", null, "", [{ id: "q1", open: true, answer: null }]), "awaiting");
  assert.equal(hud.classifyState("failed", null, "boom", []), "error");
  assert.equal(hud.classifyState("cancelled", null, "", []), "cancelled");
  assert.equal(hud.classifyState("completed", null, "", []), "done");
});

test("buildHudSummary prioritizes glowTone and aggregates agents and recent items", () => {
  const now = 1800000000000;
  const base = {
    agentCalls: [
      { id: "c1", parentId: "p1", agent: "codex", profileName: "Codex", state: "running", instruction: "审查", createdAt: now - 5000, updatedAt: now - 1000, project: "Antumi" },
      { id: "c2", parentId: "p1", agent: "antigravity", profileName: "AG", state: "awaiting", instruction: "确认动画", questions: [{ id: "q1", open: true, answer: null }], createdAt: now - 8000, updatedAt: now - 2000, project: "Antumi" }
    ],
    discussions: [
      { id: "d1", title: "架构讨论", format: "roundtable", state: "done", members: [{ id: "m1", agent: "claude", name: "Claude" }], posts: [{ id: "p1", text: "结论达成" }], createdAt: now - 90000, updatedAt: now - 50000, project: "Antumi" }
    ],
    squadCalls: [],
    taskCalls: []
  };

  const s1 = hud.buildHudSummary(base, now);
  assert.equal(s1.runningCount, 1);
  assert.equal(s1.awaitingCount, 1);
  assert.equal(s1.errorCount, 0);
  assert.equal(s1.glowTone, "awaiting");
  assert.equal(s1.totalCount, 3);
  assert.equal(s1.recent[0].status, "awaiting");

  const withErr = {
    ...base,
    agentCalls: [...base.agentCalls, { id: "c3", parentId: "p1", agent: "deepseek", profileName: "DS", state: "failed", error: "timeout", createdAt: now - 3000, updatedAt: now - 500, project: "Antumi" }]
  };
  const s2 = hud.buildHudSummary(withErr, now);
  assert.equal(s2.errorCount, 1);
  assert.equal(s2.glowTone, "error");
  assert.equal(s2.recent[0].status, "error");
});

test("buildTimelineGraph builds branching lanes, +N folds, scope auto-fallback, and filters", () => {
  const t0 = 1800000000000;
  const snap = {
    conversations: {
      p1: { id: "p1", title: "主开发会话", agent: "claude", project: "Antumi" },
      p2: { id: "p2", title: "无关会话", agent: "codex", project: "Antumi" }
    },
    agentCalls: [
      { id: "a1", parentId: "p1", conversationId: "ch1", agent: "codex", profileName: "Codex", state: "completed", instruction: "任务1", result: "结果1", createdAt: t0, updatedAt: t0 + 60000, endedAt: t0 + 60000, project: "Antumi" },
      { id: "a2", parentId: "p1", conversationId: "ch2", agent: "deepseek", profileName: "DS", state: "running", instruction: "任务2", createdAt: t0 + 1000, updatedAt: t0 + 2000, project: "Antumi" },
      { id: "a3", parentId: "p1", conversationId: "ch3", agent: "antigravity", profileName: "AG", state: "awaiting", instruction: "任务3", questions: [{ id: "q1", text: "选哪个?", options: ["A", "B"], open: true, answer: null }], createdAt: t0 + 1000, updatedAt: t0 + 2000, project: "Antumi" },
      { id: "a4", parentId: "p1", conversationId: "ch4", agent: "kimi", profileName: "Kimi", state: "running", instruction: "任务4", createdAt: t0 + 1000, updatedAt: t0 + 2000, project: "Antumi" },
      { id: "a5", parentId: "p1", conversationId: "ch5", agent: "opencode", profileName: "OC", state: "failed", instruction: "任务5", error: "构建失败", createdAt: t0 + 1000, updatedAt: t0 + 3000, endedAt: t0 + 3000, project: "Antumi" }
    ],
    discussions: [
      {
        id: "d1", title: "圆桌评审", format: "roundtable", state: "done", round: 1, maxRounds: 1, chairId: "m1", project: "Antumi",
        createdAt: t0 + 5000, updatedAt: t0 + 8000,
        members: [
          { id: "m1", agent: "codex", name: "Codex" },
          { id: "m2", agent: "antigravity", name: "Antigravity" }
        ],
        posts: [
          { id: "dp1", sequence: 1, round: 1, memberId: "m1", kind: "opening", state: "done", text: "观点1", createdAt: t0 + 5000, updatedAt: t0 + 5500 },
          { id: "dp2", sequence: 2, round: 1, memberId: "m2", kind: "rebuttal", state: "done", text: "回应1", createdAt: t0 + 6000, updatedAt: t0 + 6500 }
        ]
      }
    ],
    squadCalls: [],
    taskCalls: [],
    messagesByConv: {
      p1: [{ sequence: 1, role: "user", agent: "claude", text: "开始并行协作", complete: true, createdAt: t0 - 1000 }]
    }
  };

  const curVm = hud.buildTimelineGraph(snap, { scope: "auto", activeContext: { conversationId: "p1" }, maxLanes: 3, now: t0 + 70000 });
  assert.equal(curVm.scopeUsed, "current");
  assert.equal(curVm.hasCurrentData, true);
  assert.equal(curVm.counts.error, 2);
  assert.ok(curVm.folds.length >= 1);

  const expanded = new Set(curVm.folds.map((f) => f.key));
  const expVm = hud.buildTimelineGraph(snap, { scope: "current", activeContext: { conversationId: "p1" }, maxLanes: 3, expandedFolds: expanded, now: t0 + 70000 });
  assert.equal(expVm.folds.length, 0);
  assert.ok(expVm.lanesCount > 3);

  const fallbackVm = hud.buildTimelineGraph(snap, { scope: "auto", activeContext: { conversationId: "p2" }, now: t0 + 70000 });
  assert.equal(fallbackVm.scopeUsed, "global");
  assert.equal(fallbackVm.hasCurrentData, false);
  assert.equal(fallbackVm.counts.discussion, 2);

  const errVm = hud.buildTimelineGraph(snap, { scope: "global", filter: "error", now: t0 + 70000 });
  assert.ok(errVm.rows.every((r) => r.isError));
  assert.equal(errVm.rows.length, 2);
});

test("collectCollabSnapshot reads multi-agent tables read-only and tolerates missing tables", () => {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-collab-empty-"));
  try {
    const emptySnap = collector.collectCollabSnapshot(emptyDir);
    assert.equal(emptySnap.dbExists, false);
    assert.equal(emptySnap.error, null);
    assert.equal(emptySnap.agentCalls.length, 0);
  } finally {
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-collab-test-"));
  try {
    const dbPath = path.join(dir, "antumi.db");
    const db = new DatabaseSync(dbPath);
    db.exec(`
      CREATE TABLE conversations (id TEXT PRIMARY KEY, title TEXT, agent TEXT, workspace_path TEXT, project_paths TEXT, parent_conversation_id TEXT, agent_call_id TEXT, discussion_id TEXT, squad_run_id TEXT, task_id TEXT, helper_of TEXT, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE agent_calls (id TEXT PRIMARY KEY, parent_id TEXT NOT NULL, data TEXT NOT NULL);
      CREATE TABLE discussions (id TEXT PRIMARY KEY, title TEXT, topic TEXT, project_paths TEXT, chair_id TEXT, max_rounds INTEGER, state TEXT, round INTEGER, format TEXT, archived_at INTEGER, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE discussion_members (id TEXT PRIMARY KEY, discussion_id TEXT, position INTEGER, conversation_id TEXT, agent TEXT, model TEXT, effort TEXT, name TEXT, role TEXT, removed_at INTEGER);
      CREATE TABLE discussion_posts (id TEXT PRIMARY KEY, discussion_id TEXT, sequence INTEGER, round INTEGER, member_id TEXT, kind TEXT, text TEXT, mentions TEXT, state TEXT, error TEXT, verdict TEXT, reply_to TEXT, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE conversation_messages (sequence INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id TEXT, stage_id TEXT, role TEXT, agent TEXT, text TEXT, event_key TEXT, complete INTEGER, created_at INTEGER);
    `);

    const now = Date.now();
    db.prepare("INSERT INTO conversations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("conv-parent", "主任务", "claude", "C:\\work\\Antumi", JSON.stringify(["C:\\work\\Antumi"]), null, null, null, null, null, null, now - 5000, now);
    db.prepare("INSERT INTO conversations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("conv-child", "子审查", "codex", "C:\\work\\Antumi", JSON.stringify(["C:\\work\\Antumi"]), "conv-parent", "call-1", null, null, null, null, now - 4000, now - 1000);
    db.prepare("INSERT INTO agent_calls VALUES (?,?,?)").run(
      "call-1",
      "conv-parent",
      JSON.stringify({
        id: "call-1",
        parentId: "conv-parent",
        conversationId: "conv-child",
        profile: { name: "代码审查员", agent: "codex", model: "gpt-6.3-astra", effort: "high" },
        instruction: "审核改动",
        state: "awaiting",
        readOnly: true,
        attempt: 1,
        questions: [{ id: "q-1", text: "是否包含测试目录？", options: ["包含", "不包含"], askedAt: now - 2000, attempt: 1, answer: null }],
        createdAt: now - 4000,
        updatedAt: now - 1000
      })
    );
    db.prepare("INSERT INTO discussions VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("disc-1", "方案讨论", "选型", JSON.stringify(["C:\\work\\Antumi"]), "m1", 2, "done", 1, "roundtable", null, now - 9000, now - 6000);
    db.prepare("INSERT INTO discussion_members VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("m1", "disc-1", 0, "c-m1", "antigravity", "gemini-4-neon", "high", "Antigravity", "主持", null);
    db.prepare("INSERT INTO discussion_posts VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("post-1", "disc-1", 1, 1, "m1", "opening", "建议采用方案A", "[]", "done", null, null, null, now - 8000, now - 7000);
    db.prepare("INSERT INTO conversation_messages (conversation_id, stage_id, role, agent, text, event_key, complete, created_at) VALUES (?,?,?,?,?,?,?,?)")
      .run("conv-parent", "st-1", "user", "claude", "帮我派个审查员", "ev-1", 1, now - 4500);
    db.close();

    const snap = collector.collectCollabSnapshot(dir);
    assert.equal(snap.dbExists, true);
    assert.equal(snap.error, null);
    assert.equal(snap.agentCalls.length, 1);
    assert.equal(snap.agentCalls[0].project, "Antumi");
    assert.equal(snap.agentCalls[0].questions.length, 1);
    assert.equal(snap.agentCalls[0].questions[0].open, true);
    assert.equal(snap.discussions.length, 1);
    assert.equal(snap.discussions[0].posts.length, 1);
    assert.equal(snap.messagesByConv["conv-parent"].length, 1);
    assert.equal(snap.squadCalls.length, 0);
    assert.equal(snap.taskCalls.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("desktop-orb geometry, edge snapping, alert detection, summary, and state persistence work accurately", () => {
  const wa = { x: 0, y: 0, width: 1920, height: 1040 };

  assert.deepEqual(orb.getCollapsedSize("orb", { x: 100, y: 100 }, wa), { width: 76, height: 76, orient: "orb" });
  assert.equal(orb.getCollapsedSize("edge", { x: 800, y: 12 }, wa).orient, "horizontal");
  assert.equal(orb.getCollapsedSize("edge", { x: 1850, y: 500 }, wa).orient, "vertical");

  const snappedRight = orb.snapOrbToEdge({ x: 1830, y: 400 }, wa, 76, 32);
  assert.equal(snappedRight.x, 1920 - 76 - 10);
  const snappedTop = orb.snapOrbToEdge({ x: 900, y: 15 }, wa, 76, 32);
  assert.equal(snappedTop.y, 10);

  const expBR = orb.computeExpandedBounds({ x: 1834, y: 920 }, wa, 368, 480, 76);
  assert.equal(expBR.anchor, "bottom-right");
  assert.ok(expBR.bounds.x + expBR.bounds.width <= wa.width);
  assert.ok(expBR.bounds.y + expBR.bounds.height <= wa.height);

  const expTL = orb.computeExpandedBounds({ x: 10, y: 10 }, wa, 368, 480, 76);
  assert.equal(expTL.anchor, "top-left");
  assert.equal(expTL.bounds.x, 10);

  const now = 1800000000000;
  const sRunning = orb.summarizeOrbState({
    agentCalls: [{ id: "c1", parentId: "p1", agent: "codex", profileName: "Codex", state: "running", instruction: "审查", createdAt: now - 5000, updatedAt: now - 1000, project: "Antumi" }],
    discussions: [], squadCalls: [], taskCalls: []
  }, now, { quotas: [{ agent: "antigravity", windowKind: "session", used: 40 }] });
  assert.equal(sRunning.tone, "running");
  assert.equal(sRunning.items[0].canCancel, true);
  assert.equal(sRunning.quotas.length, 1);
  assert.equal(sRunning.quotas[0].remaining, 60);

  const sAwait = orb.summarizeOrbState({
    agentCalls: [{ id: "c1", parentId: "p1", agent: "codex", profileName: "Codex", state: "awaiting", instruction: "审查", questions: [{ id: "q1", text: "确认继续?", options: ["继续"], open: true, answer: null }], createdAt: now - 5000, updatedAt: now, project: "Antumi" }],
    discussions: [], squadCalls: [], taskCalls: []
  }, now);
  assert.equal(sAwait.tone, "awaiting");
  assert.equal(sAwait.items[0].openQuestion.id, "q1");
  const alert = orb.detectNewAlert(sRunning, sAwait);
  assert.equal(alert.tone, "awaiting");
  assert.equal(alert.text, "确认继续?");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "antumi-orb-state-"));
  try {
    orb.saveOrbState(tmpDir, { enabled: true, style: "edge", snapToEdge: false, hoverExpand: false, onlyWhenBackground: true, pos: { x: 120, y: 240 } });
    const loaded = orb.loadOrbState(tmpDir);
    assert.equal(loaded.style, "edge");
    assert.equal(loaded.snapToEdge, false);
    assert.equal(loaded.hoverExpand, false);
    assert.equal(loaded.onlyWhenBackground, true);
    assert.deepEqual(loaded.pos, { x: 120, y: 240 });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("main-loader excludes desktop-orb and pet windows, and preview scripts parse cleanly", () => {
  assert.equal(mainLoader.shouldInjectUrl("file:///C:/app/index.html"), true);
  assert.equal(mainLoader.shouldInjectUrl("http://127.0.0.1:5173/index.html"), true);
  assert.equal(mainLoader.shouldInjectUrl("file:///C:/Users/x/.antumi/effort-slider/desktop-orb.html"), false);
  assert.equal(mainLoader.shouldInjectUrl("file:///C:/Users/x/.antumi/effort-slider/desktop-orb/orb.html"), false);
  assert.equal(mainLoader.shouldInjectUrl("https://example.com/"), false);

  const previewPath = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..", "preview", "index.html");
  if (fs.existsSync(previewPath)) {
    const html = fs.readFileSync(previewPath, "utf8");
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
    assert.ok(scripts.length >= 2);
    for (let i = 0; i < scripts.length; i++) {
      assert.doesNotThrow(() => new vm.Script(scripts[i]), `preview script #${i} has syntax error`);
    }
  }
});
