# Antumi 多 Agent 协同 HUD 与分支时间线设计文档

## 1. 目标与背景
仿照 `jazzenchen/agent-hud-open` 的多 Agent 实时监控与时间线分支视图，在现有 `antumi-effort-slider` 插件中新增**多 Agent 协同 HUD（悬浮状态胶囊 + 右侧分支时间线抽屉）**，直接读取本机 `~/.antumi/antumi.db` 与 Antumi 渲染层 RPC，实时呈现委派、群聊讨论、团队协作与任务委派的全链路协同消息。

### 核心目标
- **一眼掌握全局协同状态**：常驻可拖拽 HUD 胶囊，带 Agent 状态呼吸光晕（绿/黄/红）、活跃/等待/出错计数，悬停速览最近协同消息。
- **仿 Agent HUD 彩色分支时间线**：主干串起主会话轮次与消息节点，委派/讨论/团队协同以 SVG 彩色曲线分支分叉并在回复时汇回；支持耗时气泡、状态徽章、重叠分支 `+N` 折叠与筛选（`全部 / 互发 / 讨论 / 出错`）。
- **查看 + 跳转 + 快捷操作**：
  - 展开查看完整委派指令、子 Agent 回复、讨论发言与错误详情；
  - 一键跳转到对应的 Antumi 会话、讨论或看板任务；
  - 支持通过 Antumi 原生 RPC 对等待回答的委派直接提交回复（`agentCalls.reply`）及取消运行中的委派/团队/任务（`agentCalls.cancel` / `squadCalls.cancel` / `taskCalls.cancel`）。
- **零外部依赖、可离线预览与可测试**：纯 Node 22 (`node:sqlite`) + 原生 JS/SVG/CSS，纳入 `npm run preview` 与 `npm test`。

### 非目标与反目标
- **非目标**：不新建独立系统级 Electron 窗口；不扫描 Claude/Codex 外部终端日志（聚焦读取 Antumi 自身多 Agent 协同数据）；不引入第三方 npm 包。
- **反目标**：不得阻塞 Antumi 主进程或高频率全表扫描；不得破坏现有滑条（`client.js`）与每日用量板（`token-board.js`）；不得在无权限/旧内核 RPC 缺失时报错白屏（必须平滑降级为只读展示）。

## 2. 架构方案对比与选型

| 方案 | 实现方式 | 取舍 |
|---|---|---|
| **方案 A（已选定）** | 主进程新增 `lib/collab-collector.cjs` 直读 `antumi.db` + 渲染层 `lib/agent-hud.js` 监听 Antumi RPC 事件即时触发刷新，呈现悬浮 HUD 胶囊 + 右侧分支时间线抽屉 | 历史完整、跨表拓扑一次聚合、实时无延迟、与现有 `token-board.js` 架构一致；需随加载器一并部署 |
| 方案 B | 纯渲染层通过 React Fiber 串行调用 RPC 拼接 | 不改加载器，但跨讨论/跨会话拉全量消息开销大、缺少统一离线快照 |
| 方案 C | 主进程创建系统级置顶无边框 `BrowserWindow` | 跨应用可见，但侵入窗口管理重、Windows 焦点/DPI 兼容风险高且难与当前会话联动 |

## 3. 数据模型与实时同步

### 3.1 `lib/collab-collector.cjs`（主进程只读采集）
只读打开 `~/.antumi/antumi.db`，沿用 `antumi.db` + `antumi.db-wal` 的 `size:mtime` 签名避免重复查询，输出统一快照 `CollabSnapshot`：
1. **委派调用（`agent_calls` + `conversations`）**：`id, parentId, conversationId, agent, profileName, model, effort, ref, instruction, state, result, error, readOnly, workspace, scope, waiting, questions, createdAt, updatedAt, endedAt`。
2. **多 Agent 讨论（`discussions` + `discussion_members` + `discussion_posts`）**：讨论元信息、成员列表（agent/name/model/role/conversationId）、按 `sequence` 排序的发言节点（`round, kind, memberId, mentions, replyTo, state, verdict, text, createdAt`）。
3. **团队与任务委派（`squads` + `squad_calls` + `squad_runs` + `tasks` + `task_calls` + `delegation_deliveries`）**：团队成员与运行态、任务状态与关联 `conversationId`、待投递委派状态。
4. **关联会话消息摘要（`conversations` + `conversation_messages` + `chat_turns`）**：仅提取参与多 Agent 协同的主/子会话近期轮次与关键消息（限制单快照体积，控制截断预览与按需展开正文），用于绘制主干时间线节点。

