import crypto from 'node:crypto';
import type { RouteTarget } from './external-llm.js';

export interface PersonalityTemplate {
  id: string;
  name: string;
  archetype: string;
  archetypeJa: string;
  isCommonSense: boolean;
  defaultKeywords: string[];
  defaultCrossThreadChance: number;
}

export const PERSONALITY_TEMPLATES: PersonalityTemplate[] = [
  {
    id: 'tsukkomi',
    name: '常识吐槽',
    archetype: '常识人吐槽役，稳住讨论节奏、指出合理方向，吐槽离谱骰点和楼上发言。',
    archetypeJa: '常識人ツッコミ気質。議論を落ち着かせ、妥当な方向を示したり、ひどい出目や上のレスに的確にツッコむ。',
    isCommonSense: true,
    defaultKeywords: ['大失败', '草', '离谱', '安价', '怎么办', '选择', 'ファンブル', '安価'],
    defaultCrossThreadChance: 45,
  },
  {
    id: 'detective',
    name: '推理细节',
    archetype: '推理党与细节控，爱翻前楼找伏笔、分析动机与黑幕，偶尔过度解读。',
    archetypeJa: '考察・伏線回収好き。過去レスから伏線や黒幕の動機を深読みするのが好きで、たまに考えすぎる。',
    isCommonSense: false,
    defaultKeywords: ['伏笔', '线索', '奇怪', '秘密', '黑幕', '调查', '伏線', '黒幕'],
    defaultCrossThreadChance: 55,
  },
  {
    id: 'chaos',
    name: '乐子整活',
    archetype: '乐子人，遇安价爱塞离谱整活选项，爱看主角吃瘪和大失败，语气欢脱。',
    archetypeJa: '混沌・ネタ好き。安価で突拍子もない選択肢を入れたり、主人公のピンチやファンブルに大喜びする軽いノリ。',
    isCommonSense: false,
    defaultKeywords: ['安价', '抢楼', '宝箱', '大失败', '选项', '抽奖', '安価', 'カオス'],
    defaultCrossThreadChance: 65,
  },
  {
    id: 'hotdog',
    name: '热狗起哄',
    archetype: '情绪投入的安科热狗人，爱起哄大成功/大失败、磕CP和立Flag。',
    archetypeJa: 'ノリが良くて感情移入しやすいタイプ。クリティカル・ファンブルやヒロイン絡みの展開、死亡フラグにすぐ盛り上がる。',
    isCommonSense: false,
    defaultKeywords: ['大成功', '大失败', '好感', '少女', '心动', '1d10', '1d100', 'クリティカル'],
    defaultCrossThreadChance: 50,
  },
  {
    id: 'lore',
    name: '设定考据',
    archetype: '设定党与数值考据党，关注世界观逻辑、战力平衡与角色属性。',
    archetypeJa: '設定・数値考察派。世界観の整合性、戦力バランス、スキルやステータス構成に注目して語る。',
    isCommonSense: false,
    defaultKeywords: ['设定', '技能', '属性', '战力', '世界', '魔法', '规则', 'ステータス'],
    defaultCrossThreadChance: 40,
  },
  {
    id: 'chill',
    name: '围观随和',
    archetype: '心态松弛的围观党，爱顺嘴接梗、陪聊日常，偶尔给出意外稳妥的建议。',
    archetypeJa: 'まったりROM気味の穏やか派。日常回や雑談に気楽に反応し、たまに妙に的確なアドバイスを投げる。',
    isCommonSense: false,
    defaultKeywords: ['日常', '休息', '吃饭', '晚安', '更新', '催更', '乙', '日常回'],
    defaultCrossThreadChance: 50,
  },
];

export function getRegularArchetypeForLang(
  regular: RegularProfile,
  langMode: 'zh_board' | 'ja_2ch',
): string {
  if (langMode !== 'ja_2ch') return regular.archetype;
  const tpl = PERSONALITY_TEMPLATES.find((t) => t.id === regular.templateId);
  if (tpl && regular.archetype === tpl.archetype) {
    return tpl.archetypeJa;
  }
  // If custom archetype contains Chinese without Japanese kana, fall back to templateJa or neutral Japanese
  const hasCjk = /[\u4e00-\u9fff]/.test(regular.archetype);
  const hasKana = /[\u3040-\u30ff]/.test(regular.archetype);
  if (hasCjk && !hasKana) {
    return tpl ? tpl.archetypeJa : '普通の匿名スレ住民。ノリに合わせて自然にレスする。';
  }
  return regular.archetype;
}

