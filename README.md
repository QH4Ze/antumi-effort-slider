# Antumi Effort Slider

为 **Antumi 桌面端**打造的模块化全功能第三方增强套件，零第三方依赖（纯 Node.js 20+ 原生 API 与原生 JS/CSS/SVG）。

集成了 **推理等级物理滑条**、**多 Agent 协同 HUD 分支时间线**、**桌面常驻置顶悬浮球**、**原生提问增强与快捷选择**、**回答底部快捷撤回按钮** 与 **思考链转译与润色**。

[下载 v2.0.2 安装包](https://github.com/QH4Ze/antumi-effort-slider/releases/download/v2.0.2/antumi-effort-slider-v2.0.2.zip) · [更新日志](CHANGELOG.md) · [快速安装](#快速安装) · [模块说明](#核心功能) · [常见问题](#常见问题)

| Codex · 深色星尘轨道 | Claude · 浅色点阵轨道 |
| :---: | :---: |
| ![Codex 皮肤：Max 档，Fast 已开启，右侧为持续模式按钮](docs/screenshots/codex.png) | ![Claude 皮肤：High 档，点阵轨道和胶囊滑块](docs/screenshots/claude.png) |

> **想先免安装体验界面？** 克隆或解压后直接用浏览器打开 [preview/index.html](preview/index.html) 即可体验推理滑条、多 Agent 协同 HUD、问题选择弹窗与快捷撤回交互。

---

## 核心功能

### 1. 推理等级物理滑条（`lib/effort-slider/`）
- **物理阻尼切档**：点击轨道或拖拽滑块即时切换推理档位，带 1/3 格迟滞防抖与无过冲平滑吸附，拖动时不误关菜单。
- **双专属视觉皮肤**：自动识别模型切换 **Codex 星尘流光轨道** 与 **Claude Code 像素点阵波纹轨道**，支持右键滑条打开设置面板自定义皮肤、动效强度、刻度点与模型菜单底部挂载。
- **Fast 与持续模式整合**：自动收纳 Fast 加速（⚡）与持续模式（∞）快捷开关，并在模型按钮旁显示当前推理档位徽章。

<img src="docs/screenshots/settings.png" width="252" alt="推理滑条设置：皮肤风格、动画强度、轨道刻度、档位文字与模型菜单挂载">

### 2. 多 Agent 协同 HUD 与分支时间线（`lib/agent-hud/`）
- **常驻悬浮胶囊**：可拖拽停靠并自动吸附边缘，依据运行 / 等待回复 / 出错态呈现动态呼吸光晕与 Agent 简标计数，悬停速览最近协同消息。
- **SVG 多轨道分支时间线抽屉**：直读 `~/.antumi/antumi.db` 与 Antumi RPC 事件，实时绘制委派、圆桌讨论、团队与任务协作的分叉/汇回轨迹，支持耗时气泡、并行超过 3 轨 `+N` 折叠、作用域切换（当前会话 / 全局协同）及筛选（全部 / 互发 / 讨论 / 出错）。
- 点击 HUD 速览或时间线中的已结束消息即可标为已读并隐藏。已读记录保存在本机，不删除原会话。运行中和待回复任务仍然保留。
- 时间线和速览随内容自动伸缩，消息减少后收紧；空间不足时支持滚动，速览自动选择向上或向下展开。
- **查看、跳转与快捷控制**：展开完整委派指令与回复原文、一键跳转对应会话/讨论、内联回复等待中的子 Agent 提问及二次确认取消运行中任务。

### 3. 桌面常驻置顶悬浮球（`lib/desktop-orb/`）
- **跨窗口全局可见**：独立透明无边框 Electron 置顶窗口，Antumi 最小化或处于后台时仍悬浮于桌面最上层；主窗全部关闭或应用退出时自动销毁。
- **双折叠形态与自动磁吸**：支持圆形悬浮球与简约边缘条两种形态，拖拽至屏幕边缘自动磁吸，新提问或出错时触发光晕闪光提醒，内置配额进度微条。
- **桌面内联操作**：展开面板即可筛选协同动态、直接回复子 Agent 提问、取消委派任务或一键唤起 Antumi 主窗口并定位到时间线。

### 4. 原生提问增强与快捷选择（`lib/question-popup/`）
- **原生提问**：沿用 Antumi 的选项、快捷键和提交流程。多题卡片显示已答题数，点击「跳至未答」可定位遗漏的题目。「直接回复」有内容时按整组已答计算，「补充说明」不计入。等待提问或审批时不叠加插件弹窗。
- **普通回复**：最新回复结束后，若包含明确的选择邀请和相邻选项，才在回复末尾显示「快捷选择」。点击展开，再次点击或按 `Esc` 关闭；普通文本不会自动弹窗。文字识别仍可能漏掉非标准格式。
- **回答方式**：支持多组先列选项再提问。焦点在卡片内时，可用数字键选择、`Enter` 继续、`Esc` 关闭。双击也可继续，最后一次统一提交。
- **发送保护**：输入框有草稿、图片或引用时保留原内容，显示可复制的回答。发送按钮不可用时保留回答并提供重试；已点击但未确认提交时提示核对，不自动重发。

### 5. 回答底部快捷撤回按钮（`lib/quick-undo/`）
- 仅挂载在当前可见会话最新一条已完成（非流式）AI 回答底部的原生「复制」按钮右侧；会话生成中或出现新消息时自动清理旧按钮。
- 单击直接向当前会话发送撤回指令（默认：`请撤回你上一步的所有改动，恢复到修改前的状态。`，可通过 `localStorage` 自定义），带防连点冷却与勾选反馈。

### 6. 思考链转译与润色（`lib/thinking-translate/`）
- **三路引擎与流式润色**：支持「关闭 / 免费机器翻译（Google + MyMemory 回退）/ AI 翻译润色（复用 Antumi 小模型或自定义 OpenAI 兼容多渠道预设 + SSE 流式推送）」。
- **设置面板与安全存储**：自动挂载至「设置 → 会话」原生翻译行下方（若客户端已自带原生思考转译则自动避让），主进程独立本地 HTTP/SSE 桥接，密钥与自定义提示词以 `0600` 权限独立保存并脱敏展示，译文缓存独立存于插件 SQLite 库，不修改官方 `antumi.db`。
- **无损渲染与一键诊断**：支持完结预译 / 点开按需、沉浸纯译文 / 双语上下对照、文风预设与自定义提示词、「正在探索」工具摘要翻译、会话标题自动翻译与一键连通性诊断，关闭即无损还原原文。

---

## 目录结构

```text
├── lib/
│   ├── manifest.cjs          # 全模块部署与渲染器加载顺序统一清单
│   ├── shared/               # 公共基础层（路径、只读 SQLite、主题、Agent 元信息、25 个模型 SVG 图标、编辑器桥接）
│   ├── collectors/           # SQLite 只读采集层（usage-collector.cjs / collab-collector.cjs）
│   ├── effort-slider/        # 推理等级物理滑条
│   ├── agent-hud/            # 多 Agent 协同 HUD 胶囊与 SVG 分支时间线抽屉
│   ├── desktop-orb/          # Electron 桌面常驻置顶悬浮球
│   ├── question-popup/       # 原生提问增强与快捷选择
│   ├── quick-undo/           # 回答底部快捷撤回按钮
│   ├── thinking-translate/   # 思考链转译与润色（主进程本地桥接 + 缓存 + 渲染层设置与无损覆盖）
│   └── runtime/              # 主进程运行期脚本组装、数据轮询与统一注入
├── tools/
│   ├── asar-util.cjs         # 纯 Node 的 ASAR 解析、增量重建与 SHA-256 校验
│   ├── patch-asar.cjs        # 安装 / 卸载 / 状态检查 / 进程退出自动替换
│   └── inject-cdp.cjs        # 开发调试用 CDP 运行期热注入与卸载
├── scripts/
│   ├── install.ps1           # Windows PowerShell 一行在线安装脚本
│   └── install.sh            # macOS / Linux 一行在线安装脚本
├── preview/                  # 离线交互预览生成器与生成的 preview/index.html
├── test/                     # node:test 单元测试套件（67 项测试）
├── docs/                     # 设计文档（docs/specs/）与界面截图（docs/screenshots/）
├── install.cmd               # Windows 离线双击安装入口
├── uninstall.cmd             # Windows 离线双击还原入口
└── CHANGELOG.md              # 完整版本更新日志
```

---

## 快速安装

> 本项目为第三方增强插件，与 Antumi 官方无关。安装仅在 `app.asar` 主进程入口末尾追加轻量加载钩子（首次安装自动备份 `app.asar.bak`），并将插件模块部署到 `~/.antumi/effort-slider/`。运行环境需 **Node.js 20+**（完整运行 SQLite 采集与单测建议 **Node.js 22+**）。

### 方式一：Windows 离线包双击安装（推荐）
1. 完全退出 Antumi（包含系统托盘后台进程）。
2. 下载最新 [Release ZIP](https://github.com/QH4Ze/antumi-effort-slider/releases/latest) 并解压。
3. 双击 `install.cmd` 安装，重启 Antumi 生效；卸载时退出 Antumi 并双击 `uninstall.cmd` 无损还原。

### 方式二：GitHub 一行在线安装

```powershell
# Windows PowerShell（卸载请追加 -Uninstall）
$env:ANTUMI_SLIDER_REPO="QH4Ze/antumi-effort-slider"
irm "https://raw.githubusercontent.com/QH4Ze/antumi-effort-slider/main/scripts/install.ps1" | iex
```

```bash
# macOS / Linux（卸载请追加 -s -- --uninstall）
ANTUMI_SLIDER_REPO="QH4Ze/antumi-effort-slider" \
  curl -fsSL "https://raw.githubusercontent.com/QH4Ze/antumi-effort-slider/main/scripts/install.sh" | sh
```

### 方式三：命令行安装与调试

```bash
npm run dry-run          # 校验本机 Antumi app.asar 适配状态（不改动磁盘）
npm run install:patch    # 安装 / 升级插件模块
npm run status           # 查看补丁状态与外置模块路径
npm run uninstall:patch  # 还原 app.asar 并移除外置模块
```

若未自动检测到 Antumi 路径，可用 `--asar` 手动指定：

```powershell
npm run install:patch -- --asar "D:\Antumi\resources\app.asar"
```

### CDP 热注入调试（无需修改 `app.asar`）
以 `--remote-debugging-port=9222` 启动 Antumi 后执行：

```bash
npm run inject           # 热注入全部渲染层模块
npm run eject            # 卸载本次运行期注入
```

---

## 开发与验证

```bash
npm test                 # 运行全部 67 项单元测试
npm run preview          # 基于当前源码重新生成离线预览 preview/index.html
npm run dry-run          # 检查本机 app.asar 兼容性
```

## 常见问题

- **更新 Antumi 后插件消失？** 客户端升级会覆盖 `app.asar`，退出 Antumi 后重新运行安装脚本即可恢复。
- **安装时提示 `app.asar` 被占用？** Windows 下安装器会先更新外置模块并生成待替换文件，在后台等待 Antumi 完全退出后自动原子替换，再次启动即可生效。
- **如何关闭桌面悬浮球？** 可在应用内多 Agent 协同 HUD 胶囊上切换桌面悬浮球开关，或在卸载插件后自动清除。
- **从旧版 v1.x 升级需要手动删旧文件吗？** 不需要，v2.0.2 安装器会自动清理 `~/.antumi/effort-slider/` 下的旧版单文件残留并同步部署全部模块化文件。
