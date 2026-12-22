# Antumi Effort Slider

为 **Antumi 桌面端**提供 Codex 风格星尘物理滑条与 Claude Code 风格像素点阵胶囊滑条的第三方推理等级增强插件。

## 功能亮点
- **拖拽与键盘切档**：跨档位边界即触发切换，带 1/3 格迟滞防抖，拖拽过程不关闭菜单；滑条支持键盘 `←`/`→`/`↑`/`↓`/`Home`/`End` 切档，并内置 450ms 状态同步超时回扫。
- **双风格自动切换**：Claude 系列自动切换为凹槽胶囊 + 6×60 Canvas 像素点阵波纹；Gemini / Codex / GPT / DeepSeek 等自动采用发光圆纽 + 22 颗星尘轨道与高档星云流光；支持持续模式与 Fast 加速联动。
- **全场景接管与 Token 看板**：升级路由弹窗推理条、输入框独立推理弹窗、`ChatModelPicker` 底部与模型下拉菜单切换面板，并在新建会话首页集成每日 Token 用量与模型配额看板。
- **动态外置架构与安全校验**：仅向 `app.asar` 主进程末尾追加轻量加载器，将滑条与看板合并写入 `~/.antumi/effort-slider/client.js`（注入状态与异常记录在 `loader-status.json`）；安装/卸载内置 ASAR SHA-256 完整性校验、`.bak` 版本与新旧补丁标记校验，以及跨进程任务互斥记录（`.effort-slider-task.json`）。
- **右键偏好设置**：右键滑条随时切换皮肤（自动/Codex/Claude）、动画强度（完整/快速/简洁）、刻度点与模型菜单挂载，配置自动持久化。

## 快速安装

### 方式一：本地 / 离线包双击安装（Windows）
1. 下载或克隆本仓库；
2. 双击 `install.cmd`（或执行 `npm run install:patch`）；
3. 重启 Antumi 即可生效；如需还原原版，双击 `uninstall.cmd`（或 `npm run uninstall:patch`）。

### 方式二：GitHub 一行在线安装

```powershell
# Windows PowerShell
$env:ANTUMI_SLIDER_REPO="QH4Ze/antumi-effort-slider"
irm "https://raw.githubusercontent.com/QH4Ze/antumi-effort-slider/main/scripts/install.ps1" | iex
```

```bash
# macOS / Linux
ANTUMI_SLIDER_REPO="QH4Ze/antumi-effort-slider" \
  curl -fsSL "https://raw.githubusercontent.com/QH4Ze/antumi-effort-slider/main/scripts/install.sh" | sh
```

### 方式三：零落盘 CDP 热注入调试
用 `--remote-debugging-port=9222` 启动 Antumi 后运行：
```bash
npm run inject   # 热注入
npm run eject    # 卸载运行期注入
```

## 离线预览与测试
```bash
npm run preview  # 生成 preview/index.html，浏览器直接打开即可体验
npm test         # 运行核心算法、看板与 ASAR 补丁单元测试
npm run status   # 查看 app.asar 完整性、补丁状态、待替换/待还原包与注入日志
npm run dry-run  # 不改动磁盘，校验本机 Antumi app.asar 适配状态
```

自检状态：`pending-install` / `pending-uninstall` 表示任务与暂存包匹配（`--no-wait` 只暂存，不启动助手）；`orphaned` 表示任务或文件缺少匹配项；`failed` / `timeout` 的原因见 `taskError`。残留文件列在 `orphanedFiles`。

卸载只在当前包和备份的 SHA-256 均与安装记录匹配时恢复备份。旧安装缺少记录或构建已改变时，仅移除补丁标记块；当前包已干净时不替换。

## 说明与边界
- 本插件为第三方桌面增强补丁，与 Antumi 官方无关。
- 执行安装或卸载前建议先退出 Antumi，避免文件占用触发后台延迟替换或与旧进程冲突；若在运行期执行，新的任务号会自动使旧的后台替换进程失效，且卸载时仅在替换成功后才清理外置目录。
- Antumi 本体版本更新后会覆盖 `app.asar`，更新后重新运行一次 `install.cmd` 或安装命令即可恢复；`localStorage` 中的个人偏好不受影响。