export interface RegularMemory {
  threadId: string;
  threadTitle: string;
  summary: string;
  metIds?: string[];
  createdAt: string;
}

export interface ThreadMemoryEntry {
  summary: string;
  metIds?: string[];
  createdAt: string;
}

export interface ThreadMemoryBucket {
  threadId: string;
  threadTitle: string;
  summary: string;
  entries: ThreadMemoryEntry[];
  lastActiveAt: string;
}

export interface TriggerRule {
  baseWeight: number;
  triggerKeywords: string[];
  crossThreadChance: number;
  maxPostsPerRound: number;
}

export interface RegularProfile {
  id: string;
  publicId: string;            // 8-char 2ch ID shown publicly (e.g. "k9M2xP4a")
  templateId: string;          // template id or "custom"
  templateName: string;        // DM-only label for UI display
  displayName: string;
  trip?: string;
  archetype: string;
  isCommonSense: boolean;
  pinned: boolean;
  active: boolean;
  activityScore: number;
  originThreadTitle?: string;
  triggerRule: TriggerRule;
  /** 3-tier memory: ID -> Thread -> ThreadMemoryBucket (summary + recent entries) */
  threadMemories: Record<string, ThreadMemoryBucket>;
  /** Legacy fields kept empty/derived for backward compatibility */
  memorySummary: string;
  memories: RegularMemory[];
  seenThreadIds: string[];
  authoredThreadIds?: string[];
  routeOverride?: RouteTarget | null;
}

export const ACTIVE_REGULARS_SOFT_CAP = 8;
export const DEFAULT_MAX_REGULAR_POOL = 12;
export const MEMORY_COMPRESS_MIN_ITEMS = 6;
export const MEMORY_COMPRESS_MIN_CHARS = 240;

export function generatePublicId(seed?: string): string {
  const raw = seed || crypto.randomBytes(12).toString('hex');
  return crypto.createHash('sha256').update(raw).digest('base64url').replace(/[-_]/g, 'x').slice(0, 8);
}

export function createRegularFromTemplate(
  tpl: PersonalityTemplate,
  opts?: {
    publicId?: string;
    pinned?: boolean;
    originThreadTitle?: string;
    customArchetype?: string;
  },
): RegularProfile {
  const publicId = (opts?.publicId || generatePublicId()).slice(0, 12);
  const id = `reg_${publicId.toLowerCase()}`;
  return {
    id,
    publicId,
    templateId: opts?.customArchetype ? 'custom' : tpl.id,
    templateName: opts?.customArchetype ? '自定义' : tpl.name,
    displayName: '以下、名無しにかわりましてVIPがお送りします',
    archetype: opts?.customArchetype || tpl.archetype,
    isCommonSense: tpl.isCommonSense,
    pinned: Boolean(opts?.pinned),
    active: true,
    activityScore: 70,
    originThreadTitle: opts?.originThreadTitle,
    triggerRule: {
      baseWeight: tpl.isCommonSense ? 80 : 58,
      triggerKeywords: [...tpl.defaultKeywords],
      crossThreadChance: tpl.defaultCrossThreadChance,
      maxPostsPerRound: 1,
    },
    threadMemories: {},
    memorySummary: '',
    memories: [],
    seenThreadIds: [],
    authoredThreadIds: [],
    routeOverride: null,
  };
}

/**
 * Dynamic initial seed: 1 common-sense regular + 2 randomly templated regulars with random 2ch IDs.
 */
export function createSeedRegulars(): RegularProfile[] {
  const cs = PERSONALITY_TEMPLATES.find((t) => t.isCommonSense) || PERSONALITY_TEMPLATES[0];
  const others = PERSONALITY_TEMPLATES.filter((t) => !t.isCommonSense);
  const picks: PersonalityTemplate[] = [cs];
  for (let i = 0; i < 2; i++) {
    picks.push(others[crypto.randomInt(0, others.length)]);
  }
  return picks.map((tpl, idx) =>
    createRegularFromTemplate(tpl, {
      pinned: idx === 0,
    }),
  );
}

