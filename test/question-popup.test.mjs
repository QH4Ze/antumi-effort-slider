import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const qp = require("../lib/question-popup/parser.js");
const bundleLoader = require("../lib/runtime/bundle-loader.cjs");

test("parseQuestionBlock parses screenshot-style numbered question accurately", () => {
  const text = [
    "如果明天醒来就能精通一项技能，你会选哪一项？",
    "",
    "1. 开发任何想做的软件",
    "2. 流利地说十种语言",
    "3. 创作动听的音乐",
    "4. 画出脑海中的任何场景",
    "5. 做出世界各地的美食"
  ].join("\n");

  const res = qp.parseQuestionBlock(text);
  assert.ok(res);
  assert.equal(res.question, "如果明天醒来就能精通一项技能，你会选哪一项？");
  assert.equal(res.options.length, 5);
  assert.equal(res.options[0].badge, "1");
  assert.equal(res.options[0].title, "开发任何想做的软件");
  assert.equal(res.options[0].sendText, "1. 开发任何想做的软件");
  assert.equal(res.options[4].title, "做出世界各地的美食");
});

test("parseQuestionBlock supports lettered, bolded, and trailing-question formats", () => {
  const text = [
    "这里有两种触发方案：",
    "",
    "**方案 A**：AI 回复结束后自动弹出，零多余点击。",
    "**方案 B**：先出提示条，点击后再展开卡片。",
    "",
    "你更倾向选 A 还是 B？"
  ].join("\n");

  const res = qp.parseQuestionBlock(text);
  assert.ok(res);
  assert.equal(res.question, "你更倾向选 A 还是 B？");
  assert.equal(res.options.length, 2);
  assert.equal(res.options[0].key, "A");
  assert.equal(res.options[0].badge, "1");
  assert.equal(res.options[0].sendText, "A. AI 回复结束后自动弹出，零多余点击。");
  assert.equal(res.options[1].key, "B");
});

test("parseQuestionBlock supports English options and ignores code fences", () => {
  const text = [
    "```js",
    "1. fake option inside code",
    "2. another fake option",
    "```",
    "Which deployment strategy do you prefer?",
    "1. **Blue-Green**: Zero downtime switchover with instant rollback",
    "2. **Canary**: Gradual traffic shifting to validate stability"
  ].join("\n");

  const res = qp.parseQuestionBlock(text);
  assert.ok(res);
  assert.equal(res.question, "Which deployment strategy do you prefer?");
  assert.equal(res.options.length, 2);
  assert.equal(res.options[0].title, "Blue-Green");
  assert.equal(res.options[0].desc, "Zero downtime switchover with instant rollback");
  assert.equal(res.options[1].title, "Canary");
});

test("parseQuestionBlock rejects non-question steps, command lists, and plain summaries", () => {
  const steps = [
    "修改步骤如下：",
    "1. 打开 package.json 检查脚本",
    "2. 运行测试确认通过",
    "3. 重启客户端查看效果"
  ].join("\n");
  assert.equal(qp.parseQuestionBlock(steps), null);

  const commands = [
    "请执行以下命令？",
    "1. npm install",
    "2. npm test"
  ].join("\n");
  assert.equal(qp.parseQuestionBlock(commands), null);

  const singleOption = [
    "你要继续吗？",
    "1. 继续执行"
  ].join("\n");
  assert.equal(qp.parseQuestionBlock(singleOption), null);
});

test("parseQuestionBlock picks the last question block when earlier analysis lists exist", () => {
  const text = [
    "改动总结：",
    "1. 更新加载器",
    "2. 增加单测",
    "",
    "下一步你想先做哪一项？",
    "1. 立即安装到本机 Antumi",
    "2. 先在预览页看效果",
    "3. 继续补充快捷键设置"
  ].join("\n");

  const res = qp.parseQuestionBlock(text);
  assert.ok(res);
  assert.equal(res.question, "下一步你想先做哪一项？");
  assert.equal(res.options.length, 3);
  assert.equal(res.options[0].title, "立即安装到本机 Antumi");
});

test("unrelated lists, questions and later unanswered prompts never supply choices", () => {
  for (const text of [
    "为什么会变慢？\n1. 网络延迟\n2. 缓存失效\n3. 磁盘读写",
    "哪些因素会导致变慢？\n1. 网络延迟\n2. 缓存失效",
    "有哪些常见原因？\n1. 网络延迟\n2. 缓存失效",
    "下面哪些地方可以改进？\n1. 界面布局\n2. 交互设计",
    "What causes this?\n1. Slow disk\n2. Network",
    "已完成以下修改：\n1. 更新图标\n2. 修复字号\n要现在重启吗？",
    "改动总结：\n1. 下载\n2. 安装\n你想选择哪种主题？",
    "为什么报错？\n原因如下：\n- 目录不存在\n- 文件缺失",
    "你想先做哪一项？\n1. 打包\n2. 发布\n请问安装路径是什么？",
    "选哪种主题？\n1. 浅色\n2. 深色\n请选择语言：\n1. 中文",
    "Which one do you prefer?\nSteps:\n1. Open Settings\n2. Click Save",
    "1. 更新日志\n2. 重启应用\n需要我继续吗？",
    "你希望现在发布吗？\n1. 修改代码\n2. 测试部署",
    "你希望选哪个？\n1. 方案甲\n2. 方案乙\n接下来你想用哪个编辑器？",
    "1. 下载\n2. 安装\n你更喜欢浅色还是深色？",
    "你想用浅色还是深色？\n1. 中文\n2. 英文",
    "你有以下问题吗？\n1. 安装目录在哪？\n2. 用哪个版本？"
  ]) assert.equal(qp.parseQuestionBlock(text), null, text);
});

