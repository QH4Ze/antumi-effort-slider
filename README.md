# Antumi Effort Slider

在 Antumi 桌面端拖动滑条切换推理强度，在模型选择器右侧查看输出速度和缓存命中率，在新建会话页查看每日 Token 用量、各模型占比和配额重置时间。

[下载 v1.3.0 安装包](https://github.com/QH4Ze/antumi-effort-slider/releases/download/v1.3.0/antumi-effort-slider-v1.3.0.zip) · [版本说明与校验文件](https://github.com/QH4Ze/antumi-effort-slider/releases/tag/v1.3.0) · [安装与卸载](#安装与卸载) · [常见问题](#常见问题)

| Codex · 深色星尘轨道 | Claude · 浅色点阵轨道 |
| :---: | :---: |
| ![Codex 皮肤：Max 档，Fast 已开启，右侧为持续模式按钮](docs/screenshots/codex.png) | ![Claude 皮肤：High 档，点阵轨道和胶囊滑块](docs/screenshots/claude.png) |

> 本页 6 张截图均来自 Microsoft Edge 实际运行的 v1.2.0 [离线预览](preview/index.html)，不是 Antumi 桌面端截图。看板使用演示数据，Claude 皮肤通过右键设置手动选择。

## 安装与卸载

这是第三方插件，与 Antumi 官方无关。安装会修改桌面端的 `app.asar`，并将插件脚本放到 `~/.antumi/effort-slider/`。

**想先体验界面？** 解压安装包，用浏览器打开 `preview/index.html` 即可，无需安装插件。

### Windows

1. 安装 [Node.js](https://nodejs.org/) 20 或更高版本，完全退出 Antumi，包括托盘里的后台进程。
2. 下载上方 ZIP，解压后双击 `install.cmd`。
3. 重新启动 Antumi，打开模型菜单查看推理滑条。新建会话时可在首页看到 Token 看板。

**卸载**：完全退出 Antumi，双击同一目录中的 `uninstall.cmd`，然后重新启动。

### 命令行安装

在解压目录或仓库根目录运行，适用于 Windows、macOS 和 Linux。

```sh
npm run dry-run          # 检查目标文件，不写入
npm run install:patch    # 安装
npm run status           # 查看补丁状态和加载日志
```

卸载命令：`npm run uninstall:patch`。如果没有自动找到 Antumi，可用 `--asar` 指定路径，例如：

```powershell
npm run dry-run -- --asar "D:\Antumi\resources\app.asar"
```

<details>
<summary>从 GitHub 在线安装（main 分支）</summary>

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

</details>

## 聊天指标

模型选择器右侧显示最近一轮的两项指标，示例：

**GPT-5.5 ▾　130.2 tok/s · 缓存 94.0%**

- **输出速度**：输出 Token 数除以整轮耗时，包含工具调用和等待时间，不是瞬时生成速度。
- **缓存命中率**：本轮各模型读取的缓存 Token 总数除以输入 Token 总数。输入量为零或缓存数据不完整时显示「—」。

指标栏沿用聊天界面的字体，不额外显示上下文占用。数据来自当前会话，约每秒刷新一次；未上报的指标显示「—」。离线预览仅展示滑条和看板，聊天指标需在 Antumi 桌面端查看。

## 推理滑条

| 操作 | 效果 |
| --- | --- |
| 单击轨道或拖动滑块 | 切换推理档位，拖动时保持菜单打开 |
| 滑条获得焦点后按方向键 | 逐档调整；按 `Home` / `End` 跳到首档或末档 |
| 点击左侧 ⚡ | 切换 Fast 加速 |
| 点击右侧 ∞ | 进入或退出持续模式 |
| 右键点击滑条 | 打开皮肤、动画和布局设置 |

可选档位、Fast 和持续模式取决于当前模型及 Antumi 提供的选项。切换皮肤只改变外观，不会切换模型。

<img src="docs/screenshots/settings.png" width="252" alt="推理滑条设置：皮肤风格、动画强度、轨道刻度、档位文字与模型菜单挂载">

默认按模型自动选择皮肤。想固定样式，可选 **Codex** 或 **Claude**；想减少动效，可将动画强度设为 **简洁**。偏好保存在本地。

## Token 看板

### 概览：最近用了多少？

选择项目和时间范围（全部、30 天或 7 天），查看会话数、消息数、Token 总量、活跃天数、缓存命中率和最常用模型。下方热力图展示每日用量分布。

![深色概览：全部项目近 30 天的六项指标和每日用量热力图](docs/screenshots/overview.png)

### 模型：哪一天、哪个模型用得最多？

折线表示每天的总量，柱子的不同颜色对应不同模型。将鼠标移到柱子上查看当天明细，在下方列表比较各模型的输入、输出、缓存命中率和用量占比。

![模型视图：每日堆叠柱状图、总量趋势线和各模型用量占比](docs/screenshots/models.png)

### 模型配额：还剩多少，何时重置？

每张卡片显示配额窗口、剩余百分比和重置倒计时。点击右上角的刷新按钮可重新获取数据。下图中的 Codex 在 7 天窗口内还剩 37%，距离重置约 3 天 23 小时。

![浅色配额视图：各模型的 5 小时或 7 天窗口、剩余比例和倒计时](docs/screenshots/quotas.png)

看板优先读取 Antumi 本机数据库中的记录，也可使用客户端提供的用量接口。本机统计不代表完整的云端账单。接口未提供足够明细时，无法区分的多个模型会合并显示为「其他模型」。

## 常见问题

**安装后没看到滑条？** 先确认当前模型支持推理档位，再执行 `npm run status`。检查 `asarPath` 是否指向正在使用的客户端，以及 `loaderStatus` 是否记录了加载错误。

| 状态 | 含义与处理 |
| --- | --- |
| `patched` / `unpatched` | 主程序中已检测到 / 未检测到加载器。检测到加载器不代表界面已挂载。 |
| `pending-install` / `pending-uninstall` | 有匹配的暂存任务。退出 Antumi 后复查；使用 `--no-wait` 时不会自动替换。 |
| `orphaned` | 任务记录与暂存文件不匹配。查看 `orphanedFiles`，不要把残留文件当作正在执行的任务。 |
| `failed` / `timeout` | 查看 `taskError`，排除文件占用或权限问题后重试。 |
| `missing` / `corrupted` | 找不到目标文件或完整性校验失败。核对路径，必要时先修复 Antumi。 |

**更新 Antumi 后插件消失？** 客户端升级可能覆盖 `app.asar`。退出客户端后重新执行安装，再启动检查。

**卸载会覆盖新版客户端吗？** 卸载仅在当前包与备份的 SHA-256 均匹配安装记录时恢复备份。无法确认对应关系时，只移除补丁代码；当前包已干净时不替换。

## 开发与验证

在源码仓库根目录运行。完整测试需要支持 `node:sqlite` 的 Node.js 版本，本次使用 Node.js 22.22.2。

```sh
npm test          # 滑条、看板、数据采集与 ASAR 安装恢复测试
npm run preview   # 根据当前源码重新生成 preview/index.html
```

如需临时调试，以 `--remote-debugging-port=9222` 启动 Antumi 后运行 `npm run inject`；运行 `npm run eject` 移除本次运行期注入。