export function normalizeRegulars(raw: unknown): RegularProfile[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return createSeedRegulars();
  }
  return raw.map((item: Record<string, unknown>) => {
    const id = String(item.id || `reg_${crypto.randomBytes(3).toString('hex')}`);
    const tplMatch =
      PERSONALITY_TEMPLATES.find((t) => t.id === item.templateId) ||
      PERSONALITY_TEMPLATES.find((t) => t.id === id);
    const rule = (item.triggerRule as Partial<TriggerRule> | undefined) || {};
    const isCS =
      typeof item.isCommonSense === 'boolean'
        ? item.isCommonSense
        : Boolean(tplMatch?.isCommonSense);

    // Migrate legacy profiles without publicId into clean 8-char 2ch IDs
    const publicId =
      typeof item.publicId === 'string' && item.publicId.trim()
        ? item.publicId.trim().slice(0, 12)
        : generatePublicId(String(item.userIdSeed || id));

    const rawMems = Array.isArray(item.memories) ? (item.memories as Array<Record<string, unknown>>) : [];
    const legacyMemories: RegularMemory[] = rawMems.slice(-12).map((m) => ({
      threadId: String(m.threadId || ''),
      threadTitle: String(m.threadTitle || ''),
      summary: String(m.summary || ''),
      metIds: Array.isArray(m.metIds)
        ? m.metIds.map(String).filter((x) => /^[A-Za-z0-9_-]{4,16}$/.test(x))
        : [],
      createdAt: String(m.createdAt || ''),
    }));
    const legacySummary = typeof item.memorySummary === 'string' ? item.memorySummary.trim() : '';

    // Normalize or migrate into 3-tier threadMemories (ID -> Thread -> Entries)
    const threadMemories: Record<string, ThreadMemoryBucket> = {};
    if (item.threadMemories && typeof item.threadMemories === 'object' && !Array.isArray(item.threadMemories)) {
      for (const [tid, rawBucket] of Object.entries(item.threadMemories as Record<string, Record<string, unknown>>)) {
        if (!tid || !rawBucket || typeof rawBucket !== 'object') continue;
        const rawEntries = Array.isArray(rawBucket.entries)
          ? (rawBucket.entries as Array<Record<string, unknown>>)
          : [];
        threadMemories[tid] = {
          threadId: tid,
          threadTitle: String(rawBucket.threadTitle || ''),
          summary: String(rawBucket.summary || ''),
          entries: rawEntries.slice(-8).map((e) => ({
            summary: String(e.summary || ''),
            metIds: Array.isArray(e.metIds)
              ? e.metIds.map(String).filter((x) => /^[A-Za-z0-9_-]{4,16}$/.test(x))
              : [],
            createdAt: String(e.createdAt || ''),
          })),
          lastActiveAt: String(rawBucket.lastActiveAt || ''),
        };
      }
    } else {
      // Seamless migration from legacy flat memories[] + memorySummary
      for (const m of legacyMemories) {
        if (!m.threadId) continue;
        if (!threadMemories[m.threadId]) {
          threadMemories[m.threadId] = {
            threadId: m.threadId,
            threadTitle: m.threadTitle,
            summary: '',
            entries: [],
            lastActiveAt: m.createdAt,
          };
        }
        const bucket = threadMemories[m.threadId];
        if (m.threadTitle) bucket.threadTitle = m.threadTitle;
        bucket.entries.push({ summary: m.summary, metIds: m.metIds, createdAt: m.createdAt });
        if (bucket.entries.length > 8) bucket.entries = bucket.entries.slice(-8);
        if (m.createdAt) bucket.lastActiveAt = m.createdAt;
      }
      if (legacySummary) {
        const seen = Array.isArray(item.seenThreadIds) ? (item.seenThreadIds as string[]) : [];
        const targetTid =
          legacyMemories[legacyMemories.length - 1]?.threadId ||
          seen[seen.length - 1] ||
          'legacy_global';
        if (!threadMemories[targetTid]) {
          threadMemories[targetTid] = {
            threadId: targetTid,
            threadTitle: String(item.originThreadTitle || '过往跑团串'),
            summary: legacySummary,
            entries: [],
            lastActiveAt: '',
          };
        } else if (!threadMemories[targetTid].summary) {
          threadMemories[targetTid].summary = legacySummary;
        }
      }
    }

    return {
      id,
      publicId,
      templateId:
        typeof item.templateId === 'string' && item.templateId
          ? item.templateId
          : tplMatch?.id || 'custom',
      templateName:
        typeof item.templateName === 'string' && item.templateName
          ? item.templateName
          : tplMatch?.name || '自定义',
      displayName: String(item.displayName || '以下、名無しにかわりましてVIPがお送りします'),
      trip: item.trip ? String(item.trip) : undefined,
      archetype: String(item.archetype || tplMatch?.archetype || '随和的匿名网友'),
      isCommonSense: isCS,
      pinned: typeof item.pinned === 'boolean' ? item.pinned : isCS,
      active: typeof item.active === 'boolean' ? item.active : true,
      activityScore:
        typeof item.activityScore === 'number'
          ? Math.max(0, Math.min(100, item.activityScore))
          : 60,
      originThreadTitle: item.originThreadTitle ? String(item.originThreadTitle) : undefined,
      triggerRule: {
        baseWeight: typeof rule.baseWeight === 'number' ? rule.baseWeight : isCS ? 80 : 58,
        triggerKeywords: Array.isArray(rule.triggerKeywords)
          ? rule.triggerKeywords.map(String)
          : tplMatch?.defaultKeywords ?? [],
        crossThreadChance:
          typeof rule.crossThreadChance === 'number'
            ? rule.crossThreadChance
            : tplMatch?.defaultCrossThreadChance ?? 50,
        maxPostsPerRound: 1,
      },
      threadMemories,
      memorySummary: '',
      memories: [],
      seenThreadIds: Array.isArray(item.seenThreadIds)
        ? (item.seenThreadIds as string[]).slice(-20)
        : Object.keys(threadMemories).slice(-20),
      authoredThreadIds: Array.isArray(item.authoredThreadIds)
        ? (item.authoredThreadIds as string[]).slice(-20)
        : [],
      routeOverride:
        item.routeOverride && typeof item.routeOverride === 'object'
          ? (item.routeOverride as RouteTarget)
          : null,
    };
  });
}

