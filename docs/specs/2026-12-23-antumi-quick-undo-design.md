# Antumi 快捷撤回按钮设计（quick-undo）

## 目标与问题
- **目标**：在 Antumi 桌面端最新一条已完成的 AI 回答下方、原生“复制”按钮紧邻右侧，增加一个快捷“撤回上一步”小按钮。
- **解决的问题**：AI 回答并修改代码后，若改动有问题，免去手动输入撤回说明，一键通知当前上下文中的 AI 撤回上一步改动。

## 方案选择
- **已选方案：方案 A（快捷发送撤回指令）**
  - 放弃原生 `conversations.rewind`：要求必须编辑重发用户消息，且 Antigravity/Codex/Gemini/Cursor 等主流 Agent 无原生文件 checkpoint 回滚能力。
  - 放弃本地文件快照：本次需求只需轻量快捷通知 AI 撤回，全 Agent 通用且上下文一致。

## 核心设计
1. **显示策略**：仅挂载在当前可见会话最新一条已完成（非流式）AI 回答的 `.chat-message-actions` 中，紧跟 `button.copy-button` 右侧；新消息出现或会话忙碌时自动移除旧按钮。
2. **交互方式**：单击直接向当前会话输入框写入撤回指令并提交（默认：`请撤回你上一步的所有改动，恢复到修改前的状态。`，支持通过 `localStorage` 自定义），带发送勾选反馈与短冷却防连点。
3. **模块结构**：`lib/quick-undo/{core.js,styles.js,index.js}`，通过 `lib/manifest.cjs` 接入主进程渲染注入与 CDP 热注入。
