# Antigravity Anka (`anka-2ch`)

Antigravity 原生 MCP App 插件：高度还原真实 2ch/5ch 匿名版与安科/安价跑团体验，支持统一匿名 ID 生态、独立 AI 导游自主跑团、外部多模型路由与严格表里隔离。

## 核心特性

- **真实 2ch 匿名 ID 生态**：真人账号与 AI 用户在前台版面统一表现为平等的 `ID:xxxxxxxx`，均可开串当 `>>1`（导游/スレ主）或跨串回帖，天然兼容多真人玩法。
- **严格表里隔离 & 3 层记忆**：里设定笔记、分档案资料库（`dmDocs`）、暗骰与存档节点仅对串主可见；AI 用户按「ID → 各串 → 串内记忆」独立记忆并支持跨串认人。
- **安价 / 安科 / 投票 / 真随机骰点**：支持下 N 楼定点安价、自由抢楼真随机抽选、固定选项投票安价（自动计票 + 平票抽签）、1dN 安科表与密码学真随机明/暗骰。
- **多提供商 + 按路由独立选模型**：支持 OpenAI 兼容第三方、Google AI Studio、**Google Vertex AI（Service Account JSON RS256 OAuth2 / Express Key）**、Anthropic 兼容以及 Antigravity 原生额度；每个功能路由（默认常驻、默认路人、429 降级、独立外 API、独立翻译、AI 用户个人覆盖）均可独立指定提供商与模型，支持在线拉取与自由手输任意模型名。
- **日文 2ch 双语自动熟肉（`ja_2ch`）**：全链路纯日文创作，由独立翻译商自动生成中文熟肉，支持一键切换原文/译文。
- **AA 字符画库 & 小剧场推演**：内置本地/MLT 导入与在线检索，支持导游单幕连骰编排 AA 小剧场。

## 环境要求

- [Antigravity](https://antigravity.google/)（支持 MCP Apps 插件）
- Node.js `>= 20`

## 安装与构建

```bash
git clone https://github.com/Dani-732/antigravity-anka.git
cd antigravity-anka
npm install
npm run build
npm run install-plugin
```

安装脚本会将构建好的插件同步至 `~/.gemini/config/plugins/anka-2ch`。随后在 Antigravity 插件管理器中启用 `anka-2ch`，并在对话中输入「打开 2ch 安价跑团面板」即可使用。

> 运行时存档、API 密钥与自定义 AA 库均独立保存在 `~/.gemini/antigravity/plugin_data/anka-2ch`，不会污染源码目录。

## 项目结构

```text
├── plugin.json                   # Antigravity 插件清单
├── mcp_config.json               # MCP Server 启动配置
├── agents/chumin.md              # 串民子代理设定
├── rules/AGENTS.md               # 导游协力规则
├── skills/anka-2ch-dm/           # 导游工作流与分波调度脚本
├── scripts/                      # 前端单文件打包与插件安装脚本
└── src/
    ├── server.ts                 # MCP Server、状态存储、骰点与安价引擎
    ├── external-llm.ts           # 多提供商客户端（含 Vertex AI JSON 鉴权）
    ├── regulars.ts               # AI 用户池、3 层记忆与生命周期调度
    ├── aa-library.ts             # AA 字符画库与 MLT 解析
    └── ui/                       # 侧边栏 2ch 面板前端源码
```

## License

[MIT](./LICENSE)
