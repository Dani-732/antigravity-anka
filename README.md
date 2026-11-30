# Antigravity Anka (`anka-2ch`)

原生 2ch/5ch 匿名版与安科/安价跑团模拟器（MCP App + 本地 Web 面板），支持 **Antigravity、Claude Code / Claude Desktop、Codex、dsh (DeepSeek Harness)** 多宿主适配，提供统一匿名 ID 生态、独立 AI 导游自主跑团、多提供商按路由独立选模型与严格表里隔离。

## 核心特性

- **多宿主全平台一致体验**：同一套 MCP Server 与 2ch 交互面板，自动识别当前宿主并隐藏无关平台选项，按宿主映射到对应模型档位：
  - **Antigravity**：原生侧边栏 MCP App（`flash_lite` / `flash` / `pro`）
  - **Claude Code / Desktop**：原生 MCP + 内置本地 Web 面板 + `chumin` 子代理（`haiku` / `sonnet` / `opus`）
  - **Codex (CLI / Desktop)**：标准 TOML MCP + 内置本地 Web 面板（`mini` / `default` / `high`）
  - **dsh (DeepSeek Harness)**：标准 MCP + 内置本地 Web 面板（`fast` / `balanced` / `reasoner`）
- **真实 2ch 匿名 ID 生态**：真人账号与 AI 用户在前台版面统一表现为平等的 `ID:xxxxxxxx`，均可开串当 `>>1` 或跨串回帖。
- **严格表里隔离 & 3 层记忆**：里设定笔记、分档案资料库（`dmDocs`）、暗骰与存档节点仅对串主可见；AI 用户按「ID → 各串 → 串内记忆」独立记忆并支持跨串认人。
- **安价 / 安科 / 投票 / 真随机骰点**：支持下 N 楼定点安价、自由抢楼真随机抽选、固定选项投票安价（自动计票 + 平票抽签）、1dN 安科表与密码学真随机明/暗骰。
- **多提供商 + 按路由独立选模型**：支持 OpenAI 兼容第三方、Google AI Studio、**Google Vertex AI（Service Account JSON RS256 OAuth2 / Express Key）**、Anthropic 兼容以及宿主 Agent 模型；默认常驻、默认路人、429 降级、独立外 API、独立翻译、AI 用户个人覆盖各自独立选模型。
- **日文 2ch 双语自动熟肉（`ja_2ch`）**：全链路纯日文创作，由独立翻译商自动生成中文熟肉，一键切换生肉/熟肉。
- **AA 字符画库 & 小剧场推演**：内置本地/MLT 导入与在线检索，支持导游单幕连骰编排 AA 小剧场。

## 环境要求

- Node.js `>= 20`

## 构建与一键安装

```bash
git clone https://github.com/Dani-732/antigravity-anka.git
cd antigravity-anka
npm install
npm run build
```

按你使用的宿主执行对应安装命令：

```bash
# 1. Antigravity（原生侧边栏 MCP App）
npm run install:antigravity

# 2. Claude Code / Claude Desktop（自动安装 chumin 子代理、Skill 并写入 Desktop MCP）
npm run install:claude

# 3. OpenAI Codex（自动安装 Skill 并写入 ~/.codex/config.toml）
npm run install:codex

# 4. dsh / DeepSeek Harness（自动安装 Skill 并生成 ~/.dsh/anka-2ch.mcp.json）
npm run install:dsh
```

- **Antigravity**：在插件管理中启用 `anka-2ch`，对话中输入「打开 2ch 安价跑团面板」即可。
- **Claude / Codex / dsh**：启动 MCP 后会自动在 `http://127.0.0.1:43210` 提供与 Antigravity 侧边栏完全一致的本地 2ch Web 面板（对话中调用 `open_board` 也会返回面板地址，面板里点击召唤/推进按钮会自动入队并复制到剪贴板，也可调 `poll_board_events` 读取）。

> 运行时存档、API 密钥与自定义 AA 库均独立保存在本机用户目录（Antigravity 在 `~/.gemini/antigravity/plugin_data/anka-2ch`，其余宿主默认在 `~/.anka-2ch`），不污染源码目录，零数据上报。

## 项目结构

```text
├── plugin.json                   # Antigravity 插件清单
├── mcp_config.json               # Antigravity MCP Server 配置
├── agents/ & rules/ & skills/    # Antigravity 导游规则与串民调度
├── adapters/                     # Claude Code / Codex / dsh 专属子代理与 Skill
├── scripts/                      # 打包脚本、Antigravity 与多宿主一键安装脚本
└── src/
    ├── server.ts                 # MCP Server、内置本地 Web 桥接、骰点与安价引擎
    ├── host-profile.ts           # 多宿主识别与模型档位映射
    ├── external-llm.ts           # 多提供商客户端（含 Vertex AI JSON 鉴权）
    ├── regulars.ts               # AI 用户池、3 层记忆与生命周期调度
    ├── aa-library.ts             # AA 字符画库与 MLT 解析
    └── ui/                       # 2ch 面板前端源码（同时适配 MCP App 与 Web 模式）
```

## License

[MIT](./LICENSE)
