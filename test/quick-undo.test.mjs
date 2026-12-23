import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const qu = require("../lib/quick-undo/core.js");
const bundleLoader = require("../lib/runtime/bundle-loader.cjs");

function createFakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function makeBtn(classes = [], attrs = {}) {
  const set = new Set(classes);
  const attrMap = new Map(Object.entries(attrs));
  return {
    classList: { contains: (c) => set.has(c) },
    hasAttribute: (k) => attrMap.has(k),
    getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null)
  };
}

test("getUndoPrompt and setUndoPrompt read, override, and reset prompt text", () => {
  const storage = createFakeStorage();
  assert.equal(qu.getUndoPrompt(storage), qu.DEFAULT_UNDO_PROMPT);
  assert.equal(qu.setUndoPrompt("撤销刚才的文件改动", storage), true);
  assert.equal(qu.getUndoPrompt(storage), "撤销刚才的文件改动");
  assert.equal(qu.setUndoPrompt("   ", storage), true);
  assert.equal(qu.getUndoPrompt(storage), qu.DEFAULT_UNDO_PROMPT);
});

test("findCopyButton picks native copy button and ignores undo, fork, and translate buttons", () => {
  const undoBtn = makeBtn(["copy-button"], { [qu.BTN_ATTR]: "true" });
  const forkBtn = makeBtn(["copy-button", "fork-button"]);
  const transBtn = makeBtn(["copy-button", "chat-translate"]);
  const copyBtn = makeBtn(["copy-button"]);
  const actionsEl = { querySelectorAll: () => [undoBtn, forkBtn, transBtn, copyBtn] };
  assert.equal(qu.findCopyButton(actionsEl), copyBtn);
});

test("findLatestCompletedAssistant only matches the last non-streaming assistant message", () => {
  const copyBtn = makeBtn(["copy-button"]);
  const actionsEl = { querySelectorAll: () => [copyBtn] };
  const mkMsg = (cls, opts = {}) => ({
    classList: { contains: (c) => c === cls },
    hasAttribute: (k) => Boolean(opts[k]),
    getAttribute: (k) => opts[k] ?? null,
    querySelector: (sel) => (sel === ".chat-message-actions" ? opts.actions || null : null)
  });

  const oldAssist = mkMsg("chat-assistant", { "data-message-id": "m1", actions: actionsEl });
  const latestAssist = mkMsg("chat-assistant", { "data-message-id": "m2", actions: actionsEl });
  const userMsg = mkMsg("chat-user");
  const streamingAssist = mkMsg("chat-assistant", { "data-streaming": "true", actions: actionsEl });

  const viewOk = { querySelector: () => null, querySelectorAll: () => [oldAssist, userMsg, latestAssist] };
  const hit = qu.findLatestCompletedAssistant(viewOk);
  assert.ok(hit);
  assert.equal(hit.assistantEl, latestAssist);
  assert.equal(hit.copyBtn, copyBtn);
  assert.equal(hit.msgId, "m2");

  const viewUserLast = { querySelector: () => null, querySelectorAll: () => [latestAssist, userMsg] };
  assert.equal(qu.findLatestCompletedAssistant(viewUserLast), null);

  const viewStreaming = { querySelector: () => null, querySelectorAll: () => [oldAssist, streamingAssist] };
  assert.equal(qu.findLatestCompletedAssistant(viewStreaming), null);
});

test("buildUndoIconSvg returns distinct undo and sent check svgs", () => {
  const undoSvg = qu.buildUndoIconSvg(false);
  const checkSvg = qu.buildUndoIconSvg(true);
  assert.ok(undoSvg.startsWith("<svg"));
  assert.ok(checkSvg.startsWith("<svg"));
  assert.notEqual(undoSvg, checkSvg);
});

test("quick-undo bundle compiles cleanly in vm", () => {
  const libDir = path.resolve("lib");
  const src = `${bundleLoader.buildSharedBundle(libDir)}\n;\n${bundleLoader.buildFeatureBundle(libDir, "quickUndo")}`;
  assert.doesNotThrow(() => new vm.Script(src, { filename: "quick-undo.bundle.js" }));
});

