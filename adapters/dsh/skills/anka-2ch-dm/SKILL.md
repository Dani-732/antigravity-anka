---
name: anka-2ch-dm
description: 2ch/5ch 安价与安科跑团导游工作流（dsh / DeepSeek Harness 适配版），涵盖多串管理、真随机骰点、子代理分波调度、AA小剧场与表里隔离。
---

# 2ch 安价跑团 · 导游工作流（dsh 适配）

主对话与 `dmNotes`/`dmDocs` 为导游密室，公开串楼层为串民视角，严格表里隔离。

## 面板与内容发布

- 调用 `open_board` 获取并打开本地 2ch Web 面板地址（完整支持目录、草稿箱、AA 库、Vertex JSON 与多模型路由）。
- 协力导游模式下优先调 `submit_draft` 推至面板草稿箱；直发或纯 AI 导游模式调 `post_as_dm`。
- 正文支持 `[标签, 1d100]`、`<anko>`、`<anka>`（定点/自由/投票），发布时由服务端真随机结算。
- **日文 2ch 双语模式（`ja_2ch`）**：仅传纯日文 `content` 时会自动调独立翻译商生成中文熟肉。
- 可调用 `poll_board_events` 读取用户在 Web 面板点击触发的待办指令。

## 召唤串民（调用 dsh 子代理）

1. 调用 `plan_chumin_wave` 与 `get_public_thread(recent_count=10, compact_window=true)`；若 `externalTaskCount > 0`，调用 `run_external_chumin_wave`。
2. 对 `plan.waves` 中的 `nativeTasks`，按波次并行派发 dsh 子代理（按任务的 `hostModel` 对应 `fast` / `balanced` / `reasoner`）生成 1~3 句匿名回帖：
   - **严格认知隔离**：仅传入公开串文本、性格倾向与 `memoryHint`，严禁传入 `dmNotes`、`dmDocs`、`checkpoint` 或暗骰。
   - 后续波次将前一波回复追加到公开串末尾以实现跨楼吐槽接梗。
3. 汇总全部生成结果调用 `batch_post_chumin`（传 `persona_id`）写入公开串，聊天区仅作简报。