test("a nearby choice prompt wins over earlier question marks and later instructions", () => {
  const result = qp.parseQuestionBlock(
    "为什么要改？\n**请选择运行方式：**\nA. 本地\nB. 云端\n直接回复字母即可。"
  );
  assert.equal(result.question, "请选择运行方式");
  assert.deepEqual(result.options.map(o => o.sendText), ["A. 本地", "B. 云端"]);

  const second = qp.parseQuestionBlock(
    "先选主题？\n1. 浅色\n2. 深色\n你更喜欢哪种字体？\n可选项如下：\n- 宋体\n- 黑体"
  );
  assert.equal(second.question, "你更喜欢哪种字体？");
  assert.deepEqual(second.options.map(o => o.full), ["宋体", "黑体"]);
});

test("trailing choices must refer to the list and cannot reuse the previous question", () => {
  const res = qp.parseQuestionBlock("为什么换方案？\nA. 本地\nB. 云端\n你选 A 还是 B？");
  assert.equal(res.question, "你选 A 还是 B？");
  assert.equal(res.options[1].sendText, "B. 云端");
  assert.equal(qp.parseQuestionBlock("部署方式：\n1. 本地\n2. 云端\n你选 A 还是 B？"), null);
  assert.equal(qp.parseQuestionBlock("1. 浅色\n2. 深色\n你选哪一个？").options.length, 2);
  assert.equal(qp.parseQuestionBlock("1. 浅色\n2. 深色\n你喜欢浅色还是深色？").options.length, 2);
  assert.equal(qp.parseQuestionBlock("现在重启吗？\n1. 立即重启\n2. 稍后再说").options.length, 2);
});

test("extractTextFromMessageElement reconstructs ordered lists and skips code blocks", () => {
  const textNode = (v) => ({ nodeType: 3, nodeValue: v, firstChild: null, nextSibling: null });
  const elNode = (tag, children = [], attrs = {}) => {
    const node = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      classList: { contains: (c) => (attrs.classes || []).includes(c) },
      getAttribute: (k) => attrs[k] ?? null,
      firstChild: children[0] || null,
      nextSibling: null
    };
    for (let i = 0; i < children.length - 1; i++) children[i].nextSibling = children[i + 1];
    return node;
  };

  const md = elNode("div", [
    elNode("p", [textNode("如果明天醒来就能精通一项技能，你会选哪一项？")]),
    elNode("pre", [textNode("1. should be ignored\n2. ignored too")]),
    elNode("ol", [
      elNode("li", [textNode("开发任何想做的软件")]),
      elNode("li", [textNode("流利地说十种语言")]),
      elNode("li", [textNode("创作动听的音乐")])
    ])
  ], { classes: ["chat-markdown"] });

  const container = {
    ...md,
    querySelector: () => md
  };

  const extracted = qp.extractTextFromMessageElement(container);
  const parsed = qp.parseQuestionBlock(extracted);
  assert.ok(parsed);
  assert.equal(parsed.question, "如果明天醒来就能精通一项技能，你会选哪一项？");
  assert.equal(parsed.options.length, 3);
  assert.equal(parsed.options[1].title, "流利地说十种语言");
});

test("composeReplyText handles option-only, custom-only, and combined replies", () => {
  const opt = { sendText: "1. 开发任何想做的软件" };
  assert.equal(qp.composeReplyText(opt, ""), "1. 开发任何想做的软件");
  assert.equal(qp.composeReplyText(null, "我更想学摄影"), "我更想学摄影");
  assert.equal(qp.composeReplyText(opt, "尤其是跨平台桌面端"), "1. 开发任何想做的软件\n尤其是跨平台桌面端");
  assert.equal(qp.composeReplyText(null, "   "), "");
});

test("question-popup script compiles cleanly in browser vm and exposes global hooks", () => {
  const libDir = path.resolve("lib");
  const src = `${bundleLoader.buildSharedBundle(libDir)}\n;\n${bundleLoader.buildFeatureBundle(libDir, "questionPopup")}`;
  assert.doesNotThrow(() => new vm.Script(src, { filename: "question-popup.bundle.js" }));
});