### 3.2 实时同步机制
- 主进程加载器（[patch-asar.cjs](file:///C:/Users/20185/Desktop/Antumi/tools/patch-asar.cjs)）在 `dom-ready` 时注入并推送 `window.__antumiAgentHudInitialData` / `window.__antumiAgentHudPush(data)`；保留低频兜底（10s 签名比对，无变化零查询）。
- 渲染层监听 Antumi `rpc.on(...)` 事件：`agentCalls.changed`、`discussions.changed`、`discussions.posts`、`squadCalls.changed`、`squads.runChanged`、`taskCalls.changed`、`tasks.changed`、`conversations.changed`，防抖 250ms 后发送 console 信号 `__ANTUMI_AGENT_HUD_REFRESH__` 让主进程立刻重采推送。
- CDP 调试脚本 [inject-cdp.cjs](file:///C:/Users/20185/Desktop/Antumi/tools/inject-cdp.cjs) 同步注入 `lib/agent-hud.js` 与初始快照。

## 4. UI 与交互设计（`lib/agent-hud.js`）

### 4.1 常驻悬浮 HUD 胶囊
- **位置与拖拽**：默认停靠右上角安全区（避开窗口控制按钮），支持拖拽移动并吸附边缘，位置持久化到 `localStorage`。
- **视觉语言（仿 Agent HUD）**：
  - 依据当前协同态动态呼吸光晕：存在 `failed/error` → 红色；存在 `awaiting`（等回复/等审批）→ 琥珀黄；存在 `running/starting/queued` → 翡翠绿流光；全空闲 → 静谧低饱和灰。
  - 展示近期活跃 Agent 色点/简标（`AG` / `CD` / `CL` / `DS` 等）+ 状态计数（如 `运行 2 · 等待 1`）。
- **悬停速览卡**：鼠标悬停 260ms 展示最近 4 条进行中/刚完成的协同动态，点击任意一条直接打开抽屉并定位到该节点。
- **右键/顶部开关**：支持快速折叠成极简圆点、重置位置、切换明暗跟随。

### 4.2 右侧分支时间线抽屉
- **头部控制**：
  - 作用域切换：`当前会话`（自动读取 DOM `.chat-view[data-conversation-id]` 或侧边栏当前讨论 `data-discussion-id`，仅显示当前上下文的协同分支；若当前会话无协同则平滑提示并一键切全局） / `全局协同`（按项目与时间倒序汇总所有协同事件）。
  - 筛选标签：`全部 N` / `互发 N` / `讨论 N` / `出错 N`，带刷新按钮与关闭按钮。
- **SVG 多轨道分支图（核心视图）**：
  - 左侧固定轨道区（主干 + 最多 3 条彩色并行泳道），按 Agent 家族分配专属色（Antigravity 蓝青、Codex 翠绿、Claude 暖橙、DeepSeek 靛紫、其他蓝灰）。
  - 主干串起主会话发言/委派起点与回复汇入点；分支以平滑三次贝塞尔曲线分叉、垂直延伸并在完成时汇回主干，线上显示耗时胶囊（如 `42s`、`2 分钟`）。
  - 同一时段超过 3 条并行分支时折叠为 `+N` 徽章，点击原地展开/收起。
  - 讨论（`discussions`）模式下以轮次为主干、成员发言/@提及（`mentions`/`replyTo`）形成交互分支连线。
- **节点卡片与交互**：
  - 头部：动作标题（如 `发给 Codex · 代码审查员`、`Codex 回复`、`圆桌 第2轮 · Antigravity`）+ 时间戳 + 状态徽章（`进行中` / `等待回复` / `已回复` / `已取消` / `出错`）。
  - 正文：2 行摘要，点击 `展开原文` 切换完整指令/回复/错误文本。
  - 操作栏：
    - `查看会话` / `查看讨论`：定位点击侧边栏 `[data-conversation-id]` / `[data-discussion-id]`，或定位父会话中的 `[data-call-id]` 卡片；
    - **快捷回复**（当 `agent_calls` 处于 `awaiting` 且含未答 `questions`）：内联渲染问题文本、预设选项按钮与输入框，提交调用 `rpc.call("agentCalls.reply", { id: parentId, callId, questionId, answer, by: "user" })`；
    - **快捷取消**（当 `agent_calls` / `squad_calls` / `task_calls` 处于 `queued | starting | running | awaiting`）：提供二次确认按钮调用对应 `*.cancel` RPC。

### 4.3 桌面常驻置顶悬浮球（`lib/desktop-orb.cjs` + `desktop-orb.html`）
- **独立透明无边框 Electron 置顶窗**：在主进程中创建并跟随 Antumi 生命周期（Antumi 最小化到托盘或后台时持续悬浮于桌面所有窗口上方；主窗口全部关闭或 `before-quit` 时自动销毁，绝不阻止应用退出）。
- **双折叠形态 + 自动磁吸贴边**：支持「圆形悬浮球（`76×76`）」与「仿 Agent HUD 简约边缘条（贴左右边竖排 `56×176` / 贴上下边横排 `176×56`）」；支持拖拽、距离边缘 32px 自动磁吸、悬停自动展开、新待回复/出错光晕闪光提醒与配额微条。
- **桌面直接控制**：展开 `368×480` 控制面板后可直接筛选协同消息、展开全文、**内联回答子 Agent 提问**、**二次确认取消委派/团队/任务**（经主进程 IPC 转发至主窗口 `window.__antumiAgentHudPerformAction` 执行 Antumi 原生 RPC 并即时回刷），或点击一键唤起 Antumi 主窗并定位至对应分支时间线。

## 5. 文件变更清单

| 文件 | 变更 |
|---|---|
| `lib/collab-collector.cjs` | **新增**：SQLite 多 Agent 协同数据只读采集器 + 签名检测 |
| `lib/agent-hud.js` | **新增**：纯逻辑 ViewModel/分支轨道算法（可 Node 单测）+ 悬浮 HUD 胶囊与右侧分支时间线抽屉 UI |
| `tools/patch-asar.cjs` | 更新外置部署与主进程加载器：追加 `agent-hud.js`、`collab-collector.cjs` 注入与 `__ANTUMI_AGENT_HUD_REFRESH__` 信号 |
| `tools/inject-cdp.cjs` | 同步支持热注入与卸载 `agent-hud.js` |
| `preview/make-preview.mjs` | 注入多 Agent 协同模拟快照（含进行中/等待提问/已完成/讨论/多并行分支 `+2` 折叠）并在 `preview/index.html` 可直接体验 |
| `test/agent-hud.test.mjs` | **新增**：覆盖 SQLite 采集、分支轨道分配/`+N` 折叠、筛选、时间/耗时格式化与降级容错的 `node:test` 单测 |

## 6. 验证计划
- `npm test`：全部原有测试 + 新增 `test/agent-hud.test.mjs` 100% 通过。
- `npm run preview`：生成 `preview/index.html` 验证 HUD 胶囊拖拽/悬停、右侧抽屉分支 SVG 渲染、`+N` 折叠、筛选与快捷回复交互。
- 本机实测 `lib/collab-collector.cjs` 直读当前 `~/.antumi/antumi.db`，确认真实委派与讨论数据正确解析且无报错。
- `npm run dry-run`：确认补丁脚本对本机 `app.asar` 兼容无回归。
