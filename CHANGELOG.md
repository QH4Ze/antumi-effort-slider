# 更新日志

本文件记录 **Antumi Effort Slider** 的全部重要版本变更。

## [v2.0.0] - 2026-12-23

### 架构重构
- **全面模块化拆分**：移除旧单文件入口（`lib/client.js`、`lib/token-board.js`、`lib/usage-collector.cjs`），重构为统一清单驱动的分层目录：
  - `lib/manifest.cjs`：全模块部署清单与渲染器特性顺序注册表。
  - `lib/shared/`：路径解析、SQLite 只读工具、明暗主题检测、Agent 元信息、25 个模型 SVG 图标、协同状态与编辑器发送桥接。
  - `lib/collectors/`：只读 SQLite 数据采集器（`usage-collector.cjs` 用量/配额采集、`collab-collector.cjs` 多 Agent 协同采集）。
  - `lib/runtime/`：渲染脚本组装器（`bundle-loader.cjs`）、HUD 桥接（`hud-bridge.cjs`）、统一轮询数据服务（`data-service.cjs`）与主进程加载器（`main-loader.cjs`）。
  - `lib/effort-slider/`：推理等级滑条核心引擎、样式、DOM/React Fiber 适配、Claude 像素点阵、右键设置面板与挂载入口独立分包。

### 新增功能
- **多 Agent 协同 HUD 与分支时间线（`lib/agent-hud/`）**
  - 常驻可拖拽悬浮状态胶囊，按运行/等待/出错状态呈现呼吸光晕与 Agent 简标计数，悬停速览近期动态。
  - 右侧 SVG 多轨道分支时间线抽屉，直观呈现委派调用、多 Agent 讨论与团队/任务协作的分叉与汇回，支持耗时胶囊、并行超过 3 轨 `+N` 折叠、作用域切换（当前会话 / 全局协同）与类型筛选（全部 / 互发 / 讨论 / 出错）。
  - 支持展开原文、一键定位跳转会话/讨论、内联回复等待中的子 Agent 提问（`agentCalls.reply`）及二次确认取消运行中任务。
- **桌面常驻置顶悬浮球（`lib/desktop-orb/`）**
  - 独立透明无边框 Electron 置顶窗口，Antumi 最小化或后台运行时持续悬浮，主窗关闭/退出时自动销毁。
  - 支持圆形悬浮球与边缘胶囊条双形态、自动磁吸贴边、状态闪光告警、配额摘要展示，以及展开面板内直接回复提问、取消任务与一键唤起主窗。
- **AI 问题快捷选择弹窗（`lib/question-popup/`）**
  - 自动识别 AI 回复结束后的编号/字母选项提问（自动跳过代码块防误触），在输入框上方弹出深色玻璃卡片。
  - 支持单击选中、双击直发、数字键 `1`–`9` 快捷选择、`Enter` 发送、`Esc` 关闭及自定义补充回复。
- **回答底部快捷撤回按钮（`lib/quick-undo/`）**
  - 仅在最新已完成（非流式）AI 回答底部、原生「复制」按钮旁挂载快捷撤回按钮，一键发送撤回指令（支持通过 `localStorage` 自定义指令文本），带防连点冷却与勾选反馈。

### 保留与增强
- **聊天指标（继承自 v1.3.0）**：在 `lib/effort-slider/` 中完整保留模型选择器右侧的输出速度（`tok/s`）与缓存命中率实时显示，并在卸载时自动清理定时器与节点。
- **部署与测试体系**：`scripts/install.ps1`、`scripts/install.sh`、`tools/patch-asar.cjs` 与 `tools/inject-cdp.cjs` 全面改为读取 `lib/manifest.cjs` 自动同步全部分包文件并清理旧版残留文件；单元测试扩充至 52 项全部通过，同步更新 `preview/index.html` 全功能离线预览页。

## [v1.3.0] - 2026-12-22

- 模型选择器右侧新增输出速度（`tok/s`）和缓存命中率实时显示，字体跟随聊天界面，缺失数据以 `—` 表示。
- 补充聊天指标文档与 v1.3.0 发行包。

## [v1.2.0] - 2026-12-22

- 推理滑条：改进键盘操作、模型切换与 Fast 开关同步，减少空闲时重复扫描。
- Token 看板：修复主题切换、项目筛选、模型用量归属与刷新状态，改善小窗口显示。
- 安装与卸载：增强 ASAR 补丁校验、备份对应检查与失败回滚能力。
- 补充 6 张 Edge 离线预览截图与详细 README 说明。

## [v1.1.0] - 2026-12-22

- 新增每日 Token 用量看板与本机 SQLite 只读采集器（`lib/token-board.js`、`lib/usage-collector.cjs`）。

## [v1.0.0] - 2026-12-22

- 首次发布 **Antumi Effort Slider**：Codex 星尘轨道与 Claude Code 像素点阵双皮肤物理推理等级滑条、右键偏好设置面板、纯 Node 零依赖 ASAR 补丁安装器、CDP 热注入脚本与离线交互预览页。