function createPopupHarness() {
  const libDir = path.resolve("lib");
  const src = `${bundleLoader.buildSharedBundle(libDir)}\n;\n${bundleLoader.buildFeatureBundle(libDir, "questionPopup")}`;

  const listeners = new Map();
  const makeEl = (tag) => {
    const el = {
      tagName: String(tag || "div").toUpperCase(),
      id: "",
      className: "",
      style: {},
      attrs: {},
      children: [],
      listeners: {},
      value: "",
      disabled: false,
      isConnected: true,
      _text: "",
      set textContent(v) { this._text = String(v ?? ""); },
      get textContent() { return this._text; },
      set innerHTML(html) {
        this._html = String(html || "");
        this.children = [];
        const classMatches = [...this._html.matchAll(/class="([^"]+)"/g)];
        for (const m of classMatches) {
          const child = makeEl("div");
          child.className = m[1];
          this.children.push(child);
        }
      },
      get innerHTML() { return this._html || ""; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] ?? null; },
      get classList() { return { contains: cls => this.className.split(/\s+/).includes(cls) }; },
      appendChild(c) { c.parentElement = this; this.children.push(c); return c; },
      focus() { this.focused = true; },
      select() { this.selected = true; },
      append(...cs) { cs.forEach((c) => this.appendChild(c)); },
      addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
      click(ev = { stopPropagation() {} }) { (this.listeners.click || []).forEach((fn) => fn(ev)); },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const cls = sel.startsWith(".") ? sel.slice(1) : null;
        const out = [];
        const walk = (node) => {
          for (const c of node.children || []) {
            if (cls && String(c.className || "").split(/\s+/).includes(cls)) out.push(c);
            walk(c);
          }
        };
        walk(this);
        return out;
      },
      remove() {
        if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this);
        this.isConnected = false;
      }
    };
    return el;
  };

  const body = makeEl("body");
  const head = makeEl("head");
  const byId = new Map();
  const doc = {
    documentElement: { dataset: { theme: "dark" }, getAttribute: () => "dark", appendChild: (c) => head.appendChild(c) },
    body,
    head,
    createElement: (tag) => makeEl(tag),
    getElementById: (id) => byId.get(id) || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (t, fn) => { (listeners.get(t) || listeners.set(t, []).get(t)).push(fn); },
    removeEventListener: () => {}
  };
  const origAppend = body.appendChild.bind(body);
  body.appendChild = (c) => { if (c.id) byId.set(c.id, c); return origAppend(c); };
  const origHeadAppend = head.appendChild.bind(head);
  head.appendChild = (c) => { if (c.id) byId.set(c.id, c); return origHeadAppend(c); };

  const sandbox = {
    window: { innerWidth: 1280, innerHeight: 800, addEventListener() {}, removeEventListener() {} },
    document: doc,
    MutationObserver: class {
      constructor(callback) { sandbox.mutate = callback; }
      observe() {}
      disconnect() {}
    },
    sessionStorage: { getItem: () => null, setItem() {} },
    requestAnimationFrame: (fn) => { fn(); return 1; },
    cancelAnimationFrame() {},
    setTimeout: () => 1,
    clearTimeout() {},
    console
  };
  sandbox.globalThis = sandbox;
  sandbox.window.document = doc;
  vm.runInNewContext(src, sandbox);
  return { sandbox, byId, listeners };
}

test("text only offers a button, rechecks stale choices, and yields to native requests", async () => {
  const { sandbox, byId } = createPopupHarness();
  const sharedBridge = sandbox.__antumiShared.composerBridge;
  const msgBridge = sandbox.__antumiQuestionPopup.composerBridge;
  const scan = sandbox.window.__antumiQuestionPopupScan;
  const sent = [];
  let waiting = false;
  const element = sandbox.document.createElement("div");
  const actions = sandbox.document.createElement("div");
  actions.className = "chat-message-actions";
  element.appendChild(actions);
  const trigger = () => actions.querySelector(".aqp-trigger");
  const latest = { element, convId: "one", msgId: "1", text: "1. 浅色\n2. 深色\n你想用哪一种？" };
  const chat = {
    getAttribute: () => latest.convId,
    querySelector: sel => waiting && sel.includes("data-waiting") ? {} : null
  };
  Object.assign(sharedBridge, {
    findActiveChatView: () => chat,
    findComposerCard: () => null,
    isElementVisible: () => true
  });
  msgBridge.sendChoice = (_, reply) => { sent.push(reply); return { status: "submitted" }; };
  msgBridge.getLatestAssistantInfo = () => latest;
  sandbox.mutate([{ target: { nodeType: 1, closest: () => null }, addedNodes: [] }]);
  scan();
  scan();
  assert.equal(actions.querySelectorAll(".aqp-trigger").length, 1);
  assert.equal(byId.has(qp.ROOT_ID), false);
  trigger().click();
  const root = byId.get(qp.ROOT_ID);
  assert.equal(root.querySelector(".aqp-question").textContent, "你想用哪一种？");
  root.querySelector(".aqp-btn-skip").click();
  scan();
  assert.equal(root.querySelector(".aqp-card"), null);
  trigger().click();
  assert.ok(root.querySelector(".aqp-card"));
  latest.convId = "two";
  scan();
  assert.equal(root.innerHTML, "");

  trigger().click();
  root.querySelector(".aqp-option").click();
  latest.text = "请选择字体：\nA. 宋体\nB. 黑体";
  root.querySelector(".aqp-btn-send").click();
  assert.deepEqual(sent, []);
  assert.equal(root.querySelector(".aqp-card"), null);
  trigger().click();
  assert.equal(root.querySelector(".aqp-question").textContent, "请选择字体");
  assert.equal(root.querySelector(".aqp-btn-send").disabled, true);
  waiting = true;
  scan();
  assert.equal(root.innerHTML, "");
  assert.equal(trigger(), null);
  waiting = false;
  scan();
  trigger().click();
  msgBridge.sendChoice = () => ({ status: "blocked" });
  const second = root.querySelectorAll(".aqp-option")[1];
  second.click();
  second.click();
  second.listeners.dblclick[0]();
  await Promise.resolve();
  assert.equal(second.getAttribute("aria-pressed"), "true");
  assert.equal(root.querySelector(".aqp-btn-send").disabled, false);
  assert.equal(root.querySelector(".aqp-answer").value, "B. 黑体");
  assert.equal(root.querySelector(".aqp-unsent").hidden, false);
  msgBridge.sendChoice = (_, reply) => { sent.push(reply); return { status: "submitted" }; };
  root.querySelector(".aqp-btn-send").click();
  await Promise.resolve();
  assert.deepEqual(sent, ["B. 黑体"]);
  sandbox.window.__antumiQuestionPopupDestroy();
  assert.equal(trigger(), null);
});

