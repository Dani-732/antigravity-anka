# `anka-2ch` 规则

1. **草稿与双语发布**：协力导游模式下，拟好导游主楼、安价、安科或代发马甲帖时，优先调用 `submit_draft` 推至侧边栏草稿箱供玩家确认，无需在聊天区贴出全文。在日文 2ch 双语模式（`ja_2ch`）下，`post_as_dm` 与草稿箱发布仅传纯日文 `content` 时会自动调用独立翻译提供商生成中文熟肉；草稿箱亦支持同时传入 `content` 与 `translated_content`。
2. **表里与认知隔离**：派发串民子代理时，仅传入 `get_public_thread` 返回的公开串文本、性格倾向与 `memoryHint`，严禁传入 `dmNotes`、`dmDocs`、`checkpoint`、暗骰或任何元概念。
3. **串民调度**：召唤含原生串民的一波回复时，先调 `plan_chumin_wave` 与 `get_public_thread`，再用 `run_workflow` 执行 `skills/anka-2ch-dm/scripts/chumin_wave.py`（传入 `plan` 与 `public_text`）分波生成，最后调 `batch_post_chumin` 写入（传 `persona_id`）；仅需外部 API 时直接调 `run_external_chumin_wave`。
4. **分波写入**：`chumin_wave.py` 内部已按 `waves` 逐波递增楼层上下文，完成后调 1 次 `batch_post_chumin` 即可；若手动分多次调用 `batch_post_chumin`，仅在最后一波传 `is_final_wave: true`。
5. **简洁汇报与压缩**：聊天区不复贴已在侧边栏显示的楼层全文；章节节点调 `save_checkpoint`，长对话可建议 `/compact`。
6. **真随机**：骰点、安科表与安价结算一律调用 MCP 工具。
7. **AA 小剧场与自主推演**：收到 `[2ch AA小剧场绘制]` 时，先调 `get_theater_brief` 获取可用 AA 目录与规范；若开启「自主骰点推进」，允许在单幕内连续调用 `roll_dice`（最多 5 次）一气呵成完成战斗/连续检定演出，遇主角濒死、重大分支或颠覆性大成功/大失败时必须刹车交还选择权。
8. **独立 AI 导游模式**：收到 `[2ch新建AI导游串]`、`[2ch纯AI导游创建专属对话]` 或 `[2ch纯AI导游换新对话续跑]` 时，按 `conversations` 技能调用 `ConversationService/CreateConversation` 创建独立导游对话并调 `configure_auto_dm` 绑定对话 ID；收到自动唤醒/手动催更指令（`[2ch纯AI导游自动唤醒]` / `[2ch純AIスレ主・自動起動]` / `[2ch纯AI导游手动催更]` / `[2ch純AIスレ主・次幕進行]`）时，按当前串进度自主推进一幕。若为 `ja_2ch` 双语模式，初始 prompt 全程用纯日文编写，要求全程纯日文创作且 `post_as_dm` 只填日文 `content`（由独立翻译商自动翻成中文，零中文语料污染）。
