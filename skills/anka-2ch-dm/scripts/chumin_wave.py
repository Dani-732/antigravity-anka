import html
import json
import re

raw_args = args if isinstance(args, dict) else {}
plan = raw_args.get("plan")
if isinstance(plan, str):
    plan = json.loads(plan)
if not isinstance(plan, dict):
    raise ValueError("缺少 plan 参数（请传入 plan_chumin_wave 返回的 JSON 对象）")

pub_text = str(raw_args.get("public_text") or "").strip()
if not pub_text:
    raise ValueError("缺少 public_text 参数（请传入 get_public_thread 返回的公开串文本）")

scene_hint = str(raw_args.get("scene_hint") or plan.get("sceneHint") or "").strip()
lang_mode = str(raw_args.get("language_mode") or plan.get("languageMode") or "zh_board").strip()
is_ja = lang_mode == "ja_2ch"

start_floor = raw_args.get("start_floor")
if start_floor is None:
    nums = [
        int(n)
        for n in re.findall(r"^(?:#)?(\d+)\s*(?:[：:]|\s)", pub_text, re.MULTILINE)
    ]
    next_floor = (max(nums) + 1) if nums else 1
else:
    next_floor = int(start_floor)

all_posts = []

for wave in plan.get("waves", []):
    native_members = [m for m in wave.get("members", []) if m.get("executor") == "native"]
    if not native_members:
        continue

    phase(f"Native Wave {wave.get('wave', 1)}")
    current_pub = pub_text

    def make_agent(m):
        model = m.get("nativeModel") or "flash_lite"
        handle = m.get("handle") or ("名無し" if is_ja else "匿名")
        if m.get("kind") == "crowd_batch":
            cnt = int(m.get("crowdCount") or 3)
            if is_ja:
                parts = [
                    f"2ch/5ch VIP・やる夫スレを見ている匿名住民（名無し）として、自然な日本語の短レスを {cnt} 件書け。各10〜60文字、>>レス番号 や 乙/更新乙/草/ワロタ/(´・ω・｀)/Σ(ﾟДﾟ) を文脈に応じて自然に混ぜる（無理に盛らない）。完了後 finish で文字列配列を返すこと。"
                ]
            else:
                parts = [
                    f"作为正在逛这个中文匿名版（A岛/X岛/贴吧）讨论串的匿名网友，写 {cnt} 条短评（每条 8~50 字，引用楼层直接写 >>楼层号；可按语境自然点缀「导游辛苦」「草」「太草了」「典」「乐」或 (;´Д`)/ﾟ∀。/(´・ω・｀) 等颜文字，不必每条硬凑），完成后调用 finish 以字符串数组返回。"
                ]
            if scene_hint:
                parts.append(scene_hint)
            parts.append(current_pub)
            return agent(
                "\n\n".join(parts),
                schema={"type": "array", "items": {"type": "string"}},
                role=handle,
                type_name="chumin",
                model=model,
            )

        if is_ja:
            parts = [f"あなたの性格・傾向：{m.get('archetype', '')}"]
            if m.get("memoryHint"):
                parts.append(f"記憶：\n{m['memoryHint']}")
            if scene_hint:
                parts.append(scene_hint)
            parts.append(current_pub)
            parts.append("2ch/5ch やる夫スレの普通の匿名住民として、自然な日本語の短いレス本文を1件だけ出力せよ（アンカーは >>レス番号）。完了後 finish で提出すること。")
        else:
            parts = [f"你的性格倾向：{m.get('archetype', '')}"]
            if m.get("memoryHint"):
                parts.append(f"记忆：\n{m['memoryHint']}")
            if scene_hint:
                parts.append(scene_hint)
            parts.append(current_pub)
            parts.append("作为正在看帖的匿名网友，用简体中文（A岛/X岛/贴吧安科跑团口吻）只输出 1 条简短回帖正文，引用楼层直接写 >>楼层号，完成后调用 finish 提交。")
        return agent(
            "\n\n".join(parts),
            schema={"type": "string"},
            role=handle,
            type_name="chumin",
            model=model,
        )

    replies = await parallel(native_members, make_agent)

    wave_lines = []
    default_anon = "名無し" if is_ja else "匿名"
    for m, rep in zip(native_members, replies):
        handle = m.get("handle") or default_anon
        if m.get("kind") == "crowd_batch" and isinstance(rep, list):
            for line in rep:
                txt = html.unescape(str(line or "")).strip()
                if len(txt) >= 2:
                    all_posts.append({"content": txt, "persona_id": None})
                    wave_lines.append(f"{next_floor} ：{default_anon}\n{txt}")
                    next_floor += 1
        else:
            txt = html.unescape(str(rep or "")).strip()
            if txt:
                all_posts.append({"content": txt, "persona_id": m.get("persona_id")})
                wave_lines.append(f"{next_floor} ：{handle}\n{txt}")
                next_floor += 1

    if wave_lines:
        pub_text = pub_text + "\n\n" + "\n\n".join(wave_lines)

log(f"原生串民生成完毕：共 {len(all_posts)} 条")
print(json.dumps({"posts": all_posts}, ensure_ascii=False))