test("native question progress jumps via host tabs, skips notes, and never submits", () => {
  const { sandbox, byId } = createPopupHarness();
  const el = cls => Object.assign(sandbox.document.createElement("div"), { className: cls });
  const card = el("chat-ask");
  const header = el("chat-ask-head");
  const count = el("chat-ask-count");
  count.textContent = "3/3";
  const tabs = [0, 1, 2, 3, 4].map(() => el("chat-ask-tab"));
  tabs[3].className += " chat-ask-tab-alt";
  let clicked = -1;
  const done = new Set([0]);
  tabs.forEach((tab, i) => {
    tab.querySelector = sel => sel === "svg" && done.has(i);
    tab.addEventListener("click", () => { clicked = i; });
  });
  tabs[2].setAttribute("aria-selected", "true");
  header.append(...tabs, count);
  card.appendChild(header);
  const bridge = sandbox.__antumiShared.composerBridge;
  bridge.findActiveChatView = () => ({ querySelector: () => card });
  const scan = sandbox.window.__antumiQuestionPopupScan;
  scan();
  scan();
  assert.equal(byId.has(qp.ROOT_ID), false);
  assert.equal(header.querySelectorAll(".aqp-progress").length, 1);
  const button = header.querySelector(".aqp-progress");
  assert.match(button.textContent, /已答 1\/3/);
  button.click();
  assert.equal(clicked, 1);
  done.add(3);
  scan();
  assert.match(button.textContent, /已答 1\/3/);
  done.add(4);
  scan();
  assert.equal(button.textContent, "已答 3/3");
  assert.equal(button.disabled, true);
  done.delete(4);
  scan();
  assert.match(button.textContent, /已答 1\/3/);
  assert.equal(button.disabled, false);
  done.add(1);
  done.add(2);
  scan();
  assert.equal(button.textContent, "已答 3/3");
  assert.equal(button.disabled, true);
  count.remove();
  scan();
  assert.equal(header.querySelector(".aqp-progress"), null);
});

test("sendChoice reads CodeMirror's document instead of treating placeholder text as a draft", async () => {
  const { sandbox } = createPopupHarness();
  const composer = sandbox.__antumiShared.composerBridge;
  const send = sandbox.__antumiQuestionPopup.composerBridge.sendChoice;
  const chat = {};
  const sent = [];
  const view = {
    state: { doc: "" },
    dispatch({ changes }) { this.state.doc = changes.insert; },
    focus() {}
  };
  const field = { innerText: "给智能体发消息，按 Enter 发送\n", cmTile: { root: { view } } };
  const card = {
    querySelector(sel) {
      if (sel.startsWith("button.chat-input-button")) return { click() { sent.push(view.state.doc); view.state.doc = ""; } };
      if (sel === ".cm-content.chat-input" || sel === ".cm-content" || sel.startsWith(".chat-input[")) return field;
      return null;
    }
  };
  Object.assign(composer, {
    findComposerCard: () => card, findActiveChatView: () => chat, isChatBusy: () => false
  });
  assert.equal((await send(chat, "3. 跟随系统", () => true)).status, "submitted");
  assert.deepEqual(sent, ["3. 跟随系统"]);
  view.state.doc = "尚未发送的草稿";
  assert.equal((await send(chat, "1. 浅色模式", () => true)).status, "blocked");
  assert.equal(view.state.doc, "尚未发送的草稿");
  assert.equal(sent.length, 1);
  delete field.cmTile;
  field.cmView = { view };
  assert.equal(composer.findCodeMirrorView(card), view);
});

