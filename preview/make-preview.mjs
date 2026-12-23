import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const libDir = path.join(rootDir, "lib");
const require = createRequire(import.meta.url);

const { buildAllRendererBundle, buildInlineOrbHtml } = require("../lib/runtime/bundle-loader.cjs");
const { summarizeOrbState } = require("../lib/desktop-orb/summary.cjs");

const rendererBundleJs = buildAllRendererBundle(libDir);
const desktopOrbHtml = buildInlineOrbHtml(libDir);
const outPath = path.join(__dirname, "index.html");

function buildDemoUsageSnapshot() {
  const nowMs = Date.now();
  return {
    version: 1,
    generatedAt: nowMs,
    dbExists: true,
    quotas: [
      { agent: "antigravity", account: "default", windowKind: "session", group: null, used: 44, remaining: 56, resetAt: nowMs + 112 * 60000, identity: "demo@example.com" },
      { agent: "codex", account: "default", windowKind: "weekly", group: null, used: 63, remaining: 37, resetAt: nowMs + 96 * 3600000, identity: "demo@example.com" }
    ]
  };
}

function safeScriptJson(val) {
  return JSON.stringify(val)
    .replace(/<\//g, "<\\/")
    .replace(/<!--/g, "<\\!--")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function buildDemoCollabSnapshot() {
  const now = Date.now();
  const min = 60000;
  const parentId = "conv-demo-main";
  return {
    version: 1, generatedAt: now, dbExists: true, error: null,
    conversations: {
      [parentId]: { id: parentId, title: "结账时重试失败的付款 · 多 Agent 协同", agent: "claude", project: "storefront", updatedAt: now },
      "conv-child-codex": { id: "conv-child-codex", title: "审一遍重试的改动", agent: "codex", project: "storefront", parentId, updatedAt: now - 4 * min },
      "conv-child-ds": { id: "conv-child-ds", title: "补上日语确认文案", agent: "deepseek", project: "storefront", parentId, updatedAt: now - 2 * min },
      "conv-child-ag": { id: "conv-child-ag", title: "订单页加载动画方案", agent: "antigravity", project: "storefront", parentId, updatedAt: now - 1 * min }
    },
    agentCalls: [
      {
        id: "call-demo-1", parentId, conversationId: "conv-child-codex", ref: "review-retry",
        agent: "codex", profileName: "Codex · 代码审查员", model: "gpt-6.3-astra", effort: "high",
        instruction: "只读审阅 checkout/pay.ts 的幂等键与超时重试改动，检查是否存在重复扣款边界。",
        result: "发现 1 处竞态边界：重放请求未校验 idempotency_key 过期窗口，已附最小修复建议。",
        error: "", state: "completed", readOnly: true, workspace: "shared", scope: null, waiting: null,
        attempt: 1, questions: [], createdAt: now - 14 * min, updatedAt: now - 10 * min, endedAt: now - 10 * min,
        project: "storefront", parentTitle: "结账时重试失败的付款 · 多 Agent 协同", parentAgent: "claude"
      },
      {
        id: "call-demo-2", parentId, conversationId: "conv-child-ds", ref: "i18n-ja",
        agent: "deepseek", profileName: "DeepSeek Harness", model: "deepseek-v4", effort: "medium",
        instruction: "请补上「仍在确认」的日语文案，保持与现有结算页语气一致。",
        result: "已加上：「確認中です。しばらくお待ちください。」并同步至 ja-JP.json。",
        error: "", state: "completed", readOnly: false, workspace: "worktree", scope: ["locales/ja-JP.json"],
        waiting: null, attempt: 1, questions: [], createdAt: now - 12 * min, updatedAt: now - 9 * min, endedAt: now - 9 * min,
        project: "storefront", parentTitle: "结账时重试失败的付款 · 多 Agent 协同", parentAgent: "claude"
      },
      {
        id: "call-demo-3", parentId, conversationId: "conv-child-ag", ref: "ui-spinner",
        agent: "antigravity", profileName: "Antigravity · UI 架构", model: "gemini-4-neon", effort: "high",
        instruction: "订单页在确认扣款时能否放一个小的加载动画并防重复点击？",
        result: "", error: "", state: "awaiting", readOnly: false, workspace: "shared", scope: ["src/checkout/"],
        waiting: { kind: "question" }, attempt: 1,
        questions: [{
          id: "q-demo-1", text: "确认扣款按钮在超过 5 秒未返回时，是保持加载态还是允许用户查看订单状态？",
          options: ["允许查看订单状态（推荐）", "保持加载态直至超时"], askedAt: now - 2 * min, attempt: 1, answer: null, answeredAt: null, open: true
        }],
        createdAt: now - 7 * min, updatedAt: now - 1 * min, endedAt: null,
        project: "storefront", parentTitle: "结账时重试失败的付款 · 多 Agent 协同", parentAgent: "claude"
      },
      {
        id: "call-demo-4", parentId, conversationId: "conv-child-claude", ref: "test-sandbox",
        agent: "claude", profileName: "Claude · 测试验证专员", model: "claude-opus-5.5", effort: "high",
        instruction: "在支付沙箱重跑 checkout 回归测试与并发幂等用例。",
        result: "", error: "", state: "running", readOnly: false, workspace: "worktree", scope: ["test/checkout/"],
        waiting: null, attempt: 1, questions: [], createdAt: now - 7 * min, updatedAt: now - 15000, endedAt: null,
        project: "storefront", parentTitle: "结账时重试失败的付款 · 多 Agent 协同", parentAgent: "claude"
      },
      {
        id: "call-demo-5", parentId, conversationId: "conv-child-kimi", ref: "audit-log",
        agent: "kimi", profileName: "Kimi · 审计日志", model: "kimi-k2", effort: "medium",
        instruction: "补充支付重试埋点与幂等冲突告警字段。",
        result: "", error: "", state: "running", readOnly: false, workspace: "worktree", scope: ["src/telemetry/"],
        waiting: null, attempt: 1, questions: [], createdAt: now - 7 * min, updatedAt: now - 20000, endedAt: null,
        project: "storefront", parentTitle: "结账时重试失败的付款 · 多 Agent 协同", parentAgent: "claude"
      },
      {
        id: "call-demo-6", parentId, conversationId: "conv-child-opencode", ref: "perf-bench",
        agent: "opencode", profileName: "OpenCode · 压测", model: "gpt-5.3", effort: "medium",
        instruction: "对 /pay/retry 接口压测 200 QPS 并汇报 P99。",
        result: "", error: "", state: "running", readOnly: true, workspace: "shared", scope: null,
        waiting: null, attempt: 1, questions: [], createdAt: now - 7 * min, updatedAt: now - 12000, endedAt: null,
        project: "storefront", parentTitle: "结账时重试失败的付款 · 多 Agent 协同", parentAgent: "claude"
      }
    ],
    discussions: [{
      id: "disc-demo-1", title: "自我检测有什么问题，并进行修复", topic: "排查并发写入与备份恢复竞态",
      format: "roundtable", state: "done", round: 2, maxRounds: 2, chairId: "m-codex", project: "Antumi",
      createdAt: now - 22 * min, updatedAt: now - 18 * min,
      members: [
        { id: "m-codex", position: 0, conversationId: "c-d-1", agent: "codex", model: "gpt-6.3-astra", name: "Codex · gpt-6.3-astra", role: "主持" },
        { id: "m-ag", position: 1, conversationId: "c-d-2", agent: "antigravity", model: "gemini-4-neon", name: "Antigravity", role: "评审" }
      ],
      posts: [
        { id: "p-1", sequence: 1, round: 1, memberId: "m-codex", kind: "opening", state: "done", mentions: [], replyTo: null, verdict: null, text: "初步审查发现：暂存路径固定且卸载前未校验备份构建哈希。", error: "", createdAt: now - 22 * min, updatedAt: now - 21 * min },
        { id: "p-2", sequence: 2, round: 1, memberId: "m-ag", kind: "rebuttal", state: "done", mentions: ["m-codex"], replyTo: "p-1", verdict: "agree", text: "同意高危优先级，建议按任务 UUID 隔离暂存路径并加跨进程互斥锁。", error: "", createdAt: now - 20 * min, updatedAt: now - 19 * min }
      ]
    }],
    squadCalls: [], taskCalls: [], deliveries: [],
    messagesByConv: {
      [parentId]: [
        { sequence: 1, role: "user", agent: "claude", text: "银行卡付款第一次失败就被丢掉了，请加上重试，但绝不能扣两次款。", complete: true, createdAt: now - 15 * min },
        { sequence: 2, role: "assistant", agent: "claude", text: "重试已经加上，每个订单现在带一个幂等键，同时已并行委派审查、文案与测试。", complete: true, createdAt: now - 8 * min }
      ]
    }
  };
}

const demoUsageObj = buildDemoUsageSnapshot();
const demoCollabObj = buildDemoCollabSnapshot();
const demoCollabJson = safeScriptJson(demoCollabObj);
const demoOrbSummaryJson = safeScriptJson(summarizeOrbState(demoCollabObj, Date.now(), demoUsageObj));
const desktopOrbHtmlJson = safeScriptJson(desktopOrbHtml);

const html = `<!doctype html>
<html lang="zh-CN" data-theme="dark">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Antumi 插件模块 · 交互预览</title>
<style>
  :root{--bg:#101218;--panel:#181b23;--border:rgba(255,255,255,.1);--text:#eef2f7;--sub:#94a3b8;--item-hover:rgba(255,255,255,.06);--accent:#6366f1}
  html[data-theme="light"]{--bg:#f4f6fb;--panel:#ffffff;--border:rgba(15,23,42,.12);--text:#151923;--sub:#64748b;--item-hover:rgba(15,23,42,.05)}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;background:var(--bg);color:var(--text);font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:28px 20px;display:flex;flex-direction:column;align-items:center;gap:20px}
  .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center}
  .pill{border:1px solid var(--border);background:var(--panel);color:var(--text);padding:6px 12px;border-radius:8px;cursor:pointer;font:inherit}
  .pill.is-on{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 18%,var(--panel))}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:20px;width:min(960px,100%)}
  .card{background:var(--panel);border:1px solid var(--border);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:12px;box-shadow:0 16px 36px rgba(0,0,0,.18)}
  .card h2{margin:0;font-size:13.5px;display:flex;justify-content:space-between;align-items:center}
  .hint{font-size:11.5px;color:var(--sub);margin:0}
  .menu{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:6px}
  .model-route-models{display:flex;flex-direction:column;gap:8px}
  .chat-picker-scroll{display:flex;flex-direction:column;gap:3px}
  .menu-item{display:flex;align-items:center;justify-content:space-between;width:100%;border:none;background:transparent;color:var(--text);padding:7px 10px;border-radius:8px;cursor:pointer;font:inherit;text-align:left}
  .menu-item:hover{background:var(--item-hover)}
  .menu-item[aria-checked="true"]{background:color-mix(in srgb,var(--accent) 15%,transparent);font-weight:600}
  .model-route-settings{padding-top:6px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:8px}
  .chat-picker-heading{font-size:11.5px;color:var(--sub);padding:2px 6px}
  .toolbar-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border:1px solid var(--border);border-radius:10px;background:rgba(128,136,155,.06);font-size:12px}
  .chat-picker{display:inline-flex;align-items:center;gap:2px;min-width:0;max-width:220px;height:26px;padding:0 6px 0 10px;border:1px solid var(--border);border-radius:999px;background:var(--panel);color:var(--text);font:inherit;font-size:12px;cursor:pointer}
  .chat-picker-value{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .chat-picker svg{flex-shrink:0;width:13px;height:13px;opacity:.7;margin-left:2px}
  .tool-button{border:1px solid var(--border);background:var(--panel);color:var(--text);padding:4px 10px;border-radius:7px;cursor:pointer;font:inherit;font-size:11.5px}
  .tool-button[aria-pressed="true"]{border-color:#38bdf8;color:#38bdf8;background:rgba(56,189,248,.14)}
  .log{width:min(960px,100%);background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:10px 14px;font-family:ui-monospace,Consolas,monospace;font-size:12px;color:var(--sub)}
  .orb-preview-box{display:flex;align-items:center;gap:18px;flex-wrap:wrap}
  .orb-preview-frame{width:368px;height:480px;border:1px dashed var(--border);border-radius:18px;background:radial-gradient(circle at 20% 20%,rgba(56,189,248,.12),transparent 55%),rgba(0,0,0,.18);overflow:hidden}
  .orb-preview-mini{width:92px;height:92px;border:1px dashed var(--border);border-radius:18px;background:rgba(0,0,0,.18);display:flex;align-items:center;justify-content:center}
  .orb-preview-edge{width:76px;height:192px;border:1px dashed var(--border);border-radius:18px;background:rgba(0,0,0,.18);display:flex;align-items:center;justify-content:center}
  .demo-chat-view{display:flex;flex-direction:column;gap:10px}
  .demo-chat-list{display:flex;flex-direction:column;gap:10px}
  .demo-chat-msg{padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:rgba(128,136,155,.06);font-size:12.5px}
  .demo-chat-msg .chat-message-actions{display:flex;align-items:center;gap:4px;margin-top:6px}
  .demo-chat-msg .copy-button{display:inline-grid;place-items:center;width:22px;height:22px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--sub);cursor:pointer}
  .demo-chat-msg .copy-button:hover{color:var(--text);background:var(--item-hover)}
  .demo-chat-msg .copy-button svg{width:14px;height:14px}
  .demo-chat-view .chat-input-card{display:flex;align-items:center;gap:8px;min-height:48px}
  .demo-chat-view textarea{flex:1;min-width:0;border:1px solid var(--border);border-radius:8px;background:var(--panel);color:var(--text);font:inherit;font-size:13px;padding:8px}
</style>
</head>
<body>
  <div class="bar">
    <button class="pill is-on" id="themeBtn">切换主题：暗色</button>
    <button class="pill" id="hudToggleBtn">打开多 Agent 协同时间线</button>
    <button class="pill" id="qPopupDemoBtn">体验多题快捷选择</button>
    <button class="pill is-on" data-preset="codex">GPT-5.3 Astra (5档+持续+Fast · Codex)</button>
    <button class="pill" data-preset="claude">Claude Opus 4.6 (4档+Fast · Claude)</button>
    <button class="pill" data-preset="gemini">Gemini 2.5 Pro (4档 · Codex)</button>
    <button class="pill" data-preset="locked">单档锁定模型</button>
  </div>

  <div class="grid">
    <section class="card">
      <h2><span>1. 路由弹窗模拟（.model-route-settings）</span></h2>
      <p class="hint">右侧 ∞ 独立按钮切换持续模式，左上 ⚡ 按钮开启 Fast 模式粒子加速，右键打开设置。</p>
      <div class="menu model-route" role="menu">
        <div class="model-route-models">
          <div class="chat-picker-scroll" id="mockModelList"></div>
          <div class="model-route-settings" id="mockRouteSettings">
            <div class="model-route-setting" id="mockRouteSetting">
              <span id="mock-effort" class="model-route-setting-icon" aria-label="推理强度"></span>
              <div class="segmented" role="radiogroup" id="mockSegmented"></div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="card chat-options-bar">
      <h2><span>2. 工具栏独立推理弹窗（ChatPicker）</span></h2>
      <p class="hint">模拟拆分工具栏：与原生闪电速度按钮双向同步。</p>
      <div class="toolbar-row" id="mockToolbarRow">
        <div style="display:flex;align-items:center;gap:6px;min-width:0">
          <button type="button" class="chat-picker" data-kind="route-model" id="mockModelTrigger" aria-label="模型"><span class="chat-picker-value" id="mockModelTriggerValue">—</span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4.5 6.5 8 10l3.5-3.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          <button type="button" class="chat-picker" id="mockEffortTrigger" aria-label="推理强度：—"><span class="chat-picker-lead-icon"></span><span class="chat-picker-value" id="mockEffortTriggerValue">—</span></button>
        </div>
        <button type="button" class="tool-button chat-speed-toggle" id="mockSpeedToggle" aria-pressed="false" data-tooltip="Fast · 1.5 倍速度，用量更多">⚡ Fast</button>
      </div>
      <div class="menu" role="menu" aria-label="推理强度" id="mockStandaloneMenu">
        <div class="chat-picker-heading">推理强度</div>
      </div>
    </section>
  </div>

  <section class="card" style="width:min(960px,100%)">
    <h2><span>3. 桌面常驻悬浮球与控制面板预览（desktop-orb）</span></h2>
    <p class="hint">支持圆形悬浮球 / 简约边缘条双形态、自动磁吸贴边、悬停展开；在桌面即可直接回复子 Agent 提问、取消委派、查看配额并一键唤起 Antumi。</p>
    <div class="orb-preview-box">
      <div class="orb-preview-mini"><iframe id="orbMiniFrame" style="width:76px;height:76px;border:none;background:transparent"></iframe></div>
      <div class="orb-preview-edge"><iframe id="orbEdgeFrame" style="width:56px;height:176px;border:none;background:transparent"></iframe></div>
      <div class="orb-preview-frame"><iframe id="orbPanelFrame" style="width:368px;height:480px;border:none;background:transparent"></iframe></div>
    </div>
  </section>

  <section class="card" style="width:min(960px,100%)">
    <h2><span>4. 快捷选择与撤回</span></h2>
    <p class="hint">点击最新回答下的「快捷选择」，或先写一段草稿再提交，查看草稿保护效果。预览仅记录本地日志。</p>
    <div class="chat-view demo-chat-view" data-conversation-id="demo-choices" data-antumi-quick-undo-host="true">
      <div class="chat-list demo-chat-list">
        <div class="chat-assistant demo-chat-msg" data-message-id="m-old">
          <div>历史回答：已初始化配置文件（旧消息不会挂载撤回按钮）。</div>
          <div class="chat-message-actions">
            <button type="button" class="copy-button" title="复制"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5" y="5" width="8" height="8" rx="1.5"/><path d="M3 11V4a1 1 0 0 1 1-1h7"/></svg></button>
            <span class="hint">16:40</span>
          </div>
        </div>
        <div class="chat-assistant demo-chat-msg" data-message-id="m-latest">
          <div class="chat-markdown"><ol><li>先预览界面</li><li>先检查交互</li></ol><p>你想用哪一种？</p></div>
          <div class="chat-message-actions">
            <button type="button" class="copy-button" title="复制"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5" y="5" width="8" height="8" rx="1.5"/><path d="M3 11V4a1 1 0 0 1 1-1h7"/></svg></button>
            <span class="hint">刚刚</span>
          </div>
        </div>
      </div>
      <div class="chat-input-card">
        <textarea class="chat-input" rows="1" placeholder="可在这里输入草稿" aria-label="预览草稿"></textarea>
        <button class="chat-input-button pill" type="button">模拟发送</button>
      </div>
    </div>
  </section>

  <section class="card" style="width:min(960px,100%)">
    <h2><span>5. 思考链转译与润色（thinking-translate）</span></h2>
    <p class="hint">可在下方模拟「设置 → 会话」中切换关闭 / 机器翻译 / AI 翻译润色、双语对照、一键诊断、工具摘要与会话标题翻译，上方示例实时联动。</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px">
      <div class="demo-chat-msg">
        <div style="font-size:11.5px;color:var(--sub);margin-bottom:6px">思考过程块（.chat-reasoning）</div>
        <div class="chat-reasoning" data-reasoning-id="demo-thought-1">
          <button type="button" class="chat-fold-header pill" aria-expanded="true" id="demoThoughtToggle">已思考 4 秒</button>
          <div class="chat-reasoning-body" id="demoThoughtBody" style="margin-top:8px;padding-left:10px;border-left:2px solid var(--border)">
            <div class="chat-reasoning-text" style="font-size:12px;color:var(--sub);white-space:pre-wrap">First, inspect the local proxy configuration and verify whether the upstream endpoint supports SSE streaming.

Next, cache the translated reasoning paragraphs in SQLite so reopening the conversation stays instant without extra API calls.</div>
          </div>
        </div>
      </div>
      <div class="demo-chat-msg" style="display:flex;flex-direction:column;gap:8px">
        <div style="font-size:11.5px;color:var(--sub)">工具摘要与会话标题示例</div>
        <div class="chat-tool-line">
          <span class="chat-tool-description" title="Search thinking translation hooks in lib/runtime/main-loader.cjs">Search thinking translation hooks in lib/runtime/main-loader.cjs</span>
        </div>
        <div class="conversation-row" data-conversation-id="demo-conv-en" style="padding:6px 8px;border:1px solid var(--border);border-radius:8px">
          <span class="task-row-title">Refactor streaming translation bridge for Electron main process</span>
        </div>
      </div>
    </div>
    <div data-att-settings-host="true"></div>
  </section>

  <div class="log" id="logBox">事件日志：等待交互…（提示：点击右侧 ∞ 进入持续模式，点击左上 ⚡ 开启 Fast 粒子加速，右键滑条打开设置）</div>

  <script>
  const PRESETS = {
    codex: {
      model: "GPT-5.3 Astra",
      efforts: [
        { v: "low", l: "轻度" }, { v: "medium", l: "中" }, { v: "high", l: "高" },
        { v: "xhigh", l: "极高" }, { v: "max", l: "Max" },
        { v: "persistent", l: "持续", d: "持续工作，可能连续跑数小时，用量会很大" }
      ],
      cur: "max", supportsFast: true
    },
    claude: {
      model: "Claude Opus 4.6",
      efforts: [{ v: "low", l: "Low" }, { v: "medium", l: "Medium" }, { v: "high", l: "High" }, { v: "max", l: "Max" }],
      cur: "high", supportsFast: true
    },
    gemini: {
      model: "Gemini 2.5 Pro",
      efforts: [{ v: "low", l: "Low" }, { v: "medium", l: "Medium" }, { v: "high", l: "High" }, { v: "xhigh", l: "Extra" }],
      cur: "xhigh", supportsFast: false
    },
    locked: {
      model: "GPT-OSS 120B",
      efforts: [{ v: "default", l: "固定默认" }],
      cur: "default", supportsFast: false
    }
  };

  let state = { preset: "codex", effort: "max", fast: false };
  const logBox = document.getElementById("logBox");
  const log = (msg) => { logBox.textContent = "事件日志：" + new Date().toLocaleTimeString() + " · " + msg; };

  function renderMockDom() {
    const p = PRESETS[state.preset];
    const list = document.getElementById("mockModelList");
    list.innerHTML = "";
    for (const [k, item] of Object.entries(PRESETS)) {
      const b = document.createElement("button");
      b.type = "button"; b.role = "menuitemradio"; b.className = "menu-item chat-picker-item";
      b.setAttribute("aria-checked", String(k === state.preset));
      b.innerHTML = '<span class="chat-picker-item-label">' + item.model + '</span>';
      b.onclick = () => switchPreset(k);
      list.appendChild(b);
    }

    const seg = document.getElementById("mockSegmented");
    seg.innerHTML = "";
    for (const ef of p.efforts) {
      const b = document.createElement("button");
      b.type = "button"; b.role = "radio"; b.dataset.value = ef.v; b.textContent = ef.l;
      if (ef.d) b.title = ef.d;
      b.setAttribute("aria-checked", String(ef.v === state.effort));
      b.onclick = () => { state.effort = ef.v; log("路由弹窗切换 -> " + p.model + " [" + ef.l + "]"); renderMockDom(); };
      seg.appendChild(b);
    }

    const routeSettings = document.getElementById("mockRouteSettings");
    routeSettings.querySelectorAll('.model-route-setting[data-tone="fast"]').forEach((n) => n.remove());
    if (p.supportsFast) {
      const fastRow = document.createElement("div");
      fastRow.className = "model-route-setting";
      fastRow.setAttribute("data-tone", "fast");
      if (state.fast) fastRow.setAttribute("data-on", "true");
      fastRow.innerHTML = '<span class="model-route-setting-label">Fast</span><label class="switch" title="1.5 倍速度，用量更多"><input type="checkbox" role="switch" /></label>';
      const input = fastRow.querySelector("input");
      input.checked = state.fast;
      input.addEventListener("change", () => { state.fast = input.checked; log("Fast 模式 -> " + (state.fast ? "已开启" : "已关闭")); renderMockDom(); });
      routeSettings.appendChild(fastRow);
    }

    const curOpt = p.efforts.find((e) => e.v === state.effort) || p.efforts[0];
    document.getElementById("mockModelTriggerValue").textContent = p.model;
    const effortTrig = document.getElementById("mockEffortTrigger");
    effortTrig.setAttribute("aria-label", "推理强度：" + (curOpt?.l || "默认"));
    document.getElementById("mockEffortTriggerValue").textContent = curOpt?.l || "默认";
    const speedBtn = document.getElementById("mockSpeedToggle");
    speedBtn.style.display = p.supportsFast ? "" : "none";
    speedBtn.setAttribute("aria-pressed", String(p.supportsFast && state.fast));
    speedBtn.onclick = () => { if (!p.supportsFast) return; state.fast = !state.fast; log("工具栏 Fast 切换 -> " + (state.fast ? "已开启" : "已关闭")); renderMockDom(); };

    const sm = document.getElementById("mockStandaloneMenu");
    sm.querySelectorAll('button[role="menuitemradio"]').forEach((n) => n.remove());
    for (const ef of p.efforts) {
      const b = document.createElement("button");
      b.type = "button"; b.role = "menuitemradio"; b.className = "menu-item chat-picker-item";
      b.dataset.value = ef.v;
      if (ef.d) b.title = ef.d;
      b.setAttribute("aria-checked", String(ef.v === state.effort));
      b.innerHTML = '<span class="chat-picker-item-label">' + ef.l + '</span>';
      b.onclick = () => { state.effort = ef.v; log("独立推理弹窗切换 -> " + p.model + " [" + ef.l + "]"); renderMockDom(); };
      sm.appendChild(b);
    }
    if (typeof window.__antumiEffortSliderScan === "function") window.__antumiEffortSliderScan();
  }

  function switchPreset(key) {
    state.preset = key;
    state.effort = PRESETS[key].cur;
    if (!PRESETS[key].supportsFast) state.fast = false;
    document.querySelectorAll("[data-preset]").forEach((b) => b.classList.toggle("is-on", b.dataset.preset === key));
    log("切换模型 -> " + PRESETS[key].model);
    renderMockDom();
  }

  document.querySelectorAll("[data-preset]").forEach((b) => b.addEventListener("click", () => switchPreset(b.dataset.preset)));
  const themeBtn = document.getElementById("themeBtn");
  themeBtn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    themeBtn.textContent = "切换主题：" + (next === "dark" ? "暗色" : "亮色");
  });
  renderMockDom();
  </script>
  <script>
window.__antumiAgentHudInitialData = ${demoCollabJson};
window.__antumiAgentHudMockNavigate = function (target) { log("HUD 跳转目标 -> " + JSON.stringify(target)); };
window.__antumiAgentHudMockRpc = {
  on: function () { return function () {}; },
  call: async function (method, params) {
    log("HUD RPC 调用 -> " + method + " " + JSON.stringify(params));
    const snap = window.__antumiAgentHudInitialData;
    if (method === "agentCalls.reply" && snap) {
      const c = snap.agentCalls.find((x) => x.id === params.callId);
      if (c) {
        c.state = "completed"; c.waiting = null;
        c.questions = (c.questions || []).map((q) => ({ ...q, answer: params.answer, open: false, answeredAt: Date.now() }));
        c.result = "已收到你的回复：「" + params.answer + "」，已按此方案完成订单页加载动画与防抖。";
        c.endedAt = Date.now(); c.updatedAt = Date.now();
        window.__antumiAgentHudPush && window.__antumiAgentHudPush(snap);
      }
    } else if (/\\.cancel$/.test(method) && snap) {
      const c = snap.agentCalls.find((x) => x.id === params.callId);
      if (c) { c.state = "cancelled"; c.endedAt = Date.now(); c.updatedAt = Date.now(); window.__antumiAgentHudPush && window.__antumiAgentHudPush(snap); }
    }
    return { ok: true };
  }
};
window.__antumiQuickUndoMockSend = function (text) { log("快捷撤回已发送 -> " + text); };
window.__antumiThinkingTranslateMockBridge = (function () {
  const st = {
    settings: {
      mode: "machine",
      aiSource: "custom",
      trigger: "on-finish",
      layout: "bilingual",
      translateToolSummary: true,
      translateSessionTitle: true,
      style: "concise",
      hasCustomPrompt: false,
      customPromptMask: null,
      activeChannelId: "default",
      channels: [{ id: "default", name: "OpenAI 兼容主力渠道", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", hasKey: true, keyMask: "sk-••••Demo" }]
    },
    cacheCount: 2
  };
  const snap = () => JSON.parse(JSON.stringify(st));
  const DEMO_REASONING = "首先检查本地代理配置，确认上游接口是否支持 SSE 流式输出。\\n\\n接着将转译后的思考段落缓存到 SQLite，重新打开会话时可秒级展示，无需重复请求接口。";
  return {
    async request(method, pathname, body) {
      log("转译桥接 -> " + method + " " + pathname);
      if (pathname === "/api/state") return snap();
      if (pathname === "/api/settings") {
        Object.assign(st.settings, body || {});
        if (body && body.customPrompt !== undefined) {
          st.settings.hasCustomPrompt = Boolean(body.customPrompt);
          st.settings.customPromptMask = body.customPrompt ? "已保存预览提示词" : null;
        }
        return snap();
      }
      if (pathname === "/api/channel/save") {
        const ch = { id: body.id || ("ch-" + Date.now().toString(36)), name: body.name, baseUrl: body.baseUrl || "", model: body.model || "", hasKey: Boolean(body.apiKey || body.id), keyMask: body.apiKey ? "sk-••••New1" : "sk-••••Demo" };
        const idx = st.settings.channels.findIndex((c) => c.id === ch.id);
        if (idx >= 0) st.settings.channels[idx] = ch; else st.settings.channels.push(ch);
        st.settings.activeChannelId = ch.id;
        return snap();
      }
      if (pathname === "/api/channel/delete") {
        st.settings.channels = st.settings.channels.filter((c) => c.id !== body.id);
        st.settings.activeChannelId = st.settings.channels[0]?.id || null;
        return snap();
      }
      if (pathname === "/api/channel/clear-key") {
        const c = st.settings.channels.find((x) => x.id === body.id);
        if (c) { c.hasKey = false; c.keyMask = null; }
        return snap();
      }
      if (pathname === "/api/channel/models") return { ok: true, models: ["gpt-4o-mini", "deepseek-chat", "claude-haiku-4-5"], message: null };
      if (pathname === "/api/channel/test") return { ok: true, latencyMs: 142, reply: "连接检测通过。", message: null };
      if (pathname === "/api/cache/clear") { st.cacheCount = 0; return { cacheCount: 0, state: snap() }; }
      if (pathname === "/api/diagnose") return {
        conversationHasReasoning: "has-text",
        proxy: { effectiveProxy: "http://127.0.0.1:7890", source: "system", ok: true, message: "已跟随系统代理：http://127.0.0.1:7890" },
        engine: { mode: st.settings.mode, aiSource: st.settings.aiSource, label: st.settings.mode === "machine" ? "免费机器翻译" : "AI 润色预览", ok: true, latencyMs: 128, message: "连通正常（模拟预览环境）" }
      };
      if (pathname === "/api/translate") {
        st.cacheCount++;
        return { text: DEMO_REASONING, cached: false, engine: "machine", model: null, cacheCount: st.cacheCount };
      }
      if (pathname === "/api/translate-batch") {
        const results = {};
        for (const it of (body.items || [])) {
          results[it.key] = it.text.includes("main-loader.cjs")
            ? "在 lib/runtime/main-loader.cjs 中搜索思考转译钩子"
            : "重构 Electron 主进程的流式转译桥接";
        }
        st.cacheCount += Object.keys(results).length;
        return { results, cacheCount: st.cacheCount };
      }
      return snap();
    },
    async translateStream(_body, onChunk) {
      const parts = DEMO_REASONING.split(/(?<=。)/);
      let acc = "";
      for (const p of parts) {
        acc += p;
        onChunk && onChunk(p, acc);
        await new Promise((r) => setTimeout(r, 90));
      }
      st.cacheCount++;
      return { text: DEMO_REASONING, cached: false, engine: "custom", model: st.settings.channels[0]?.model || "gpt-4o-mini", cacheCount: st.cacheCount };
    },
    async translateSmallModel() {
      st.cacheCount++;
      return { text: DEMO_REASONING, cached: false, engine: "small-model", model: "antumi-small", cacheCount: st.cacheCount };
    }
  };
})();
${rendererBundleJs}
document.getElementById("demoThoughtToggle")?.addEventListener("click", (e) => {
  const body = document.getElementById("demoThoughtBody");
  const open = body.style.display !== "none";
  body.style.display = open ? "none" : "";
  e.currentTarget.setAttribute("aria-expanded", String(!open));
});
document.getElementById("hudToggleBtn")?.addEventListener("click", () => {
  window.__antumiAgentHudOpen && window.__antumiAgentHudOpen(true);
});
document.querySelector(".demo-chat-view .chat-input-button").addEventListener("click", () => {
  const field = document.querySelector(".demo-chat-view textarea");
  if (field.value) log("模拟发送 -> " + field.value);
  field.value = "";
});
document.getElementById("qPopupDemoBtn")?.addEventListener("click", () => {
  window.__antumiQuestionPopupShow && window.__antumiQuestionPopupShow({
    questions: [
      { question: "你希望优先验证哪一项？", options: ["推理滑条", "协同 HUD", "桌面悬浮球"] },
      { question: "用哪种主题预览？", options: ["浅色", "深色"] }
    ],
    onSend: (reply) => log("问题弹窗已发送 -> " + reply)
  });
});
(function mountOrbPreviews() {
  const orbHtml = ${desktopOrbHtmlJson};
  let curSummary = ${demoOrbSummaryJson};
  const frames = [
    { id: "orbMiniFrame", expanded: false, style: "orb", orient: "orb" },
    { id: "orbEdgeFrame", expanded: false, style: "edge", orient: "vertical" },
    { id: "orbPanelFrame", expanded: true, style: "orb", orient: "orb" }
  ];
  window.__orbPushAll = () => {
    const dark = document.documentElement.dataset.theme !== "light";
    for (const cfg of frames) {
      const f = document.getElementById(cfg.id);
      try { f?.contentWindow?.__orbData?.({ summary: curSummary, dark, expanded: cfg.expanded, style: cfg.style, orient: cfg.orient, hoverExpand: false }); } catch {}
    }
  };
  window.__orbPerform = async (payload) => {
    if (typeof window.__antumiAgentHudPerformAction !== "function") return { ok: false, error: "未就绪" };
    const res = await window.__antumiAgentHudPerformAction(payload);
    if (res && res.ok) {
      curSummary = {
        ...curSummary,
        items: curSummary.items.map((it) => {
          if (it.callId !== payload.callId) return it;
          if (payload.action === "reply") return { ...it, status: "done", hasQuestion: false, openQuestion: null, canCancel: false, summary: "已回复：「" + payload.answer + "」" };
          if (payload.action === "cancel") return { ...it, status: "cancelled", canCancel: false, summary: "任务已取消" };
          return it;
        })
      };
      curSummary.running = curSummary.items.filter((x) => x.status === "running").length;
      curSummary.awaiting = curSummary.items.filter((x) => x.status === "awaiting").length;
      curSummary.error = curSummary.items.filter((x) => x.status === "error").length;
      curSummary.tone = curSummary.error > 0 ? "error" : curSummary.awaiting > 0 ? "awaiting" : curSummary.running > 0 ? "running" : "idle";
      curSummary.badgeCount = curSummary.error || curSummary.awaiting || curSummary.running;
      window.__orbPushAll();
    }
    return res;
  };
  window.__orbLog = (m) => log("桌面悬浮球 -> " + m);
  for (const cfg of frames) {
    const f = document.getElementById(cfg.id);
    if (!f) continue;
    const bridge = "<script>window.orbApi={onData(cb){window.__orbData=cb;return()=>{}},onMode(cb){window.__orbMode=cb;return()=>{}},ready(){window.parent.__orbPushAll&&window.parent.__orbPushAll()},move(){},dragEnd(){},setExpanded(v){window.parent.__orbLog&&window.parent.__orbLog(v?'展开桌面悬浮球':'收起桌面悬浮球')},setStyle(s){window.parent.__orbLog&&window.parent.__orbLog('切换形态 -> '+s)},refresh(){window.parent.__orbLog&&window.parent.__orbLog('刷新桌面悬浮球')},focusMain(t){window.parent.__antumiAgentHudFocus&&window.parent.__antumiAgentHudFocus(t)},showMenu(){window.parent.__orbLog&&window.parent.__orbLog('打开桌面悬浮球右键菜单')},performAction(p){return window.parent.__orbPerform(p)}};<\\/script>";
    f.srcdoc = orbHtml.replace("</head>", bridge + "</head>");
  }
  themeBtn.addEventListener("click", () => setTimeout(() => window.__orbPushAll(), 20));
})();
  </script>
</body>
</html>
`;

fs.writeFileSync(outPath, html, "utf8");
console.log(`Generated preview: ${outPath} (${Buffer.byteLength(html)} bytes)`);