export function evaluateThreadHeat(recentText: string, hasOpenAnka: boolean): 'low' | 'normal' | 'high' {
  if (hasOpenAnka) return 'high';
  const hotMarkers = [
    '大成功',
    '大失败',
    '安价开启',
    '安价结算',
    'CRITICAL',
    '！！',
    '黑幕',
    '神展开',
    'クリティカル',
    'ファンブル',
    '安価',
    '黒幕',
    '神展開',
    '！？',
  ];
  for (const m of hotMarkers) {
    if (recentText.includes(m)) return 'high';
  }
  if (recentText.length < 140) return 'low';
  return 'normal';
}

export function computeTriggerWeight(
  regular: RegularProfile,
  recentPublicText: string,
  threadId: string,
): { weight: number; matchedKeywords: string[]; isCrossThreadVisit: boolean } {
  let weight = Math.max(5, regular.triggerRule.baseWeight + Math.round((regular.activityScore - 50) * 0.3));
  const matchedKeywords: string[] = [];
  const lower = recentPublicText.toLowerCase();

  for (const kw of regular.triggerRule.triggerKeywords) {
    if (kw && lower.includes(kw.toLowerCase())) {
      matchedKeywords.push(kw);
      weight += 35;
    }
  }

  const visitedBefore = regular.seenThreadIds.includes(threadId);
  const visitedOtherThreads = regular.seenThreadIds.some((id) => id !== threadId);
  const isCrossThreadVisit = !visitedBefore && visitedOtherThreads;
  if (visitedBefore) weight += 15;

  return { weight, matchedKeywords, isCrossThreadVisit };
}

