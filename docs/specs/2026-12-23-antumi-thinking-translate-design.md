# Antumi 思考链转译与润色插件设计（thinking-translate）

## 目标与问题
- **目标**：将 `antumi code` 中的「思考链转译与润色」完整集成到第三方增强插件 `antumi-effort-slider` 中，使官方原版 Antumi 桌面端无需改源码即可使用。
- **解决的问题**：官方原版 `core` 无 `thinkingTranslate.*` RPC，且渲染进程受 `contextIsolation` 与 CORS 限制无法安全请求外部翻译或存储密钥。

## 架构方案
- **已选方案：主进程本地 HTTP/SSE 桥接服务 + 渲染层模块化注入**
  - 放弃纯渲染层直连：会触发 Google Translate / OpenAI 兼容接口 CORS 拦截、API Key 明文落 `localStorage` 且无法复用代理诊断。
- **进程与存储边界**：
  1. 主进程 `lib/thinking-translate/server.cjs` 启动仅绑定 `127.0.0.1:0`、校验随机 Token 的纯 Node WebSocket (`ws://127.0.0.1:*`) + HTTP 桥接服务，随 `main-loader.cjs` 启停（渲染层默认走 `ws://127.0.0.1:*`，完全遵循 Antumi 生产 CSP `connect-src ws://127.0.0.1:* blob:`）。
  2. 配置存 `~/.antumi/effort-slider/thinking-translate.json`；密钥与自定义提示词独立存 `~/.antumi/effort-slider/thinking-translate-secrets.json`（`0600` 权限，仅主进程读写，前端只拿脱敏掩码）。
  3. 译文缓存独立存 `~/.antumi/effort-slider/thinking-translate-cache.db`（`node:sqlite`，上限 5000 条 LRU 淘汰，不写入官方 `antumi.db`）。
  4. 网络请求优先复用 Electron `net.fetch`（自动遵循系统代理）与纯 Node HTTP/HTTPS `CONNECT` 代理隧道（兼容环境变量及 `~/.antumi/agent-proxy.json`）。

## 渲染层与兼容策略
1. **自动避让原生实现**：检测到客户端 RPC 支持 `thinking-translate` 特性或页面已存在原生思考转译分组时自动休眠，不重复挂载。
2. **三路转译引擎**：
   - `machine`：Google Translate + MyMemory 自动回退（按段落分块保持结构）。
   - `ai` + `custom`：自定义多渠道 OpenAI 兼容预设、文风/自定义提示词、SSE 实时流式推送、拉取模型、测试连接。
   - `ai` + `small-model`：通过 React Fiber 复用官方 `conversations.translate` RPC 免填 Key，并读写主进程 SQLite 持久化缓存。
3. **无损 DOM 挂载**：绝不修改 React 管理的文本节点；通过隐藏原节点（`data-att-hidden="true"`）+ 插入插件兄弟节点（`data-att-own="true"`）呈现思考块译文/双语对照、工具摘要译文与会话标题译文，关闭或卸载即秒级无损还原。
4. **设置面板**：挂载于 Antumi「设置 → 会话」原生翻译行下方，复用 `localStorage['antumi.preferences'].translateTo` 目标语言。