test("sendChoice protects drafts, attachments, and changes before deferred send", async () => {
  const { sandbox } = createPopupHarness();
  const send = sandbox.__antumiQuestionPopup.composerBridge.sendChoice;
  let draft = "草稿", extras = false, clicked = 0, submit;
  sandbox.requestAnimationFrame = fn => { submit = fn; };
  const chat = {};
  const card = { querySelector: sel => sel.includes("chat-images") ? extras : { click() { clicked++; draft = ""; } } };
  Object.assign(sandbox.__antumiShared.composerBridge, {
    findComposerCard: () => card, findActiveChatView: () => chat, isChatBusy: () => false,
    findCodeMirrorView: () => ({ state: { doc: draft } }),
    writeComposerText: (_, text) => { draft = text; return { ok: true }; }
  });
  assert.equal((await send(chat, "A", () => true)).status, "blocked");
  assert.equal(draft, "草稿");
  draft = "";
  extras = true;
  assert.equal((await send(chat, "A", () => true)).status, "blocked");
  extras = false;
  let pending = send(chat, "A", () => false);
  submit();
  assert.equal((await pending).status, "changed");
  draft = "";
  pending = send(chat, "A", () => true);
  draft += "修改";
  submit();
  assert.equal((await pending).status, "changed");
  assert.equal(clicked, 0);
  draft = "";
  pending = send(chat, "A", () => true);
  submit();
  assert.equal((await pending).status, "submitted");
  assert.equal(clicked, 1);
});

test("timeout allows one explicit retry of the unchanged answer, never an unrelated draft", async () => {
  const { sandbox } = createPopupHarness();
  sandbox.setTimeout = fn => { fn(); return 1; };
  const send = sandbox.__antumiQuestionPopup.composerBridge.sendChoice;
  const chat = {};
  let draft = "", clicks = 0, writes = 0;
  const button = { disabled: true, click() { clicks++; draft = ""; } };
  const card = { querySelector: sel => sel.startsWith("button") ? button : null };
  Object.assign(sandbox.__antumiShared.composerBridge, {
    findComposerCard: () => card, findActiveChatView: () => chat, isChatBusy: () => false,
    findCodeMirrorView: () => ({ state: { doc: draft } }),
    writeComposerText: (_, text) => { writes++; draft = text; return { ok: true }; }
  });
  const first = await send(chat, "A", () => true);
  assert.equal(first.status, "timeout");
  assert.equal(clicks, 0);
  assert.equal(draft, "A");
  button.disabled = false;
  assert.equal((await send(chat, "A", () => true)).status, "blocked");
  assert.equal((await send(chat, "B", () => true, first.retry)).status, "blocked");
  assert.equal((await send(chat, "A", () => true, first.retry)).status, "submitted");
  assert.equal(writes, 1);
  assert.equal(clicks, 1);
  button.click = () => { clicks++; };
  assert.equal((await send(chat, "B", () => true)).status, "unconfirmed");
  assert.equal(clicks, 2);
});

test("popup shortcuts only handle keys inside the focused card", () => {
  const { sandbox, byId, listeners } = createPopupHarness();
  const sent = [];
  sandbox.window.__antumiQuestionPopupShow({ title: "主题？", options: ["浅色", "深色"], onSend: r => sent.push(r) });
  const root = byId.get(qp.ROOT_ID);
  assert.equal(root.querySelector(".aqp-card").focused, true);
  const key = (value, inside) => {
    let prevented = false;
    const target = { closest: sel => inside && sel.includes(".aqp-card") };
    listeners.get("keydown")[0]({ key: value, target, preventDefault() { prevented = true; } });
    return prevented;
  };
  assert.equal(key("1", false), false);
  assert.equal(key("2", true), true);
  assert.equal(key("Enter", false), false);
  assert.equal(key("Escape", false), false);
  assert.deepEqual(sent, []);
  assert.equal(key("Enter", true), true);
  assert.deepEqual(sent, ["2. 深色"]);
});