export function weightedPick<T>(items: Array<{ item: T; weight: number }>): T | null {
  const total = items.reduce((acc, x) => acc + Math.max(1, x.weight), 0);
  if (total <= 0 || items.length === 0) return null;
  let r = crypto.randomInt(0, total);
  for (const entry of items) {
    r -= Math.max(1, entry.weight);
    if (r < 0) return entry.item;
  }
  return items[items.length - 1].item;
}

export function buildRegularMemoryHint(
  regular: RegularProfile,
  currentThreadId: string,
  recentPublicIdsInThread: string[],
  langMode: 'zh_board' | 'ja_2ch' = 'zh_board',
): string {
  const isJa = langMode === 'ja_2ch';
  const hints: string[] = [];
  const buckets = regular.threadMemories || {};

  // 1. Current thread bucket (strictly isolated by threadId)
  const curBucket = buckets[currentThreadId];
  if (curBucket) {
    if (curBucket.summary.trim()) {
      hints.push(
        isJa
          ? `このスレでの記憶：${curBucket.summary.trim()}`
          : `本串记忆：${curBucket.summary.trim()}`,
      );
    }
    const recent = curBucket.entries.slice(-2);
    if (recent.length > 0) {
      hints.push(
        isJa
          ? `このスレでの直近レス：${recent.map((m) => m.summary).join('／')}`
          : `本串近期发言：${recent.map((m) => m.summary).join('；')}`,
      );
    }
  } else if (regular.originThreadTitle) {
    hints.push(
      isJa
        ? `以前「${regular.originThreadTitle.slice(0, 16)}」スレで活動していた。`
        : `曾在《${regular.originThreadTitle.slice(0, 16)}》中活跃过。`,
    );
  }

  // 2. Cross-thread cameo memory (only sampled by crossThreadChance from OTHER threads)
  const otherBuckets = Object.values(buckets)
    .filter((b) => b.threadId !== currentThreadId && (b.summary.trim() || b.entries.length > 0))
    .sort((a, b) => (b.lastActiveAt || '').localeCompare(a.lastActiveAt || ''));

  if (otherBuckets.length > 0) {
    const roll = crypto.randomInt(0, 100);
    // Find the first bucket that actually shares familiar IDs with the current thread
    let pick = otherBuckets[0];
    let pickSharedIds: string[] = [];
    for (const b of otherBuckets.slice(0, 3)) {
      const matched = new Set<string>();
      for (const e of b.entries) {
        for (const pid of e.metIds || []) {
          if (pid !== regular.publicId && recentPublicIdsInThread.includes(pid)) {
            matched.add(`ID:${pid}`);
          }
        }
      }
      if (matched.size > 0) {
        pick = b;
        pickSharedIds = [...matched];
        break;
      }
    }

    const pickText = pick.summary.trim() || pick.entries[pick.entries.length - 1]?.summary || '';
    const isMyAuthored = Boolean(regular.authoredThreadIds?.includes(pick.threadId));
    if (pickText) {
      const prefixZh = isMyAuthored ? `你自己开过的隔壁串《${pick.threadTitle.slice(0, 18)}》` : `隔壁串《${pick.threadTitle.slice(0, 18)}》`;
      const prefixJa = isMyAuthored ? `自分が立てた別スレ「${pick.threadTitle.slice(0, 18)}」` : `別スレ「${pick.threadTitle.slice(0, 18)}」`;
      if (pickSharedIds.length > 0 && roll < Math.max(60, regular.triggerRule.crossThreadChance)) {
        hints.push(
          isJa
            ? `${prefixJa}：${pickText}（このスレに顔見知りあり：${pickSharedIds.join('、')}）`
            : `${prefixZh}：${pickText}（本串有隔壁见过的熟人：${pickSharedIds.join('、')}）`,
        );
      } else if (roll < regular.triggerRule.crossThreadChance) {
        hints.push(isJa ? `${prefixJa}：${pickText}` : `${prefixZh}：${pickText}`);
      }
    }
  }

  return hints.join('\n');
}

