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
      appendChild(c) { this.children.push(c); return c; },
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
      remove() { this.isConnected = false; }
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
    MutationObserver: class { observe() {} disconnect() {} },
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

test("auto popup yields to native requests, clears stale cards and rechecks the question on submit", () => {
  const { sandbox, byId } = createPopupHarness();
  const sharedBridge = sandbox.__antumiShared.composerBridge;
  const msgBridge = sandbox.__antumiQuestionPopup.composerBridge;
  const scan = sandbox.window.__antumiQuestionPopupScan;
  const sent = [];
  let waiting = false;
  let latest = { convId: "one", msgId: "1", text: "请选择主题：\n1. 浅色\n2. 深色" };
  const chat = {
    getAttribute: () => latest.convId,
    querySelector: sel => waiting && sel.includes("data-waiting") ? {} : null
  };
  Object.assign(sharedBridge, {
    findActiveChatView: () => chat,
    findComposerCard: () => null,
    isElementVisible: () => true,
    sendReplyToAntumi: (_, reply) => sent.push(reply)
  });
  msgBridge.getLatestAssistantInfo = () => latest;
  scan();
  const root = byId.get(qp.ROOT_ID);
  root.querySelector(".aqp-btn-skip").click();
  latest.convId = "two";
  scan();
  assert.ok(root.querySelector(".aqp-card"));
  latest.convId = "one";
  scan();
  assert.equal(root.innerHTML, "");

  latest.convId = "two";
  scan();
  root.querySelector(".aqp-option").click();
  latest.text = "请选择字体：\nA. 宋体\nB. 黑体";
  root.querySelector(".aqp-btn-send").click();
  assert.deepEqual(sent, []);
  assert.equal(root.querySelector(".aqp-question").textContent, "请选择字体");
  assert.equal(root.querySelector(".aqp-btn-send").disabled, true);
  waiting = true;
  scan();
  assert.equal(root.innerHTML, "");
  waiting = false;
  scan();
  root.querySelectorAll(".aqp-option")[1].click();
  root.querySelector(".aqp-btn-send").click();
  assert.deepEqual(sent, ["B. 黑体"]);
  sandbox.window.__antumiQuestionPopupDestroy();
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
