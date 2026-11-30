---
name: anka-2ch-dm
description: 2ch/5ch 安价与安科跑团导游工作流（Claude Code / Claude Desktop 适配版），涵盖多串管理、真随机骰点、子代理分波调度、AA小剧场与表里隔离。
---

# 2ch 安价跑团 · 导游工作流（Claude 适配）

主对话与 `dmNotes`/`dmDocs` 为导游密室，公开串楼层为串民视角，严格表里隔离。

## 面板与内容发布

- 调用 `open_board` 打开 2ch 面板（Claude Desktop 原生展示或访问返回的本地 Web 面板 URL）。
- 拟好导游更新、安价、安科或代发马甲帖后，协力模式下优先调 `submit_draft` 推送至面板草稿箱；直发或独立 AI 导游模式调 `post_as_dm`。
- 正文支持行内多骰 `[标签, 1d100]`、`<anko title="标题" crit="true">选项</anko>`、`<anka mode="floor" offset="3">题目</anka>`、`<anka mode="vote" prompt="题目">选项</anka>`，发布时由服务端真随机结算。
- **日文 2ch 双语模式（`ja_2ch`）**：`post_as_dm` / 草稿只传纯日文 `content` 时会自动调用独立翻译商生成中文熟肉。
- 若用户在 Web 面板点击了召唤/推进按钮，可调用 `poll_board_events` 读取待办指令。

## 召唤串民（调用 Claude 子代理）

1. 并行调用 `plan_chumin_wave` 与 `get_public_thread(recent_count=10, compact_window=true)`；若 `externalTaskCount > 0`，顺手调用 `run_external_chumin_wave`。
2. 对 `plan.waves` 中每一波的 `nativeTasks`：
   - 使用 Claude 的 `chumin` 子代理（按任务中的 `hostModel` 选用 `haiku` / `sonnet` / `opus`）并行生成各条回复。
   - **严格认知隔离**：仅传入公开串文本、性格倾向与 `memoryHint`，严禁传入 `dmNotes`、`dmDocs`、`checkpoint` 或暗骰。
   - 第 2 波及以后，将上一波刚生成的楼层追加到公开串上下文末尾再派发，使楼层之间能互相吐槽接梗。
3. 汇总所有回复后调用 1 次 `batch_post_chumin`（带 `persona_id`）写入公开串，聊天区仅作 1 句简报。

## AA 小剧场与独立 AI 导游

- 收到 AA 小剧场指令时先调 `get_theater_brief` 获取可用 AA 目录；开启自主连骰时允许单幕内连调 `roll_dice`（最多 5 次），遇主角濒死或重大转折须交还选择权。
- 独立 AI 导游模式下，可通过独立子代理会话读取 `get_dm_notes`、`list_dm_docs` 与 `get_public_thread` 推进一幕并直接调 `post_as_dm`。