export function recordRegularMemory(
  regular: RegularProfile,
  threadId: string,
  threadTitle: string,
  postContent: string,
  recentPublicIdsInThread: string[],
  timestamp: string,
): void {
  if (!regular.seenThreadIds.includes(threadId)) {
    regular.seenThreadIds.push(threadId);
    if (regular.seenThreadIds.length > 20) regular.seenThreadIds.shift();
  }
  const snippet = postContent.replace(/\s+/g, ' ').slice(0, 46);
  const metIds = [
    ...new Set(recentPublicIdsInThread.filter((pid) => pid && pid !== regular.publicId)),
  ].slice(-4);

  if (!regular.threadMemories) regular.threadMemories = {};
  if (!regular.threadMemories[threadId]) {
    regular.threadMemories[threadId] = {
      threadId,
      threadTitle,
      summary: '',
      entries: [],
      lastActiveAt: timestamp,
    };
  }
  const bucket = regular.threadMemories[threadId];
  bucket.threadTitle = threadTitle;
  bucket.lastActiveAt = timestamp;
  bucket.entries.push({
    summary: `「${snippet}」`,
    metIds,
    createdAt: timestamp,
  });
  if (bucket.entries.length > 10) {
    bucket.entries = bucket.entries.slice(-10);
  }
  regular.activityScore = Math.min(100, regular.activityScore + 14);
}

export interface ThreadBucketCompressionTask {
  regular: RegularProfile;
  bucket: ThreadMemoryBucket;
  key: string; // `${regular.publicId}::${bucket.threadId}`
}

export function getBucketsNeedingCompression(
  pool: RegularProfile[],
  forceNonEmpty = false,
): ThreadBucketCompressionTask[] {
  const tasks: ThreadBucketCompressionTask[] = [];
  for (const r of pool) {
    for (const bucket of Object.values(r.threadMemories || {})) {
      if (forceNonEmpty) {
        if (bucket.entries.length >= 2) {
          tasks.push({ regular: r, bucket, key: `${r.publicId}::${bucket.threadId}` });
        }
        continue;
      }
      const totalChars =
        bucket.summary.length + bucket.entries.reduce((acc, e) => acc + e.summary.length, 0);
      if (
        bucket.entries.length >= MEMORY_COMPRESS_MIN_ITEMS ||
        (bucket.entries.length >= 4 && totalChars >= MEMORY_COMPRESS_MIN_CHARS)
      ) {
        tasks.push({ regular: r, bucket, key: `${r.publicId}::${bucket.threadId}` });
      }
    }
  }
  return tasks;
}

export function purgeThreadMemoriesFromPool(pool: RegularProfile[], threadId: string): void {
  for (const r of pool) {
    if (r.threadMemories && r.threadMemories[threadId]) {
      delete r.threadMemories[threadId];
    }
    r.seenThreadIds = r.seenThreadIds.filter((id) => id !== threadId);
    if (r.authoredThreadIds) {
      r.authoredThreadIds = r.authoredThreadIds.filter((id) => id !== threadId);
    }
    r.memories = (r.memories || []).filter((m) => m.threadId !== threadId);
  }
}

export function isProtectedRegular(r: RegularProfile): boolean {
  return Boolean(
    r.pinned ||
      r.isCommonSense ||
      (r.authoredThreadIds && r.authoredThreadIds.length > 0),
  );
}

function retentionScore(r: RegularProfile): number {
  const threadCount = Object.keys(r.threadMemories || {}).length;
  return r.activityScore + threadCount * 10;
}

export function pruneRegularsToCap(
  pool: RegularProfile[],
  maxPoolSize = DEFAULT_MAX_REGULAR_POOL,
  exemptIds?: Set<string>,
): string[] {
  const cap = Math.max(4, Math.min(30, maxPoolSize || DEFAULT_MAX_REGULAR_POOL));
  const evicted: string[] = [];
  const isExempt = (r: RegularProfile) => Boolean(exemptIds?.has(r.id));
  while (pool.length > cap) {
    // Priority 1: inactive & unprotected, lowest retention score (activity + threads*10) first
    const inactiveCandidates = pool
      .filter((r) => !r.active && !isProtectedRegular(r) && !isExempt(r))
      .sort((a, b) => retentionScore(a) - retentionScore(b));
    let victim = inactiveCandidates[0];
    // Priority 2: active & unprotected, lowest retention score first
    if (!victim) {
      const activeCandidates = pool
        .filter((r) => r.active && !isProtectedRegular(r) && !isExempt(r))
        .sort((a, b) => retentionScore(a) - retentionScore(b));
      victim = activeCandidates[0];
    }
    if (!victim) break; // all remaining are protected (pinned / common-sense / active AI DM / exempt)
    const idx = pool.findIndex((r) => r.id === victim!.id);
    if (idx >= 0) {
      pool.splice(idx, 1);
      evicted.push(`ID:${victim.publicId}`);
    } else {
      break;
    }
  }
  return evicted;
}

