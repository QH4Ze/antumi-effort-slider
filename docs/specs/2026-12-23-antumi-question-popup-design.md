# Antumi 原生提问增强与快捷选择设计（`lib/question-popup/`）

## 目标与问题
- **目标**：在不干扰 Antumi 原生结构化提问的前提下，为多题原生卡片补充进度跳转，并为普通文本回复中的选择邀请提供低打扰的「快捷选择」入口。
- **解决的问题**：
  1. 原生多题 `.chat-ask` 卡片缺少已答汇总与一键跳至未答题入口（含切换至「补充说明」「直接回复」Tab 场景）。
  2. 未接入结构化提问工具的 Agent 在纯文本回复中给出选项时，自动弹窗容易误触发；改为在消息操作栏提供手动触发入口，避免打断正常阅读。

## 核心设计
1. **原生提问增强（`composer-bridge.js` / `popup-view.js`）**
   - 读取 `.chat-ask` 的 `.chat-ask-tab` 与 `.chat-ask-count`，在 `.chat-ask-head` 挂载 `已答 X/N · 跳至未答` 按钮，点击复用宿主 Tab 跳转，不接管提交逻辑。
   - 切到「补充说明」或「直接回复」Tab 且宿主隐藏 `.chat-ask-count` 时，按 `.chat-ask-tab-alt` 位置推导题目总数；「直接回复」存在勾选标记时按整组已答计算。
   - 等待原生提问或审批（`.chat-request[data-waiting]`）时自动隐藏插件入口与弹窗。
2. **纯文本解析与低打扰入口（`parser.js` / `index.js`）**
   - 仅当最新非流式 AI 回复含明确选择邀请与相邻选项组（2~8 项，支持前问、尾问、编号加粗题干、缩进续行与多题串联）时，在 `.chat-message-actions`（含回合外层 `.chat-turn-actions`）末尾挂载「快捷选择」按钮，绝不自动弹窗。
   - 过滤代码块、自问自答/客观设问、命令清单与非选择性步骤总结。
3. **安全发送与状态锁定（`composer-bridge.js` / `index.js` / `popup-view.js`）**
   - 提交前校验会话/消息未变化、无草稿（直读 CodeMirror `doc` 并兼容空 `contenteditable`）、无图片/引用附件、非交接态（`.chat-handoff-send`）。
   - 发送受阻时展示只读复制框；按钮暂不可用超时时保留输入并支持单次原内容重试；点击发送后未能确认接收（`unconfirmed`）时锁定按钮、回车与双击，防止重复提交。
4. **模块清单**
   - `lib/question-popup/parser.js`、`styles.js`、`composer-bridge.js`、`popup-view.js`、`index.js`
   - `test/question-popup.test.mjs`、`lib/shared/composer-bridge.js`
