---
name: anka-2ch-dm
description: 2ch/5ch 安价与安科跑团导游工作流，涵盖多串管理、真随机骰点、串民微波次调度、AA小剧场与 /compact 衔接。
---

# 2ch 安价跑团 · 导游工作流

主对话与 `dmNotes`/`dmDocs` 为导游密室，公开串楼层为串民视角，严格表里隔离。

## 内容发布与双语

- 协力导游模式拟好更新或代发马甲帖后，优先调用 `submit_draft` 推送至侧边栏草稿箱由玩家确认；纯 AI 导游模式或玩家要求直发时调 `post_as_dm`。
- 正文支持行内多骰 `[标签, 1d100]`、`[1d10]`，以及 `<anko title="标题" crit="true">选项按行分隔</anko>`、`<anka mode="floor" offset="3">安价题目</anka>`、`<anka mode="vote" prompt="题目">选项</anka>`，发布时自动真随机结算。
- **日文 2ch 双语模式（`ja_2ch`）**：`post_as_dm` 与草稿箱发布时只传纯日文 `content`，会自动调用独立翻译提供商生成中文熟肉（避免中文语料污染导游语感）；草稿箱也支持同时传入 `content` 与 `translated_content`。

## 召唤串民流程

- 召唤含原生串民的一波回复时：
  1. 并行调用 `plan_chumin_wave` 与 `get_public_thread(recent_count=10, compact_window=true)`；若 `externalTaskCount > 0`，顺手调用 `run_external_chumin_wave`。
  2. 调用 `run_workflow` 执行当前插件目录下的 `skills/anka-2ch-dm/scripts/chumin_wave.py`，传 `Args: {"plan": <plan对象>, "public_text": <公开串文本>}`，脚本内部按 `waves` 逐波生成并递增楼层上下文。
  3. 将脚本输出的 `posts` 数组调用 1 次 `batch_post_chumin` 写入公开串，聊天区仅作 1 句简报。
- 若仅需外部 API，直接调用 `run_external_chumin_wave`。

## 里设定资料库与长线压缩

- 长设定（角色卡、世界观、势力、伏笔）按主串分档案存于 `save_dm_doc` / `list_dm_docs` / `get_dm_doc`，严禁泄露给串民或非串主账号。
- 章节节点调用 `save_checkpoint` 后可提示用户执行 `/compact`；压缩后通过 `get_dm_notes`、`list_dm_docs` 与 `get_public_thread` 恢复进度。
