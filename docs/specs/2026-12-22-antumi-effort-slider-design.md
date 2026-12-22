# Antumi 推理等级物理滑条插件设计文档

## 1. 目标与背景
参考 `LLYSH-HANNARI/antigravity-Codex-Claude-effort-slider`，为 **Antumi 桌面端**制作一款可公开分发的第三方推理等级滑条增强插件（`antumi-effort-slider`），将 Antumi 原生朴素的推理强度分段条 / 下拉选项升级为具备物理阻尼、拖拽即时切档、双风格视觉动效与右键偏好设置的交互滑条。

### 核心目标
- **无痛上手与公开分发**：支持他人通过一行命令（PowerShell / Shell）或离线包双击 `install.cmd` / `uninstall.cmd` 一键安装与无损还原。
- **即拖即切**：拖拽经过档位边界立即触发 Antumi 原生 `onChange`，带 1/3 格迟滞防抖，不误关菜单。
- **双风格专属皮肤**：
  - **Codex 风格**（Gemini / Codex / GPT / DeepSeek / 通用模型）：发光圆纽滑块 + 22 颗黄金分割星尘轨道 + High/Max 档星云流光渐变。
  - **Claude Code 风格**（Claude 系列模型）：中心凹槽胶囊滑块 + High/Max 档 6×60 Canvas 像素点阵波纹动画。
- **全场景覆盖**：适配 Antumi 任意档位数（2~5 档、中英文标签、明暗主题自动感知、单档或禁用态自动锁定）。
- **独立可预览与可测试**：提供零依赖离线交互预览页 `preview/index.html` 与 `node:test` 单元测试。

### 非目标与反目标
- **非目标**：不上架 Antumi 官方 `@antumi/plugin-sdk` 市场；不修改 Antumi 业务逻辑、配额统计或网络请求；第一版不内置 Rust GUI `.exe` 安装器（后续可按需追加）。
- **反目标**：不允许破坏原始 `app.asar` 且无法还原；不允许在无推理档位或禁用态误触发切换；不允许高 CPU 空转（离开高档或隐藏弹窗时必须暂停 `requestAnimationFrame`）。

## 2. 技术约束（实测确认）
- 本机 Antumi 桌面端为 Electron 应用（`%LOCALAPPDATA%\Programs\Antumi\resources\app.asar`，当前版本 `0.23.3`），`EnableEmbeddedAsarIntegrityValidation = 0`。
- 主进程入口 `out/main/index.js` 为 CommonJS 模块；渲染进程开启 `sandbox: true`、`contextIsolation: true` 及 `script-src 'self'`。
- Antumi 前端推理控件位于三处：
  1. 路由弹窗 `.model-route-settings` 内的 `.model-route-setting`（含 `[id$="-effort"]` + `.segmented[role="radiogroup"]`）。
  2. 输入框拆分工具栏的独立推理按钮（`ChatPicker`，含脑图标 + `aria-haspopup="menu"`）打开的选项菜单。
  3. 通用 `ChatModelPicker` 底部 `.chat-picker-efforts .chat-picker-chips`，以及拆分模型菜单 `[data-kind="route-model"]`（可选底部挂载）。

## 3. 架构方案对比与最终选型

| 方案 | 实现方式 | 取舍 |
|---|---|---|
| **路线 1（已选定）** | 主进程轻量动态加载器（向 `out/main/index.js` 追加 ~25 行钩子）+ 外置目录 `~/.antumi/effort-slider/client.js`，通过 `webContents.executeJavaScript()` 注入渲染器主世界；同时提供 CDP 热注入调试命令 | 绕过 CSP/沙箱；`app.asar` 仅需一次性轻改，后续升级插件只需覆盖外置 `client.js`；一键备份/卸载还原；客户端升级后重跑安装脚本即可恢复 |
| 路线 2 | 静态注入 `out/renderer/assets/` + 改 `index.html` | 每次更新代码都需重打包 44MB `app.asar`，迭代和热更新不便 |
| 路线 3 | 仅 CDP 运行期注入 | 无法通过桌面图标直接启动生效，不适合面向他人的日常分发 |

## 4. 模块与目录规划（工作区 `C:\Users\20185\Desktop\Antumi`）

```text
├── package.json              # 零运行时依赖，Node 22+ 原生测试与脚本入口
├── lib/
│   └── client.js             # 渲染器主世界注入脚本（纯 JS + 内联 CSS，无外部依赖）
├── tools/
│   ├── asar-util.cjs         # 纯 Node 的 ASAR 解析、增量重建与校验工具（零外部依赖）
│   ├── patch-asar.cjs        # 安装 / 卸载 / 状态检查 / 进程占用等待替换
│   └── inject-cdp.cjs        # 开发调试用 CDP 运行期热注入与卸载
├── scripts/
│   ├── install.ps1           # Windows 一行在线安装脚本（支持镜像前缀）
│   └── install.sh            # macOS / Linux 一行在线安装脚本
├── install.cmd               # Windows 离线包双击安装入口
├── uninstall.cmd             # Windows 离线包双击还原入口
├── preview/
│   ├── make-preview.mjs      # 生成独立离线演示页（模拟 Antumi 明暗主题与多模型弹窗）
│   └── index.html            # 浏览器可直接打开的完整交互预览页
├── test/
│   ├── slider-core.test.mjs  # 档位换算、1/3 迟滞棘轮、物理收敛、模型皮肤识别测试
│   └── asar-util.test.mjs    # ASAR 打包/解包/幂等打补丁/完整还原测试
└── README.md                 # 安装说明、分发指南与右键配置说明
```