test("question-popup supports minimize and expand toggle while preserving selection and ignoring shortcuts when minimized", () => {
  const { sandbox, byId, listeners } = createPopupHarness();
  const sent = [];
  const ok = sandbox.window.__antumiQuestionPopupShow({
    question: "你接下来需要我帮你做什么?",
    options: ["选项一", "选项二"],
    onSend: (reply) => sent.push(reply)
  });
  assert.equal(ok, true);

  const root = byId.get(qp.ROOT_ID);
  const card = root.querySelector(".aqp-card");
  assert.equal(card.getAttribute("data-minimized"), "false");
  assert.equal(card.querySelector(".aqp-mini-question").textContent, "你接下来需要我帮你做什么?");

  card.querySelectorAll(".aqp-option")[0].click();
  assert.equal(card.querySelectorAll(".aqp-option")[0].getAttribute("data-selected"), "true");

  card.querySelector(".aqp-minimize").click();
  assert.equal(card.getAttribute("data-minimized"), "true");

  let prevented = false;
  for (const fn of listeners.get("keydown") || []) {
    fn({ key: "Enter", preventDefault() { prevented = true; } });
  }
  assert.equal(prevented, false);
  assert.equal(sent.length, 0);

  card.querySelector(".aqp-expand").click({ stopPropagation() {} });
  assert.equal(card.getAttribute("data-minimized"), "false");
  assert.equal(card.querySelectorAll(".aqp-option")[0].getAttribute("data-selected"), "true");

  card.querySelector(".aqp-minimize").click();
  assert.equal(card.getAttribute("data-minimized"), "true");
  card.querySelector(".aqp-mini-bar").click();
  assert.equal(card.getAttribute("data-minimized"), "false");

  card.querySelector(".aqp-minimize").click();
  card.querySelector(".aqp-mini-bar").querySelector(".aqp-close").click({ stopPropagation() {} });
  assert.equal(root.innerHTML, "");

  sandbox.window.__antumiQuestionPopupDestroy();
});

test("choice intent distinguishes questions from self-answered explanations", () => {
  const options = "1. 网络延迟\n2. 缓存失效";
  for (const question of ["哪一种情况会让它变慢？", "为什么会变慢？主要取决于哪一种因素？"]) {
    assert.deepEqual(qp.parseQuestionnaire(question + "\n" + options), []);
  }
  assert.deepEqual(qp.parseQuestionnaire("你会选哪一项？\n" + options + "\n答案是两者都会。"), []);
  const themes = "1. 浅色\n2. 深色";
  assert.equal(qp.parseQuestionnaire(themes + "\n你想用哪种主题？").length, 1);
  assert.equal(qp.parseQuestionnaire("你想使用什么主题？\n" + themes).length, 1);
  assert.deepEqual(qp.parseQuestionnaire("修改步骤如下：\n" + themes + "\n你想用哪种主题？"), []);
});

test("consecutive trailing questions retain both lists and do not cross unrelated text", () => {
  const parse = qp.parseQuestionnaire;
  const themes = "1. 浅色\n2. 深色\n你想用哪一种？";
  const langs = "1. 中文\n2. 英文\n你想用哪一种？";
  const groups = parse(themes + "\n" + langs);
  assert.deepEqual(groups.map(q => q.options.map(o => o.title)), [["浅色","深色"], ["中文","英文"]]);
  assert.equal(parse(themes + "\n正文段落\n" + langs).length, 1);
  assert.equal(parse(themes + "\nA. 中文\nB. 英文\n你想用哪种语言？").length, 2);
  assert.equal(parse(themes + "\n请选择语言：\n- 中文\n- 英文").length, 2);
  assert.equal(parse(themes + "\n1. 中文\n你想用哪一种？").length, 0);
});

test("questionnaire joins adjacent questions without stealing unrelated or incomplete lists", () => {
  const first = "选择主题？\n1. 浅色\n2. 深色";
  const second = "请选择字体：\n选项：\n- 宋体\n- 黑体";
  const parse = qp.parseQuestionnaire;
  assert.deepEqual(parse(first + "\n" + second).map(q => q.question), ["选择主题？", "请选择字体"]);
  assert.deepEqual(parse(first + "\n这是另一段正文。\n" + second).map(q => q.question), ["请选择字体"]);
  assert.deepEqual(parse(first + "\n请选择字体：\n1. 宋体"), []);
  assert.equal(parse("1. 用什么语言？\nA. C++\nB. Java\n2. 用什么系统？\nA. Windows\nB. Linux").length, 2);
  assert.equal(parse(first + "\n你选哪一个？").length, 1);
});

test("questionnaire pages keep independent answers and submit only once", () => {
  const { sandbox, byId } = createPopupHarness();
  const sent = [];
  sandbox.window.__antumiQuestionPopupShow({
    questions: [
      { title: "语言？", options: ["C++", "Python"] },
      { question: "需求？", options: ["调试", "重构"] }
    ],
    onSend: reply => sent.push(reply)
  });
  const find = name => byId.get(qp.ROOT_ID).querySelector(".aqp-" + name);
  assert.equal(find("count").textContent, "1/2");
  assert.equal(find("send-label").textContent, "继续");
  assert.equal(find("prev").disabled, true);
  find("option").click();
  find("btn-send").click();
  assert.equal(find("count").textContent, "2/2");
  assert.equal(find("btn-send").disabled, true);
  assert.equal(find("send-label").textContent, "提交");
  const input = find("custom-input");
  input.value = "请解释代码";
  input.listeners.input[0]();
  find("prev").click();
  assert.equal(find("option").getAttribute("aria-pressed"), "true");
  assert.equal(find("custom-input").value, "");
  find("next").click();
  assert.equal(find("custom-input").value, "请解释代码");
  assert.deepEqual(sent, []);
  find("btn-send").click();
  assert.deepEqual(sent, ["语言？\n1. C++\n\n需求？\n请解释代码"]);
  assert.equal(find("card"), null);
});