test("quick-undo works independently without question-popup via shared composer-bridge and stays idempotent on reload", () => {
  const libDir = path.resolve("lib");
  const src = `${bundleLoader.buildSharedBundle(libDir)}\n;\n${bundleLoader.buildFeatureBundle(libDir, "quickUndo")}`;

  const createdButtons = [];
  let sendClicked = 0;
  let writtenValue = "";

  const sendBtn = {
    disabled: false,
    hasAttribute: () => false,
    getAttribute: () => "",
    textContent: "发送",
    click() { sendClicked++; }
  };
  const textarea = {
    value: "",
    focus() {},
    dispatchEvent() {}
  };
  const composerCard = {
    isConnected: true,
    hidden: false,
    hasAttribute: () => false,
    getBoundingClientRect: () => ({ width: 500, height: 80 }),
    querySelector(sel) {
      if (sel.includes("data-stop")) return null;
      if (sel.includes("textarea")) return textarea;
      if (sel.includes("chat-input-button")) return sendBtn;
      return null;
    },
    querySelectorAll: () => [sendBtn]
  };
  const copyBtn = {
    classList: { contains: (c) => c === "copy-button" },
    hasAttribute: () => false,
    getAttribute: () => null,
    insertAdjacentElement(_pos, el) {
      el.previousElementSibling = copyBtn;
      if (!actionsEl.buttons.includes(el)) actionsEl.buttons.push(el);
    }
  };
  const actionsEl = {
    buttons: [copyBtn],
    querySelector(sel) {
      if (sel.includes(qu.BTN_ATTR)) return this.buttons.find((b) => b.hasAttribute(qu.BTN_ATTR)) || null;
      return null;
    },
    querySelectorAll() { return this.buttons; }
  };
  const latestMsg = {
    classList: { contains: (c) => c === "chat-assistant" },
    hasAttribute: () => false,
    getAttribute: (k) => (k === "data-message-id" ? "m-last" : null),
    querySelector: (sel) => (sel === ".chat-message-actions" ? actionsEl : null)
  };
  const chatView = {
    isConnected: true,
    hidden: false,
    classList: { contains: () => false },
    hasAttribute: () => false,
    getBoundingClientRect: () => ({ width: 900, height: 600 }),
    querySelector(sel) {
      if (sel === ".chat-list") return null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel.includes(".chat-input-card")) return [composerCard];
      if (sel.includes(".chat-assistant")) return [latestMsg];
      return [];
    }
  };

  function makeEl(tag) {
    const attrs = new Map();
    const listeners = {};
    const el = {
      tagName: String(tag).toUpperCase(),
      id: "",
      className: "",
      innerHTML: "",
      textContent: "",
      disabled: false,
      isConnected: true,
      previousElementSibling: null,
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      addEventListener(t, fn) { (listeners[t] ||= []).push(fn); },
      click() { (listeners.click || []).forEach((fn) => fn({ preventDefault() {}, stopPropagation() {} })); },
      remove() {
        this.isConnected = false;
        const idx = actionsEl.buttons.indexOf(this);
        if (idx >= 0) actionsEl.buttons.splice(idx, 1);
        const cIdx = createdButtons.indexOf(this);
        if (cIdx >= 0) createdButtons.splice(cIdx, 1);
      }
    };
    return el;
  }

  const head = { children: [], appendChild(c) { this.children.push(c); return c; } };
  const doc = {
    documentElement: {},
    head,
    createElement(tag) {
      const el = makeEl(tag);
      if (tag === "button") createdButtons.push(el);
      return el;
    },
    getElementById(id) { return head.children.find((c) => c.id === id) || null; },
    querySelector: () => null,
    querySelectorAll(sel) {
      if (sel.includes(".chat-view")) return [chatView];
      if (sel.includes(qu.BTN_ATTR)) return [...createdButtons];
      if (sel.includes(".chat-input-card")) return [composerCard];
      return [];
    }
  };

  function FakeTextArea() {}
  Object.defineProperty(FakeTextArea.prototype, "value", {
    set(v) { writtenValue = String(v); this._v = v; },
    get() { return this._v; },
    configurable: true
  });

  const sandbox = {
    window: { HTMLTextAreaElement: FakeTextArea },
    document: doc,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    MutationObserver: class { observe() {} disconnect() {} },
    Event: class { constructor(t) { this.type = t; } },
    KeyboardEvent: class { constructor(t) { this.type = t; } },
    requestAnimationFrame: (fn) => { fn(); return 1; },
    setTimeout: () => 1,
    clearTimeout() {},
    console
  };
  sandbox.globalThis = sandbox;
  sandbox.window.document = doc;

  vm.runInNewContext(src, sandbox);
  assert.equal(sandbox.__antumiQuestionPopup, undefined);
  assert.ok(sandbox.__antumiShared?.composerBridge);

  sandbox.window.__antumiQuickUndoScan();
  assert.equal(createdButtons.length, 1);

  createdButtons[0].click();
  assert.equal(writtenValue, qu.DEFAULT_UNDO_PROMPT);
  assert.equal(sendClicked, 1);

  // Hot reload should replace cleanly without duplicate buttons
  vm.runInNewContext(src, sandbox);
  sandbox.window.__antumiQuickUndoScan();
  assert.equal(createdButtons.length, 1);

  sandbox.window.__antumiQuickUndoDestroy();
  assert.equal(createdButtons.length, 0);
  assert.equal(sandbox.window.__antumiQuickUndoDestroy, undefined);
});

test("quick-undo scheduleScan does not starve under continuous unrelated DOM mutations", () => {
  const libDir = path.resolve("lib");
  const src = `${bundleLoader.buildSharedBundle(libDir)}\n;\n${bundleLoader.buildFeatureBundle(libDir, "quickUndo")}`;
  let clearCount = 0;
  let scheduledFn = null;
  let mutateCb = null;
  const head = { appendChild() {} };
  const doc = {
    documentElement: {},
    head,
    createElement: () => ({ id: "", textContent: "" }),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => []
  };
  const sandbox = {
    window: {},
    document: doc,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    MutationObserver: class {
      constructor(cb) { mutateCb = cb; }
      observe() {}
      disconnect() {}
    },
    setTimeout: (fn) => { scheduledFn = fn; return 1; },
    clearTimeout: () => { clearCount++; },
    console
  };
  sandbox.globalThis = sandbox;
  sandbox.window.document = doc;
  vm.runInNewContext(src, sandbox);
  assert.equal(typeof scheduledFn, "function");
  for (let i = 0; i < 10; i++) {
    mutateCb([{ type: "attributes", target: { nodeType: 1 } }]);
  }
  assert.equal(clearCount, 0);
  scheduledFn();
  sandbox.window.__antumiQuickUndoDestroy();
});