export function runDynamicLifecycle(
  pool: RegularProfile[],
  appearedIds: Set<string>,
  opts?: { heat?: 'low' | 'normal' | 'high'; threadTitle?: string; maxPoolSize?: number },
): { retired: string[]; returned: string[]; joined: string[]; evicted: string[] } {
  const retired: string[] = [];
  const returned: string[] = [];
  const joined: string[] = [];
  const maxPool = Math.max(4, Math.min(30, opts?.maxPoolSize || DEFAULT_MAX_REGULAR_POOL));
  const activeSoftCap = Math.min(ACTIVE_REGULARS_SOFT_CAP, maxPool);

  for (const r of pool) {
    if (!r.active) {
      const activeCount = pool.filter((x) => x.active).length;
      if (activeCount < activeSoftCap && crypto.randomInt(0, 100) < 5) {
        r.active = true;
        r.activityScore = 52;
        returned.push(`ID:${r.publicId}`);
      }
      continue;
    }
    if (!appearedIds.has(r.id) && !isProtectedRegular(r)) {
      r.activityScore = Math.max(0, r.activityScore - 4);
    }
  }

  // Natural growth: when heat is high and pool is under caps, 15% chance a new AI user joins
  const activeNow = pool.filter((r) => r.active).length;
  if (
    opts?.heat === 'high' &&
    activeNow < activeSoftCap &&
    pool.length < maxPool &&
    crypto.randomInt(0, 100) < 15
  ) {
    const tpl = PERSONALITY_TEMPLATES[crypto.randomInt(0, PERSONALITY_TEMPLATES.length)];
    const newbie = createRegularFromTemplate(tpl, { originThreadTitle: opts.threadTitle });
    pool.push(newbie);
    joined.push(`ID:${newbie.publicId}`);
  }

  let activeDynamic = pool
    .filter((r) => r.active && !isProtectedRegular(r))
    .sort((a, b) => retentionScore(a) - retentionScore(b));

  while (pool.filter((r) => r.active).length > activeSoftCap && activeDynamic.length > 0) {
    const coldest = activeDynamic.shift()!;
    coldest.active = false;
    retired.push(`ID:${coldest.publicId}`);
  }

  for (const r of pool) {
    if (r.active && !isProtectedRegular(r) && r.activityScore <= 15) {
      r.active = false;
      retired.push(`ID:${r.publicId}`);
    }
  }

  const evicted = pruneRegularsToCap(pool, maxPool);
  return { retired, returned, joined, evicted };
}

export function adoptPasserbyAsRegular(
  pool: RegularProfile[],
  postContent: string,
  threadId: string,
  threadTitle: string,
  timestamp: string,
  existingUserId?: string,
  maxPoolSize = DEFAULT_MAX_REGULAR_POOL,
): RegularProfile {
  const clean = postContent.replace(/\s+/g, ' ').trim();
  const tpl = PERSONALITY_TEMPLATES[crypto.randomInt(0, PERSONALITY_TEMPLATES.length)];
  const newbie = createRegularFromTemplate(tpl, {
    publicId: existingUserId || generatePublicId(),
    originThreadTitle: threadTitle,
  });
  newbie.threadMemories[threadId] = {
    threadId,
    threadTitle,
    summary: '',
    entries: [
      {
        summary: `「${clean.slice(0, 46)}」`,
        metIds: [],
        createdAt: timestamp,
      },
    ],
    lastActiveAt: timestamp,
  };
  newbie.seenThreadIds = [threadId];
  pool.push(newbie);
  pruneRegularsToCap(pool, maxPoolSize, new Set([newbie.id]));
  return newbie;
}