test("skipping the last question returns to review and does not send", () => {
  const { sandbox, byId } = createPopupHarness();
  const sent = [];
  sandbox.window.__antumiQuestionPopupShow({
    questions: [{ title: "主题？", options: ["浅色", "深色"] }, { title: "其他要求？" }],
    onSend: reply => sent.push(reply)
  });
  const find = name => byId.get(qp.ROOT_ID).querySelector(".aqp-" + name);
  find("option").click();
  find("btn-send").click();
  find("btn-skip").click();
  assert.deepEqual(sent, []);
  assert.equal(find("count").textContent, "1/2");
  assert.equal(find("send-label").textContent, "提交");
  find("next").click();
  assert.equal(find("btn-skip").textContent, "已跳过");
  assert.equal(find("btn-skip").disabled, true);
  assert.match(find("custom-input").placeholder, /已跳过/);
  find("prev").click();
  find("btn-send").click();
  assert.deepEqual(sent, ["主题？\n1. 浅色"]);
});

test("unconfirmed send locks Enter and double-click to prevent duplicate submission", async () => {
  const { sandbox, byId, listeners } = createPopupHarness();
  const shared = sandbox.__antumiShared.composerBridge;
  const msgBridge = sandbox.__antumiQuestionPopup.composerBridge;
  let calls = 0;
  const chat = { getAttribute: () => "c1", querySelector: () => null };
  Object.assign(shared, { findActiveChatView: () => chat, findComposerCard: () => null, isElementVisible: () => true });
  msgBridge.sendChoice = async () => { calls++; return { status: "unconfirmed" }; };
  sandbox.window.__antumiQuestionPopupShow({ title: "主题？", options: ["浅色", "深色"] });
  const root = byId.get(qp.ROOT_ID);
  const opt = root.querySelector(".aqp-option");
  opt.click();
  root.querySelector(".aqp-btn-send").click();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(calls, 1);
  assert.equal(root.querySelector(".aqp-btn-send").disabled, true);
  listeners.get("keydown")[0]({ key: "Enter", target: { closest: sel => sel.includes(".aqp-card") }, preventDefault() {} });
  opt.listeners.dblclick[0]();
  await Promise.resolve();
  assert.equal(calls, 1);
});

test("native progress stays active on note and direct-reply tabs when host hides count", () => {
  const { sandbox } = createPopupHarness();
  const el = cls => Object.assign(sandbox.document.createElement("div"), { className: cls });
  const card = el("chat-ask");
  const header = el("chat-ask-head");
  const tabs = [0, 1, 2, 3].map(() => el("chat-ask-tab"));
  tabs[2].className += " chat-ask-tab-alt";
  const done = new Set([1]);
  let clicked = -1;
  tabs.forEach((tab, i) => {
    tab.querySelector = sel => sel === "svg" && done.has(i);
    tab.addEventListener("click", () => { clicked = i; });
  });
  tabs[2].setAttribute("aria-selected", "true");
  header.append(...tabs);
  card.appendChild(header);
  sandbox.__antumiShared.composerBridge.findActiveChatView = () => ({ querySelector: () => card });
  const scan = sandbox.window.__antumiQuestionPopupScan;
  scan();
  const btn = header.querySelector(".aqp-progress");
  assert.ok(btn);
  assert.equal(btn.textContent, "已答 1/2 · 跳至未答");
  btn.click();
  assert.equal(clicked, 0);
  tabs[2].setAttribute("aria-selected", "false");
  tabs[3].setAttribute("aria-selected", "true");
  done.add(3);
  scan();
  assert.equal(btn.textContent, "已答 2/2");
  assert.equal(btn.disabled, true);
});

test("sendChoice handles empty contenteditable newline, handoff state, and waiting empty attr", async () => {
  const { sandbox } = createPopupHarness();
  const composer = sandbox.__antumiShared.composerBridge;
  const send = sandbox.__antumiQuestionPopup.composerBridge.sendChoice;
  const chat = { querySelector: sel => sel.includes("data-waiting") ? {} : null };
  assert.equal(composer.isChatBusy(chat, null), true);

  const plainChat = { querySelector: () => null };
  let ceText = "\n", handoff = true, sent = [];
  const ce = { get innerText() { return ceText; }, set innerText(v) { ceText = v; } };
  const btn = { disabled: false, click() { sent.push(ceText); ceText = "\n"; } };
  const card = {
    querySelector(sel) {
      if (sel.includes("chat-handoff-send")) return handoff ? {} : null;
      if (sel.includes("contenteditable")) return ce;
      if (sel.startsWith("button.chat-input-button")) return btn;
      return null;
    }
  };
  Object.assign(composer, {
    findComposerCard: () => card,
    findActiveChatView: () => plainChat,
    isChatBusy: () => false,
    findCodeMirrorView: () => null,
    writeComposerText: (_, text) => { ceText = `${text}\n`; return { ok: true }; }
  });
  assert.equal((await send(plainChat, "1. 浅色", () => true)).status, "blocked");
  handoff = false;
  assert.equal((await send(plainChat, "1. 浅色", () => true)).status, "submitted");
  assert.deepEqual(sent, ["1. 浅色\n"]);
});