## 5. 核心交互与实现细节

### 5.1 主进程外置加载器（注入 `out/main/index.js` 末尾）
- 使用起止标记 `/* __ANTUMI_EFFORT_SLIDER_START__ */` … `/* __ANTUMI_EFFORT_SLIDER_END__ */` 包裹，保证安装幂等、卸载精准无残留。
- 监听 `electron.app.on("web-contents-created", (_, wc) => ...)`，在 `wc.on("dom-ready", ...)` 中读取 `~/.antumi/effort-slider/client.js`（仅注入 `file://` 或 Antumi 主窗口页面，跳过外部网页/iframe 预览），捕获异常静默降级，不影响 Antumi 正常启动。

### 5.2 渲染器挂载与 React 桥接（`lib/client.js`）
1. **核心数学与物理引擎**：
   - `pctFromIndex(i, count)` / `indexFromPct(pct, count)` / `detentTargetIndex(pct, current, count)`：支持 2~N 档，跨档边界带 `1/3` 格迟滞棘轮。
   - 连续弹簧/临界阻尼步进 `motionStep`，无过冲平滑吸附。
2. **三类 Antumi 控件适配**：
   - **路由弹窗 `.model-route-settings`**：检测含 `[id$="-effort"]` 的 `.model-route-setting`，读取内部 `.segmented button[role="radio"]` 的档位列表、选中态和禁用态，隐藏原 `.segmented` 并挂载物理滑条；切换时调用对应按钮 React props `onClick`（或原生 `.click()`）实时同步。
   - **单按钮 `ChatModelPicker` `.chat-picker-efforts`**：同理接管 `.chat-picker-chips button.chat-picker-chip[role="menuitemradio"]`。
   - **拆分工具栏独立推理弹窗 & 模型弹窗底部**：通过 `MutationObserver` 监听 `ContextMenu` 弹出；
     - 若由工具栏推理按钮触发，通过 React Fiber 读取 `options`、`value`、`onChange`（回退为 DOM `menuitemradio` 读取），在弹窗内直接渲染物理滑条并阻止切档关闭弹窗（直接调用 `onChange(nextValue)` 而非触发 `close()`）。
     - 若由模型按钮 `[data-kind="route-model"]` 触发且设置项「模型菜单底部附带推理滑条」开启，通过相邻推理按钮的 Fiber 读取当前模型可用档位与 `onChange`，在菜单底部同步挂载滑条。
3. **皮肤与视觉特效**：
   - **模型识别**：读取弹窗或工具栏当前模型文本，匹配 `/claude|opus|sonnet|haiku/i` 切 Claude Code 风格，其余（Gemini / Codex / GPT / DeepSeek 等）走 Codex 风格；支持右键面板手动锁定。
   - **明暗主题同步**：实时采样 `document.documentElement` / `body` 背景亮度与 CSS 变量，自动适配 Antumi 所有浅色/深色配色方案。
   - **双皮肤特效**：Codex 轨道 22 颗黄金分割星尘 + 高档深紫星云渐变与微光扫掠；Claude 24×30 凹槽胶囊 + 高档 6×60 Canvas 像素点阵波纹；离开高档或滑条卸载立即取消 RAF。
4. **右键设置面板与配置持久化**：
   - 右键滑条区域弹出轻量面板：皮肤模式（自动/Codex/Claude）、动画速度（完整/快速/简洁）、刻度点开关、模型菜单底部挂载开关、恢复默认、复制诊断 JSON。
   - 持久化至 `localStorage["antumi.effortSlider.settings.v1"]`。

### 5.3 ASAR 安全修补与安装还原（`tools/asar-util.cjs` + `tools/patch-asar.cjs`）
- 纯 Node 实现 ASAR 读写（零第三方 `npm` 依赖，方便分发和审计）：完整保留 `unpacked` 文件标记、`executable` 权限位和分块 SHA-256 `integrity` 字段。
- 首次修补前自动将原版备份为 `app.asar.bak`（若已存在则绝不覆盖原版备份）。
- Windows 下若 Antumi 正在运行占用 `app.asar`，先写 `.effort-slider-staged`，并提示用户关闭 Antumi（或拉起静默守护等待进程退出后自动原子替换）。
- 卸载时优先由 `app.asar.bak` 还原；无备份时精准移除标记块重打包；可选保留用户 `localStorage` 偏好。

## 6. 本次由我拟定的默认项（请确认）
- **拆分模型菜单底部同步挂载滑条**：默认开启，可在右键设置面板中一键关闭。
- **零第三方依赖**：全部采用 Node 22 原生 API + 纯浏览器 JS/CSS，避免别人安装时还需要 `npm install`。
- **分发脚本覆盖**：提供 Windows（`install.cmd` / `uninstall.cmd` / `scripts/install.ps1`）与 macOS/Linux（`scripts/install.sh`），并在本机实测 Windows 安装与离线预览。

## 7. 验证标准
1. `npm test` 全部通过（滑条数学/迟滞/皮肤识别测试 + ASAR 解包/注入/幂等/还原测试）。
2. `npm run preview` 生成离线 `preview/index.html`，在浏览器中可完整交互体验明暗主题、Codex/Claude 双皮肤、拖拽切档、右键设置面板。
3. 本机试跑 `patch-asar.cjs --dry-run`（以及经你确认后实际安装到本机 Antumi 或还原验证），确保 `app.asar` 校验无损、卸载可完全恢复原样。
