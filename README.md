# Antigravity Usage Dashboard (`usage-dashboard`)

一个面向 **Google Antigravity** 的本地用量统计插件（基于 **MCP App** 规范），在 **左侧边栏**（全屏视图）与 **右侧辅助面板** 提供可视化用量仪表盘。

## 功能特性

- **Token 消耗总览**：实时统计本机输入 Token、缓存读取 Token、输出 Token 与总消耗量
- **缓存命中率**：自动计算 Prompt Cache 命中比例（`cache_read / (input + cache_read)`）
- **多时间窗口趋势图**：支持切换 `近 5 小时`、`今日`、`近 7 天`、`近 30 天`、`全部`，自动按小时或按天聚合堆叠柱状图
- **按模型分布**：展示每个模型的调用次数、Token 拆解与占比
- **高频工具 Top 10**：统计调用次数最多的工具排行
- **近期活跃会话**：列出近期对话摘要、使用模型、轮次、工具调用数与 Token 消耗
- **原生主题自适应**：基于 `@modelcontextprotocol/ext-apps` 接入宿主 CSS 变量，自动跟随 Antigravity 明暗主题

## 安装方式

要求：**Node.js >= 18**。

### macOS / Linux

```bash
git clone https://github.com/LesMeilleurs/antigravity-usage-dashboard.git ~/.gemini/config/plugins/usage-dashboard
cd ~/.gemini/config/plugins/usage-dashboard
npm install
npm run build:ui
```

### Windows (PowerShell)

```powershell
git clone https://github.com/LesMeilleurs/antigravity-usage-dashboard.git "$env:USERPROFILE\.gemini\config\plugins\usage-dashboard"
cd "$env:USERPROFILE\.gemini\config\plugins\usage-dashboard"
npm install
npm run build:ui
```

安装完成后，刷新界面或重启 Antigravity，即可在：
- **左侧边栏**点击 **用量统计** 打开全屏仪表盘；
- **右侧辅助面板**的 `+` 菜单中打开 **用量统计** 标签页。

## 项目结构

```text
.
├── plugin.json               # Antigravity 插件清单
├── mcp_config.json           # 插件 MCP 服务端启动配置
├── package.json              # Node.js 依赖与脚本
├── assets/
│   └── logo.svg              # 插件图标
├── server/
│   ├── index.mjs             # MCP stdio 服务端（注册工具与 ui:// 资源）
│   └── scanner.mjs           # 本地 transcript.jsonl 日志扫描与聚合器
├── ui/
│   ├── src/main.js           # MCP App 前端仪表盘源码
│   └── build.mjs             # esbuild 单文件 HTML 打包脚本
├── dist/
│   └── app.html              # 构建产物（单文件 MCP App）
├── tests/
│   └── smoke.mjs             # 扫描器单测 + MCP 协议端到端冒烟测试
└── .github/workflows/ci.yml  # GitHub Actions 自动构建与测试
```

## 本地开发与测试

```bash
# 重新打包前端单文件 HTML
npm run build:ui

# 运行单元测试与 MCP stdio 冒烟测试
npm test
```

## 数据说明

- 本插件仅读取本机 `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl` 对话日志，所有数据均在本地聚合，不上传任何信息。
- 可通过环境变量 `ANTIGRAVITY_BRAIN_DIR` 自定义日志目录，或通过 `USAGE_DASHBOARD_HTML` 指定开发态 HTML 路径。
- 官方账号 5 小时 / 每周配额进度请前往 Antigravity 内置的 **Settings > Models & Usage** 查看。

## License

[MIT](./LICENSE)