test("trigger mounts into sibling chat-turn-actions when assistant has no internal actions", () => {
  const { sandbox } = createPopupHarness();
  const shared = sandbox.__antumiShared.composerBridge;
  const msgBridge = sandbox.__antumiQuestionPopup.composerBridge;
  const entry1 = sandbox.document.createElement("div");
  entry1.className = "chat-entry";
  const assistant = sandbox.document.createElement("div");
  assistant.className = "chat-assistant";
  assistant.closest = sel => sel === ".chat-entry" ? entry1 : null;
  entry1.appendChild(assistant);
  const entry2 = sandbox.document.createElement("div");
  entry2.className = "chat-entry";
  const turnActions = sandbox.document.createElement("div");
  turnActions.className = "chat-message-actions chat-turn-actions";
  entry2.appendChild(turnActions);
  entry1.nextElementSibling = entry2;
  const chat = { getAttribute: () => "conv-turn", querySelector: () => null };
  Object.assign(shared, { findActiveChatView: () => chat, findComposerCard: () => null, isElementVisible: () => true });
  msgBridge.getLatestAssistantInfo = () => ({ element: assistant, convId: "conv-turn", msgId: "m1", text: "1. 浅色\n2. 深色\n你想用哪一种？" });
  sandbox.window.__antumiQuestionPopupScan();
  assert.ok(turnActions.querySelector(".aqp-trigger"));
});

test("parser handles scheme A/B, or-clauses, tech terms, bold numbered headings, continuation lines, and objective trailing questions", () => {
  for (const [text, expectedCount] of [
    ["A. 本地部署：数据保存在本机\nB. 云端同步：支持多设备\n你更倾向方案 A 还是方案 B？", 1],
    ["1. 立即安装到本机\n2. 先预览界面效果\n你想先做哪一项，还是全部一起做？", 1],
    ["Which database or storage engine do you prefer?\n1. SQLite\n2. PostgreSQL", 1],
    ["支持 A/B 测试的框架你想用哪一个？\n1. Optimizely\n2. LaunchDarkly", 1],
    ["C/C++ 项目构建工具你选哪一个？\n1. CMake\n2. Meson", 1],
    ["1. **你想要哪种风格？**\n- 极简\n- 精致", 1],
    ["1. 用什么语言？\n可选项：\nA. C++\nB. Java", 1],
    ["可选项包括：\n1. 浅色\n2. 深色\n你想用哪一种？", 1],
    ["Which option should we use?\n1. SQLite\n2. PostgreSQL", 1],
    ["选哪种方案？\n1. 方案 A\n  适合快速上线\n2. 方案 B\n  适合长期维护\n选哪种主题？\n1. 浅色\n2. 深色", 2],
    ["1. 浅色\n2. 深色\n你想用哪一种？\n可选方案：\n1. 中文\n2. 英文\n你想用哪种语言？", 2],
    ["1. 网络延迟\n2. 缓存失效\n以上哪种情况最常见呢？", 0],
    ["需确认的关键问题\n「直接使用小模型」和「自己配置 OpenAI 兼容渠道」在设置界面里希望采用哪种切换方式？\n1. 方案 A（推荐）：保持三段模式并新增来源切换。\n2. 方案 B：顶栏模式改为四段。\n（如想指定其他方案，一并告诉我即可。）\n或者如果你希望我按推荐方案直接出设计并开始实现，直接说一声就行。", 1],
    ["**方案 1：新增独立「翻译设置」与 SQLite 持久缓存**\n- 缓存：新增表并支持一键清空。\n- 权衡：跨三个包，代码量适中。\n**方案 2：复用现有「模型服务商」+ 桌面端内存缓存**\n- 自定义渠道直接挂在现有服务商下。\n- 权衡：重启后缓存丢失。\n**建议选择方案 1。**确认采用方案 1 吗？确认后我将整理完整设计文档给你审阅。", 1],
    ["希望采用哪种方案？\n**方案 A（推荐）**：本地缓存，零延迟。\n**方案 B**：云端同步，跨设备一致。", 1],
    ["**方案 1：本地缓存**\n- 延迟低\n**方案 2：云端同步**\n- 多端一致\n方案 1 和方案 2 的区别是什么？", 0]
  ]) {
    const list = qp.parseQuestionnaire(text);
    assert.equal(list.length, expectedCount, text);
    if (expectedCount >= 1) assert.ok(qp.parseQuestionBlock(text), text);
    else assert.equal(qp.parseQuestionBlock(text), null, text);
  }
});
