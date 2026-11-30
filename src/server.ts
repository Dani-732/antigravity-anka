import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AaLibrary } from './aa-library.js';
import {
  HostKind,
  getHostProfile,
  mapModelForHost,
  normalizeHostKind,
} from './host-profile.js';
import {
  DEFAULT_MAX_REGULAR_POOL,
  PERSONALITY_TEMPLATES,
  RegularProfile,
  adoptPasserbyAsRegular,
  buildRegularMemoryHint,
  computeTriggerWeight,
  createRegularFromTemplate,
  createSeedRegulars,
  evaluateThreadHeat,
  generatePublicId,
  getBucketsNeedingCompression,
  getRegularArchetypeForLang,
  isProtectedRegular,
  normalizeRegulars,
  pruneRegularsToCap,
  purgeThreadMemoriesFromPool,
  recordRegularMemory,
  runDynamicLifecycle,
  weightedPick,
} from './regulars.js';
import {
  BoardLanguageMode,
  CHUMIN_BOARD_ETIQUETTE,
  ExternalLlmStore,
  JA_2CH_ETIQUETTE,
  LlmRegistryConfig,
  NativeModelName,
  RouteTarget,
  ZH_BOARD_ETIQUETTE,
  callBatchSummarizeMemories,
  callBatchTranslatePosts,
  callCrowdBatch,
  callEndpointWithRetry,
  callSummarizePublicRecap,
  callTranslateDmPost,
  decodeHtmlEntities,
  fetchProviderModels,
  formatRouteLabel,
  isProviderConfigured,
  normalizeRouteTarget,
  resolveExternalEndpoint,
  resolveFallbackEndpoint,
  resolveProviderModel,
} from './external-llm.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// CLI args & persistence paths
// ---------------------------------------------------------------------------
function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

const DATA_DIR =
  getArg('--data-dir') ||
  getArg('--data_dir') ||
  process.env.ANKA_2CH_DATA_DIR ||
  path.join(__dirname, '..', 'data');

const UI_HTML_PATH =
  getArg('--ui-html') ||
  process.env.ANKA_2CH_UI_HTML ||
  path.join(__dirname, 'board.html');

const HOST_KIND: HostKind = normalizeHostKind(
  getArg('--host') || process.env.ANKA_2CH_HOST || 'antigravity',
);

const REQUESTED_WEB_PORT_RAW =
  getArg('--web-port') ??
  process.env.ANKA_2CH_WEB_PORT ??
  (HOST_KIND === 'antigravity' ? '0' : '43210');
const REQUESTED_WEB_PORT = Math.max(0, parseInt(REQUESTED_WEB_PORT_RAW, 10) || 0);
let activeWebUrl: string | undefined;

interface HostDispatchEvent {
  id: string;
  text: string;
  createdAt: string;
}
const pendingHostEvents: HostDispatchEvent[] = [];

fs.mkdirSync(DATA_DIR, { recursive: true });
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const aaLib = new AaLibrary(DATA_DIR);
const llmStore = new ExternalLlmStore(DATA_DIR);

// ---------------------------------------------------------------------------
// Domain Types
// ---------------------------------------------------------------------------
interface DiceRollRecord {
  id: string;
  expr: string;
  rolls: number[];
  modifier: number;
  total: number;
  label?: string;
  secret: boolean;
  critical?: 'success' | 'failure' | null;
  createdAt: string;
}

interface Post {
  num: number;
  role: 'dm' | 'chumin' | 'system';
  name: string;
  trip?: string;
  userId: string;
  personaId?: string;
  personaTag?: string;
  executor?: 'native' | 'external_regular' | 'external_crowd' | 'user';
  timestamp: string;
  content: string;
  translatedContent?: string;
  diceRolls?: DiceRollRecord[];
  ankaWinner?: boolean;
}

interface ActiveAnka {
  id: string;
  prompt: string;
  mode: 'floor' | 'free_pick' | 'vote';
  options?: string[];
  targetFloors: number[];
  openedAtPost: number;
  status: 'open' | 'resolved';
  winnerFloor?: number;
  winnerOptionIndex?: number;
  voteCounts?: number[];
  resolvedNote?: string;
}

interface SessionCheckpoint {
  summary: string;
  openThreads: string;
  atPost: number;
  savedAt: string;
}

interface PublicRecap {
  text: string;
  coveredUpToFloor: number;
  updatedAt: string;
}

interface DmDoc {
  id: string;
  title: string;
  tags: string[];
  content: string;
  updatedAt: string;
}

interface AutoDmConfig {
  enabled: boolean;
  publishMode: 'direct' | 'draft';
  wakeAfterReplies: number;
  wakeOnAnkaHit: boolean;
  allowAutonomousTheater: boolean;
  maxConsecutiveTurns: number;
  turnsRun: number;
  boundConversationId?: string;
  boundConversationTitle?: string;
  model: 'flash_lite' | 'flash' | 'pro';
  lastWakeAtFloor?: number;
}

function defaultAutoDmConfig(): AutoDmConfig {
  return {
    enabled: false,
    publishMode: 'draft',
    wakeAfterReplies: 4,
    wakeOnAnkaHit: true,
    allowAutonomousTheater: true,
    maxConsecutiveTurns: 5,
    turnsRun: 0,
    model: 'pro',
  };
}

function ensureAutoDm(thread: Thread): AutoDmConfig {
  if (!thread.autoDm) thread.autoDm = defaultAutoDmConfig();
  return thread.autoDm;
}

interface Account {
  id: string;
  handle: string;
  tripSeed: string;
  publicId?: string;
  kind: 'human' | 'ai';
  createdAt: string;
}

const DEFAULT_HUMAN_ACCOUNT_ID = 'acc_local_1';
const DEFAULT_AI_ACCOUNT_ID = 'acc_ai_dm';

interface Thread {
  id: string;
  board: string;
  title: string;
  dmName: string;
  dmTrip: string;
  ownerAccountId?: string;
  ownerMode?: 'human_dm' | 'ai_dm';
  createdAt: string;
  updatedAt: string;
  posts: Post[];
  activeAnka: ActiveAnka | null;
  publicRecap?: PublicRecap | null;
  autoDm?: AutoDmConfig;
  // ---- SECRET DM-ONLY DATA (NEVER EXPOSED TO CHUMIN) ----
  dmNotes: string;
  dmDocs?: DmDoc[];
  secretRolls: DiceRollRecord[];
  checkpoint?: SessionCheckpoint | null;
}

function ensureDmDocs(thread: Thread): DmDoc[] {
  if (!Array.isArray(thread.dmDocs)) thread.dmDocs = [];
  return thread.dmDocs;
}

function normalizeDocTags(tags?: string[]): string[] {
  if (!Array.isArray(tags)) return [];
  return Array.from(
    new Set(
      tags
        .map((t) => String(t || '').trim().replace(/^【|】$/g, ''))
        .filter(Boolean)
        .slice(0, 10),
    ),
  );
}

interface PendingDraft {
  id: string;
  threadId: string;
  kind: 'dm_post' | 'anka' | 'anko' | 'mask_post';
  content?: string;
  translatedContent?: string;
  diceExpr?: string;
  diceLabel?: string;
  maskId?: string;
  maskName?: string;
  ankaPrompt?: string;
  ankaMode?: 'floor' | 'free_pick' | 'vote';
  ankaOffset?: number;
  ankaOptions?: string[];
  ankoTitle?: string;
  ankoOptions?: string[];
  ankoCritSlot?: boolean;
  createdAt: string;
}

interface StoreData {
  activeThreadId: string | null;
  threads: Record<string, Thread>;
  chuminPool: RegularProfile[];
  accounts?: Account[];
  currentAccountId?: string;
  pendingDraft?: PendingDraft | null;
  pendingDrafts?: PendingDraft[];
}

function ensureAccounts(store: StoreData): { accounts: Account[]; currentAccount: Account } {
  const ts = now2chTimestamp();
  if (!Array.isArray(store.accounts)) store.accounts = [];
  if (!store.accounts.some((a) => a.id === DEFAULT_HUMAN_ACCOUNT_ID)) {
    store.accounts.unshift({
      id: DEFAULT_HUMAN_ACCOUNT_ID,
      handle: '玩家1',
      tripSeed: 'local-player-1',
      publicId: generatePublicId('local-player-1'),
      kind: 'human',
      createdAt: ts,
    });
  }
  if (!store.accounts.some((a) => a.id === DEFAULT_AI_ACCOUNT_ID)) {
    store.accounts.push({
      id: DEFAULT_AI_ACCOUNT_ID,
      handle: '匿名导游',
      tripSeed: 'system-ai-dm',
      publicId: generatePublicId('system-ai-dm'),
      kind: 'ai',
      createdAt: ts,
    });
  }
  for (const acc of store.accounts) {
    if (!acc.publicId || !acc.publicId.trim()) {
      acc.publicId = generatePublicId(acc.tripSeed || acc.id);
    }
  }
  if (!store.currentAccountId || !store.accounts.some((a) => a.id === store.currentAccountId)) {
    store.currentAccountId = DEFAULT_HUMAN_ACCOUNT_ID;
  }
  for (const t of Object.values(store.threads || {})) {
    if (!t.ownerAccountId) {
      t.ownerAccountId = t.ownerMode === 'ai_dm' ? DEFAULT_AI_ACCOUNT_ID : DEFAULT_HUMAN_ACCOUNT_ID;
    }
  }
  const currentAccount =
    store.accounts.find((a) => a.id === store.currentAccountId) || store.accounts[0];
  return { accounts: store.accounts, currentAccount };
}

function resolveDmUserId(store: StoreData, thread: Thread): string {
  const ownerId = thread.ownerAccountId;
  if (ownerId) {
    const ownerReg = store.chuminPool.find((r) => r.id === ownerId);
    if (ownerReg?.publicId) return ownerReg.publicId;
    const ownerAcc = (store.accounts || []).find((a) => a.id === ownerId);
    if (ownerAcc) {
      if (!ownerAcc.publicId) ownerAcc.publicId = generatePublicId(ownerAcc.tripSeed || ownerAcc.id);
      return ownerAcc.publicId;
    }
  }
  return makeAnonId(`dm:${thread.id}`, thread.id);
}

function assertThreadOwner(store: StoreData, thread: Thread, actionLabel = '此操作'): Account {
  const { currentAccount } = ensureAccounts(store);
  if (thread.ownerAccountId !== currentAccount.id) {
    throw new Error(`仅串主账号可执行${actionLabel}。`);
  }
  return currentAccount;
}

function cleanupDraftsForThread(store: StoreData, threadId: string): void {
  const queue = ensureDraftQueue(store);
  store.pendingDrafts = queue.filter((d) => d.threadId !== threadId);
  store.pendingDraft = store.pendingDrafts[0] || null;
}

function ensureDraftQueue(store: StoreData): PendingDraft[] {
  if (!Array.isArray(store.pendingDrafts)) {
    store.pendingDrafts = store.pendingDraft ? [store.pendingDraft] : [];
  } else if (store.pendingDraft && !store.pendingDrafts.some((d) => d.id === store.pendingDraft!.id)) {
    store.pendingDrafts.unshift(store.pendingDraft);
  }
  store.pendingDraft = store.pendingDrafts[0] || null;
  return store.pendingDrafts;
}

interface PlannedMember {
  kind: 'regular' | 'crowd_batch';
  persona_id: string | null;
  handle: string;
  archetype: string;
  isCommonSense: boolean;
  executor: 'native' | 'external';
  nativeModel?: NativeModelName;
  providerId?: string;
  model?: string;
  routeLabel: string;
  crowdCount?: number;
  memoryHint: string;
  triggeredBy?: string[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function format2chTimestamp(date = new Date()): string {
  const days = ['日', '月', '火', '水', '木', '金', '土'];
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const w = days[date.getDay()];
  const h = pad(date.getHours());
  const min = pad(date.getMinutes());
  const s = pad(date.getSeconds());
  const ms = pad(Math.floor(date.getMilliseconds() / 10));
  return `${y}/${m}/${day}(${w}) ${h}:${min}:${s}.${ms}`;
}

function now2chTimestamp(): string {
  return format2chTimestamp(new Date());
}

function makeAnonId(seed?: string, threadId?: string): string {
  const raw = seed
    ? `${seed}:${threadId || 'global'}:${new Date().toISOString().slice(0, 10)}`
    : crypto.randomBytes(12).toString('hex');
  const hash = crypto.createHash('sha256').update(raw).digest('base64url');
  return hash.slice(0, 8);
}

function resolveMaskUserId(maskId: string | undefined, threadId: string): string {
  const cleaned = (maskId || '').trim().replace(/\s+/g, '');
  if (!cleaned) return makeAnonId('user-anon-mask', threadId);
  if (cleaned.toLowerCase() === 'random') return makeAnonId(undefined, threadId);
  return cleaned.slice(0, 16);
}

function makeTrip(secret = 'DM'): string {
  const hash = crypto.createHash('sha1').update(secret).digest('base64url');
  return `◆${hash.slice(0, 8)}`;
}

function rollDiceExpr(expr: string, label?: string, secret = false): DiceRollRecord {
  const cleaned = expr.trim().toLowerCase().replace(/\s+/g, '');
  const match = /^(\d*)d(\d+)([+-]\d+)?$/.exec(cleaned);
  if (!match) {
    throw new Error(`无法解析骰子表达式 "${expr}"，请使用如 1d100、2d6+3、1d10 格式`);
  }
  const count = match[1] ? parseInt(match[1], 10) : 1;
  const sides = parseInt(match[2], 10);
  const modifier = match[3] ? parseInt(match[3], 10) : 0;

  if (count < 1 || count > 50) throw new Error('骰子数量需在 1 到 50 之间');
  if (sides < 2 || sides > 10000) throw new Error('骰子面数需在 2 到 10000 之间');

  const rolls: number[] = [];
  for (let i = 0; i < count; i++) {
    rolls.push(crypto.randomInt(1, sides + 1));
  }
  const sum = rolls.reduce((a, b) => a + b, 0);
  const total = sum + modifier;

  let critical: 'success' | 'failure' | null = null;
  if (count === 1 && sides === 100) {
    if (total >= 95) critical = 'success';
    else if (total <= 5) critical = 'failure';
  } else if (count === 1 && sides === 10) {
    if (total === 10) critical = 'success';
    else if (total === 1) critical = 'failure';
  }

  return {
    id: crypto.randomBytes(4).toString('hex'),
    expr: `${count}d${sides}${modifier === 0 ? '' : modifier > 0 ? `+${modifier}` : modifier}`,
    rolls,
    modifier,
    total,
    label,
    secret,
    critical,
    createdAt: now2chTimestamp(),
  };
}

function formatRollLine(r: DiceRollRecord, isJa = false): string {
  const detail =
    r.rolls.length > 1 || r.modifier !== 0
      ? ` (${r.rolls.join('+')}${r.modifier ? (r.modifier > 0 ? `+${r.modifier}` : r.modifier) : ''})`
      : '';
  const critTag =
    r.critical === 'success'
      ? isJa
        ? ' ★クリティカル!!'
        : ' ★大成功!!'
      : r.critical === 'failure'
        ? isJa
          ? ' ★ファンブル!!'
          : ' ★大失败!!'
        : '';
  const lbl = r.label ? `${r.label}: ` : '';
  return `【🎲 ${lbl}${r.expr} = ${r.total}${detail}${critTag}】`;
}

function buildAnkaAnnouncement(
  anka: ActiveAnka,
  offset?: number,
  isJa = false,
): string {
  if (anka.mode === 'vote' && anka.options && anka.options.length >= 2) {
    return isJa
      ? [
          `【🗳️ 投票安価開始！】`,
          `お題：${anka.prompt}`,
          ...anka.options.map((opt, idx) => `${idx + 1}. ${opt}`),
          `ルール：選択肢の番号（例：「1番」「2に投票」）をレスして投票！最多得票が採用されます！`,
        ].join('\n')
      : [
          `【🗳️ 投票安价开启！】`,
          `题目：${anka.prompt}`,
          ...anka.options.map((opt, idx) => `${idx + 1}. ${opt}`),
          `规则：请回复选项编号（如「投1」「选2」）进行投票，结算时票数最多的选项胜出！`,
        ].join('\n');
  }
  if (anka.mode === 'floor') {
    const off = offset ?? Math.max(1, (anka.targetFloors[0] || anka.openedAtPost + 3) - anka.openedAtPost);
    return isJa
      ? `【📢 安価開始！】\nお題：${anka.prompt}\nルール：下 ${off} レス（>>${anka.targetFloors[0]}）を採用！`
      : `【📢 安价开启！】\n题目：${anka.prompt}\n规则：下 ${off} 楼（>>${anka.targetFloors[0]}）中奖！`;
  }
  return isJa
    ? `【📢 フリー安価開始！】\nお題：${anka.prompt}\nルール：自由に案を投下してください。後ほどランダムで当選レスを決定します！`
    : `【📢 自由安价开启！】\n题目：${anka.prompt}\n规则：自由抢楼，稍后真随机抽选中奖楼层！`;
}

function parseXmlAttr(attrs: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|“([^”]*)”|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(attrs);
  return m ? (m[1] ?? m[2] ?? m[3] ?? m[4] ?? '').trim() : undefined;
}

const STRICT_DICE_RE = /^\d*d\d+([+-]\d+)?$/i;

/**
 * Expand inline dice boxes `[label, 1d100]` / `[1d100]`, `<anko ...>...</anko>` tables,
 * and `<anka ...>...</anka>` prompts using cryptographically secure true randomness.
 * Preserves ```aa ... ``` blocks untouched.
 */
function processPostMarkup(
  rawContent: string,
  postFloor: number,
  allowAnka = true,
  isJa = false,
): { content: string; rolls: DiceRollRecord[]; openedAnka: ActiveAnka | null } {
  const rolls: DiceRollRecord[] = [];
  let openedAnka: ActiveAnka | null = null;

  const segments = rawContent.split(/(```aa[\s\S]*?```)/g);
  const processed = segments.map((seg) => {
    if (seg.startsWith('```aa')) return seg;

    // 1. <anko title="..." crit="true">...</anko> (allows `>` inside quoted attribute values)
    let out = seg.replace(
      /<anko\b((?:"[^"]*"|“[^”]*”|'[^']*'|[^>"'“”])*)>([\s\S]*?)<\/anko>/gi,
      (full, attrs: string, body: string) => {
        const options = body
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (options.length < 2) return full;
        const title = parseXmlAttr(attrs, 'title') || (isJa ? 'ダイス表' : '安科选项');
        const rollLabel = title.length > 24 ? `${title.slice(0, 24)}…` : title;
        const critRaw = (parseXmlAttr(attrs, 'crit') || '').toLowerCase();
        const includeCrit = critRaw === 'true' || critRaw === '1' || critRaw === 'yes';
        const finalOptions = includeCrit
          ? [...options, isJa ? '【クリティカル / ファンブル！】' : '【大成功 / 大失败！】']
          : [...options];
        const rec = rollDiceExpr(`1d${finalOptions.length}`, rollLabel, false);
        rolls.push(rec);
        const picked = finalOptions[rec.total - 1];
        const lines = [
          isJa ? `【ダイス表】${title}` : `【安科选项】${title}`,
          ...finalOptions.map((opt, idx) => `${idx + 1}. ${opt}`),
          '',
          formatRollLine(rec, isJa),
          isJa ? `👉 結果：【${rec.total}. ${picked}】` : `👉 结果：【${rec.total}. ${picked}】`,
        ];
        if (includeCrit && rec.total === finalOptions.length) {
          const critRec = rollDiceExpr('1d2', isJa ? 'クリティカル(1)/ファンブル(2)' : '大成功(1)/大失败(2)', false);
          rolls.push(critRec);
          lines.push(formatRollLine(critRec, isJa));
          lines.push(
            critRec.total === 1
              ? isJa
                ? '🔥 判定結果：★ クリティカル！！'
                : '🔥 判定结果：★ 大成功！！'
              : isJa
                ? '💀 判定結果：★ ファンブル！！'
                : '💀 判定结果：★ 大失败！！',
          );
        }
        return lines.join('\n');
      },
    );

    // 2. <anka mode="floor|free_pick|vote" offset="3" prompt="...">...</anka>
    if (allowAnka) {
      out = out.replace(
        /<anka\b((?:"[^"]*"|“[^”]*”|'[^']*'|[^>"'“”])*)>([\s\S]*?)<\/anka>/gi,
        (full, attrs: string, body: string) => {
          const modeAttr = (parseXmlAttr(attrs, 'mode') || 'floor').toLowerCase();
          if (modeAttr === 'vote') {
            const rawLines = body
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean);
            let prompt = (parseXmlAttr(attrs, 'prompt') || parseXmlAttr(attrs, 'title') || '').trim();
            let optLines = rawLines;
            if (!prompt && rawLines.length >= 3) {
              prompt = rawLines[0];
              optLines = rawLines.slice(1);
            }
            const options = optLines
              .map((s) => s.replace(/^\d+\s*[.、)）:：]\s*/, '').trim())
              .filter(Boolean);
            if (options.length < 2) return full;
            const finalPrompt = prompt || (isJa ? '投票安価' : '投票安价');
            openedAnka = {
              id: crypto.randomBytes(4).toString('hex'),
              prompt: finalPrompt,
              mode: 'vote',
              options,
              targetFloors: [],
              openedAtPost: postFloor,
              status: 'open',
            };
            return buildAnkaAnnouncement(openedAnka, undefined, isJa);
          }

          const prompt = (body.trim() || parseXmlAttr(attrs, 'prompt') || '').trim();
          if (!prompt) return full;
          const mode: 'floor' | 'free_pick' = modeAttr === 'free_pick' ? 'free_pick' : 'floor';
          const offsetNum = Math.max(1, Math.min(20, parseInt(parseXmlAttr(attrs, 'offset') || '3', 10) || 3));
          const targetFloors = mode === 'floor' ? [postFloor + offsetNum] : [];
          openedAnka = {
            id: crypto.randomBytes(4).toString('hex'),
            prompt,
            mode,
            targetFloors,
            openedAtPost: postFloor,
            status: 'open',
          };
          return buildAnkaAnnouncement(openedAnka, offsetNum, isJa);
        },
      );
    }

    // 3. Inline dice boxes: [label, 1d100] / [1d100, label] / [1d100] (supports commas inside label & Chinese comma ，)
    out = out.replace(/\[([^\[\]\r\n]{2,160})\]/g, (full, inner: string) => {
      const trimmed = inner.trim();
      if (!trimmed) return full;
      let expr = '';
      let label: string | undefined;
      if (STRICT_DICE_RE.test(trimmed)) {
        expr = trimmed;
      } else {
        const lastComma = Math.max(trimmed.lastIndexOf(','), trimmed.lastIndexOf('，'));
        const firstComma = (() => {
          const a = trimmed.indexOf(',');
          const b = trimmed.indexOf('，');
          if (a === -1) return b;
          if (b === -1) return a;
          return Math.min(a, b);
        })();
        if (lastComma === -1) return full;
        const tailExpr = trimmed.slice(lastComma + 1).trim();
        const headExpr = trimmed.slice(0, firstComma).trim();
        if (STRICT_DICE_RE.test(tailExpr)) {
          label = trimmed.slice(0, lastComma).trim() || undefined;
          expr = tailExpr;
        } else if (STRICT_DICE_RE.test(headExpr)) {
          expr = headExpr;
          label = trimmed.slice(firstComma + 1).trim() || undefined;
        } else {
          return full;
        }
      }
      try {
        const rec = rollDiceExpr(expr, label, false);
        rolls.push(rec);
        return formatRollLine(rec, isJa);
      } catch {
        return full;
      }
    });

    return out;
  });

  return { content: processed.join(''), rolls, openedAnka };
}

/**
 * Render a bilingual translated_content (Chinese) while mirroring the exact same
 * true-random dice rolls & Anka metadata produced by the original content,
 * so Japanese original and Chinese translation never diverge on RNG results.
 */
function mirrorMarkupToTranslation(
  rawTranslated: string,
  rolls: DiceRollRecord[],
  openedAnka: ActiveAnka | null,
): string {
  let rollCursor = 0;
  const takeRoll = () => (rollCursor < rolls.length ? rolls[rollCursor++] : null);

  const segments = rawTranslated.split(/(```aa[\s\S]*?```)/g);
  const processed = segments.map((seg) => {
    if (seg.startsWith('```aa')) return seg;

    // 1. Mirror <anko> using the exact same roll(s)
    let out = seg.replace(
      /<anko\b((?:"[^"]*"|“[^”]*”|'[^']*'|[^>"'“”])*)>([\s\S]*?)<\/anko>/gi,
      (full, attrs: string, body: string) => {
        const options = body
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (options.length < 2) return full;
        const title = parseXmlAttr(attrs, 'title') || '安科选项';
        const critRaw = (parseXmlAttr(attrs, 'crit') || '').toLowerCase();
        const includeCrit = critRaw === 'true' || critRaw === '1' || critRaw === 'yes';
        const finalOptions = includeCrit ? [...options, '【大成功 / 大失败！】'] : [...options];
        const rec = takeRoll();
        if (!rec) return full;
        const picked = finalOptions[Math.max(0, Math.min(finalOptions.length - 1, rec.total - 1))];
        const rollLabel = title.length > 24 ? `${title.slice(0, 24)}…` : title;
        const mirroredRec: DiceRollRecord = { ...rec, label: rollLabel };
        const lines = [
          `【安科选项】${title}`,
          ...finalOptions.map((opt, idx) => `${idx + 1}. ${opt}`),
          '',
          formatRollLine(mirroredRec),
          `👉 结果：【${rec.total}. ${picked}】`,
        ];
        if (includeCrit && rec.total === finalOptions.length) {
          const critRec = takeRoll();
          if (critRec) {
            lines.push(formatRollLine({ ...critRec, label: '大成功(1)/大失败(2)' }));
            lines.push(critRec.total === 1 ? '🔥 判定结果：★ 大成功！！' : '💀 判定结果：★ 大失败！！');
          }
        }
        return lines.join('\n');
      },
    );

    // 2. Mirror <anka>
    out = out.replace(
      /<anka\b((?:"[^"]*"|“[^”]*”|'[^']*'|[^>"'“”])*)>([\s\S]*?)<\/anka>/gi,
      (full, attrs: string, body: string) => {
        const modeAttr = (parseXmlAttr(attrs, 'mode') || openedAnka?.mode || 'floor').toLowerCase();
        if (modeAttr === 'vote') {
          const rawLines = body.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          let prompt = (parseXmlAttr(attrs, 'prompt') || parseXmlAttr(attrs, 'title') || '').trim();
          let optLines = rawLines;
          if (!prompt && rawLines.length >= 3) {
            prompt = rawLines[0];
            optLines = rawLines.slice(1);
          }
          const options = optLines.map((s) => s.replace(/^\d+\s*[.、)）:：]\s*/, '').trim()).filter(Boolean);
          if (options.length < 2) return full;
          return [
            `【🗳️ 投票安价开启！】`,
            `题目：${prompt || '投票安价'}`,
            ...options.map((opt, idx) => `${idx + 1}. ${opt}`),
            `规则：请串民们回复选项编号（如「投1」「选2」）进行投票，结算时票数最多的选项胜出！`,
          ].join('\n');
        }
        const prompt = (body.trim() || parseXmlAttr(attrs, 'prompt') || '').trim();
        if (!prompt) return full;
        if (modeAttr === 'free_pick') {
          return `【📢 自由安价开启！】\n题目：${prompt}\n规则：自由抢楼，稍后真随机抽选中奖楼层！`;
        }
        const target = openedAnka?.targetFloors?.[0];
        const offsetNum = Math.max(1, Math.min(20, parseInt(parseXmlAttr(attrs, 'offset') || '3', 10) || 3));
        return `【📢 安价开启！】\n题目：${prompt}\n规则：下 ${offsetNum} 楼${target ? `（>>${target}）` : ''}中奖！`;
      },
    );

    // 3. Mirror inline dice boxes using remaining rolls
    out = out.replace(/\[([^\[\]\r\n]{2,160})\]/g, (full, inner: string) => {
      const trimmed = inner.trim();
      if (!trimmed) return full;
      let expr = '';
      let label: string | undefined;
      if (STRICT_DICE_RE.test(trimmed)) {
        expr = trimmed;
      } else {
        const lastComma = Math.max(trimmed.lastIndexOf(','), trimmed.lastIndexOf('，'));
        const firstComma = (() => {
          const a = trimmed.indexOf(',');
          const b = trimmed.indexOf('，');
          if (a === -1) return b;
          if (b === -1) return a;
          return Math.min(a, b);
        })();
        if (lastComma === -1) return full;
        const tailExpr = trimmed.slice(lastComma + 1).trim();
        const headExpr = trimmed.slice(0, firstComma).trim();
        if (STRICT_DICE_RE.test(tailExpr)) {
          label = trimmed.slice(0, lastComma).trim() || undefined;
          expr = tailExpr;
        } else if (STRICT_DICE_RE.test(headExpr)) {
          expr = headExpr;
          label = trimmed.slice(firstComma + 1).trim() || undefined;
        } else {
          return full;
        }
      }
      const rec = takeRoll();
      if (!rec) return full;
      return formatRollLine({ ...rec, expr, label: label || rec.label });
    });

    return out;
  });

  let finalTr = processed.join('');
  if (rollCursor < rolls.length) {
    const leftover = rolls.slice(rollCursor).map((r) => formatRollLine(r)).join('\n');
    finalTr = `${finalTr}\n\n${leftover}`;
  }
  return finalTr;
}

// ---------------------------------------------------------------------------
// Store persistence
// ---------------------------------------------------------------------------
function loadStore(): StoreData {
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StoreData;
      parsed.chuminPool = normalizeRegulars(parsed.chuminPool);
      ensureAccounts(parsed);
      return parsed;
    } catch {
      // fall through
    }
  }
  const initial = createInitialStore();
  saveStore(initial);
  return initial;
}

function createInitialStore(): StoreData {
  const threadId = 'welcome-thread';
  const ts = now2chTimestamp();
  const thread: Thread = {
    id: threadId,
    board: 'VIP・安价跑团版',
    title: '【欢迎】2ch 安价跑团版',
    dmName: '导游',
    dmTrip: makeTrip('anka-2ch-dm'),
    ownerAccountId: DEFAULT_HUMAN_ACCOUNT_ID,
    ownerMode: 'human_dm',
    createdAt: ts,
    updatedAt: ts,
    activeAnka: null,
    dmNotes: '# 里设定笔记\n\n记录大纲、伏笔与隐藏数值。',
    secretRolls: [],
    checkpoint: null,
    posts: [
      {
        num: 1,
        role: 'dm',
        name: '导游',
        trip: makeTrip('anka-2ch-dm'),
        userId: generatePublicId('local-player-1'),
        timestamp: ts,
        content: [
          '欢迎来到 2ch 安价跑团版。',
          '',
          '```aa',
          '　　　 ∧＿∧　　　／￣￣￣￣￣￣￣￣',
          '　　　（　´∀｀） ＜　建个新串开始跑团吧！',
          '　　　（　　　　）　 ＼＿＿＿＿＿＿＿＿',
          '　　　｜ ｜　|',
          '　　　（_＿）＿）',
          '```',
        ].join('\n'),
      },
    ],
  };

  const initial: StoreData = {
    activeThreadId: threadId,
    threads: { [threadId]: thread },
    chuminPool: createSeedRegulars(),
    pendingDrafts: [],
    pendingDraft: null,
  };
  ensureAccounts(initial);
  return initial;
}

function saveStore(store: StoreData): void {
  const tmp = `${STORE_PATH}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, STORE_PATH);
}

function getThreadOrActive(store: StoreData, threadId?: string): Thread {
  const id = threadId || store.activeThreadId;
  if (!id || !store.threads[id]) {
    const first = Object.values(store.threads)[0];
    if (!first) {
      throw new Error('当前没有任何串，请先使用 create_thread 创建一个跑团串。');
    }
    store.activeThreadId = first.id;
    return first;
  }
  return store.threads[id];
}

function stripAaForSnippet(text: string, isJa = false): string {
  return text
    .replace(/```aa[\s\S]*?```/g, isJa ? '[AA]' : '[AA字符画]')
    .replace(/\s+/g, ' ')
    .trim();
}

interface PublicThreadReadOpts {
  compactWindow?: boolean;
  recentCount?: number;
  fromFloor?: number;
  toFloor?: number;
  sinceLastDm?: boolean;
  dmOnly?: boolean;
  stripAa?: boolean;
  langMode?: BoardLanguageMode;
}

/**
 * Collapse ```aa ... ``` blocks to save tokens while preserving speech bubbles
 * (lines with `＜` and their right-hand continuation lines).
 */
function collapseAaPreservingSpeech(content: string, isJa = false): string {
  return content.replace(/```aa[\s\S]*?```/g, (block) => {
    const inner = block.slice(5, -3).replace(/^\r?\n/, '').replace(/\r?\n$/, '');
    const lines = inner.split(/\r?\n/);
    const speechLines: string[] = [];
    let speechCol = -1;

    for (const line of lines) {
      const ltIdx = line.indexOf('＜');
      if (ltIdx !== -1) {
        const txt = line.slice(ltIdx + 1).trim();
        if (txt && /[\u4e00-\u9fff\u3040-\u30ffA-Za-z0-9]/.test(txt)) {
          speechLines.push(txt);
          speechCol = ltIdx;
        }
        continue;
      }
      if (speechCol >= 0) {
        // Right-hand continuation of a speech bubble next to AA face (e.g. Yaruo multi-line speech)
        const rightPart = line
          .slice(Math.min(line.length, speechCol))
          .replace(/^[|｜│／＼\\\s　]+/, '')
          .trim();
        if (
          rightPart &&
          /[\u4e00-\u9fff\u3040-\u30ff]/.test(rightPart) &&
          !/[／＼│┃┌┐└┘┬┴┼┤├━─═▓▒░]/.test(rightPart)
        ) {
          speechLines.push(rightPart);
          continue;
        }
      }
      // Also preserve standalone Japanese/Chinese quoted speech lines inside AA frames
      const trimmed = line.trim();
      if (/^[「『【].+[」』】]$/.test(trimmed) && /[\u4e00-\u9fff\u3040-\u30ff]/.test(trimmed)) {
        speechLines.push(trimmed);
      }
    }

    if (speechLines.length > 0) {
      return isJa ? `[AA台詞] ${speechLines.join(' ')}` : `[AA台词] ${speechLines.join(' ')}`;
    }
    return '[AA]';
  });
}

function formatPublicThreadText(
  thread: Thread,
  compactOrOpts: boolean | PublicThreadReadOpts = true,
  recentCountArg = 10,
): string {
  const opts: PublicThreadReadOpts =
    typeof compactOrOpts === 'boolean'
      ? { compactWindow: compactOrOpts, recentCount: recentCountArg }
      : compactOrOpts;

  const total = thread.posts.length;
  let lastDmIdx = -1;
  for (let i = total - 1; i >= 0; i--) {
    if (thread.posts[i].role === 'dm') {
      lastDmIdx = i;
      break;
    }
  }
  const lastDmFloor = lastDmIdx >= 0 ? thread.posts[lastDmIdx].num : 0;

  let selectedIndices: number[];
  if (opts.fromFloor !== undefined || opts.toFloor !== undefined) {
    const start = Math.max(1, opts.fromFloor ?? 1);
    const end = Math.min(total, opts.toFloor ?? total);
    selectedIndices = [];
    for (let i = 0; i < total; i++) {
      const n = thread.posts[i].num;
      if (n >= start && n <= end && (!opts.dmOnly || thread.posts[i].role === 'dm')) {
        selectedIndices.push(i);
      }
    }
  } else if (opts.sinceLastDm) {
    const startIdx = lastDmIdx >= 0 ? lastDmIdx : Math.max(0, total - (opts.recentCount ?? 10));
    selectedIndices = [];
    for (let i = startIdx; i < total; i++) {
      if (!opts.dmOnly || thread.posts[i].role === 'dm') selectedIndices.push(i);
    }
  } else if (opts.dmOnly) {
    const dmIndices: number[] = [];
    for (let i = 0; i < total; i++) {
      if (thread.posts[i].role === 'dm') dmIndices.push(i);
    }
    const limit = opts.recentCount ?? 10;
    selectedIndices = dmIndices.slice(-limit);
  } else {
    const rc = opts.recentCount ?? 10;
    const compact = opts.compactWindow !== false;
    if (!compact || total <= rc + 2) {
      selectedIndices = thread.posts.map((_, i) => i);
    } else {
      const keep = new Set<number>();
      keep.add(0);
      if (lastDmIdx >= 0) keep.add(lastDmIdx);
      for (let i = Math.max(0, total - rc); i < total; i++) {
        keep.add(i);
      }
      selectedIndices = [...keep].sort((a, b) => a - b);
    }
  }

  const isJa = opts.langMode === 'ja_2ch';
  const rangeLabel =
    selectedIndices.length > 0
      ? isJa
        ? `#${thread.posts[selectedIndices[0]].num}〜#${thread.posts[selectedIndices[selectedIndices.length - 1]].num} (計${selectedIndices.length}レス)`
        : `#${thread.posts[selectedIndices[0]].num}~#${thread.posts[selectedIndices[selectedIndices.length - 1]].num} (共${selectedIndices.length}楼)`
      : isJa
        ? '該当レスなし'
        : '无匹配楼层';

  const lines: string[] = isJa
    ? [
        `【板】${thread.board}｜【総レス数】${total}｜【最新スレ主】#${lastDmFloor}｜【表示】${rangeLabel}`,
        `【スレタイ】${thread.title}`,
      ]
    : [
        `【版块】${thread.board}｜【总楼层】${total}楼｜【最新导游楼】#${lastDmFloor}｜【返回】${rangeLabel}`,
        `【串标题】${thread.title}`,
      ];
  if (thread.activeAnka && thread.activeAnka.status === 'open') {
    const targetStr = isJa
      ? thread.activeAnka.mode === 'vote'
        ? `投票安価（全${thread.activeAnka.options?.length || 0}択・最多票採用）`
        : thread.activeAnka.mode === 'floor'
          ? `対象レス：>>${thread.activeAnka.targetFloors.join(', >>')}`
          : `自由安価・抽選`
      : thread.activeAnka.mode === 'vote'
        ? `投票安价（共 ${thread.activeAnka.options?.length || 0} 项，票多胜出）`
        : thread.activeAnka.mode === 'floor'
          ? `目标楼层：>>${thread.activeAnka.targetFloors.join(', >>')}`
          : `自由抢楼抽选`;
    lines.push(
      isJa
        ? `【★ 安価進行中】${thread.activeAnka.prompt}（${targetStr}）`
        : `【★ 当前安价进行中】${thread.activeAnka.prompt}（${targetStr}）`,
    );
  }
  lines.push('---');

  let prevIdx = -1;
  let recapShown = false;
  for (const idx of selectedIndices) {
    if (prevIdx !== -1 && idx > prevIdx + 1) {
      const skippedStart = thread.posts[prevIdx + 1].num;
      const skippedEnd = thread.posts[idx - 1].num;
      lines.push(
        isJa
          ? `[… #${skippedStart}〜#${skippedEnd} 計 ${idx - prevIdx - 1} レス省略 …]`
          : `[… 省略 #${skippedStart}~#${skippedEnd} 共 ${idx - prevIdx - 1} 楼 …]`,
      );
      if (!recapShown && thread.publicRecap?.text) {
        lines.push(
          isJa
            ? `【これまでのあらすじ（#${thread.publicRecap.coveredUpToFloor}まで）】\n${thread.publicRecap.text}`
            : `【前情提要（至 #${thread.publicRecap.coveredUpToFloor} 楼）】\n${thread.publicRecap.text}`,
        );
        recapShown = true;
      }
      lines.push('');
    }
    const p = thread.posts[idx];
    const tripStr = p.trip ? ` ${p.trip}` : '';
    const winTag = p.ankaWinner ? (isJa ? ' [★安価当選]' : ' [★安价中奖]') : '';
    // Always expose original p.content (never translatedContent) to chumin so ja_2ch stays pure Japanese
    const body = opts.stripAa !== false ? collapseAaPreservingSpeech(p.content, isJa) : p.content;
    lines.push(`${p.num} ：${p.name}${tripStr}：${p.timestamp} ID:${p.userId}${winTag}`);
    lines.push(body);
    lines.push('');
    prevIdx = idx;
  }
  return lines.join('\n');
}

function exportThreadMarkdown(thread: Thread, includeDmNotes = false): string {
  const lines: string[] = [
    `# ${thread.title}`,
    '',
    `- 版块：${thread.board}`,
    `- 导游：${thread.dmName} ${thread.dmTrip}`,
    `- 创建时间：${thread.createdAt}`,
    `- 总楼层：${thread.posts.length}`,
    '',
    '---',
    '',
  ];
  for (const p of thread.posts) {
    const badge = p.role === 'dm' ? ' **[导游]**' : p.ankaWinner ? ' **[★安价中奖]**' : '';
    lines.push(`### #${p.num} ${p.name} ${p.trip || ''}${badge}`);
    lines.push(`> ${p.timestamp} | \`ID:${p.userId}\``);
    lines.push('');
    lines.push(p.content);
    lines.push('');
  }
  if (includeDmNotes) {
    const docs = ensureDmDocs(thread);
    if (thread.dmNotes.trim()) {
      lines.push('---', '', '## 导游里设定速记（附）', '', thread.dmNotes);
    }
    if (docs.length > 0) {
      lines.push('---', '', '## 导游里设定资料库（附）', '');
      for (const doc of docs) {
        const tagStr = doc.tags.length ? `（${doc.tags.map((t) => `【${t}】`).join('')}）` : '';
        lines.push(`### ${doc.title}${tagStr}`, '', doc.content, '');
      }
    }
  }
  return lines.join('\n');
}

function buildUiState(store: StoreData, threadId?: string) {
  const { accounts, currentAccount } = ensureAccounts(store);
  const thread = getThreadOrActive(store, threadId);
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const isThreadOwner = thread.ownerAccountId === currentAccount.id;

  const threadList = Object.values(store.threads)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((t) => {
      const opening = t.posts[0] ? stripAaForSnippet(t.posts[0].content).slice(0, 120) : '';
      const recentPreviews = t.posts.slice(-2).map((p) => ({
        num: p.num,
        role: p.role,
        name: p.role === 'dm' ? p.name : `ID:${p.userId}`,
        userId: p.userId,
        snippet: stripAaForSnippet(p.content).slice(0, 72),
      }));
      const visitedRegularHandles = [
        ...new Set(
          t.posts
            .filter(
              (p) =>
                p.role === 'chumin' &&
                p.personaId &&
                p.userId,
            )
            .map((p) => `ID:${p.userId}`),
        ),
      ].slice(0, 6);

      const ownerAcc = t.ownerAccountId ? accountMap.get(t.ownerAccountId) : undefined;
      const ownerReg = t.ownerAccountId ? store.chuminPool.find((r) => r.id === t.ownerAccountId) : undefined;
      const ownerPublicId = ownerReg?.publicId || ownerAcc?.publicId || resolveDmUserId(store, t);
      const resolvedOwnerHandle = `ID:${ownerPublicId}`;
      const resolvedOwnerMode: 'human_dm' | 'ai_dm' =
        t.ownerMode || (ownerReg || ownerAcc?.kind === 'ai' ? 'ai_dm' : 'human_dm');
      return {
        id: t.id,
        board: t.board,
        title: t.title,
        dmName: t.dmName,
        ownerAccountId: t.ownerAccountId || DEFAULT_HUMAN_ACCOUNT_ID,
        ownerHandle: resolvedOwnerHandle,
        ownerPublicId,
        ownerMode: resolvedOwnerMode,
        isOwner: t.ownerAccountId === currentAccount.id,
        postCount: t.posts.length,
        hasActiveAnka: Boolean(t.activeAnka && t.activeAnka.status === 'open'),
        ankaPrompt: t.activeAnka?.status === 'open' ? t.activeAnka.prompt : undefined,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
        openingSnippet: opening,
        recentPreviews,
        visitedRegularHandles,
      };
    });

  // Server-side isolation: non-owners never receive DM secret notes, lorebook docs, secret rolls, or DM drafts
  const safeThread: Thread = isThreadOwner
    ? thread
    : {
        ...thread,
        dmNotes: '',
        dmDocs: [],
        secretRolls: [],
        checkpoint: null,
      };

  const allDrafts = ensureDraftQueue(store);
  const visibleDrafts = allDrafts.filter((d) => {
    const dt = store.threads[d.threadId];
    return Boolean(dt && dt.ownerAccountId === currentAccount.id);
  });

  return {
    activeThreadId: thread.id,
    hostProfile: getHostProfile(HOST_KIND, activeWebUrl),
    currentAccountId: currentAccount.id,
    accounts: accounts.map((a) => ({
      id: a.id,
      handle: a.handle,
      publicId: a.publicId || generatePublicId(a.tripSeed || a.id),
      kind: a.kind,
      trip: makeTrip(a.tripSeed || a.id),
      createdAt: a.createdAt,
    })),
    isThreadOwner,
    threads: threadList,
    thread: safeThread,
    regulars: store.chuminPool,
    templates: PERSONALITY_TEMPLATES,
    llmConfig: llmStore.getSafeView(),
    pendingDraft: visibleDrafts[0] || null,
    pendingDrafts: visibleDrafts,
    pendingDraftCount: visibleDrafts.length,
  };
}

// ---------------------------------------------------------------------------
// Per-Role / Per-Regular Wave Planner (Provider Registry + Native Quota Mix)
// ---------------------------------------------------------------------------
function resolveMemberRoute(
  cfg: LlmRegistryConfig,
  preferred: RouteTarget,
  nativeUsedRef: { count: number },
): {
  executor: 'native' | 'external';
  nativeModel?: NativeModelName;
  providerId?: string;
  model?: string;
  routeLabel: string;
} {
  // Prefer external if configured and valid
  if (preferred.kind === 'external') {
    const ep = resolveExternalEndpoint(cfg, preferred);
    if (ep) {
      return {
        executor: 'external',
        providerId: preferred.providerId,
        model: ep.model,
        routeLabel: formatRouteLabel(cfg, preferred),
      };
    }
    // Fallback to native if external provider missing
    if (nativeUsedRef.count < cfg.maxNativeAgents) {
      nativeUsedRef.count++;
      return { executor: 'native', nativeModel: 'flash_lite', routeLabel: '原生(flash_lite)' };
    }
  }

  // Prefer native if within cap
  if (preferred.kind === 'native') {
    if (nativeUsedRef.count < cfg.maxNativeAgents) {
      nativeUsedRef.count++;
      const nm = preferred.nativeModel || 'flash_lite';
      return { executor: 'native', nativeModel: nm, routeLabel: `原生(${nm})` };
    }
    // Overflow from native cap: try fallback external provider if available
    const fb = resolveFallbackEndpoint(cfg);
    if (fb && cfg.routing.fallbackProviderId) {
      return {
        executor: 'external',
        providerId: cfg.routing.fallbackProviderId,
        model: fb.model,
        routeLabel: `${formatRouteLabel(cfg, { kind: 'external', providerId: cfg.routing.fallbackProviderId, model: fb.model })}(溢出转接)`,
      };
    }
  }

  // Last resort: first available external provider or native
  const anyProv = cfg.providers.find((p) => isProviderConfigured(p) && resolveProviderModel(p));
  if (anyProv) {
    const m = resolveProviderModel(anyProv);
    return { executor: 'external', providerId: anyProv.id, model: m, routeLabel: `${anyProv.name}/${m}` };
  }
  nativeUsedRef.count++;
  return { executor: 'native', nativeModel: 'flash_lite', routeLabel: '原生(flash_lite)' };
}

function detectSceneHints(
  thread: Thread,
  langMode: BoardLanguageMode = 'zh_board',
): { regular?: string; crowd?: string } {
  const isJa = langMode === 'ja_2ch';
  const hasOpenAnka = Boolean(thread.activeAnka && thread.activeAnka.status === 'open');
  const lastDm = [...thread.posts].reverse().find((p) => p.role === 'dm')?.content || '';

  if (hasOpenAnka && thread.activeAnka) {
    if (thread.activeAnka.mode === 'vote' && thread.activeAnka.options?.length) {
      const optSummary = thread.activeAnka.options
        .map((o, i) => `${i + 1}.${o.slice(0, 20)}`)
        .join(' / ');
      return isJa
        ? {
            regular: `【投票安価中】お題「${thread.activeAnka.prompt}」（選択肢：${optSummary}）。必ず自分が選ぶ番号（例：「1番」「2に投票」「3一択」）を明記して、理由やツッコミを日本語でレスすること。`,
            crowd: `【投票安価中】（選択肢：${optSummary}）。各名無しは必ず選ぶ番号（例：「1番」「2一択」「3で」）を明記し、短い感想やツッコミを日本語で書くこと。`,
          }
        : {
            regular: `当前投票安价进行中（${thread.activeAnka.prompt}｜选项：${optSummary}）。请务必在回复中明确亮明你投几号（如「投1」「选2」）并简述理由、拉票或吐槽！`,
            crowd: `当前投票安价进行中（选项：${optSummary}）。每条回复都明确报出所选编号（如「投1」「选2」），可附带简短理由或跟风吐槽。`,
          };
    }
    return isJa
      ? {
          regular: '安価進行中。自分なりの安価案を日本語で投下すること（上のレスへのツッコミや便乗も可）。',
          crowd: '安価進行中。多くは短い安価案を日本語で投下し、一部は便乗やツッコミを入れること。',
        }
      : {
          regular: '当前安价进行中，给出你的提案（也可顺手吐槽或附和楼上）。',
          crowd: '当前安价进行中，多数直接抛简短提案，少数起哄附和。',
        };
  }
  // If DM already resolved an Anko roll in this post, don't ask chumin to vote on the already-rolled options
  const isResolvedAnko =
    (/(?:【安科选项】|【ダイス表】)/.test(lastDm) && /(?:👉\s*结果：|👉\s*結果：)/.test(lastDm));
  if (isResolvedAnko) {
    return {};
  }
  const wantsRoll =
    /(?:roll|投骰|掷骰|凑点|强凑|1d\d+|求骰|来个骰|骰一个|ダイス|ロール|振って|出目)/i.test(lastDm);
  const numberedLines = (lastDm.match(/(?:^|\n)\s*(?:\d+[\s.、)）]|[A-Za-z][.、)）])\s*\S+/g) || []).length;
  const hasChoices =
    numberedLines >= 2 ||
    /(?:自选|选哪个|怎么选|投票|选项|当选|选一个|决定一下|選択|どっち|選んで|どれに|投票)/.test(lastDm);

  if (wantsRoll && hasChoices) {
    return isJa
      ? {
          regular: 'スレ主が選択またはダイスを求めている。選んだ番号やダイスへの期待を日本語で自然にレスすること。',
          crowd: '多くは選ぶ番号やダイス予想を日本語でレスし、一部は便乗すること。',
        }
      : {
          regular: '导游在征求选择或骰点，发言时顺手亮明你选哪项或报个骰（可附带讨论、拉票或吐槽楼上）。',
          crowd: '多数直接报自己选的编号或报骰凑点，少数跟风拉票。',
        };
  }
  if (wantsRoll) {
    return isJa
      ? {
          regular: 'スレ主がダイス振りを求めている。ダイスへの期待やクリティカル・ファンブル予想を日本語でレスすること。',
          crowd: 'ダイスへの期待やファンブル煽りを短い日本語でレスすること。',
        }
      : {
          regular: '导游在求骰/凑点，可顺手报个 1d100 凑点、催骰或押大成功/大失败。',
          crowd: '多数直接报骰凑点或催骰，少数起哄押大小。',
        };
  }
  if (hasChoices) {
    return isJa
      ? {
          regular: 'スレ主が投票を求めている。自分が推す番号（例：「1番」「2一択」）を明記して日本語で議論・ツッコミすること。',
          crowd: '多くは選ぶ番号（例：「1番」「2で」）を日本語で明記し、少数で便乗すること。',
        }
      : {
          regular: '导游在征求投票，发言时顺手亮明你投几号（可附带拉票、讨论或吐槽楼上）。',
          crowd: '导游在征求投票，多数直接报自己选的编号（如“选6”“投2”），少数附和拉票。',
        };
  }
  return {};
}

function buildWavePlan(
  store: StoreData,
  thread: Thread,
  llmCfg: LlmRegistryConfig,
  requestedRegulars?: number,
) {
  // Exclude the thread's own AI DM user from replying as a chumin in their own thread,
  // while allowing AI DMs from OTHER threads to visit and reply here naturally!
  const activeRegulars = store.chuminPool.filter(
    (r) => r.active && r.id !== thread.ownerAccountId,
  );
  const recentPosts = thread.posts.slice(-8);
  const recentText = recentPosts.map((p) => p.content).join('\n');
  const recentPublicIds = recentPosts
    .filter((p) => (p.role === 'chumin' && p.personaId) || (p.role === 'dm' && p.userId))
    .map((p) => p.userId)
    .filter(Boolean);

  const hasOpenAnka = Boolean(thread.activeAnka && thread.activeAnka.status === 'open');
  const heat = evaluateThreadHeat(recentText, hasOpenAnka);

  const hasAnyExternal = llmCfg.providers.some(
    (p) => isProviderConfigured(p) && Boolean(resolveProviderModel(p)),
  );
  const defaultRegIsNative = llmCfg.routing.defaultRegular.kind === 'native';
  const defaultCrowdIsNative = llmCfg.routing.defaultCrowd.kind === 'native';

  let regularCount: number;
  let crowdCount: number;

  if (!hasAnyExternal && defaultRegIsNative && defaultCrowdIsNative) {
    const nativeCap = Math.max(1, Math.min(3, llmCfg.maxNativeAgents));
    regularCount = Math.min(nativeCap >= 3 ? 2 : 1, activeRegulars.length);
    crowdCount =
      llmCfg.enableCrowdBatch && nativeCap >= 2 ? (heat === 'high' ? 4 : heat === 'low' ? 2 : 3) : 0;
  } else {
    const regCap = Math.max(1, Math.min(6, llmCfg.maxRegularsPerRound));
    const baseReg = heat === 'high' ? 3 : heat === 'low' ? 1 : 2;
    regularCount = Math.min(
      requestedRegulars || Math.min(regCap, baseReg + crypto.randomInt(0, 2)),
      activeRegulars.length,
    );
    crowdCount = llmCfg.enableCrowdBatch
      ? heat === 'high'
        ? crypto.randomInt(3, 6)
        : heat === 'low'
          ? crypto.randomInt(1, 3)
          : crypto.randomInt(2, 4)
      : 0;
  }

  if (
    thread.activeAnka &&
    thread.activeAnka.status === 'open' &&
    thread.activeAnka.mode === 'floor' &&
    thread.activeAnka.targetFloors.length > 0
  ) {
    const needed = Math.max(0, thread.activeAnka.targetFloors[0] - thread.posts.length);
    if (regularCount + crowdCount < needed) {
      crowdCount = Math.min(6, needed - regularCount + 1);
    }
  }

  // Pick distinct Regular IDs: guaranteed >= 1 Common Sense
  const selectedRegulars: Array<{ regular: RegularProfile; triggeredBy?: string[] }> = [];
  const usedIds = new Set<string>();

  const csPool = activeRegulars.filter((r) => r.isCommonSense);
  if (csPool.length > 0 && regularCount > 0) {
    const pickedCS = weightedPick(
      csPool.map((r) => {
        const info = computeTriggerWeight(r, recentText, thread.id);
        return { item: { regular: r, triggeredBy: info.matchedKeywords }, weight: info.weight };
      }),
    );
    if (pickedCS) {
      usedIds.add(pickedCS.regular.id);
      selectedRegulars.push(pickedCS);
    }
  }

  while (selectedRegulars.length < regularCount) {
    const candidates = activeRegulars.filter((r) => !usedIds.has(r.id));
    if (candidates.length === 0) break;
    const picked = weightedPick(
      candidates.map((r) => {
        const info = computeTriggerWeight(r, recentText, thread.id);
        return { item: { regular: r, triggeredBy: info.matchedKeywords }, weight: info.weight };
      }),
    );
    if (!picked) break;
    usedIds.add(picked.regular.id);
    selectedRegulars.push(picked);
  }

  for (let i = selectedRegulars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [selectedRegulars[i], selectedRegulars[j]] = [selectedRegulars[j], selectedRegulars[i]];
  }

  // Resolve per-member route (honoring per-regular override + native cap)
  const nativeUsedRef = { count: 0 };
  const regularMembers: PlannedMember[] = [];
  for (const { regular, triggeredBy } of selectedRegulars) {
    const target = regular.routeOverride || llmCfg.routing.defaultRegular;
    if (target.kind === 'native' && nativeUsedRef.count >= llmCfg.maxNativeAgents && !resolveFallbackEndpoint(llmCfg)) {
      continue;
    }
    const resolved = resolveMemberRoute(llmCfg, target, nativeUsedRef);
    regularMembers.push({
      kind: 'regular',
      persona_id: regular.id,
      handle: `ID:${regular.publicId}`,
      archetype: getRegularArchetypeForLang(regular, llmCfg.boardLanguageMode),
      isCommonSense: regular.isCommonSense,
      executor: resolved.executor,
      nativeModel: resolved.nativeModel,
      providerId: resolved.providerId,
      model: resolved.model,
      routeLabel: resolved.routeLabel,
      memoryHint: buildRegularMemoryHint(regular, thread.id, recentPublicIds, llmCfg.boardLanguageMode),
      triggeredBy: triggeredBy?.length ? triggeredBy : undefined,
    });
  }

  let crowdMember: PlannedMember | null = null;
  if (crowdCount > 0) {
    const crowdTarget = llmCfg.routing.defaultCrowd;
    const canRunCrowd =
      crowdTarget.kind === 'external' ||
      nativeUsedRef.count < llmCfg.maxNativeAgents ||
      Boolean(resolveFallbackEndpoint(llmCfg));
    if (canRunCrowd) {
      const resolved = resolveMemberRoute(llmCfg, crowdTarget, nativeUsedRef);
      crowdMember = {
        kind: 'crowd_batch',
        persona_id: null,
        handle: llmCfg.boardLanguageMode === 'ja_2ch' ? `名無しレス(×${crowdCount})` : `匿名网友(×${crowdCount})`,
        archetype:
          llmCfg.boardLanguageMode === 'ja_2ch'
            ? `互いに面識のない名無しによる短い日本語レスを ${crowdCount} 件生成`
            : `批量生成 ${crowdCount} 条互不相识的匿名网友短评，每条 8~50 字`,
        isCommonSense: false,
        executor: resolved.executor,
        nativeModel: resolved.nativeModel,
        providerId: resolved.providerId,
        model: resolved.model,
        routeLabel: resolved.routeLabel,
        crowdCount,
        memoryHint: '',
      };
    }
  }

  const waves: Array<{ wave: number; members: PlannedMember[] }> = [];
  const allTasks: PlannedMember[] = [...regularMembers];
  if (crowdMember) {
    allTasks.splice(Math.min(1, allTasks.length), 0, crowdMember);
  }

  let cursor = 0;
  let waveNum = 1;
  while (cursor < allTasks.length) {
    const remain = allTasks.length - cursor;
    const size = remain === 1 ? 1 : 2;
    waves.push({ wave: waveNum++, members: allTasks.slice(cursor, cursor + size) });
    cursor += size;
  }

  const nativeCount = allTasks.filter((m) => m.executor === 'native').length;
  const externalCount = allTasks.filter((m) => m.executor === 'external').length;
  const sceneHints = detectSceneHints(thread, llmCfg.boardLanguageMode);

  return {
    threadId: thread.id,
    heat,
    languageMode: llmCfg.boardLanguageMode,
    currentFloor: thread.posts.length,
    regularCount: regularMembers.length,
    crowdCount: crowdMember ? crowdCount : 0,
    totalEstimatedPosts: regularMembers.length + (crowdMember ? crowdCount : 0),
    nativeAgentCount: nativeCount,
    externalTaskCount: externalCount,
    ...(sceneHints.regular ? { sceneHint: sceneHints.regular } : {}),
    note: `热度=${heat}｜语风=${llmCfg.boardLanguageMode === 'ja_2ch' ? '日文2ch' : '中文岛/吧'}｜原生槽位=${nativeCount}，外部任务=${externalCount}，共 ${waves.length} 个微波次。`,
    waves,
  };
}

function resolveTranslatorEndpoint(llmCfg: LlmRegistryConfig) {
  const tr = llmCfg.routing.translator;
  if (tr?.providerId) {
    const ep = resolveExternalEndpoint(llmCfg, {
      kind: 'external',
      providerId: tr.providerId,
      model: tr.model,
    });
    if (ep) return ep;
  }
  const fallbackProv = llmCfg.providers.find(
    (p) => isProviderConfigured(p) && Boolean(resolveProviderModel(p)),
  );
  if (!fallbackProv) return null;
  return resolveExternalEndpoint(llmCfg, {
    kind: 'external',
    providerId: fallbackProv.id,
    model: resolveProviderModel(fallbackProv),
  });
}

async function translateSingleDmPost(
  content: string,
  llmCfg: LlmRegistryConfig,
): Promise<string | undefined> {
  const ep = resolveTranslatorEndpoint(llmCfg);
  if (!ep || !content.trim()) return undefined;
  try {
    const fb = resolveFallbackEndpoint(llmCfg, llmCfg.routing.translator?.providerId);
    const zh = await callTranslateDmPost(ep, content, fb);
    return zh || undefined;
  } catch {
    return undefined;
  }
}

async function translatePostsBatch(
  thread: Thread,
  postNums: number[],
  llmCfg: LlmRegistryConfig,
): Promise<{ translatedCount: number; error?: string }> {
  const ep = resolveTranslatorEndpoint(llmCfg);
  if (!ep) return { translatedCount: 0, error: '未配置外部翻译提供商' };
  const targets = postNums
    .map((num) => thread.posts.find((p) => p.num === num))
    .filter((p): p is Post => Boolean(p && p.content.trim()));
  if (targets.length === 0) return { translatedCount: 0 };

  let count = 0;
  const fb = resolveFallbackEndpoint(llmCfg, llmCfg.routing.translator?.providerId);
  const dmPosts = targets.filter((p) => p.role === 'dm' || p.content.includes('```aa') || p.content.length > 350);
  const shortPosts = targets.filter((p) => !dmPosts.includes(p));

  for (const dp of dmPosts) {
    try {
      const zh = await callTranslateDmPost(ep, dp.content, fb);
      if (zh) {
        dp.translatedContent = zh;
        count++;
      }
    } catch {
      // skip failed DM post
    }
  }

  if (shortPosts.length > 0) {
    try {
      const map = await callBatchTranslatePosts(
        ep,
        shortPosts.map((p) => ({ num: p.num, text: p.content })),
        fb,
      );
      for (const [numStr, zh] of Object.entries(map)) {
        const p = thread.posts.find((x) => x.num === Number(numStr));
        if (p && zh) {
          p.translatedContent = zh;
          count++;
        }
      }
    } catch (err) {
      if (count === 0) {
        return { translatedCount: 0, error: err instanceof Error ? err.message : String(err) };
      }
    }
  }
  return { translatedCount: count };
}

/**
 * Batch-compress regular memories via the default external API when thresholds are reached.
 */
async function maybeCompressRegularMemories(
  store: StoreData,
  llmCfg: LlmRegistryConfig,
  forceNonEmpty = false,
): Promise<number> {
  const tasks = getBucketsNeedingCompression(store.chuminPool, forceNonEmpty);
  if (tasks.length === 0) return 0;

  const ep =
    resolveExternalEndpoint(llmCfg, llmCfg.routing.defaultCrowd) ||
    resolveExternalEndpoint(llmCfg, llmCfg.routing.defaultRegular) ||
    (llmCfg.providers[0]
      ? resolveExternalEndpoint(llmCfg, { kind: 'external', providerId: llmCfg.providers[0].id })
      : null);
  if (!ep) return 0;

  const fb = resolveFallbackEndpoint(llmCfg);
  const isJa = llmCfg.boardLanguageMode === 'ja_2ch';
  const items = tasks.slice(0, 12).map((t) => ({
    key: t.key,
    publicId: t.regular.publicId,
    threadTitle: t.bucket.threadTitle || t.bucket.threadId,
    oldSummary: t.bucket.summary,
    recentEntries: t.bucket.entries.map(
      (m) =>
        `${m.summary}${m.metIds?.length ? ` (${isJa ? '同席' : '见'}:${m.metIds.map((id) => 'ID:' + id).join(',')})` : ''}`,
    ),
  }));

  try {
    const summarized = await callBatchSummarizeMemories(ep, items, fb, llmCfg.boardLanguageMode);
    let count = 0;
    for (const t of tasks.slice(0, 12)) {
      const nextSum = summarized[t.key];
      if (nextSum) {
        t.bucket.summary = nextSum;
        t.bucket.entries = t.bucket.entries.slice(-2);
        count++;
      }
    }
    return count;
  } catch {
    return 0;
  }
}

/**
 * Rolling auto-summarization of older PUBLIC posts (strictly isolated from DM notes/docs/secretRolls).
 * Triggers automatically whenever ≥15 newly slid-out public floors accumulate, or manually with force=true.
 */
async function maybeUpdatePublicRecap(
  thread: Thread,
  llmCfg: LlmRegistryConfig,
  force = false,
): Promise<{ updated: boolean; note?: string }> {
  const total = thread.posts.length;
  const targetUpTo = force ? total : Math.max(0, total - 10);
  const prevUpTo = thread.publicRecap?.coveredUpToFloor || 0;

  if (!force) {
    if (total < 20 || targetUpTo - prevUpTo < 15) return { updated: false };
  } else if (total < 2) {
    return { updated: false, note: '楼层过少，暂无需总结' };
  }

  const fallbackFirst = llmCfg.providers.find(
    (p) => isProviderConfigured(p) && Boolean(resolveProviderModel(p)),
  );
  const ep =
    resolveExternalEndpoint(llmCfg, llmCfg.routing.defaultRegular) ||
    resolveExternalEndpoint(llmCfg, llmCfg.routing.defaultCrowd) ||
    resolveFallbackEndpoint(llmCfg) ||
    (fallbackFirst
      ? resolveExternalEndpoint(llmCfg, {
          kind: 'external',
          providerId: fallbackFirst.id,
          model: resolveProviderModel(fallbackFirst),
        })
      : null);
  if (!ep) return { updated: false, note: '尚未配置外部 API，无法自动总结前情提要' };

  const startFloor = force ? 1 : prevUpTo + 1;
  const slicePosts = thread.posts.filter((p) => p.num >= startFloor && p.num <= targetUpTo);
  if (slicePosts.length === 0) return { updated: false };

  // Build compact public-only transcript (strip AA blocks, keep DM posts richer than chumin chatter)
  const isJa = llmCfg.boardLanguageMode === 'ja_2ch';
  const chunkLines: string[] = [];
  let charBudget = 6000;
  let lastIncludedFloor = prevUpTo;
  for (const p of slicePosts) {
    const clean = stripAaForSnippet(p.content, isJa);
    const maxLen = p.role === 'dm' ? 320 : 110;
    const clipped = clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
    const roleTag = p.role === 'dm' ? (isJa ? '>>1' : '导游') : `ID:${p.userId}`;
    const line = `#${p.num}[${roleTag}] ${clipped}`;
    if (charBudget - line.length < 0 && chunkLines.length > 0) break;
    chunkLines.push(line);
    charBudget -= line.length;
    lastIncludedFloor = p.num;
  }

  try {
    const fb = resolveFallbackEndpoint(llmCfg);
    const prevText = force ? '' : thread.publicRecap?.text || '';
    const recapText = await callSummarizePublicRecap(
      ep,
      thread.title,
      prevText,
      chunkLines.join('\n'),
      fb,
      llmCfg.boardLanguageMode,
    );
    if (!recapText) return { updated: false, note: '模型返回空摘要' };
    const coveredFloor = Math.max(prevUpTo, lastIncludedFloor);
    thread.publicRecap = {
      text: recapText,
      coveredUpToFloor: coveredFloor,
      updatedAt: now2chTimestamp(),
    };
    return { updated: true, note: `已更新公开前情提要（至 #${coveredFloor} 楼）` };
  } catch (err) {
    return { updated: false, note: `前情提要总结失败：${err instanceof Error ? err.message : String(err)}` };
  }
}

/**
 * Execute all external-routed members (Regulars with their own provider/model + External Crowd Batch).
 * Native-routed members are left for the Antigravity main conversation to dispatch using native quota.
 */
async function executeExternalWave(
  store: StoreData,
  thread: Thread,
  llmCfg: LlmRegistryConfig,
  maxRegulars?: number,
  forceExternal?: { providerId: string; model?: string },
): Promise<{
  createdNums: number[];
  hitAnkaFloors: number[];
  summaryLines: string[];
  lifecycleNote: string;
  fallbackCount: number;
  skippedNativeCount: number;
  errors: string[];
}> {
  const effectiveCfg: LlmRegistryConfig = forceExternal
    ? {
        ...llmCfg,
        routing: {
          ...llmCfg.routing,
          defaultRegular: { kind: 'external', providerId: forceExternal.providerId, model: forceExternal.model },
          defaultCrowd: { kind: 'external', providerId: forceExternal.providerId, model: forceExternal.model },
        },
      }
    : llmCfg;
  const plan = buildWavePlan(store, thread, effectiveCfg, maxRegulars);
  const allMembers = plan.waves.flatMap((w) => w.members);
  const externalRegulars = forceExternal
    ? allMembers
        .filter((m) => m.kind === 'regular')
        .map((m) => ({ ...m, executor: 'external' as const, providerId: forceExternal.providerId, model: forceExternal.model }))
    : allMembers.filter((m) => m.kind === 'regular' && m.executor === 'external');
  const rawCrowd = forceExternal
    ? allMembers.find((m) => m.kind === 'crowd_batch')
    : allMembers.find((m) => m.kind === 'crowd_batch' && m.executor === 'external');
  const externalCrowd = rawCrowd
    ? forceExternal
      ? { ...rawCrowd, executor: 'external' as const, providerId: forceExternal.providerId, model: forceExternal.model }
      : rawCrowd
    : undefined;
  const skippedNativeCount = forceExternal ? 0 : allMembers.filter((m) => m.executor === 'native').length;

  const createdNums: number[] = [];
  const hitAnkaFloors: number[] = [];
  const summaryLines: string[] = [];
  const errors: string[] = [];
  const appearedIds = new Set<string>();
  let fallbackCount = 0;
  let virtualMs = Date.now();

  const langMode: BoardLanguageMode = llmCfg.boardLanguageMode || 'zh_board';
  const sceneHints = detectSceneHints(thread, langMode);

  // Pre-generate batch crowd replies once if crowd is routed to external
  let crowdQueue: string[] = [];
  if (externalCrowd && externalCrowd.crowdCount && externalCrowd.providerId) {
    const crowdEp = resolveExternalEndpoint(llmCfg, {
      kind: 'external',
      providerId: externalCrowd.providerId,
      model: externalCrowd.model,
    });
    if (crowdEp) {
      const pubNow = formatPublicThreadText(thread, {
        compactWindow: true,
        recentCount: 15,
        stripAa: true,
        langMode,
      });
      const fb = resolveFallbackEndpoint(llmCfg, externalCrowd.providerId);
      try {
        crowdQueue = await callCrowdBatch(crowdEp, pubNow, externalCrowd.crowdCount, fb, sceneHints.crowd, langMode);
      } catch (err) {
        crowdQueue = [];
        errors.push(`路人群演失败: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  const pushCrowdPosts = (take: number) => {
    for (let i = 0; i < take && crowdQueue.length > 0; i++) {
      const reply = crowdQueue.shift()!;
      virtualMs += crypto.randomInt(3000, 14000);
      const num = thread.posts.length + 1;
      const ts = format2chTimestamp(new Date(virtualMs));
      thread.posts.push({
        num,
        role: 'chumin',
        name: '以下、名無しにかわりましてVIPがお送りします',
        userId: makeAnonId(undefined, thread.id),
        executor: 'external_crowd',
        timestamp: ts,
        content: reply,
      });
      createdNums.push(num);
      summaryLines.push(`#${num}(路人): ${reply.slice(0, 40).replace(/\n/g, ' ')}`);
      if (
        thread.activeAnka &&
        thread.activeAnka.status === 'open' &&
        thread.activeAnka.mode === 'floor' &&
        thread.activeAnka.targetFloors.includes(num)
      ) {
        hitAnkaFloors.push(num);
      }
    }
  };

  if (crowdQueue.length >= 2) {
    pushCrowdPosts(crypto.randomInt(1, 3));
  }

  for (let i = 0; i < externalRegulars.length; i += 2) {
    const batch = externalRegulars.slice(i, i + 2);
    const publicText = formatPublicThreadText(thread, {
      compactWindow: true,
      recentCount: 15,
      stripAa: true,
      langMode,
    });

    const results = await Promise.all(
      batch.map(async (m) => {
        const ep = resolveExternalEndpoint(llmCfg, {
          kind: 'external',
          providerId: m.providerId,
          model: m.model,
        });
        if (!ep) return null;
        const fb = resolveFallbackEndpoint(llmCfg, m.providerId);
        const sysPrompt =
          langMode === 'ja_2ch'
            ? `あなたはこの 2ch/5ch やる夫スレを見ている普通の匿名住民（名無し）。1件の短い日本語レス（1〜3文）のみ出力し、名前や前置き・説明は書かない。${JA_2CH_ETIQUETTE}`
            : `你是正在逛这个中文匿名版（A岛/X岛/贴吧）讨论串的普通网友。只输出 1 条回帖正文（1~3 句），不加前缀或解释。${ZH_BOARD_ETIQUETTE}`;
        const userParts =
          langMode === 'ja_2ch'
            ? [`あなたの性格・傾向：${m.archetype}`]
            : [`你的性格倾向：${m.archetype}`];
        if (m.memoryHint) userParts.push(langMode === 'ja_2ch' ? `記憶：\n${m.memoryHint}` : `记忆：\n${m.memoryHint}`);
        if (sceneHints.regular) userParts.push(sceneHints.regular);
        userParts.push(publicText);

        try {
          const { text, usedFallback } = await callEndpointWithRetry(ep, sysPrompt, userParts.join('\n\n'), {
            maxTokens: 200,
            fallback: fb,
          });
          if (usedFallback) fallbackCount++;
          return { member: m, reply: text };
        } catch (err) {
          errors.push(`${m.handle}失败: ${err instanceof Error ? err.message : String(err)}`);
          return null;
        }
      }),
    );

    const recentPublicIds = thread.posts
      .slice(-8)
      .filter((p) => (p.role === 'chumin' && p.personaId) || (p.role === 'dm' && p.userId))
      .map((p) => p.userId)
      .filter(Boolean);

    for (const item of results) {
      if (!item) continue;
      const { member, reply } = item;
      virtualMs += crypto.randomInt(5000, 20000);
      const regular = member.persona_id
        ? store.chuminPool.find((r) => r.id === member.persona_id)
        : undefined;
      const num = thread.posts.length + 1;
      const ts = format2chTimestamp(new Date(virtualMs));

      thread.posts.push({
        num,
        role: 'chumin',
        name: regular?.displayName || '以下、名無しにかわりましてVIPがお送りします',
        trip: regular?.trip,
        userId: regular ? regular.publicId : makeAnonId(undefined, thread.id),
        personaId: regular?.id,
        executor: 'external_regular',
        timestamp: ts,
        content: reply,
      });

      if (regular) {
        appearedIds.add(regular.id);
        recordRegularMemory(regular, thread.id, thread.title, reply, recentPublicIds, ts);
        recentPublicIds.push(regular.publicId);
      }

      createdNums.push(num);
      summaryLines.push(`#${num}(${member.handle}): ${reply.slice(0, 42).replace(/\n/g, ' ')}`);

      if (
        thread.activeAnka &&
        thread.activeAnka.status === 'open' &&
        thread.activeAnka.mode === 'floor' &&
        thread.activeAnka.targetFloors.includes(num)
      ) {
        hitAnkaFloors.push(num);
      }
    }

    if (crowdQueue.length > 0) {
      pushCrowdPosts(1);
    }
  }

  if (crowdQueue.length > 0) {
    pushCrowdPosts(crowdQueue.length);
  }

  const life = runDynamicLifecycle(store.chuminPool, appearedIds, {
    heat: plan.heat,
    threadTitle: thread.title,
    maxPoolSize: llmCfg.maxRegularPoolSize,
  });
  const compressedCount = await maybeCompressRegularMemories(store, llmCfg, false);
  const recapRes = await maybeUpdatePublicRecap(thread, llmCfg, false);
  let translatedCount = 0;
  if (langMode === 'ja_2ch' && createdNums.length > 0) {
    const trRes = await translatePostsBatch(thread, createdNums, llmCfg);
    translatedCount = trRes.translatedCount;
  }
  const lifeParts: string[] = [];
  if (life.joined.length) lifeParts.push(`新常驻加入：${life.joined.join('、')}`);
  if (life.retired.length) lifeParts.push(`休眠退坑：${life.retired.join('、')}`);
  if (life.returned.length) lifeParts.push(`失踪人口回归：${life.returned.join('、')}`);
  if (life.evicted.length) lifeParts.push(`满上限清理：${life.evicted.join('、')}`);
  if (compressedCount > 0) lifeParts.push(`自动精简${compressedCount}位常驻记忆`);
  if (recapRes.updated) lifeParts.push(`更新公开前情提要`);
  if (translatedCount > 0) lifeParts.push(`批量翻译${translatedCount}楼`);

  thread.updatedAt = now2chTimestamp();
  saveStore(store);

  return {
    createdNums,
    hitAnkaFloors,
    summaryLines,
    lifecycleNote: lifeParts.join('；'),
    fallbackCount,
    skippedNativeCount,
    errors,
  };
}

// ---------------------------------------------------------------------------
// MCP Server setup
// ---------------------------------------------------------------------------
const APP_URI = 'ui://anka-2ch/board.html';

const PANE_META = {
  ui: { resourceUri: APP_URI },
  'com.google.antigravity/ui': {
    entrypoints: [
      { type: 'aux_pane', title: '2ch 安价跑团' },
      { type: 'global', title: '2ch 安价跑团' },
    ],
  },
};

const APP_ONLY_META = {
  ui: { visibility: ['app'] as const },
};

const server = new McpServer({
  name: 'anka-2ch',
  version: '0.5.0',
});

// Mirror all registered MCP tools for the built-in local HTTP Web UI bridge
interface RegisteredHttpTool {
  schema?: z.ZodTypeAny;
  handler: (args: Record<string, unknown>) => Promise<unknown>;
}
const httpToolRegistry = new Map<string, RegisteredHttpTool>();
const origRegisterTool = server.registerTool.bind(server);
(server as unknown as { registerTool: (...args: unknown[]) => unknown }).registerTool = (
  ...rawArgs: unknown[]
) => {
  const [name, config, handler] = rawArgs as [
    string,
    { inputSchema?: Record<string, z.ZodTypeAny> },
    (args: Record<string, unknown>) => Promise<unknown>,
  ];
  const schema = config?.inputSchema ? z.object(config.inputSchema) : undefined;
  httpToolRegistry.set(name, { schema, handler });
  return (origRegisterTool as (...a: unknown[]) => unknown)(...rawArgs);
};

server.resource(
  'anka-2ch-board',
  APP_URI,
  {
    description: '2ch 安价跑团交互界面',
    mimeType: 'text/html;profile=mcp-app',
  },
  async () => {
    let html = '<!doctype html><html><body><h3>board.html not built yet</h3></body></html>';
    if (fs.existsSync(UI_HTML_PATH)) {
      html = fs.readFileSync(UI_HTML_PATH, 'utf8');
    }
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: 'text/html;profile=mcp-app',
          text: html,
          _meta: { ui: { prefersBorder: false } },
        },
      ],
    };
  },
);

// ---------------------------------------------------------------------------
// Model-facing Tools
// ---------------------------------------------------------------------------

server.registerTool(
  'open_board',
  {
    title: '2ch 安价跑团面板',
    description: '打开或刷新 2ch 安价跑团面板（含告示板目录与串内视图）。',
    inputSchema: { thread_id: z.string().optional() },
    _meta: PANE_META,
  },
  async ({ thread_id }) => {
    const store = loadStore();
    if (thread_id && store.threads[thread_id]) {
      store.activeThreadId = thread_id;
      saveStore(store);
    }
    const uiState = buildUiState(store, thread_id);
    const t = uiState.thread;
    const cfg = llmStore.load();
    const webHint = activeWebUrl ? `\n🌐 本地 2ch Web 面板：${activeWebUrl}` : '';
    return {
      content: [
        {
          type: 'text',
          text: `面板就绪：『${t.title}』（#${t.posts.length}楼｜共${uiState.threads.length}串｜常驻=${formatRouteLabel(cfg, cfg.routing.defaultRegular)}｜路人=${formatRouteLabel(cfg, cfg.routing.defaultCrowd)}）${webHint}`,
        },
      ],
      structuredContent: uiState as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'poll_board_events',
  {
    title: '读取 Web 面板待办指令',
    description: '读取并清空用户在本地 Web 面板中点击触发的待执行指令（供 Claude Code / Codex / dsh 等无头或 CLI 宿主轮询使用）。',
    inputSchema: { clear: z.boolean().default(true) },
  },
  async ({ clear }) => {
    const events = [...pendingHostEvents];
    if (clear) pendingHostEvents.length = 0;
    return {
      content: [
        {
          type: 'text',
          text:
            events.length > 0
              ? events.map((e) => `[${e.createdAt}] ${e.text}`).join('\n\n')
              : '当前无待处理的面板指令。',
        },
      ],
      structuredContent: { events } as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'create_thread',
  {
    title: '新建 2ch 跑团串',
    description: '创建一个新的 2ch 跑团/安价串。',
    inputSchema: {
      title: z.string().min(1),
      board: z.string().optional(),
      dm_name: z.string().optional(),
      opening_post: z.string().min(1),
      dm_notes: z.string().optional(),
    },
  },
  async ({ title, board, dm_name, opening_post, dm_notes }) => {
    const cleanTitle = title.trim();
    const cleanOpening = opening_post.trim();
    if (!cleanTitle) throw new Error('串标题不能为空');
    if (!cleanOpening) throw new Error('开篇内容不能为空');
    const llmCfg = llmStore.load();
    const isJa = llmCfg.boardLanguageMode === 'ja_2ch';
    const parsed = processPostMarkup(cleanOpening, 1, true, isJa);
    const autoZh = isJa ? await translateSingleDmPost(parsed.content, llmCfg) : undefined;

    const store = loadStore();
    const { currentAccount } = ensureAccounts(store);
    const id = `t_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
    const ts = now2chTimestamp();
    const dmName = dm_name?.trim() || (isJa ? 'スレ主' : '导游');
    const dmTrip = makeTrip(currentAccount.tripSeed || `${dmName}:${id}`);
    const thread: Thread = {
      id,
      board: board?.trim() || 'VIP・安价跑团版',
      title: cleanTitle,
      dmName,
      dmTrip,
      ownerAccountId: currentAccount.id,
      ownerMode: currentAccount.kind === 'ai' ? 'ai_dm' : 'human_dm',
      createdAt: ts,
      updatedAt: ts,
      activeAnka: parsed.openedAnka,
      dmNotes: dm_notes || '',
      secretRolls: [],
      checkpoint: null,
      posts: [],
    };
    thread.posts.push({
      num: 1,
      role: 'dm',
      name: dmName,
      trip: dmTrip,
      userId: resolveDmUserId(store, thread),
      timestamp: ts,
      content: parsed.content,
      translatedContent: autoZh || undefined,
      diceRolls: parsed.rolls.length ? parsed.rolls : undefined,
    });
    store.threads[id] = thread;
    store.activeThreadId = id;
    saveStore(store);
    return { content: [{ type: 'text', text: `已建串 [${id}]：『${thread.title}』(#1已发${autoZh ? '｜🌐 已自动独立翻译' : ''})` }] };
  },
);

server.registerTool(
  'list_threads',
  {
    title: '列出告示板所有跑团串',
    description: '列出本地保存的所有 2ch 跑团串。',
    inputSchema: {},
  },
  async () => {
    const store = loadStore();
    const lines = Object.values(store.threads)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(
        (t) =>
          `${t.id === store.activeThreadId ? '* ' : '  '}[${t.id}] (${t.board}) ${t.title} (${t.posts.length}楼${
            t.activeAnka?.status === 'open' ? ', 安价中' : ''
          })`,
      );
    return { content: [{ type: 'text', text: lines.join('\n') || '暂无串' }] };
  },
);

server.registerTool(
  'get_public_thread',
  {
    title: '按需读取公开串楼层',
    description:
      '返回公开串指定切片（不含里设定/暗骰）。支持 since_last_dm 快速定位最新导游楼及之后回复、from_floor/to_floor 按楼层范围读取、dm_only 仅看导游楼、strip_aa 折叠AA。',
    inputSchema: {
      thread_id: z.string().optional(),
      since_last_dm: z.boolean().optional(),
      dm_only: z.boolean().optional(),
      from_floor: z.number().int().min(1).optional(),
      to_floor: z.number().int().min(1).optional(),
      recent_count: z.number().int().min(1).max(60).optional(),
      compact_window: z.boolean().optional(),
      strip_aa: z.boolean().optional(),
    },
  },
  async ({
    thread_id,
    since_last_dm = false,
    dm_only = false,
    from_floor,
    to_floor,
    recent_count = 10,
    compact_window = true,
    strip_aa = true,
  }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const langMode = llmStore.load().boardLanguageMode;
    return {
      content: [
        {
          type: 'text',
          text: formatPublicThreadText(thread, {
            compactWindow: compact_window,
            recentCount: recent_count,
            fromFloor: from_floor,
            toFloor: to_floor,
            sinceLastDm: since_last_dm,
            dmOnly: dm_only,
            stripAa: strip_aa,
            langMode,
          }),
        },
      ],
    };
  },
);

server.registerTool(
  'plan_chumin_wave',
  {
    title: '规划串民微波次',
    description: '按串热度与配置规划串民调度方案（含常驻人设、记忆提示与路人数量）。',
    inputSchema: {
      max_regulars: z.number().int().min(1).max(6).optional(),
      thread_id: z.string().optional(),
    },
  },
  async ({ max_regulars, thread_id }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const llmCfg = llmStore.load();
    const plan = buildWavePlan(store, thread, llmCfg, max_regulars);
    const hostProfile = getHostProfile(HOST_KIND, activeWebUrl);
    const enriched = {
      ...plan,
      host: {
        kind: hostProfile.kind,
        displayName: hostProfile.displayName,
      },
      waves: plan.waves.map((w) => ({
        ...w,
        members: w.members.map((m) => ({
          ...m,
          hostModel: m.executor === 'native' ? mapModelForHost(HOST_KIND, m.nativeModel) : undefined,
        })),
      })),
    };
    return { content: [{ type: 'text', text: JSON.stringify(enriched, null, 2) }] };
  },
);

server.registerTool(
  'run_external_chumin_wave',
  {
    title: '通过外部 API 执行串民微波次',
    description: '通过配置的外部 API 分波生成常驻与路人回复并写入公开串。',
    inputSchema: {
      max_regulars: z.number().int().min(1).max(6).optional(),
      thread_id: z.string().optional(),
    },
  },
  async ({ max_regulars, thread_id }) => {
    const llmCfg = llmStore.load();
    if (llmCfg.providers.length === 0) {
      return { content: [{ type: 'text', text: '尚未登记外部 API 提供商（请在面板「⚙️ API」添加）。' }] };
    }
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const res = await executeExternalWave(store, thread, llmCfg, max_regulars);
    const extra: string[] = [];
    if (res.hitAnkaFloors.length) extra.push(`🎯 撞线安价：>>${res.hitAnkaFloors.join(', >>')}`);
    if (res.lifecycleNote) extra.push(`🔄 生态变动：${res.lifecycleNote}`);
    if (res.fallbackCount > 0) extra.push(`🛡️ ${res.fallbackCount}次触发429降级`);
    if (res.skippedNativeCount > 0) extra.push(`⚡ 另有 ${res.skippedNativeCount} 个原生槽位待主对话派发`);
    return {
      content: [
        {
          type: 'text',
          text:
            res.createdNums.length > 0
              ? `外部 API 已写入 ${res.createdNums.length} 楼：\n${res.summaryLines.join('\n')}${extra.length ? '\n' + extra.join('｜') : ''}`
              : `本轮无分配到外部 API 的成员${extra.length ? '（' + extra.join('｜') + '）' : ''}。`,
        },
      ],
    };
  },
);

server.registerTool(
  'post_as_dm',
  {
    title: '以导游身份发帖',
    description: '以导游/职人身份发布新楼层，可附带真随机公开骰子；ja_2ch 模式下只传纯日文 content 时会自动调用独立翻译提供商生成中文译文，也可手动传入 translated_content。',
    inputSchema: {
      content: z.string().min(1),
      translated_content: z.string().optional(),
      dice_rolls: z.array(z.object({ expr: z.string(), label: z.string().optional() })).optional(),
      thread_id: z.string().optional(),
    },
  },
  async ({ content, translated_content, dice_rolls, thread_id }) => {
    const cleanContent = content.trim();
    if (!cleanContent) throw new Error('发帖内容不能为空');
    const llmCfg = llmStore.load();
    const isJa = llmCfg.boardLanguageMode === 'ja_2ch';
    const snapStore = loadStore();
    const snapThread = getThreadOrActive(snapStore, thread_id);
    const targetThreadId = snapThread.id;
    const estFloor = snapThread.posts.length + 1;
    const parsed = processPostMarkup(cleanContent, estFloor, true, isJa);
    const rolls: DiceRollRecord[] = [...parsed.rolls];
    let finalContent = parsed.content;
    if (dice_rolls && dice_rolls.length > 0) {
      const rollLines: string[] = [];
      for (const req of dice_rolls) {
        const rec = rollDiceExpr(req.expr, req.label, false);
        rolls.push(rec);
        rollLines.push(formatRollLine(rec, isJa));
      }
      finalContent = `${finalContent}\n\n${rollLines.join('\n')}`;
    }
    let finalTranslated = translated_content?.trim()
      ? mirrorMarkupToTranslation(translated_content.trim(), rolls, parsed.openedAnka)
      : undefined;
    let autoTrTag = '';
    if (!finalTranslated && isJa) {
      const autoZh = await translateSingleDmPost(finalContent, llmCfg);
      if (autoZh) {
        finalTranslated = autoZh;
        autoTrTag = '｜🌐 已自动独立翻译';
      }
    }
    // Reload latest store after async translation to prevent concurrent write clobbering
    const store = loadStore();
    ensureAccounts(store);
    const thread = getThreadOrActive(store, targetThreadId);
    const dmFloor = thread.posts.length + 1;
    if (parsed.openedAnka && parsed.openedAnka.openedAtPost !== dmFloor) {
      const delta = dmFloor - parsed.openedAnka.openedAtPost;
      parsed.openedAnka.openedAtPost = dmFloor;
      parsed.openedAnka.targetFloors = parsed.openedAnka.targetFloors.map((f) => f + delta);
    }
    const ts = now2chTimestamp();
    const dmUserId = resolveDmUserId(store, thread);
    const post: Post = {
      num: dmFloor,
      role: 'dm',
      name: thread.dmName,
      trip: thread.dmTrip,
      userId: dmUserId,
      timestamp: ts,
      content: finalContent,
      translatedContent: finalTranslated,
      diceRolls: rolls.length ? rolls : undefined,
    };
    thread.posts.push(post);
    if (parsed.openedAnka) thread.activeAnka = parsed.openedAnka;
    const ownerAiUser = store.chuminPool.find((r) => r.id === thread.ownerAccountId);
    if (ownerAiUser) {
      const recentPublicIds = thread.posts
        .slice(-12)
        .filter((p) => p.role === 'chumin' && p.userId)
        .map((p) => p.userId);
      recordRegularMemory(
        ownerAiUser,
        thread.id,
        thread.title,
        stripAaForSnippet(finalContent, isJa),
        recentPublicIds,
        ts,
      );
    }
    thread.updatedAt = ts;
    saveStore(store);
    return {
      content: [
        {
          type: 'text',
          text: `DM 已发 #${post.num}${rolls.length ? '｜' + rolls.map((r) => formatRollLine(r, isJa)).join(' ') : ''}${autoTrTag}`,
        },
      ],
    };
  },
);

server.registerTool(
  'batch_post_chumin',
  {
    title: '批量写入串民回复',
    description: '写入原生子代理生成的串民回复并更新记忆。',
    inputSchema: {
      posts: z
        .array(
          z.object({
            content: z.string().min(1),
            persona_id: z.string().nullable().optional(),
            name: z.string().optional(),
          }),
        )
        .min(1)
        .max(15),
      thread_id: z.string().optional(),
      is_final_wave: z.boolean().optional(),
    },
  },
  async ({ posts: incoming, thread_id, is_final_wave = true }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const createdNums: number[] = [];
    const hitAnkaFloors: number[] = [];
    const appearedIds = new Set<string>();
    const recentPublicIds = thread.posts
      .slice(-8)
      .filter((p) => (p.role === 'chumin' && p.personaId) || (p.role === 'dm' && p.userId))
      .map((p) => p.userId)
      .filter(Boolean);

    let virtualMs = Date.now();
    for (const item of incoming) {
      virtualMs += crypto.randomInt(4000, 20000);
      const matched = item.persona_id
        ? store.chuminPool.find((p) => p.id === item.persona_id)
        : undefined;
      // Guard: never allow a thread's own AI DM user to post as a regular chumin in their own thread
      const regular = matched && matched.id !== thread.ownerAccountId ? matched : undefined;
      const num = thread.posts.length + 1;
      const ts = format2chTimestamp(new Date(virtualMs));
      const cleanText = decodeHtmlEntities(item.content).trim();
      if (!cleanText) continue;
      thread.posts.push({
        num,
        role: 'chumin',
        name: item.name?.trim() || regular?.displayName || '以下、名無しにかわりましてVIPがお送りします',
        trip: regular?.trip,
        userId: regular ? regular.publicId : makeAnonId(undefined, thread.id),
        personaId: regular?.id,
        executor: 'native',
        timestamp: ts,
        content: cleanText,
      });
      createdNums.push(num);
      if (regular) {
        appearedIds.add(regular.id);
        recordRegularMemory(regular, thread.id, thread.title, cleanText, recentPublicIds, ts);
        recentPublicIds.push(regular.publicId);
      }
      if (
        thread.activeAnka &&
        thread.activeAnka.status === 'open' &&
        thread.activeAnka.mode === 'floor' &&
        thread.activeAnka.targetFloors.includes(num)
      ) {
        hitAnkaFloors.push(num);
      }
    }

    const llmCfgForMaint = llmStore.load();
    if (is_final_wave) {
      const recentText = thread.posts
        .slice(-8)
        .map((p) => p.content)
        .join('\n');
      const hasOpenAnka = Boolean(thread.activeAnka && thread.activeAnka.status === 'open');
      const heat = evaluateThreadHeat(recentText, hasOpenAnka);
      runDynamicLifecycle(store.chuminPool, appearedIds, {
        heat,
        threadTitle: thread.title,
        maxPoolSize: llmCfgForMaint.maxRegularPoolSize,
      });
      await maybeCompressRegularMemories(store, llmCfgForMaint, false);
      await maybeUpdatePublicRecap(thread, llmCfgForMaint, false);
    }
    let trMsg = '';
    if (llmCfgForMaint.boardLanguageMode === 'ja_2ch' && createdNums.length > 0) {
      const trRes = await translatePostsBatch(thread, createdNums, llmCfgForMaint);
      if (trRes.translatedCount > 0) trMsg = `｜🌐 已批量翻译 ${trRes.translatedCount} 楼`;
    }
    thread.updatedAt = now2chTimestamp();
    saveStore(store);

    const range =
      createdNums.length === 1
        ? `#${createdNums[0]}`
        : `#${createdNums[0]}~#${createdNums[createdNums.length - 1]}`;
    const hitMsg = hitAnkaFloors.length ? `｜🎯 撞线安价 >>${hitAnkaFloors.join(', >>')}` : '';
    return { content: [{ type: 'text', text: `已写入 ${createdNums.length} 楼 (${range})${trMsg}${hitMsg}` }] };
  },
);

server.registerTool(
  'roll_dice',
  {
    title: '真随机投骰（明骰/暗骰）',
    description: '密码学真随机投骰。secret=true 为导游暗骰。',
    inputSchema: {
      expr: z.string(),
      label: z.string().optional(),
      secret: z.boolean().optional(),
      thread_id: z.string().optional(),
    },
  },
  async ({ expr, label, secret = true, thread_id }) => {
    const store = loadStore();
    ensureAccounts(store);
    const thread = getThreadOrActive(store, thread_id);
    const isJa = llmStore.load().boardLanguageMode === 'ja_2ch';
    const rec = rollDiceExpr(expr, label, secret);
    if (secret) thread.secretRolls.push(rec);
    else {
      thread.posts.push({
        num: thread.posts.length + 1,
        role: 'dm',
        name: thread.dmName,
        trip: thread.dmTrip,
        userId: resolveDmUserId(store, thread),
        timestamp: now2chTimestamp(),
        content: formatRollLine(rec, isJa),
        diceRolls: [rec],
      });
    }
    thread.updatedAt = now2chTimestamp();
    saveStore(store);
    return { content: [{ type: 'text', text: `${secret ? '[暗骰]' : '[明骰]'} ${formatRollLine(rec, isJa)}` }] };
  },
);

server.registerTool(
  'roll_anko_table',
  {
    title: '安科选项表掷骰',
    description: '发布选项表并用真随机 1dN 掷骰决定结果。',
    inputSchema: {
      title: z.string(),
      options: z.array(z.string().min(1)).min(2).max(20),
      include_crit_slot: z.boolean().optional(),
      thread_id: z.string().optional(),
    },
  },
  async ({ title, options, include_crit_slot = false, thread_id }) => {
    const store = loadStore();
    ensureAccounts(store);
    const thread = getThreadOrActive(store, thread_id);
    const isJa = llmStore.load().boardLanguageMode === 'ja_2ch';
    const finalOptions = include_crit_slot
      ? [...options, isJa ? '【クリティカル / ファンブル！】' : '【大成功 / 大失败！】']
      : [...options];
    const rec = rollDiceExpr(`1d${finalOptions.length}`, title, false);
    const picked = finalOptions[rec.total - 1];
    const lines = [
      isJa ? `【ダイス表】${title}` : `【安科选项】${title}`,
      ...finalOptions.map((opt, idx) => `${idx + 1}. ${opt}`),
      '',
      formatRollLine(rec, isJa),
      isJa ? `👉 結果：【${rec.total}. ${picked}】` : `👉 结果：【${rec.total}. ${picked}】`,
    ];
    let critFollowup: DiceRollRecord | undefined;
    let critShort = '';
    if (include_crit_slot && rec.total === finalOptions.length) {
      critFollowup = rollDiceExpr('1d2', isJa ? 'クリティカル(1)/ファンブル(2)' : '大成功(1)/大失败(2)判定', false);
      lines.push(formatRollLine(critFollowup, isJa));
      critShort = critFollowup.total === 1 ? ' → ★大成功' : ' → ★大失败';
      lines.push(
        critFollowup.total === 1
          ? isJa
            ? '🔥 判定結果：★ クリティカル！！'
            : '🔥 判定结果：★ 大成功！！'
          : isJa
            ? '💀 判定結果：★ ファンブル！！'
            : '💀 判定结果：★ 大失败！！',
      );
    }
    const ts = now2chTimestamp();
    const post: Post = {
      num: thread.posts.length + 1,
      role: 'dm',
      name: thread.dmName,
      trip: thread.dmTrip,
      userId: resolveDmUserId(store, thread),
      timestamp: ts,
      content: lines.join('\n'),
      diceRolls: critFollowup ? [rec, critFollowup] : [rec],
    };
    thread.posts.push(post);
    thread.updatedAt = ts;
    saveStore(store);
    return { content: [{ type: 'text', text: `#${post.num} 安科结果：${rec.total}. ${picked}${critShort}` }] };
  },
);

server.registerTool(
  'start_anka',
  {
    title: '发起 2ch 安价',
    description: '发起一次 2ch 安价（floor=下N楼，free_pick=自由抽楼，vote=固定选项投票安价，票多胜出）。',
    inputSchema: {
      prompt: z.string().min(1),
      mode: z.enum(['floor', 'free_pick', 'vote']).default('floor'),
      offset: z.number().int().min(1).max(20).optional(),
      options: z.array(z.string().min(1)).min(2).max(20).optional(),
      thread_id: z.string().optional(),
    },
  },
  async ({ prompt, mode, offset = 3, options, thread_id }) => {
    const store = loadStore();
    ensureAccounts(store);
    const thread = getThreadOrActive(store, thread_id);
    const isJa = llmStore.load().boardLanguageMode === 'ja_2ch';
    const ts = now2chTimestamp();
    const dmFloor = thread.posts.length + 1;
    const cleanOptions =
      mode === 'vote'
        ? (options || []).map((s) => s.replace(/^\d+\s*[.、)）:：]\s*/, '').trim()).filter(Boolean)
        : undefined;
    if (mode === 'vote' && (!cleanOptions || cleanOptions.length < 2)) {
      throw new Error('投票安价 (mode="vote") 需要至少提供 2 个固定选项 (options)');
    }
    const targetFloors = mode === 'floor' ? [dmFloor + offset] : [];
    const anka: ActiveAnka = {
      id: crypto.randomBytes(4).toString('hex'),
      prompt: prompt.trim(),
      mode,
      options: cleanOptions,
      targetFloors,
      openedAtPost: dmFloor,
      status: 'open',
    };
    const banner = buildAnkaAnnouncement(anka, offset, isJa);
    thread.posts.push({
      num: dmFloor,
      role: 'dm',
      name: thread.dmName,
      trip: thread.dmTrip,
      userId: resolveDmUserId(store, thread),
      timestamp: ts,
      content: banner,
    });
    thread.activeAnka = anka;
    thread.updatedAt = ts;
    saveStore(store);
    return {
      content: [
        {
          type: 'text',
          text: `#${dmFloor} 已发安价『${anka.prompt}』${
            mode === 'vote'
              ? `（投票安价，共 ${cleanOptions!.length} 个选项）`
              : mode === 'floor'
                ? `，目标 >>${targetFloors[0]}`
                : '（自由抽楼）'
          }`,
        },
      ],
    };
  },
);

function parseVoteChoice(content: string, options: string[]): number | null {
  const maxOpt = options.length;
  const cleaned = content
    .replace(/```aa[\s\S]*?```/g, ' ')
    .replace(/>>\d+(?:-\d+)?/g, ' ')
    .replace(/#\d+/g, ' ')
    .replace(/\b\d+d\d+(?:[+-]\d+)?\b/gi, ' ');

  const patterns = [
    /(?:投给?|选择?|选|支持|赞成|押|买|走|冲|投票|選ぶ|選択|pick|vote)\s*(?:第)?\s*([1-9]\d?)(?!\d)/i,
    /(?<![\d])([1-9]\d?)\s*(?:号|项|选项|票|番|一択|推し|択|に投票|にする|希望|で(?:いい|頼む|行く|お願)?|だな|かな)/,
    /^\s*([1-9]\d?)(?:\s|$|[.,，。!！、])/,
  ];
  for (const re of patterns) {
    const m = cleaned.match(re);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n >= 1 && n <= maxOpt) return n - 1;
    }
  }

  // Fallback: unique substring match against option text (>= 3 chars)
  const lower = cleaned.toLowerCase();
  const matchedIdxs: number[] = [];
  options.forEach((opt, idx) => {
    const key = opt.trim().toLowerCase();
    if (key.length >= 3 && lower.includes(key.slice(0, Math.min(key.length, 8)))) {
      matchedIdxs.push(idx);
    }
  });
  if (matchedIdxs.length === 1) return matchedIdxs[0];
  return null;
}

function resolveAnkaCore(store: StoreData, thread: Thread, winner_floor?: number, note?: string): string {
  const anka = thread.activeAnka;
  if (!anka || anka.status !== 'open') return '无进行中的安价';
  ensureAccounts(store);
  const isJa = llmStore.load().boardLanguageMode === 'ja_2ch';
  const dmUid = resolveDmUserId(store, thread);

  // Vote-based Anka: tally votes per unique userId and pick the highest-voted option (tie-break via true RNG)
  if (anka.mode === 'vote' && anka.options && anka.options.length >= 2) {
    const candidates = thread.posts.filter((p) => p.num > anka.openedAtPost && p.role === 'chumin');
    const voterChoice = new Map<string, { optIdx: number; floor: number }>();
    for (const p of candidates) {
      const idx = parseVoteChoice(p.content, anka.options);
      if (idx !== null) {
        voterChoice.set(p.userId, { optIdx: idx, floor: p.num });
      }
    }
    if (voterChoice.size === 0) {
      throw new Error('暂无识别到有效投票（请串民在回复中写明「投1」「选2」等选项编号）');
    }

    const counts = new Array<number>(anka.options.length).fill(0);
    for (const v of voterChoice.values()) {
      counts[v.optIdx]++;
    }
    const maxVotes = Math.max(...counts);
    const topIndices = counts
      .map((c, idx) => (c === maxVotes ? idx : -1))
      .filter((idx) => idx >= 0);

    let winnerIdx = topIndices[0];
    let tieRoll: DiceRollRecord | undefined;
    let tieLine = '';
    if (topIndices.length > 1) {
      tieRoll = rollDiceExpr(`1d${topIndices.length}`, isJa ? '同票抽選' : '投票安价平票抽签', false);
      winnerIdx = topIndices[tieRoll.total - 1];
      const tiedLabels = topIndices.map((i) => (isJa ? `${i + 1}番` : `${i + 1}号`)).join(' / ');
      tieLine = isJa
        ? `⚖️ 同票のため抽選（${tiedLabels} が各 ${maxVotes} 票）：\n${formatRollLine(tieRoll, true)}`
        : `⚖️ 最高票平局（${tiedLabels} 均为 ${maxVotes} 票），真随机抽签决胜：\n${formatRollLine(tieRoll, false)}`;
    }

    anka.status = 'resolved';
    anka.winnerOptionIndex = winnerIdx;
    anka.voteCounts = counts;
    anka.resolvedNote = note;

    const ts = now2chTimestamp();
    const rankingLines = anka.options.map((opt, idx) => {
      const crown = idx === winnerIdx ? ' 👑' : '';
      return `- ${idx + 1}. ${opt}：${counts[idx]} ${isJa ? '票' : '票'}${crown}`;
    });

    const summaryText = (
      isJa
        ? [
            `【🗳️ 投票安価決定】『${anka.prompt}』`,
            `集計結果（有効投票 ${voterChoice.size} 件）：`,
            ...rankingLines,
            tieLine || null,
            '',
            `👉 採用：【${winnerIdx + 1}. ${anka.options[winnerIdx]}】（${counts[winnerIdx]} 票）`,
            note ? `\n>>1：${note}` : null,
          ]
        : [
            `【🗳️ 投票安价结算】『${anka.prompt}』`,
            `计票统计（共 ${voterChoice.size} 位有效投票）：`,
            ...rankingLines,
            tieLine || null,
            '',
            `👉 最终胜出：【${winnerIdx + 1}. ${anka.options[winnerIdx]}】（${counts[winnerIdx]} 票）`,
            note ? `\n导游：${note}` : null,
          ]
    )
      .filter((x) => x !== null)
      .join('\n');

    thread.posts.push({
      num: thread.posts.length + 1,
      role: 'dm',
      name: thread.dmName,
      trip: thread.dmTrip,
      userId: dmUid,
      timestamp: ts,
      content: summaryText,
      diceRolls: tieRoll ? [tieRoll] : undefined,
    });
    thread.updatedAt = ts;
    saveStore(store);
    return summaryText;
  }

  let chosenFloor = winner_floor;
  let rollLine = '';
  if (chosenFloor !== undefined) {
    if (chosenFloor <= anka.openedAtPost) {
      throw new Error(`指定的楼层 >>${chosenFloor} 早于本次安价开启楼层（>>${anka.openedAtPost}）`);
    }
  } else {
    if (anka.mode === 'floor' && anka.targetFloors.length > 0) {
      const target = anka.targetFloors[0];
      if (!thread.posts.some((p) => p.num === target)) {
        throw new Error(`尚未到达目标楼层 >>${target}（当前 #${thread.posts.length} 楼）`);
      }
      chosenFloor = target;
    } else {
      const candidates = thread.posts.filter((p) => p.num > anka.openedAtPost && p.role === 'chumin');
      if (candidates.length === 0) throw new Error('暂无有效回复参与本次安价');
      const rec = rollDiceExpr(`1d${candidates.length}`, isJa ? '安価抽選' : '安价抽楼', false);
      chosenFloor = candidates[rec.total - 1].num;
      rollLine = `${formatRollLine(rec, isJa)}\n`;
    }
  }

  const winPost = thread.posts.find((p) => p.num === chosenFloor);
  if (!winPost) throw new Error(`找不到 #${chosenFloor} 楼`);

  winPost.ankaWinner = true;
  anka.status = 'resolved';
  anka.winnerFloor = chosenFloor;
  anka.resolvedNote = note;

  const ts = now2chTimestamp();

  if (winPost.personaId) {
    const reg = store.chuminPool.find((r) => r.id === winPost.personaId);
    if (reg) reg.activityScore = Math.min(100, reg.activityScore + 20);
  }

  const summaryText = (
    isJa
      ? [
          `【🎯 安価決定】『${anka.prompt}』`,
          rollLine ? rollLine.trim() : null,
          `当選レス：>>${chosenFloor}（ID:${winPost.userId}）`,
          `内容：「${winPost.content.slice(0, 140).replace(/\n/g, ' ')}」`,
          note ? `\n>>1：${note}` : null,
        ]
      : [
          `【🎯 安价结算】『${anka.prompt}』`,
          rollLine ? rollLine.trim() : null,
          `中奖楼层：>>${chosenFloor}（ID:${winPost.userId}）`,
          `中奖内容：「${winPost.content.slice(0, 140).replace(/\n/g, ' ')}」`,
          note ? `\n导游：${note}` : null,
        ]
  )
    .filter(Boolean)
    .join('\n');

  thread.posts.push({
    num: thread.posts.length + 1,
    role: 'dm',
    name: thread.dmName,
    trip: thread.dmTrip,
    userId: dmUid,
    timestamp: ts,
    content: summaryText,
  });
  thread.updatedAt = ts;
  saveStore(store);
  return summaryText;
}

server.registerTool(
  'resolve_anka',
  {
    title: '结算当前安价',
    description: '结算进行中的安价（抢楼/投票/自由抽楼），并公布中奖结果。',
    inputSchema: {
      winner_floor: z.number().int().optional(),
      note: z.string().optional(),
      thread_id: z.string().optional(),
    },
  },
  async ({ winner_floor, note, thread_id }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    try {
      const msg = resolveAnkaCore(store, thread, winner_floor, note);
      return { content: [{ type: 'text', text: msg }] };
    } catch (err) {
      return { content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }] };
    }
  },
);

server.registerTool(
  'get_dm_notes',
  {
    title: '读取导游里设定总览与暗骰',
    description: '读取仅导游可见的速记笔记、资料库档案目录、暗骰日志与存档节点。详细档案请调 get_dm_doc 按需读取。',
    inputSchema: { thread_id: z.string().optional() },
  },
  async ({ thread_id }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const docs = ensureDmDocs(thread);
    const parts: string[] = [`# 串 [${thread.id}]：${thread.title}（共 ${thread.posts.length} 楼）`];
    if (thread.checkpoint) {
      parts.push(
        `\n## 最近 /compact 节点（#${thread.checkpoint.atPost}楼｜${thread.checkpoint.savedAt}）\n- 主线摘要：${thread.checkpoint.summary}\n- 未回收伏笔/待办：${thread.checkpoint.openThreads}`,
      );
    }
    if (docs.length > 0) {
      parts.push(
        `\n## 里设定资料库目录（共 ${docs.length} 份，可用 get_dm_doc 按需读取）\n` +
          docs
            .map((d) => {
              const t = d.tags.length ? ` ${d.tags.map((x) => `[${x}]`).join('')}` : '';
              return `- [${d.id}] ${d.title}${t} (${d.content.length}字｜${d.updatedAt})`;
            })
            .join('\n'),
      );
    }
    parts.push(`\n## 里设定速记\n${thread.dmNotes || '（空）'}`);
    if (thread.secretRolls.length > 0) {
      const recentSecret = thread.secretRolls.slice(-10);
      parts.push(
        `\n## 近期暗骰（最新 ${recentSecret.length} 条）\n` +
          recentSecret.map((r) => `- ${r.createdAt} ${formatRollLine(r)}`).join('\n'),
      );
    }
    return { content: [{ type: 'text', text: parts.join('\n') }] };
  },
);

server.registerTool(
  'list_dm_docs',
  {
    title: '列出本串里设定资料库目录',
    description: '按主串列出所有里设定档案的标题与标签目录（不含正文，省上下文），可按标签或关键字过滤。',
    inputSchema: {
      thread_id: z.string().optional(),
      tag: z.string().optional(),
      query: z.string().optional(),
    },
  },
  async ({ thread_id, tag, query }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const docs = ensureDmDocs(thread);
    const tagNorm = (tag || '').trim().replace(/^【|】$/g, '').toLowerCase();
    const qNorm = (query || '').trim().toLowerCase();
    const matched = docs.filter((d) => {
      if (tagNorm && !d.tags.some((t) => t.toLowerCase().includes(tagNorm))) return false;
      if (qNorm) {
        const hay = `${d.title}\n${d.tags.join(' ')}\n${d.content}`.toLowerCase();
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    });
    if (matched.length === 0) {
      return { content: [{ type: 'text', text: `串「${thread.title}」暂无匹配的里设定档案（共 ${docs.length} 份）。` }] };
    }
    const lines = matched.map((d) => {
      const t = d.tags.length ? ` ${d.tags.map((x) => `【${x}】`).join('')}` : '';
      return `- [${d.id}] ${d.title}${t} (${d.content.length}字｜${d.updatedAt})`;
    });
    return {
      content: [{ type: 'text', text: `串「${thread.title}」里设定档案（${matched.length}/${docs.length}）：\n${lines.join('\n')}` }],
    };
  },
);

server.registerTool(
  'get_dm_doc',
  {
    title: '查询读取里设定档案正文',
    description: '按 doc_id、标题关键字、标签或全文关键字查询本串的里设定档案正文（仅导游可见，串民不可见）。',
    inputSchema: {
      doc_id: z.string().optional(),
      title: z.string().optional(),
      tag: z.string().optional(),
      query: z.string().optional(),
      thread_id: z.string().optional(),
    },
  },
  async ({ doc_id, title, tag, query, thread_id }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const docs = ensureDmDocs(thread);
    if (docs.length === 0) {
      return { content: [{ type: 'text', text: `串「${thread.title}」里设定资料库为空。` }] };
    }
    let hits: DmDoc[] = [];
    if (doc_id) {
      const found = docs.find((d) => d.id === doc_id.trim());
      if (found) hits = [found];
    } else {
      const tNorm = (title || '').trim().toLowerCase();
      const tagNorm = (tag || '').trim().replace(/^【|】$/g, '').toLowerCase();
      const qNorm = (query || '').trim().toLowerCase();
      hits = docs.filter((d) => {
        if (tNorm && !d.title.toLowerCase().includes(tNorm)) return false;
        if (tagNorm && !d.tags.some((x) => x.toLowerCase().includes(tagNorm))) return false;
        if (qNorm && !`${d.title}\n${d.tags.join(' ')}\n${d.content}`.toLowerCase().includes(qNorm)) return false;
        return true;
      });
    }
    if (hits.length === 0) {
      return { content: [{ type: 'text', text: `未找到匹配的里设定档案。可用 list_dm_docs 查看目录。` }] };
    }
    const blocks = hits.slice(0, 6).map((d) => {
      const tagStr = d.tags.length ? ` ${d.tags.map((x) => `【${x}】`).join('')}` : '';
      return `### [${d.id}] ${d.title}${tagStr}\n> 更新于 ${d.updatedAt}\n\n${d.content}`;
    });
    const more = hits.length > 6 ? `\n\n（共命中 ${hits.length} 份，已展示前 6 份，可用更精确的 doc_id/title 查询）` : '';
    return { content: [{ type: 'text', text: blocks.join('\n\n---\n\n') + more }] };
  },
);

server.registerTool(
  'save_dm_doc',
  {
    title: '保存/更新里设定档案',
    description: '在指定主串的资料库中新建或更新一份里设定档案（不限类型，靠标题与自由标签声明，如【角色】【世界观】）。',
    inputSchema: {
      title: z.string().min(1),
      content: z.string(),
      tags: z.array(z.string()).optional(),
      doc_id: z.string().optional(),
      append: z.boolean().optional(),
      thread_id: z.string().optional(),
    },
  },
  async ({ title, content, tags, doc_id, append = false, thread_id }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const docs = ensureDmDocs(thread);
    const ts = now2chTimestamp();
    const cleanTitle = title.trim();
    const existing = doc_id
      ? docs.find((d) => d.id === doc_id.trim())
      : docs.find((d) => d.title.trim().toLowerCase() === cleanTitle.toLowerCase());

    let saved: DmDoc;
    if (existing) {
      existing.title = cleanTitle;
      existing.content = append && existing.content ? `${existing.content}\n\n${content}` : content;
      if (tags !== undefined) existing.tags = normalizeDocTags(tags);
      existing.updatedAt = ts;
      saved = existing;
    } else {
      saved = {
        id: `doc_${crypto.randomBytes(4).toString('hex')}`,
        title: cleanTitle,
        tags: normalizeDocTags(tags),
        content,
        updatedAt: ts,
      };
      docs.unshift(saved);
    }
    thread.updatedAt = ts;
    saveStore(store);
    return {
      content: [
        {
          type: 'text',
          text: `已保存里设定档案 [${saved.id}]「${saved.title}」${saved.tags.length ? ` (${saved.tags.join('/')})` : ''}`,
        },
      ],
    };
  },
);

server.registerTool(
  'delete_dm_doc',
  {
    title: '删除里设定档案',
    description: '删除指定主串资料库中的某份里设定档案。',
    inputSchema: { doc_id: z.string().min(1), thread_id: z.string().optional() },
  },
  async ({ doc_id, thread_id }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const docs = ensureDmDocs(thread);
    const before = docs.length;
    thread.dmDocs = docs.filter((d) => d.id !== doc_id.trim());
    if (thread.dmDocs.length === before) {
      return { content: [{ type: 'text', text: `未找到档案 ${doc_id}` }] };
    }
    thread.updatedAt = now2chTimestamp();
    saveStore(store);
    return { content: [{ type: 'text', text: `已删除档案 ${doc_id}` }] };
  },
);

server.registerTool(
  'update_dm_notes',
  {
    title: '更新导游里设定笔记',
    description: '写入或追加仅 DM 和主模型可见的里设定。',
    inputSchema: { notes: z.string(), append: z.boolean().optional(), thread_id: z.string().optional() },
  },
  async ({ notes, append = false, thread_id }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    thread.dmNotes = append && thread.dmNotes ? `${thread.dmNotes}\n\n${notes}` : notes;
    thread.updatedAt = now2chTimestamp();
    saveStore(store);
    return { content: [{ type: 'text', text: '已保存里设定（串民不可见）' }] };
  },
);

server.registerTool(
  'save_checkpoint',
  {
    title: '保存剧情节点',
    description: '保存当前主线进度与伏笔，便于执行 /compact 后恢复。',
    inputSchema: {
      summary: z.string().min(1),
      open_threads: z.string().optional(),
      thread_id: z.string().optional(),
    },
  },
  async ({ summary, open_threads = '', thread_id }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const ts = now2chTimestamp();
    thread.checkpoint = {
      summary: summary.trim(),
      openThreads: open_threads.trim() || '无',
      atPost: thread.posts.length,
      savedAt: ts,
    };
    thread.updatedAt = ts;
    saveStore(store);
    return {
      content: [
        {
          type: 'text',
          text: `已保存 /compact 节点（#${thread.posts.length}楼）。现在可放心使用 /compact 压缩对话，之后调用 get_dm_notes + get_public_thread 即可零失忆接续。`,
        },
      ],
    };
  },
);

const routeTargetSchema = z.object({
  kind: z.enum(['native', 'external']),
  nativeModel: z.enum(['flash_lite', 'flash', 'pro', 'inherit']).optional(),
  providerId: z.string().optional(),
  model: z.string().optional(),
});

server.registerTool(
  'manage_chumin_pool',
  {
    title: '管理 AI 用户池',
    description: '查看、按模板或自定义增删 AI 用户、锁定、休眠/唤醒、清空或压缩分串记忆、设置独立 API 路由。',
    inputSchema: {
      action: z
        .enum(['list', 'add', 'toggle', 'pin', 'remove', 'clear_memory', 'compress_memory', 'set_route'])
        .default('list'),
      id: z.string().optional(),
      public_id: z.string().optional(),
      template_id: z.string().optional(),
      archetype: z.string().optional(),
      is_common_sense: z.boolean().optional(),
      pinned: z.boolean().optional(),
      trigger_keywords: z.array(z.string()).optional(),
      cross_thread_chance: z.number().int().min(0).max(100).optional(),
      route_override: routeTargetSchema.nullable().optional(),
      thread_id: z.string().optional(),
    },
  },
  async ({
    action,
    id,
    public_id,
    template_id,
    archetype,
    is_common_sense,
    pinned,
    trigger_keywords,
    cross_thread_chance,
    route_override,
    thread_id,
  }) => {
    const store = loadStore();
    if (action === 'add') {
      const tpl = PERSONALITY_TEMPLATES.find((t) => t.id === template_id);
      const existing = id ? store.chuminPool.find((p) => p.id === id.trim()) : undefined;
      const pid = (public_id?.trim() || existing?.publicId || generatePublicId()).slice(0, 12);
      const regId = (id?.trim() || `reg_${pid.toLowerCase()}`);
      const finalArch = (archetype || tpl?.archetype || existing?.archetype || '').trim();
      if (finalArch) {
        const profile: RegularProfile = {
          id: regId,
          publicId: pid,
          templateId: tpl ? tpl.id : template_id || existing?.templateId || 'custom',
          templateName: tpl ? tpl.name : existing?.templateName || '自定义',
          displayName: existing?.displayName || '以下、名無しにかわりましてVIPがお送りします',
          archetype: finalArch,
          isCommonSense: is_common_sense ?? tpl?.isCommonSense ?? existing?.isCommonSense ?? false,
          pinned: pinned ?? existing?.pinned ?? false,
          active: true,
          activityScore: existing?.activityScore ?? 65,
          originThreadTitle: existing?.originThreadTitle,
          triggerRule: {
            baseWeight: existing?.triggerRule.baseWeight ?? 60,
            triggerKeywords: trigger_keywords ?? tpl?.defaultKeywords ?? existing?.triggerRule.triggerKeywords ?? [],
            crossThreadChance:
              cross_thread_chance ?? tpl?.defaultCrossThreadChance ?? existing?.triggerRule.crossThreadChance ?? 50,
            maxPostsPerRound: 1,
          },
          threadMemories: existing?.threadMemories ?? {},
          memorySummary: '',
          memories: [],
          seenThreadIds: existing?.seenThreadIds ?? [],
          authoredThreadIds: existing?.authoredThreadIds ?? [],
          routeOverride: route_override === undefined ? existing?.routeOverride ?? null : route_override,
        };
        store.chuminPool = [...store.chuminPool.filter((p) => p.id !== regId), profile];
        pruneRegularsToCap(store.chuminPool, llmStore.load().maxRegularPoolSize, new Set([regId]));
        saveStore(store);
      }
    } else if (action === 'compress_memory') {
      const n = await maybeCompressRegularMemories(store, llmStore.load(), true);
      saveStore(store);
      return { content: [{ type: 'text', text: `已批量精简 ${n} 个分串记忆桶` }] };
    } else if (action === 'set_route' && id) {
      const target = store.chuminPool.find((p) => p.id === id);
      if (target) {
        target.routeOverride = route_override ?? null;
        saveStore(store);
      }
    } else if (action === 'toggle' && id) {
      const target = store.chuminPool.find((p) => p.id === id);
      if (target) {
        target.active = !target.active;
        if (target.active) target.activityScore = Math.max(55, target.activityScore);
        saveStore(store);
      }
    } else if (action === 'pin' && id) {
      const target = store.chuminPool.find((p) => p.id === id);
      if (target) {
        target.pinned = !target.pinned;
        saveStore(store);
      }
    } else if (action === 'remove' && id) {
      const target = store.chuminPool.find((p) => p.id === id);
      if (target && target.authoredThreadIds && target.authoredThreadIds.length > 0) {
        return {
          content: [
            {
              type: 'text',
              text: `无法移除 ID:${target.publicId}：该用户仍担任 ${target.authoredThreadIds.length} 个串的串主，请先删除对应串。`,
            },
          ],
        };
      }
      store.chuminPool = store.chuminPool.filter((p) => p.id !== id);
      saveStore(store);
    } else if (action === 'clear_memory' && id) {
      const target = store.chuminPool.find((p) => p.id === id);
      if (target) {
        if (thread_id) {
          if (target.threadMemories) delete target.threadMemories[thread_id];
          target.seenThreadIds = target.seenThreadIds.filter((tid) => tid !== thread_id);
        } else {
          target.threadMemories = {};
          target.seenThreadIds = [];
        }
        target.memorySummary = '';
        target.memories = [];
        saveStore(store);
      }
    }
    const brief = store.chuminPool.map((p) => {
      const buckets = Object.values(p.threadMemories || {});
      const entryCount = buckets.reduce((acc, b) => acc + (b.entries?.length || 0), 0);
      const sumCount = buckets.filter((b) => b.summary?.trim()).length;
      const authorTag = p.authoredThreadIds?.length ? ` ✍️串主(${p.authoredThreadIds.length})` : '';
      return `[${p.id}] ID:${p.publicId} (${p.templateName})${p.isCommonSense ? ' ★常识' : ''}${p.pinned ? ' 📌' : ''}${authorTag} (${
        p.active ? `活跃${p.activityScore}` : '💤休眠'
      }｜${buckets.length}串｜摘要${sumCount}｜明细${entryCount}条)`;
    });
    return { content: [{ type: 'text', text: brief.join('\n') }] };
  },
);

server.registerTool(
  'search_aa',
  {
    title: '搜索 AA 字符画库',
    description: '检索本地内置/MLT库，设 online=true 从 AAMZ (aa.yaruyomi.com) 实时检索并缓存（支持中文自动映射日文或直接用日文关键词）。',
    inputSchema: { query: z.string().optional(), category: z.string().optional(), online: z.boolean().optional() },
  },
  async ({ query, category, online = false }) => {
    const localHits = aaLib.searchLocal(query, category, 15);
    let note = '';
    let onlineHits: typeof localHits = [];
    if (online && query) {
      const res = await aaLib.searchOnlineAndCache(query, 8);
      onlineHits = res.hits;
      if (res.note) note = `\n${res.note}`;
    }
    const seen = new Set<string>();
    const combined = [...onlineHits, ...localHits].filter((a) => {
      if (seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    });
    if (combined.length === 0) return { content: [{ type: 'text', text: `未找到匹配 AA。${note}` }] };
    return {
      content: [{ type: 'text', text: combined.map((a) => `- [${a.id}] ${a.name} (${a.category}/${a.source})`).join('\n') + note }],
    };
  },
);

server.registerTool(
  'get_aa',
  {
    title: '获取并套用 AA 字符画',
    description: '按 ID 取出 AA 并可选填入 speech 台词。',
    inputSchema: { id: z.string(), speech: z.string().optional() },
  },
  async ({ id, speech }) => {
    const entry = aaLib.getById(id);
    if (!entry) return { content: [{ type: 'text', text: `未找到 AA: ${id}` }] };
    return { content: [{ type: 'text', text: '```aa\n' + aaLib.renderWithSpeech(entry, speech) + '\n```' }] };
  },
);

server.registerTool(
  'save_aa',
  {
    title: '收藏自创 AA 到本地库',
    description: '把自创 AA 存入本地库复用。',
    inputSchema: { name: z.string().min(1), category: z.string().default('自创'), tags: z.array(z.string()).optional(), art: z.string().min(1) },
  },
  async ({ name, category, tags, art }) => {
    const saved = aaLib.saveEntry({ name, category, tags: tags && tags.length ? tags : [name, category], art, source: 'custom' });
    return { content: [{ type: 'text', text: `已收藏 AA [${saved.id}]：${saved.name}` }] };
  },
);

server.registerTool(
  'import_aa_pack',
  {
    title: '导入 2ch 标准 .mlt / .ast 角色 AA 包',
    description: '从文本或本地路径导入 .mlt / .ast 角色包。',
    inputSchema: { pack_name: z.string().min(1), content: z.string().optional(), file_path: z.string().optional() },
  },
  async ({ pack_name, content, file_path }) => {
    let raw = content || '';
    if (!raw && file_path) {
      if (!fs.existsSync(file_path)) return { content: [{ type: 'text', text: `文件不存在：${file_path}` }] };
      raw = fs.readFileSync(file_path, 'utf8');
    }
    if (!raw.trim()) return { content: [{ type: 'text', text: '请提供 content 或 file_path' }] };
    const created = aaLib.importMltText(raw, pack_name);
    return { content: [{ type: 'text', text: `成功导入 ${created.length} 个 AA` }] };
  },
);

server.registerTool(
  'submit_draft',
  {
    title: '提交待确认草稿到面板',
    description:
      '将拟好的导游楼、安价、安科或马甲回帖推至侧边栏草稿箱排队等待玩家编辑确认（多份草稿按顺序排队不互相覆盖；同楼层正文+骰子+<anko>/<anka>可直接合并为 1 份 dm_post 提交）。',
    inputSchema: {
      kind: z.enum(['dm_post', 'anka', 'anko', 'mask_post']),
      thread_id: z.string().optional(),
      content: z.string().optional(),
      translated_content: z.string().optional(),
      dice_expr: z.string().optional(),
      dice_label: z.string().optional(),
      mask_id: z.string().optional(),
      mask_name: z.string().optional(),
      anka_prompt: z.string().optional(),
      anka_mode: z.enum(['floor', 'free_pick', 'vote']).optional(),
      anka_offset: z.number().int().min(1).max(20).optional(),
      anka_options: z.array(z.string().min(1)).min(2).max(20).optional(),
      anko_title: z.string().optional(),
      anko_options: z.array(z.string().min(1)).min(2).max(20).optional(),
      anko_crit_slot: z.boolean().optional(),
    },
  },
  async (args) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, args.thread_id);
    const queue = ensureDraftQueue(store);
    const draft: PendingDraft = {
      id: `dr_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
      threadId: thread.id,
      kind: args.kind,
      content: args.content?.trim(),
      translatedContent: args.translated_content?.trim() || undefined,
      diceExpr: args.dice_expr?.trim() || undefined,
      diceLabel: args.dice_label?.trim() || undefined,
      maskId: args.mask_id?.trim() || undefined,
      maskName: args.mask_name?.trim() || undefined,
      ankaPrompt: args.anka_prompt?.trim(),
      ankaMode: args.anka_mode || 'floor',
      ankaOffset: args.anka_offset ?? 3,
      ankaOptions: args.anka_options,
      ankoTitle: args.anko_title?.trim(),
      ankoOptions: args.anko_options,
      ankoCritSlot: args.anko_crit_slot ?? false,
      createdAt: now2chTimestamp(),
    };
    queue.push(draft);
    store.pendingDrafts = queue;
    store.pendingDraft = queue[0] || null;
    store.activeThreadId = thread.id;
    thread.updatedAt = draft.createdAt;
    saveStore(store);
    return {
      content: [
        {
          type: 'text',
          text: `草稿 [${draft.id}] (${draft.kind}) 已加入草稿箱（当前待确认共 ${queue.length} 份）。`,
        },
      ],
    };
  },
);

server.registerTool(
  'post_as_mask',
  {
    title: '以玩家匿名马甲发帖',
    description: '以玩家匿名马甲直接发帖，支持自定义 mask_id 或填 random 生成新 ID。',
    inputSchema: {
      content: z.string().min(1),
      mask_id: z.string().optional(),
      mask_name: z.string().optional(),
      dice_expr: z.string().optional(),
      dice_label: z.string().optional(),
      thread_id: z.string().optional(),
    },
  },
  async ({ content, mask_id, mask_name, dice_expr, dice_label, thread_id }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const ts = now2chTimestamp();
    const num = thread.posts.length + 1;
    const llmCfg = llmStore.load();
    const isJa = llmCfg.boardLanguageMode === 'ja_2ch';
    const parsed = processPostMarkup(content.trim(), num, false, isJa);
    const rolls: DiceRollRecord[] = [...parsed.rolls];
    let finalContent = parsed.content;
    if (dice_expr && dice_expr.trim()) {
      const rec = rollDiceExpr(dice_expr.trim(), dice_label?.trim() || undefined, false);
      rolls.push(rec);
      finalContent = `${finalContent}\n\n${formatRollLine(rec, isJa)}`;
    }
    const uid = resolveMaskUserId(mask_id, thread.id);
    thread.posts.push({
      num,
      role: 'chumin',
      name: mask_name?.trim() || '以下、名無しにかわりましてVIPがお送りします',
      userId: uid,
      executor: 'user',
      timestamp: ts,
      content: finalContent,
      diceRolls: rolls.length ? rolls : undefined,
    });
    thread.updatedAt = ts;
    saveStore(store);
    return { content: [{ type: 'text', text: `已发 #${num} (ID:${uid})` }] };
  },
);

server.registerTool(
  'delete_thread',
  {
    title: '删除跑团串',
    description: '删除指定 ID 的串（至少保留 1 个串）。',
    inputSchema: { thread_id: z.string().min(1) },
  },
  async ({ thread_id }) => {
    const store = loadStore();
    if (!store.threads[thread_id]) return { content: [{ type: 'text', text: `未找到串：${thread_id}` }] };
    if (Object.keys(store.threads).length <= 1) return { content: [{ type: 'text', text: '至少保留 1 个串' }] };
    const title = store.threads[thread_id].title;
    delete store.threads[thread_id];
    purgeThreadMemoriesFromPool(store.chuminPool, thread_id);
    if (store.activeThreadId === thread_id) store.activeThreadId = Object.keys(store.threads)[0] || null;
    cleanupDraftsForThread(store, thread_id);
    saveStore(store);
    return { content: [{ type: 'text', text: `已删除串 [${thread_id}]：${title}` }] };
  },
);

server.registerTool(
  'export_thread',
  {
    title: '导出串战报',
    description: '导出指定串的 Markdown 文本，可选附带里设定。',
    inputSchema: { thread_id: z.string().optional(), include_dm_notes: z.boolean().optional() },
  },
  async ({ thread_id, include_dm_notes = false }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    return { content: [{ type: 'text', text: exportThreadMarkdown(thread, include_dm_notes) }] };
  },
);

server.registerTool(
  'set_dispatch_mode',
  {
    title: '查看或配置 API 路由与调度上限',
    description: '查看已登记 API 提供商，或调整默认常驻/路人路由（原生模型或指定外部提供商与模型）及人数上限。',
    inputSchema: {
      default_regular: routeTargetSchema.optional(),
      default_crowd: routeTargetSchema.optional(),
      fallback_provider_id: z.string().nullable().optional(),
      max_native_agents: z.number().int().min(1).max(3).optional(),
      max_regulars_per_round: z.number().int().min(1).max(6).optional(),
      enable_crowd_batch: z.boolean().optional(),
    },
  },
  async ({
    default_regular,
    default_crowd,
    fallback_provider_id,
    max_native_agents,
    max_regulars_per_round,
    enable_crowd_batch,
  }) => {
    if (
      default_regular !== undefined ||
      default_crowd !== undefined ||
      fallback_provider_id !== undefined ||
      max_native_agents !== undefined ||
      max_regulars_per_round !== undefined ||
      enable_crowd_batch !== undefined
    ) {
      llmStore.saveRouting({
        defaultRegular: default_regular,
        defaultCrowd: default_crowd,
        fallbackProviderId: fallback_provider_id,
        maxNativeAgents: max_native_agents,
        maxRegularsPerRound: max_regulars_per_round,
        enableCrowdBatch: enable_crowd_batch,
      });
    }
    const cfg = llmStore.load();
    const provLines = cfg.providers.map(
      (p) => `- [${p.id}] ${p.name} (${p.provider}) 默认模型=${p.defaultModel}${p.cachedModels.length > 1 ? ` (已缓存${p.cachedModels.length}个模型)` : ''}`,
    );
    return {
      content: [
        {
          type: 'text',
          text: [
            `默认常驻=${formatRouteLabel(cfg, cfg.routing.defaultRegular)}｜默认路人=${formatRouteLabel(cfg, cfg.routing.defaultCrowd)}｜降级=${cfg.routing.fallbackProviderId || '无'}`,
            `原生上限=${cfg.maxNativeAgents}｜每轮常驻上限=${cfg.maxRegularsPerRound}｜批量路人=${cfg.enableCrowdBatch}`,
            provLines.length ? `已登记提供商：\n${provLines.join('\n')}` : '暂无外部提供商',
          ].join('\n'),
        },
      ],
    };
  },
);

// ---------------------------------------------------------------------------
// App-only Tools
// ---------------------------------------------------------------------------
server.registerTool(
  'app_get_state',
  {
    title: 'App: Get state',
    description: 'UI 专用：拉取当前状态与告示板目录',
    inputSchema: { thread_id: z.string().optional() },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id }) => {
    const store = loadStore();
    if (thread_id && store.threads[thread_id]) {
      store.activeThreadId = thread_id;
      saveStore(store);
    }
    return {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: buildUiState(store, thread_id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_create_thread',
  {
    title: 'App: Create thread',
    description: 'UI 专用：新建串（支持真人导游模式与 AI 独立导游模式）',
    inputSchema: {
      title: z.string().optional(),
      board: z.string().optional(),
      dm_name: z.string().optional(),
      opening_post: z.string().optional(),
      dm_notes: z.string().optional(),
      owner_mode: z.enum(['human_dm', 'ai_dm']).default('human_dm'),
      ai_owner_id: z.string().optional(),
      ai_model: z.enum(['flash_lite', 'flash', 'pro']).optional(),
      ai_wake_after_replies: z.number().int().min(1).max(20).optional(),
      ai_max_turns: z.number().int().min(1).max(30).optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({
    title,
    board,
    dm_name,
    opening_post,
    dm_notes,
    owner_mode = 'human_dm',
    ai_owner_id,
    ai_model = 'pro',
    ai_wake_after_replies = 4,
    ai_max_turns = 5,
  }) => {
    const store = loadStore();
    const { currentAccount } = ensureAccounts(store);
    const llmCfg = llmStore.load();
    const isJa = llmCfg.boardLanguageMode === 'ja_2ch';
    const id = `t_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
    const ts = now2chTimestamp();
    const isAiDm = owner_mode === 'ai_dm';

    let ownerAccountId = currentAccount.id;
    let ownerAiUser: RegularProfile | undefined;
    if (isAiDm) {
      if (ai_owner_id && ai_owner_id.trim()) {
        ownerAiUser = store.chuminPool.find((r) => r.id === ai_owner_id.trim());
      }
      if (!ownerAiUser) {
        const tpl = PERSONALITY_TEMPLATES[crypto.randomInt(0, PERSONALITY_TEMPLATES.length)];
        ownerAiUser = createRegularFromTemplate(tpl, {
          pinned: true,
          originThreadTitle: (title || '').trim() || '随机新串',
        });
        store.chuminPool.push(ownerAiUser);
        pruneRegularsToCap(store.chuminPool, llmCfg.maxRegularPoolSize, new Set([ownerAiUser.id]));
      } else {
        ownerAiUser.active = true;
        ownerAiUser.pinned = true;
      }
      ownerAiUser.authoredThreadIds = [
        ...new Set([...(ownerAiUser.authoredThreadIds || []), id]),
      ].slice(-20);
      if (!ownerAiUser.seenThreadIds.includes(id)) {
        ownerAiUser.seenThreadIds.push(id);
      }
      ownerAccountId = ownerAiUser.id;
    }

    const dmName =
      dm_name?.trim() ||
      (isAiDm && ownerAiUser ? (isJa ? 'スレ主' : '导游') : currentAccount.handle || (isJa ? 'スレ主' : '导游'));
    const dmTrip = makeTrip(
      isAiDm && ownerAiUser ? `ai-user:${ownerAiUser.publicId}` : `${currentAccount.tripSeed}:${id}`,
    );
    const finalTitle = (title || '').trim() || (isAiDm ? '【筹备中…】随机新串' : '未命名跑团串');

    const newThread: Thread = {
      id,
      board: board?.trim() || 'VIP・安价跑团版',
      title: finalTitle,
      dmName,
      dmTrip,
      ownerAccountId,
      ownerMode: owner_mode,
      createdAt: ts,
      updatedAt: ts,
      activeAnka: null,
      autoDm: isAiDm
        ? {
            enabled: true,
            publishMode: 'direct',
            wakeAfterReplies: ai_wake_after_replies,
            wakeOnAnkaHit: true,
            allowAutonomousTheater: true,
            maxConsecutiveTurns: ai_max_turns,
            turnsRun: 0,
            model: ai_model,
          }
        : undefined,
      dmNotes: dm_notes || '',
      secretRolls: [],
      checkpoint: null,
      posts: [],
    };

    if (!isAiDm) {
      const opening = (opening_post || '').trim();
      if (!opening) throw new Error('1楼开篇正文不能为空');
      const parsed = processPostMarkup(opening, 1, true, isJa);
      newThread.activeAnka = parsed.openedAnka;
      const autoZh =
        isJa && /[\u3040-\u30ff]/.test(parsed.content)
          ? await translateSingleDmPost(parsed.content, llmCfg)
          : undefined;
      newThread.posts.push({
        num: 1,
        role: 'dm',
        name: dmName,
        trip: dmTrip,
        userId: resolveDmUserId(store, newThread),
        timestamp: ts,
        content: parsed.content,
        translatedContent: autoZh || undefined,
        diceRolls: parsed.rolls.length ? parsed.rolls : undefined,
      });
    }

    store.threads[id] = newThread;
    store.activeThreadId = id;
    saveStore(store);
    return {
      content: [{ type: 'text', text: isAiDm ? `新串 [${id}] 已建立，正在启动专属导游对话…` : 'created' }],
      structuredContent: buildUiState(store, id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_delete_thread',
  {
    title: 'App: Delete thread',
    description: 'UI 专用：删除指定串',
    inputSchema: { thread_id: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id }) => {
    const store = loadStore();
    const { currentAccount } = ensureAccounts(store);
    if (Object.keys(store.threads).length <= 1) throw new Error('至少需要保留 1 个串');
    const target = store.threads[thread_id];
    if (!target) throw new Error('未找到该串');
    if (target.ownerMode !== 'ai_dm' && target.ownerAccountId !== currentAccount.id) {
      throw new Error('仅串主账号可删除此串');
    }
    delete store.threads[thread_id];
    purgeThreadMemoriesFromPool(store.chuminPool, thread_id);
    cleanupDraftsForThread(store, thread_id);
    if (store.activeThreadId === thread_id) store.activeThreadId = Object.keys(store.threads)[0] || null;
    saveStore(store);
    return {
      content: [{ type: 'text', text: 'deleted' }],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_post',
  {
    title: 'App: Post message',
    description: 'UI 专用：用户发帖',
    inputSchema: {
      thread_id: z.string().optional(),
      role: z.enum(['dm', 'chumin']),
      name: z.string().optional(),
      mask_id: z.string().optional(),
      content: z.string().min(1),
      dice_expr: z.string().optional(),
      dice_label: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id, role, name, mask_id, content, dice_expr, dice_label }) => {
    const cleanContent = content.trim();
    if (!cleanContent) throw new Error('发帖内容不能为空');
    const llmCfg = llmStore.load();
    const isJa = llmCfg.boardLanguageMode === 'ja_2ch';
    const store = loadStore();
    const { currentAccount } = ensureAccounts(store);
    const thread = getThreadOrActive(store, thread_id);
    const isOwner = thread.ownerAccountId === currentAccount.id;
    const effectiveRole: 'dm' | 'chumin' = isOwner ? role : 'chumin';
    const ts = now2chTimestamp();
    const nextFloor = thread.posts.length + 1;
    const parsed = processPostMarkup(cleanContent, nextFloor, effectiveRole === 'dm', isJa);
    const rolls: DiceRollRecord[] = [...parsed.rolls];
    let finalContent = parsed.content;
    if (dice_expr && dice_expr.trim()) {
      const rec = rollDiceExpr(dice_expr.trim(), dice_label?.trim() || undefined, false);
      rolls.push(rec);
      finalContent = `${finalContent}\n\n${formatRollLine(rec, isJa)}`;
    }
    const autoZh =
      isJa && /[\u3040-\u30ff]/.test(finalContent)
        ? await translateSingleDmPost(finalContent, llmCfg)
        : undefined;
    // Reload latest store if async translation ran
    const liveStore = autoZh !== undefined ? loadStore() : store;
    const { currentAccount: liveAccount } = ensureAccounts(liveStore);
    const liveThread = getThreadOrActive(liveStore, thread.id);
    const liveFloor = liveThread.posts.length + 1;
    if (parsed.openedAnka && parsed.openedAnka.openedAtPost !== liveFloor) {
      const delta = liveFloor - parsed.openedAnka.openedAtPost;
      parsed.openedAnka.openedAtPost = liveFloor;
      parsed.openedAnka.targetFloors = parsed.openedAnka.targetFloors.map((f) => f + delta);
    }
    liveThread.posts.push(
      effectiveRole === 'dm'
        ? {
            num: liveFloor,
            role: 'dm',
            name: liveThread.dmName,
            trip: liveThread.dmTrip,
            userId: resolveDmUserId(liveStore, liveThread),
            executor: 'user',
            timestamp: ts,
            content: finalContent,
            translatedContent: autoZh || undefined,
            diceRolls: rolls.length ? rolls : undefined,
          }
        : {
            num: liveFloor,
            role: 'chumin',
            name: name?.trim() || '以下、名無しにかわりましてVIPがお送りします',
            userId: mask_id?.trim()
              ? resolveMaskUserId(mask_id, liveThread.id)
              : liveAccount.publicId || generatePublicId(liveAccount.tripSeed || liveAccount.id),
            executor: 'user',
            timestamp: ts,
            content: finalContent,
            translatedContent: autoZh || undefined,
            diceRolls: rolls.length ? rolls : undefined,
          },
    );
    if (parsed.openedAnka) liveThread.activeAnka = parsed.openedAnka;
    liveThread.updatedAt = ts;
    saveStore(liveStore);
    return {
      content: [{ type: 'text', text: 'posted' }],
      structuredContent: buildUiState(liveStore, liveThread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_confirm_draft',
  {
    title: 'App: Confirm and publish draft',
    description: 'UI 专用：玩家编辑确认后正式发布草稿',
    inputSchema: {
      draft_id: z.string().optional(),
      thread_id: z.string().optional(),
      kind: z.enum(['dm_post', 'anka', 'anko', 'mask_post']),
      content: z.string().optional(),
      translated_content: z.string().optional(),
      dice_expr: z.string().optional(),
      dice_label: z.string().optional(),
      mask_id: z.string().optional(),
      mask_name: z.string().optional(),
      anka_prompt: z.string().optional(),
      anka_mode: z.enum(['floor', 'free_pick', 'vote']).optional(),
      anka_offset: z.number().int().min(1).max(20).optional(),
      anka_options: z.array(z.string().min(1)).min(2).max(20).optional(),
      anko_title: z.string().optional(),
      anko_options: z.array(z.string().min(1)).optional(),
      anko_crit_slot: z.boolean().optional(),
      run_external_wave: z.boolean().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async (args) => {
    const llmCfg = llmStore.load();
    const isJa = llmCfg.boardLanguageMode === 'ja_2ch';
    const snapStore = loadStore();
    const snapQueue = ensureDraftQueue(snapStore);
    const targetDraft = args.draft_id ? snapQueue.find((d) => d.id === args.draft_id) : snapQueue[0];
    const snapThread = getThreadOrActive(snapStore, args.thread_id || targetDraft?.threadId);
    assertThreadOwner(snapStore, snapThread, '发布草稿');
    const targetThreadId = snapThread.id;
    const ts = now2chTimestamp();

    // Pre-translate dm_post/mask_post in ja_2ch mode before final load/write
    let preTranslated: string | undefined;
    let parsedCache: { content: string; rolls: DiceRollRecord[]; openedAnka: ActiveAnka | null } | null = null;
    let finalPostContent = '';
    let finalRolls: DiceRollRecord[] = [];
    if (args.kind === 'dm_post' || args.kind === 'mask_post') {
      const rawText = (args.content || '').trim();
      if (!rawText) throw new Error('正文不能为空');
      const estFloor = snapThread.posts.length + 1;
      parsedCache = processPostMarkup(rawText, estFloor, args.kind === 'dm_post', isJa);
      finalRolls = [...parsedCache.rolls];
      finalPostContent = parsedCache.content;
      if (args.dice_expr && args.dice_expr.trim()) {
        const rec = rollDiceExpr(args.dice_expr.trim(), args.dice_label?.trim() || undefined, false);
        finalRolls.push(rec);
        finalPostContent = `${finalPostContent}\n\n${formatRollLine(rec, isJa)}`;
      }
      const rawTr = args.translated_content?.trim() || targetDraft?.translatedContent?.trim();
      if (rawTr) {
        preTranslated = mirrorMarkupToTranslation(rawTr, finalRolls, parsedCache.openedAnka);
      } else if (isJa) {
        preTranslated = (await translateSingleDmPost(finalPostContent, llmCfg)) || undefined;
      }
    }

    const store = loadStore();
    const thread = getThreadOrActive(store, targetThreadId);
    assertThreadOwner(store, thread, '发布草稿');
    const dmUid = resolveDmUserId(store, thread);

    if (args.kind === 'dm_post' || args.kind === 'mask_post') {
      const nextFloor = thread.posts.length + 1;
      if (parsedCache?.openedAnka && parsedCache.openedAnka.openedAtPost !== nextFloor) {
        const delta = nextFloor - parsedCache.openedAnka.openedAtPost;
        parsedCache.openedAnka.openedAtPost = nextFloor;
        parsedCache.openedAnka.targetFloors = parsedCache.openedAnka.targetFloors.map((f) => f + delta);
      }
      thread.posts.push(
        args.kind === 'dm_post'
          ? {
              num: nextFloor,
              role: 'dm',
              name: thread.dmName,
              trip: thread.dmTrip,
              userId: dmUid,
              executor: 'user',
              timestamp: ts,
              content: finalPostContent,
              translatedContent: preTranslated,
              diceRolls: finalRolls.length ? finalRolls : undefined,
            }
          : {
              num: nextFloor,
              role: 'chumin',
              name: args.mask_name?.trim() || '以下、名無しにかわりましてVIPがお送りします',
              userId: resolveMaskUserId(args.mask_id, thread.id),
              executor: 'user',
              timestamp: ts,
              content: finalPostContent,
              translatedContent: preTranslated,
              diceRolls: finalRolls.length ? finalRolls : undefined,
            },
      );
      if (parsedCache?.openedAnka) thread.activeAnka = parsedCache.openedAnka;
    } else if (args.kind === 'anka') {
      const prompt = (args.anka_prompt || '').trim();
      if (!prompt) throw new Error('安价题目不能为空');
      const mode = args.anka_mode || targetDraft?.ankaMode || 'floor';
      const offset = args.anka_offset ?? targetDraft?.ankaOffset ?? 3;
      const rawOpts = args.anka_options || targetDraft?.ankaOptions;
      const cleanOptions =
        mode === 'vote'
          ? (rawOpts || []).map((s) => s.replace(/^\d+\s*[.、)）:：]\s*/, '').trim()).filter(Boolean)
          : undefined;
      if (mode === 'vote' && (!cleanOptions || cleanOptions.length < 2)) {
        throw new Error('投票安价至少需要 2 个固定选项');
      }
      const dmFloor = thread.posts.length + 1;
      const targetFloors = mode === 'floor' ? [dmFloor + offset] : [];
      const anka: ActiveAnka = {
        id: crypto.randomBytes(4).toString('hex'),
        prompt,
        mode,
        options: cleanOptions,
        targetFloors,
        openedAtPost: dmFloor,
        status: 'open',
      };
      const banner = buildAnkaAnnouncement(anka, offset, isJa);
      thread.posts.push({
        num: dmFloor,
        role: 'dm',
        name: thread.dmName,
        trip: thread.dmTrip,
        userId: dmUid,
        timestamp: ts,
        content: banner,
      });
      thread.activeAnka = anka;
    } else if (args.kind === 'anko') {
      const title = (args.anko_title || '').trim();
      const options = (args.anko_options || []).map((s) => s.trim()).filter(Boolean);
      if (!title || options.length < 2) throw new Error('安科标题和至少 2 个选项不能为空');
      const includeCrit = Boolean(args.anko_crit_slot);
      const finalOptions = includeCrit
        ? [...options, isJa ? '【クリティカル / ファンブル！】' : '【大成功 / 大失败！】']
        : [...options];
      const rec = rollDiceExpr(`1d${finalOptions.length}`, title, false);
      const picked = finalOptions[rec.total - 1];
      const lines = [
        isJa ? `【ダイス表】${title}` : `【安科选项】${title}`,
        ...finalOptions.map((opt, idx) => `${idx + 1}. ${opt}`),
        '',
        formatRollLine(rec, isJa),
        isJa ? `👉 結果：【${rec.total}. ${picked}】` : `👉 结果：【${rec.total}. ${picked}】`,
      ];
      let critFollowup: DiceRollRecord | undefined;
      if (includeCrit && rec.total === finalOptions.length) {
        critFollowup = rollDiceExpr('1d2', isJa ? 'クリティカル(1)/ファンブル(2)' : '大成功(1)/大失败(2)判定', false);
        lines.push(formatRollLine(critFollowup, isJa));
        lines.push(
          critFollowup.total === 1
            ? isJa
              ? '🔥 判定結果：★ クリティカル！！'
              : '🔥 判定结果：★ 大成功！！'
            : isJa
              ? '💀 判定結果：★ ファンブル！！'
              : '💀 判定结果：★ 大失败！！',
        );
      }
      thread.posts.push({
        num: thread.posts.length + 1,
        role: 'dm',
        name: thread.dmName,
        trip: thread.dmTrip,
        userId: dmUid,
        timestamp: ts,
        content: lines.join('\n'),
        diceRolls: critFollowup ? [rec, critFollowup] : [rec],
      });
    }

    const queue = ensureDraftQueue(store);
    if (args.draft_id) {
      const idx = queue.findIndex((d) => d.id === args.draft_id);
      if (idx >= 0) queue.splice(idx, 1);
    } else if (queue.length > 0) {
      queue.shift();
    }
    store.pendingDrafts = queue;
    store.pendingDraft = queue[0] || null;
    thread.updatedAt = ts;
    saveStore(store);

    let waveNote = '';
    if (args.run_external_wave) {
      const cfg = llmStore.load();
      if (cfg.providers.length > 0) {
        const res = await executeExternalWave(store, thread, cfg);
        if (res.createdNums.length > 0) {
          waveNote = `，已写入 ${res.createdNums.length} 条外部回复`;
        }
      }
    }

    const remainNote = queue.length > 0 ? `（草稿箱剩余 ${queue.length} 份）` : '';
    return {
      content: [{ type: 'text', text: `草稿已发布${waveNote}${remainNote}` }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_discard_draft',
  {
    title: 'App: Discard pending draft',
    description: 'UI 专用：删除指定待确认草稿或清空草稿箱',
    inputSchema: {
      draft_id: z.string().optional(),
      clear_all: z.boolean().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ draft_id, clear_all }) => {
    const store = loadStore();
    const { currentAccount } = ensureAccounts(store);
    const queue = ensureDraftQueue(store);
    const canDelete = (d: PendingDraft) => {
      const dt = store.threads[d.threadId];
      return !dt || dt.ownerAccountId === currentAccount.id;
    };
    if (clear_all) {
      store.pendingDrafts = queue.filter((d) => !canDelete(d));
    } else if (draft_id) {
      const idx = queue.findIndex((d) => d.id === draft_id && canDelete(d));
      if (idx >= 0) queue.splice(idx, 1);
      store.pendingDrafts = queue;
    } else {
      const idx = queue.findIndex((d) => canDelete(d));
      if (idx >= 0) queue.splice(idx, 1);
      store.pendingDrafts = queue;
    }
    store.pendingDraft = store.pendingDrafts[0] || null;
    saveStore(store);
    const remainOwn = store.pendingDrafts.filter((d) => canDelete(d)).length;
    return {
      content: [{ type: 'text', text: clear_all ? '草稿箱已清空' : remainOwn > 0 ? `已删除草稿，剩余 ${remainOwn} 份` : '草稿已删除' }],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_save_draft',
  {
    title: 'App: Save or create draft',
    description: 'UI 专用：玩家在草稿箱中新建或修改草稿',
    inputSchema: {
      draft_id: z.string().optional(),
      thread_id: z.string().optional(),
      kind: z.enum(['dm_post', 'mask_post']).default('dm_post'),
      content: z.string().min(1),
      translated_content: z.string().optional(),
      mask_id: z.string().optional(),
      mask_name: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ draft_id, thread_id, kind, content, translated_content, mask_id, mask_name }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    assertThreadOwner(store, thread, '保存草稿');
    const queue = ensureDraftQueue(store);
    const ts = now2chTimestamp();
    const existing = draft_id ? queue.find((d) => d.id === draft_id) : undefined;
    if (existing) {
      existing.kind = kind;
      existing.content = content;
      existing.translatedContent = translated_content?.trim() || undefined;
      existing.maskId = kind === 'mask_post' ? mask_id?.trim() || undefined : undefined;
      existing.maskName = kind === 'mask_post' ? mask_name?.trim() || undefined : undefined;
      existing.ankoTitle = undefined;
      existing.ankoOptions = undefined;
      existing.ankaPrompt = undefined;
      existing.diceExpr = undefined;
      existing.diceLabel = undefined;
      existing.createdAt = ts;
    } else {
      queue.push({
        id: `dr_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
        threadId: thread.id,
        kind,
        content,
        translatedContent: translated_content?.trim() || undefined,
        maskId: kind === 'mask_post' ? mask_id?.trim() || undefined : undefined,
        maskName: kind === 'mask_post' ? mask_name?.trim() || undefined : undefined,
        createdAt: ts,
      });
    }
    store.pendingDrafts = queue;
    store.pendingDraft = queue[0] || null;
    saveStore(store);
    return {
      content: [{ type: 'text', text: existing ? '草稿已保存' : `已存入草稿箱（共 ${queue.length} 份）` }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_roll_dice',
  {
    title: 'App: Roll dice',
    description: 'UI 专用：明暗骰',
    inputSchema: { thread_id: z.string().optional(), expr: z.string(), label: z.string().optional(), secret: z.boolean().default(false) },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id, expr, label, secret }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    assertThreadOwner(store, thread, '导游掷骰');
    const isJa = llmStore.load().boardLanguageMode === 'ja_2ch';
    const rec = rollDiceExpr(expr, label?.trim() || undefined, secret);
    const ts = now2chTimestamp();
    if (secret) thread.secretRolls.push(rec);
    else {
      thread.posts.push({
        num: thread.posts.length + 1,
        role: 'dm',
        name: thread.dmName,
        trip: thread.dmTrip,
        userId: resolveDmUserId(store, thread),
        timestamp: ts,
        content: formatRollLine(rec, isJa),
        diceRolls: [rec],
      });
    }
    thread.updatedAt = ts;
    saveStore(store);
    return {
      content: [{ type: 'text', text: formatRollLine(rec, isJa) }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_start_anka',
  {
    title: 'App: Start Anka',
    description: 'UI 专用：发起安价',
    inputSchema: {
      thread_id: z.string().optional(),
      prompt: z.string().min(1),
      mode: z.enum(['floor', 'free_pick', 'vote']).default('floor'),
      offset: z.number().int().min(1).max(20).default(3),
      options: z.array(z.string().min(1)).min(2).max(20).optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id, prompt, mode, offset, options }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    assertThreadOwner(store, thread, '发起安价');
    const isJa = llmStore.load().boardLanguageMode === 'ja_2ch';
    const ts = now2chTimestamp();
    const dmFloor = thread.posts.length + 1;
    const cleanOptions =
      mode === 'vote'
        ? (options || []).map((s) => s.replace(/^\d+\s*[.、)）:：]\s*/, '').trim()).filter(Boolean)
        : undefined;
    if (mode === 'vote' && (!cleanOptions || cleanOptions.length < 2)) {
      throw new Error('投票安价至少需要 2 个固定选项');
    }
    const targetFloors = mode === 'floor' ? [dmFloor + offset] : [];
    const anka: ActiveAnka = {
      id: crypto.randomBytes(4).toString('hex'),
      prompt: prompt.trim(),
      mode,
      options: cleanOptions,
      targetFloors,
      openedAtPost: dmFloor,
      status: 'open',
    };
    const banner = buildAnkaAnnouncement(anka, offset, isJa);
    thread.posts.push({
      num: dmFloor,
      role: 'dm',
      name: thread.dmName,
      trip: thread.dmTrip,
      userId: resolveDmUserId(store, thread),
      timestamp: ts,
      content: banner,
    });
    thread.activeAnka = anka;
    thread.updatedAt = ts;
    saveStore(store);
    return {
      content: [{ type: 'text', text: 'anka_started' }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_resolve_anka',
  {
    title: 'App: Resolve Anka',
    description: 'UI 专用：结算安价',
    inputSchema: { thread_id: z.string().optional(), winner_floor: z.number().int().optional() },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id, winner_floor }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    assertThreadOwner(store, thread, '结算安价');
    const summaryText = resolveAnkaCore(store, thread, winner_floor);
    return {
      content: [{ type: 'text', text: summaryText }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_roll_anko',
  {
    title: 'App: Roll Anko Table',
    description: 'UI 专用：安科选项表投骰',
    inputSchema: {
      thread_id: z.string().optional(),
      title: z.string().min(1),
      options: z.array(z.string().min(1)).min(2).max(20),
      include_crit_slot: z.boolean().default(false),
    },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id, title, options, include_crit_slot }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    assertThreadOwner(store, thread, '发起安科');
    const isJa = llmStore.load().boardLanguageMode === 'ja_2ch';
    const finalOptions = include_crit_slot
      ? [...options, isJa ? '【クリティカル / ファンブル！】' : '【大成功 / 大失败！】']
      : [...options];
    const rec = rollDiceExpr(`1d${finalOptions.length}`, title, false);
    const picked = finalOptions[rec.total - 1];
    const lines = [
      isJa ? `【ダイス表】${title}` : `【安科选项】${title}`,
      ...finalOptions.map((opt, idx) => `${idx + 1}. ${opt}`),
      '',
      formatRollLine(rec, isJa),
      isJa ? `👉 結果：【${rec.total}. ${picked}】` : `👉 结果：【${rec.total}. ${picked}】`,
    ];
    let critFollowup: DiceRollRecord | undefined;
    if (include_crit_slot && rec.total === finalOptions.length) {
      critFollowup = rollDiceExpr('1d2', isJa ? 'クリティカル(1)/ファンブル(2)' : '大成功(1)/大失败(2)判定', false);
      lines.push(formatRollLine(critFollowup, isJa));
      lines.push(
        critFollowup.total === 1
          ? isJa
            ? '🔥 判定結果：★ クリティカル！！'
            : '🔥 判定结果：★ 大成功！！'
          : isJa
            ? '💀 判定結果：★ ファンブル！！'
            : '💀 判定结果：★ 大失败！！',
      );
    }
    const ts = now2chTimestamp();
    thread.posts.push({
      num: thread.posts.length + 1,
      role: 'dm',
      name: thread.dmName,
      trip: thread.dmTrip,
      userId: resolveDmUserId(store, thread),
      timestamp: ts,
      content: lines.join('\n'),
      diceRolls: critFollowup ? [rec, critFollowup] : [rec],
    });
    thread.updatedAt = ts;
    saveStore(store);
    return {
      content: [{ type: 'text', text: 'anko_rolled' }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_update_dm_notes',
  {
    title: 'App: Update DM notes',
    description: 'UI 专用：保存导游里设定速记',
    inputSchema: { thread_id: z.string().optional(), notes: z.string() },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id, notes }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    assertThreadOwner(store, thread, '编辑里设定');
    thread.dmNotes = notes;
    thread.updatedAt = now2chTimestamp();
    saveStore(store);
    return {
      content: [{ type: 'text', text: 'saved' }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_save_dm_doc',
  {
    title: 'App: Save DM Lore Doc',
    description: 'UI 专用：保存或更新当前串的里设定资料档案',
    inputSchema: {
      thread_id: z.string().optional(),
      doc_id: z.string().optional(),
      title: z.string().min(1),
      tags: z.array(z.string()).optional(),
      content: z.string(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id, doc_id, title, tags, content }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    assertThreadOwner(store, thread, '保存里设定档案');
    const cleanTitle = title.trim();
    if (!cleanTitle) throw new Error('档案标题不能为空');
    const docs = ensureDmDocs(thread);
    const ts = now2chTimestamp();
    const existing = doc_id ? docs.find((d) => d.id === doc_id.trim()) : undefined;
    let savedId: string;
    if (existing) {
      existing.title = cleanTitle;
      existing.tags = normalizeDocTags(tags);
      existing.content = content;
      existing.updatedAt = ts;
      savedId = existing.id;
    } else {
      const created: DmDoc = {
        id: `doc_${crypto.randomBytes(4).toString('hex')}`,
        title: cleanTitle,
        tags: normalizeDocTags(tags),
        content,
        updatedAt: ts,
      };
      docs.unshift(created);
      savedId = created.id;
    }
    thread.updatedAt = ts;
    saveStore(store);
    return {
      content: [{ type: 'text', text: savedId }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_delete_dm_doc',
  {
    title: 'App: Delete DM Lore Doc',
    description: 'UI 专用：删除当前串的某份里设定资料档案',
    inputSchema: { thread_id: z.string().optional(), doc_id: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id, doc_id }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    assertThreadOwner(store, thread, '删除里设定档案');
    thread.dmDocs = ensureDmDocs(thread).filter((d) => d.id !== doc_id.trim());
    thread.updatedAt = now2chTimestamp();
    saveStore(store);
    return {
      content: [{ type: 'text', text: 'deleted' }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_refresh_recap',
  {
    title: 'App: Refresh Public Recap',
    description: 'UI 专用：手动刷新当前串的公开前情提要（严格只总结公开楼层）',
    inputSchema: { thread_id: z.string().optional() },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const res = await maybeUpdatePublicRecap(thread, llmStore.load(), true);
    if (res.updated) {
      thread.updatedAt = now2chTimestamp();
      saveStore(store);
    }
    return {
      content: [{ type: 'text', text: res.note || (res.updated ? '已刷新前情提要' : '未更新') }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_export_markdown',
  {
    title: 'App: Export Markdown',
    description: 'UI 专用：导出战报 Markdown',
    inputSchema: { thread_id: z.string().optional(), include_dm_notes: z.boolean().default(false) },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id, include_dm_notes }) => {
    const store = loadStore();
    const { currentAccount } = ensureAccounts(store);
    const thread = getThreadOrActive(store, thread_id);
    const allowNotes = Boolean(include_dm_notes && thread.ownerAccountId === currentAccount.id);
    const md = exportThreadMarkdown(thread, allowNotes);
    return {
      content: [{ type: 'text', text: md }],
      structuredContent: { markdown: md } as unknown as Record<string, unknown>,
    };
  },
);

// App-only: Provider Registry & Per-Role Routing
server.registerTool(
  'app_save_provider',
  {
    title: 'App: Save API Provider',
    description: 'UI 专用：新增或更新外部 API 提供商（含 Google Vertex AI JSON 认证）',
    inputSchema: {
      id: z.string().optional(),
      name: z.string().min(1),
      provider: z.enum(['gemini', 'vertex', 'openai', 'anthropic']),
      baseUrl: z.string().optional(),
      apiKey: z.string().optional(),
      defaultModel: z.string().optional(),
      temperature: z.number().min(0.1).max(1.5).default(0.9),
      cachedModels: z.array(z.string()).optional(),
      serviceAccountJson: z.string().optional(),
      vertexProject: z.string().optional(),
      vertexLocation: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async (args) => {
    if (args.provider !== 'vertex' && !(args.baseUrl || '').trim()) {
      throw new Error('请填写 Base URL');
    }
    const { saved } = llmStore.upsertProvider(args);
    const store = loadStore();
    return {
      content: [{ type: 'text', text: `已保存提供商：${saved.name}` }],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_delete_provider',
  {
    title: 'App: Delete API Provider',
    description: 'UI 专用：删除外部 API 提供商',
    inputSchema: { id: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ id }) => {
    llmStore.deleteProvider(id);
    const store = loadStore();
    for (const r of store.chuminPool) {
      if (r.routeOverride?.kind === 'external' && r.routeOverride.providerId === id) {
        r.routeOverride = null;
      }
    }
    saveStore(store);
    return {
      content: [{ type: 'text', text: '已删除提供商' }],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_fetch_models',
  {
    title: 'App: Fetch Provider Models',
    description: 'UI 专用：在线拉取指定提供商的可用模型列表',
    inputSchema: { provider_id: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ provider_id }) => {
    const cfg = llmStore.load();
    const prov = cfg.providers.find((p) => p.id === provider_id);
    if (!prov) throw new Error('未找到该提供商');
    const result = await fetchProviderModels(prov);
    if (result.models.length > 0) {
      llmStore.updateCachedModels(prov.id, result.models);
    }
    const store = loadStore();
    const msg = result.warning
      ? result.warning
      : `已拉取 ${result.models.length} 个模型`;
    return {
      content: [{ type: 'text', text: msg }],
      structuredContent: {
        ...buildUiState(store),
        fetchedModels: result.models,
        fetchWarning: result.warning,
      } as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_probe_models',
  {
    title: 'App: Probe Provider Models Before Save',
    description: 'UI 专用：在保存提供商前直接按表单参数在线拉取可用模型列表',
    inputSchema: {
      provider_id: z.string().optional(),
      provider: z.enum(['gemini', 'vertex', 'openai', 'anthropic']),
      baseUrl: z.string().optional(),
      apiKey: z.string().optional(),
      serviceAccountJson: z.string().optional(),
      vertexProject: z.string().optional(),
      vertexLocation: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async (args) => {
    const cfg = llmStore.load();
    const existing = args.provider_id
      ? cfg.providers.find((p) => p.id === args.provider_id)
      : undefined;
    const rawKey = (args.apiKey || '').trim();
    const effectiveKey =
      !rawKey || rawKey.includes('...') ? existing?.apiKey || '' : rawKey;
    const rawSa = (args.serviceAccountJson || '').trim();
    const effectiveSa = rawSa || existing?.serviceAccountJson;
    const result = await fetchProviderModels({
      provider: args.provider,
      baseUrl: (args.baseUrl || '').trim() || existing?.baseUrl || '',
      apiKey: effectiveKey,
      serviceAccountJson: args.provider === 'vertex' ? effectiveSa : undefined,
      vertexProject: (args.vertexProject || '').trim() || existing?.vertexProject,
      vertexLocation: (args.vertexLocation || '').trim() || existing?.vertexLocation || 'global',
    });
    if (existing && result.models.length > 0) {
      llmStore.updateCachedModels(existing.id, result.models);
    }
    const msg = result.warning
      ? result.warning
      : `已拉取 ${result.models.length} 个模型`;
    return {
      content: [{ type: 'text', text: msg }],
      structuredContent: {
        models: result.models,
        warning: result.warning,
      } as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_test_provider',
  {
    title: 'App: Test API Provider',
    description: 'UI 专用：测试指定提供商连通性',
    inputSchema: { provider_id: z.string().min(1), model: z.string().optional() },
    _meta: APP_ONLY_META,
  },
  async ({ provider_id, model }) => {
    const cfg = llmStore.load();
    const prov = cfg.providers.find((p) => p.id === provider_id);
    if (!prov) throw new Error('未找到该提供商');
    const targetModel = (model || '').trim() || resolveProviderModel(prov);
    if (!targetModel) {
      throw new Error('该提供商尚未拉取模型，请先点「🔄 模型」或在弹窗中输入一个测试模型名');
    }
    const ep = resolveExternalEndpoint(cfg, {
      kind: 'external',
      providerId: provider_id,
      model: targetModel,
    });
    if (!ep) throw new Error('提供商认证或地址不完整');
    const { text } = await callEndpointWithRetry(
      ep,
      '只回复一句简短打招呼。',
      '回复“2ch测试成功w”。',
      { maxTokens: 60 },
    );
    return { content: [{ type: 'text', text: `[${ep.model}] 连通成功：${text}` }] };
  },
);

server.registerTool(
  'app_save_routing',
  {
    title: 'App: Save Routing Bindings',
    description: 'UI 专用：保存默认常驻/路人路由、429降级、独立外部API按钮、独立翻译商与串民语风模式',
    inputSchema: {
      defaultRegular: routeTargetSchema,
      defaultCrowd: routeTargetSchema,
      fallbackProviderId: z.string().nullable().optional(),
      fallbackModel: z.string().nullable().optional(),
      quickExternal: z
        .object({
          providerId: z.string().optional(),
          model: z.string().optional(),
        })
        .nullable()
        .optional(),
      translator: z
        .object({
          providerId: z.string().optional(),
          model: z.string().optional(),
        })
        .nullable()
        .optional(),
      boardLanguageMode: z.enum(['zh_board', 'ja_2ch']).optional(),
      maxNativeAgents: z.number().int().min(1).max(3).default(3),
      maxRegularsPerRound: z.number().int().min(1).max(6).default(4),
      maxRegularPoolSize: z.number().int().min(4).max(30).optional(),
      enableCrowdBatch: z.boolean().default(true),
    },
    _meta: APP_ONLY_META,
  },
  async (args) => {
    const saved = llmStore.saveRouting(args);
    const store = loadStore();
    const evicted = pruneRegularsToCap(store.chuminPool, saved.maxRegularPoolSize);
    if (evicted.length > 0) saveStore(store);
    return {
      content: [
        {
          type: 'text',
          text: evicted.length > 0 ? `路由与语风配置已保存（按上限清理 ${evicted.length} 位不活跃常驻）` : '路由与语风配置已保存',
        },
      ],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_translate_posts',
  {
    title: 'App: Batch Translate Japanese Posts',
    description: 'UI 专用：调用独立翻译提供商批量翻译指定或未翻译的日文串民楼层',
    inputSchema: {
      thread_id: z.string().optional(),
      post_nums: z.array(z.number().int().min(1)).max(30).optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id, post_nums }) => {
    const cfg = llmStore.load();
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const isJaBoard = cfg.boardLanguageMode === 'ja_2ch';
    const targetNums =
      post_nums && post_nums.length > 0
        ? post_nums
        : thread.posts
            .slice(-30)
            .filter((p) => {
              if (p.role !== 'chumin' && p.role !== 'dm') return false;
              if (p.translatedContent) return false;
              const stripped = p.content.replace(/```aa[\s\S]*?```/g, '').trim();
              if (!stripped) return false;
              return isJaBoard || /[\u3040-\u30ff]/.test(stripped);
            })
            .map((p) => p.num);
    if (targetNums.length === 0) {
      return {
        content: [{ type: 'text', text: '当前没有待翻译的楼层' }],
        structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
      };
    }
    const res = await translatePostsBatch(thread, targetNums, cfg);
    if (res.translatedCount > 0) {
      thread.updatedAt = now2chTimestamp();
      saveStore(store);
    }
    return {
      content: [
        {
          type: 'text',
          text:
            res.translatedCount > 0
              ? `🌐 已批量翻译 ${res.translatedCount} 楼`
              : `翻译失败：${res.error || '未返回有效译文'}`,
        },
      ],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_run_external_wave',
  {
    title: 'App: Run External Wave',
    description: 'UI 专用：执行外部 API 串民微波次（支持独立外部API按钮强制覆盖）',
    inputSchema: {
      thread_id: z.string().optional(),
      max_regulars: z.number().int().min(1).max(6).optional(),
      use_quick_external: z.boolean().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id, max_regulars, use_quick_external }) => {
    const cfg = llmStore.load();
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    let forceExternal: { providerId: string; model?: string } | undefined;
    if (use_quick_external) {
      const q = cfg.routing.quickExternal;
      const chosenProv =
        (q?.providerId && cfg.providers.find((p) => p.id === q.providerId && isProviderConfigured(p))) ||
        cfg.providers.find((p) => isProviderConfigured(p) && Boolean(resolveProviderModel(p)));
      if (!chosenProv) {
        return {
          content: [{ type: 'text', text: '请先在「⚙️ API」中配置外部提供商并在路由中指定模型' }],
          structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
        };
      }
      const chosenModel =
        q?.providerId === chosenProv.id
          ? resolveProviderModel(chosenProv, q.model)
          : resolveProviderModel(chosenProv);
      if (!chosenModel) {
        return {
          content: [{ type: 'text', text: `提供商「${chosenProv.name}」尚未指定模型，请先拉取模型或在路由中填写模型名` }],
          structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
        };
      }
      forceExternal = {
        providerId: chosenProv.id,
        model: chosenModel,
      };
    }
    const res = await executeExternalWave(store, thread, cfg, max_regulars, forceExternal);
    const parts: string[] = [];
    if (res.createdNums.length > 0) parts.push(`外部API写入 ${res.createdNums.length} 楼`);
    else parts.push(res.errors.length ? `调用失败：${res.errors[0].slice(0, 80)}` : '本轮无外部API任务');
    if (res.skippedNativeCount > 0) parts.push(`${res.skippedNativeCount}个原生槽位已跳过`);
    if (res.lifecycleNote) parts.push(res.lifecycleNote);
    return {
      content: [{ type: 'text', text: parts.join('｜') }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

// App-only: Regulars Management (with Pin, Dormant & Per-Regular Route Override)
server.registerTool(
  'app_save_regular',
  {
    title: 'App: Save Regular ID',
    description: 'UI 专用：新增或更新常驻 ID、性格模板与独立 API 路由',
    inputSchema: {
      id: z.string().optional(),
      publicId: z.string().optional(),
      templateId: z.string().optional(),
      archetype: z.string().min(1),
      isCommonSense: z.boolean().default(false),
      pinned: z.boolean().default(false),
      active: z.boolean().default(true),
      baseWeight: z.number().int().min(5).max(100).default(60),
      triggerKeywords: z.array(z.string()).default([]),
      crossThreadChance: z.number().int().min(0).max(100).default(50),
      routeOverride: routeTargetSchema.nullable().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async (args) => {
    const store = loadStore();
    const cleanArch = args.archetype.trim();
    if (!cleanArch) throw new Error('性格特征不能为空');
    const existing = args.id?.trim()
      ? store.chuminPool.find((r) => r.id === args.id!.trim())
      : undefined;
    let pid = (args.publicId?.trim() || existing?.publicId || generatePublicId()).slice(0, 12);
    let regId = existing ? existing.id : `reg_${pid.toLowerCase()}`;
    if (!existing && store.chuminPool.some((r) => r.id === regId)) {
      pid = generatePublicId(`${pid}:${Date.now()}`);
      regId = `reg_${pid.toLowerCase()}`;
    }
    const tpl = PERSONALITY_TEMPLATES.find((t) => t.id === args.templateId);
    const next: RegularProfile = {
      id: regId,
      publicId: pid,
      templateId: tpl ? tpl.id : args.templateId || existing?.templateId || 'custom',
      templateName: tpl ? tpl.name : args.templateId === 'custom' ? '自定义' : existing?.templateName || '自定义',
      displayName: existing?.displayName || '以下、名無しにかわりましてVIPがお送りします',
      trip: existing?.trip,
      archetype: cleanArch,
      isCommonSense: args.isCommonSense,
      pinned: args.pinned || args.isCommonSense,
      active: args.active,
      activityScore: existing?.activityScore ?? 65,
      originThreadTitle: existing?.originThreadTitle,
      triggerRule: {
        baseWeight: args.baseWeight,
        triggerKeywords: args.triggerKeywords.filter(Boolean),
        crossThreadChance: args.crossThreadChance,
        maxPostsPerRound: 1,
      },
      threadMemories: existing?.threadMemories || {},
      memorySummary: '',
      memories: [],
      seenThreadIds: existing?.seenThreadIds || [],
      authoredThreadIds: existing?.authoredThreadIds || [],
      routeOverride:
        args.routeOverride === undefined
          ? existing?.routeOverride ?? null
          : args.routeOverride
            ? normalizeRouteTarget(args.routeOverride, { kind: 'native', nativeModel: 'flash_lite' })
            : null,
    };
    const idx = store.chuminPool.findIndex((r) => r.id === next.id);
    if (idx >= 0) store.chuminPool[idx] = next;
    else store.chuminPool.push(next);
    pruneRegularsToCap(store.chuminPool, llmStore.load().maxRegularPoolSize, new Set([next.id]));
    saveStore(store);
    return {
      content: [{ type: 'text', text: `已保存 AI 用户 ID:${next.publicId}` }],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_compress_regular_memories',
  {
    title: 'App: Compress Regular Memories',
    description: 'UI 专用：用默认外部 API 批量总结精简常驻 ID 记忆',
    inputSchema: {},
    _meta: APP_ONLY_META,
  },
  async () => {
    const store = loadStore();
    const n = await maybeCompressRegularMemories(store, llmStore.load(), true);
    saveStore(store);
    return {
      content: [{ type: 'text', text: n > 0 ? `已批量精简 ${n} 位常驻 ID 的记忆` : '暂无需要压缩的记忆（或未配置外部 API）' }],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_toggle_regular_state',
  {
    title: 'App: Toggle Regular Active/Pinned',
    description: 'UI 专用：切换常驻 ID 的休眠/唤醒或锁定状态',
    inputSchema: { id: z.string().min(1), field: z.enum(['active', 'pinned']) },
    _meta: APP_ONLY_META,
  },
  async ({ id, field }) => {
    const store = loadStore();
    const target = store.chuminPool.find((r) => r.id === id);
    if (target) {
      if (field === 'active') {
        target.active = !target.active;
        if (target.active) target.activityScore = Math.max(55, target.activityScore);
      } else {
        target.pinned = !target.pinned;
      }
      saveStore(store);
    }
    return {
      content: [{ type: 'text', text: '已更新状态' }],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_delete_regular',
  {
    title: 'App: Delete Regular ID',
    description: 'UI 专用：删除常驻 ID',
    inputSchema: { id: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ id }) => {
    const store = loadStore();
    const target = store.chuminPool.find((r) => r.id === id);
    if (target && target.authoredThreadIds && target.authoredThreadIds.length > 0) {
      throw new Error(`无法删除 ID:${target.publicId}：该用户仍担任 ${target.authoredThreadIds.length} 个串的串主，请先删除对应串。`);
    }
    store.chuminPool = store.chuminPool.filter((r) => r.id !== id);
    saveStore(store);
    return {
      content: [{ type: 'text', text: '已删除 AI 用户' }],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_clear_regular_memory',
  {
    title: 'App: Clear Regular Memory',
    description: 'UI 专用：清空某个常驻 ID 的全部或指定串记忆',
    inputSchema: { id: z.string().min(1), thread_id: z.string().optional() },
    _meta: APP_ONLY_META,
  },
  async ({ id, thread_id }) => {
    const store = loadStore();
    const target = store.chuminPool.find((r) => r.id === id);
    if (target) {
      if (thread_id) {
        if (target.threadMemories) delete target.threadMemories[thread_id];
        target.seenThreadIds = target.seenThreadIds.filter((t) => t !== thread_id);
        target.memories = (target.memories || []).filter((m) => m.threadId !== thread_id);
      } else {
        target.threadMemories = {};
        target.memorySummary = '';
        target.memories = [];
        target.seenThreadIds = [];
      }
      saveStore(store);
    }
    return {
      content: [{ type: 'text', text: thread_id ? '已清空该串记忆' : '已清空该常驻 ID 全部记忆' }],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_prune_regulars',
  {
    title: 'App: Prune Inactive Regulars & Update Cap',
    description: 'UI 专用：设置常驻池硬上限并清理不活跃未锁定常驻 ID',
    inputSchema: {
      max_pool_size: z.number().int().min(4).max(30).optional(),
      purge_inactive: z.boolean().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ max_pool_size, purge_inactive }) => {
    const cfg = max_pool_size ? llmStore.saveRouting({ maxRegularPoolSize: max_pool_size }) : llmStore.load();
    const store = loadStore();
    const removed: string[] = [];
    if (purge_inactive) {
      const keep: RegularProfile[] = [];
      for (const r of store.chuminPool) {
        if (!r.active && !isProtectedRegular(r)) {
          removed.push(`ID:${r.publicId}`);
        } else {
          keep.push(r);
        }
      }
      store.chuminPool = keep;
    }
    const evicted = pruneRegularsToCap(store.chuminPool, cfg.maxRegularPoolSize ?? DEFAULT_MAX_REGULAR_POOL);
    removed.push(...evicted);
    saveStore(store);
    return {
      content: [
        {
          type: 'text',
          text: removed.length > 0 ? `已清理 ${removed.length} 位不活跃常驻（上限 ${cfg.maxRegularPoolSize}）` : `已更新常驻池上限为 ${cfg.maxRegularPoolSize}`,
        },
      ],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

// ---------------------------------------------------------------------------
// AA Theater Brief & Auto-DM (Pure AI DM Mode) Tools
// ---------------------------------------------------------------------------
function evaluateAutoDmTrigger(thread: Thread): {
  shouldWake: boolean;
  reason: string;
  repliesSinceDm: number;
  lastDmFloor: number;
  ankaReady: boolean;
} {
  const cfg = ensureAutoDm(thread);
  let lastDmFloor = 0;
  for (let i = thread.posts.length - 1; i >= 0; i--) {
    if (thread.posts[i].role === 'dm') {
      lastDmFloor = thread.posts[i].num;
      break;
    }
  }
  const repliesSinceDm = thread.posts.filter((p) => p.num > lastDmFloor && p.role === 'chumin').length;
  const anka = thread.activeAnka;
  let ankaReady = false;
  let ankaReason = '';
  if (anka && anka.status === 'open') {
    if (anka.mode === 'floor' && anka.targetFloors.some((f) => thread.posts.length >= f)) {
      ankaReady = true;
      ankaReason = `安价目标楼层 >>${anka.targetFloors[0]} 已撞线`;
    } else if (anka.mode === 'vote' && repliesSinceDm >= Math.max(3, cfg.wakeAfterReplies)) {
      ankaReady = true;
      ankaReason = `投票安价已收集 ${repliesSinceDm} 楼回复`;
    } else if (anka.mode === 'free_pick' && repliesSinceDm >= Math.max(3, cfg.wakeAfterReplies)) {
      ankaReady = true;
      ankaReason = `自由安价已收集 ${repliesSinceDm} 楼回复`;
    }
  }

  if (!cfg.enabled) {
    return { shouldWake: false, reason: '纯AI导游未开启', repliesSinceDm, lastDmFloor, ankaReady };
  }
  if (cfg.turnsRun >= cfg.maxConsecutiveTurns) {
    return {
      shouldWake: false,
      reason: `已达连续推演上限（${cfg.turnsRun}/${cfg.maxConsecutiveTurns} 幕），等待玩家点击继续或重置`,
      repliesSinceDm,
      lastDmFloor,
      ankaReady,
    };
  }
  if (cfg.lastWakeAtFloor && cfg.lastWakeAtFloor >= thread.posts.length) {
    return { shouldWake: false, reason: '当前楼层已触发过唤醒', repliesSinceDm, lastDmFloor, ankaReady };
  }
  if (cfg.wakeOnAnkaHit && ankaReady) {
    return { shouldWake: true, reason: ankaReason, repliesSinceDm, lastDmFloor, ankaReady };
  }
  if (repliesSinceDm >= cfg.wakeAfterReplies) {
    return {
      shouldWake: true,
      reason: `串民回复已满 ${repliesSinceDm}/${cfg.wakeAfterReplies} 楼`,
      repliesSinceDm,
      lastDmFloor,
      ankaReady,
    };
  }
  return {
    shouldWake: false,
    reason: `等待更多串民回复（当前 ${repliesSinceDm}/${cfg.wakeAfterReplies} 楼）`,
    repliesSinceDm,
    lastDmFloor,
    ankaReady,
  };
}

server.registerTool(
  'get_theater_brief',
  {
    title: '获取 AA 小剧场绘制简报与规范',
    description:
      '绘制 AA 小剧场前调用：返回当前串最近剧情、本地可用 AA 角色分组目录、当前语风模式以及小剧场与自主连续骰点推演规范。',
    inputSchema: {
      thread_id: z.string().optional(),
      autonomous_mode: z.boolean().optional(),
    },
  },
  async ({ thread_id, autonomous_mode = false }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const llmCfg = llmStore.load();
    const allAa = aaLib.listAll();
    const byCat = new Map<string, string[]>();
    for (const a of allAa) {
      const k = a.dir || a.category;
      if (!byCat.has(k)) byCat.set(k, []);
      const arr = byCat.get(k)!;
      if (arr.length < 4) arr.push(`${a.id}(${a.name.slice(0, 22)})`);
    }
    const aaIndexLines = Array.from(byCat.entries())
      .slice(0, 18)
      .map(([dir, ids]) => `- ${dir}: ${ids.join(', ')}`);

    const isJa = llmCfg.boardLanguageMode === 'ja_2ch';
    const isAiDmThread = thread.ownerMode === 'ai_dm' || Boolean(thread.autoDm?.enabled);
    const rules = isJa
      ? [
          '【AA劇場・執筆ガイドライン】',
          '1. 実在AA使用：get_aa / search_aa(online=true) から実在のAAを取得して使用する（手描き崩れAA禁止）。感情に合わせて表情を切り替える。',
          '2. レイアウト：キャラAAは ```aa ... ``` で囲み、### 見出し、**強調**、--- 区切り線を適宜活用する。',
          autonomous_mode
            ? '3. ★自律ダイス進行ON：1幕の中で roll_dice（公開/シークレット）を最大5回まで連続実行し、戦闘・探索・交渉の起承転結を一気に描き切ってよい。ただし主人公の瀕死、重大分岐、戦局を覆すクリティカル／ファンブル発生時は必ずそこで止めて安価・投票でスレ民に委ねること。'
            : '3. ステップ進行：1シーンの演出に集中し、末尾に <anko> または <anka> を自然に配置して選択をスレ民に委ねる。',
          isAiDmThread
            ? '4. 純日本語出力（ja_2ch）：本文は100%自然な日本語の2ch/やる夫スレ文体で書き、post_as_dm には content のみ渡すこと（translated_content は書かない・翻訳は外部翻訳器が自動処理）。スレ内に中国語レスがあっても内容を理解した上で日本語のみで返信すること。'
            : '4. バイリンガル出力（ja_2ch）：content に純日本語の2ch/やる夫スレ原文を記述する（translated_content を省略すると外部翻訳器が自動翻訳）。',
        ]
      : [
          '【AA 小剧场绘制规范】',
          '1. 真实素材：优先通过 get_aa / search_aa(online=true) 调取真实 AA（禁止手编乱码 AA），按情绪切换表情。',
          '2. 排版清晰：使用 ```aa ... ``` 包裹角色 AA，支持 ### 场景标题、**加粗** 与 --- 分割线。',
          autonomous_mode
            ? '3. ★自主推演模式已开启：允许你在本幕内连续调用 roll_dice（明/暗骰）完成 2~5 轮连贯战斗、探索或交涉判定，拿到真实出目后一气呵成编排完整起承转合的 AA 小剧场，无需每骰一步就停下！护栏：单幕最多 5 次关键判定；若遇到主角濒死、重大主线抉择或足以颠覆局势的大成功/大失败，必须在此刹车将选择权交给玩家/串民。'
            : '3. 分步模式：本幕聚焦单场景演出，结尾可自然挂载 1 个 <anko> 或 <anka> 将后续选择权交给玩家/串民。',
          '4. 中文输出（zh_board 模式）：使用流畅自然的中文跑团剧场文风。',
        ];

    const pub = formatPublicThreadText(thread, {
      compactWindow: true,
      recentCount: 10,
      stripAa: true,
      langMode: llmCfg.boardLanguageMode,
    });

    return {
      content: [
        {
          type: 'text',
          text: [
            ...rules,
            '',
            isJa
              ? `【ローカル利用可能AA一覧（計 ${allAa.length} 件）】`
              : `【本地可用 AA 目录摘要（共 ${allAa.length} 条）】`,
            ...aaIndexLines,
            '',
            isJa ? '【現在の公開スレ状況】' : '【当前公开串进度】',
            pub,
          ].join('\n'),
        },
      ],
    };
  },
);

server.registerTool(
  'app_adopt_passerby',
  {
    title: 'App: Adopt passerby post into AI user pool',
    description: 'UI 专用：将指定匿名楼层的网友收录进 AI 用户池，保留其 ID 与该楼发言记忆',
    inputSchema: {
      thread_id: z.string().optional(),
      floor: z.number().int().min(1),
    },
    _meta: APP_ONLY_META,
  },
  async ({ thread_id, floor }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const post = thread.posts.find((p) => p.num === floor);
    if (!post || post.role !== 'chumin') throw new Error(`找不到可收录的回复楼层 #${floor}`);
    if (post.executor === 'user') throw new Error(`>>${floor} 是真人账号发布的楼层，无法收录进 AI 用户池`);
    if (post.personaId) {
      return {
        content: [{ type: 'text', text: `ID:${post.userId} 已在 AI 用户池中` }],
        structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
      };
    }
    const uidLower = post.userId.toLowerCase();
    const existing = store.chuminPool.find(
      (r) => r.publicId.toLowerCase() === uidLower || r.id === `reg_${uidLower}`,
    );
    let targetReg: RegularProfile;
    if (existing) {
      existing.active = true;
      targetReg = existing;
    } else {
      targetReg = adoptPasserbyAsRegular(
        store.chuminPool,
        post.content,
        thread.id,
        thread.title,
        post.timestamp || now2chTimestamp(),
        post.userId,
        llmStore.load().maxRegularPoolSize,
      );
    }
    post.personaId = targetReg.id;
    saveStore(store);
    return {
      content: [{ type: 'text', text: `已将 >>${floor}（ID:${targetReg.publicId}）收录进 AI 用户池` }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'get_auto_dm_status',
  {
    title: '检查纯 AI 导游状态与唤醒条件',
    description: '查看指定串的纯 AI 导游配置、绑定对话 ID 与当前是否满足自动唤醒条件（shouldWake）。',
    inputSchema: { thread_id: z.string().optional() },
  },
  async ({ thread_id }) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, thread_id);
    const cfg = ensureAutoDm(thread);
    const evalRes = evaluateAutoDmTrigger(thread);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ threadId: thread.id, title: thread.title, autoDm: cfg, trigger: evalRes }, null, 2),
        },
      ],
    };
  },
);

server.registerTool(
  'configure_auto_dm',
  {
    title: '配置纯 AI 导游与绑定 Antigravity 对话',
    description: '设置纯 AI 导游开关、绑定专属 Antigravity 对话 ID、更新唤醒阈值或递增/重置连推计数。',
    inputSchema: {
      thread_id: z.string().optional(),
      enabled: z.boolean().optional(),
      publish_mode: z.enum(['direct', 'draft']).optional(),
      wake_after_replies: z.number().int().min(1).max(20).optional(),
      wake_on_anka_hit: z.boolean().optional(),
      allow_autonomous_theater: z.boolean().optional(),
      max_consecutive_turns: z.number().int().min(1).max(30).optional(),
      bound_conversation_id: z.string().nullable().optional(),
      bound_conversation_title: z.string().nullable().optional(),
      rename_title: z.string().optional(),
      model: z.enum(['flash_lite', 'flash', 'pro']).optional(),
      increment_turn: z.boolean().optional(),
      reset_turns: z.boolean().optional(),
      mark_woken: z.boolean().optional(),
    },
  },
  async (args) => {
    const store = loadStore();
    const thread = getThreadOrActive(store, args.thread_id);
    const cfg = ensureAutoDm(thread);
    if (args.enabled !== undefined) cfg.enabled = args.enabled;
    if (args.publish_mode) cfg.publishMode = args.publish_mode;
    if (args.wake_after_replies !== undefined) cfg.wakeAfterReplies = args.wake_after_replies;
    if (args.wake_on_anka_hit !== undefined) cfg.wakeOnAnkaHit = args.wake_on_anka_hit;
    if (args.allow_autonomous_theater !== undefined) cfg.allowAutonomousTheater = args.allow_autonomous_theater;
    if (args.max_consecutive_turns !== undefined) cfg.maxConsecutiveTurns = args.max_consecutive_turns;
    if (args.bound_conversation_id !== undefined) {
      cfg.boundConversationId = args.bound_conversation_id || undefined;
    }
    if (args.bound_conversation_title !== undefined) {
      cfg.boundConversationTitle = args.bound_conversation_title || undefined;
    }
    if (args.rename_title && args.rename_title.trim()) {
      thread.title = args.rename_title.trim();
    }
    if (args.model) cfg.model = args.model;
    if (args.reset_turns) cfg.turnsRun = 0;
    if (args.increment_turn) cfg.turnsRun += 1;
    if (args.mark_woken) cfg.lastWakeAtFloor = thread.posts.length;
    saveStore(store);
    return {
      content: [
        {
          type: 'text',
          text: `已更新串 [${thread.id}] 纯 AI 导游配置：enabled=${cfg.enabled}，连推 ${cfg.turnsRun}/${cfg.maxConsecutiveTurns}${cfg.boundConversationId ? `，绑定对话 ${cfg.boundConversationId}` : ''}`,
        },
      ],
    };
  },
);

server.registerTool(
  'app_switch_account',
  {
    title: 'App: Switch Active Account',
    description: 'UI 专用：切换当前登录的 2ch 账号（按账号 ID 判定各串串主/串民权限）',
    inputSchema: { account_id: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ account_id }) => {
    const store = loadStore();
    const { accounts } = ensureAccounts(store);
    const target = accounts.find((a) => a.id === account_id && a.kind === 'human');
    if (!target) throw new Error('未找到指定的真人账号');
    store.currentAccountId = target.id;
    saveStore(store);
    return {
      content: [{ type: 'text', text: `已切换账号为：${target.handle} (${target.id})` }],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_save_account',
  {
    title: 'App: Create or Update Human Account',
    description: 'UI 专用：创建新真人账号或修改当前账号昵称与 trip 种子',
    inputSchema: {
      id: z.string().optional(),
      handle: z.string().min(1).max(24),
      trip_seed: z.string().optional(),
      switch_to: z.boolean().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ id, handle, trip_seed, switch_to = true }) => {
    const store = loadStore();
    const { accounts } = ensureAccounts(store);
    const cleanHandle = handle.trim();
    if (!cleanHandle) throw new Error('账号昵称不能为空');
    const existing = id ? accounts.find((a) => a.id === id && a.kind === 'human') : undefined;
    let target: Account;
    if (existing) {
      existing.handle = cleanHandle;
      if (trip_seed !== undefined && trip_seed.trim()) {
        existing.tripSeed = trip_seed.trim();
        existing.publicId = generatePublicId(existing.tripSeed);
      }
      target = existing;
    } else {
      const seed = trip_seed?.trim() || `${cleanHandle}-${crypto.randomBytes(3).toString('hex')}`;
      target = {
        id: `acc_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
        handle: cleanHandle,
        tripSeed: seed,
        publicId: generatePublicId(seed),
        kind: 'human',
        createdAt: now2chTimestamp(),
      };
      accounts.push(target);
    }
    if (switch_to) store.currentAccountId = target.id;
    saveStore(store);
    return {
      content: [{ type: 'text', text: existing ? `已更新账号：${target.handle} (ID:${target.publicId})` : `已新建并切换账号：${target.handle} (ID:${target.publicId})` }],
      structuredContent: buildUiState(store) as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_save_auto_dm',
  {
    title: 'App: Save Auto-DM Config',
    description: 'UI 专用：保存本串自动导游配置与连推计数控制',
    inputSchema: {
      thread_id: z.string().optional(),
      enabled: z.boolean().optional(),
      publishMode: z.enum(['direct', 'draft']).optional(),
      wakeAfterReplies: z.number().int().min(1).max(20).optional(),
      wakeOnAnkaHit: z.boolean().optional(),
      allowAutonomousTheater: z.boolean().optional(),
      maxConsecutiveTurns: z.number().int().min(1).max(30).optional(),
      model: z.enum(['flash_lite', 'flash', 'pro']).optional(),
      boundConversationId: z.string().nullable().optional(),
      boundConversationTitle: z.string().nullable().optional(),
      resetTurns: z.boolean().optional(),
      markWoken: z.boolean().optional(),
      incrementTurn: z.boolean().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async (args) => {
    const store = loadStore();
    const { currentAccount } = ensureAccounts(store);
    const thread = getThreadOrActive(store, args.thread_id);
    if (thread.ownerMode !== 'ai_dm' && thread.ownerAccountId !== currentAccount.id) {
      throw new Error('无权修改他人串的自动导游配置');
    }
    const cfg = ensureAutoDm(thread);
    if (args.enabled !== undefined) cfg.enabled = args.enabled;
    if (args.publishMode) {
      // AI DM threads hide the draft drawer from non-owners, so keep direct publish
      cfg.publishMode = thread.ownerMode === 'ai_dm' ? 'direct' : args.publishMode;
    }
    if (args.wakeAfterReplies !== undefined) cfg.wakeAfterReplies = args.wakeAfterReplies;
    if (args.wakeOnAnkaHit !== undefined) cfg.wakeOnAnkaHit = args.wakeOnAnkaHit;
    if (args.allowAutonomousTheater !== undefined) cfg.allowAutonomousTheater = args.allowAutonomousTheater;
    if (args.maxConsecutiveTurns !== undefined) cfg.maxConsecutiveTurns = args.maxConsecutiveTurns;
    if (args.model) cfg.model = args.model;
    if (args.boundConversationId !== undefined) cfg.boundConversationId = args.boundConversationId || undefined;
    if (args.boundConversationTitle !== undefined) {
      cfg.boundConversationTitle = args.boundConversationTitle || undefined;
    }
    if (args.resetTurns) cfg.turnsRun = 0;
    if (args.incrementTurn) cfg.turnsRun += 1;
    if (args.markWoken) cfg.lastWakeAtFloor = thread.posts.length;
    saveStore(store);
    return {
      content: [{ type: 'text', text: cfg.enabled ? '🤖 纯 AI 导游配置已保存（运行中）' : '🤖 纯 AI 导游配置已保存' }],
      structuredContent: buildUiState(store, thread.id) as unknown as Record<string, unknown>,
    };
  },
);

// App-only: AA Library
server.registerTool(
  'app_list_aa',
  {
    title: 'App: List AA',
    description: 'UI 专用：搜索本地 AA 库',
    inputSchema: { query: z.string().optional() },
    _meta: APP_ONLY_META,
  },
  async ({ query }) => {
    const items = aaLib.searchLocal(query, undefined, 500);
    return { content: [{ type: 'text', text: 'ok' }], structuredContent: { items } as unknown as Record<string, unknown> };
  },
);

server.registerTool(
  'app_search_online_aa',
  {
    title: 'App: Search online AA',
    description: 'UI 专用：从 AAMZ (aa.yaruyomi.com) 检索并缓存',
    inputSchema: { query: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ query }) => {
    const res = await aaLib.searchOnlineAndCache(query, 8);
    const localItems = aaLib.searchLocal(query, undefined, 60);
    const seen = new Set<string>();
    const items = [...res.hits, ...localItems].filter((a) => {
      if (seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    });
    return {
      content: [{ type: 'text', text: res.note || `在线抓取并缓存了 ${res.hits.length} 条 AA` }],
      structuredContent: { items, note: res.note } as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_import_mlt',
  {
    title: 'App: Import MLT/AST AA pack',
    description: 'UI 专用：粘贴导入 .mlt/.ast 角色包',
    inputSchema: { pack_name: z.string().min(1), content: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ pack_name, content }) => {
    const created = aaLib.importMltText(content, pack_name);
    const items = aaLib.searchLocal('', undefined, 80);
    return {
      content: [{ type: 'text', text: `已导入 ${created.length} 个 AA` }],
      structuredContent: { items, imported: created.length } as unknown as Record<string, unknown>,
    };
  },
);

async function startLocalWebBridge(startPort: number): Promise<string | undefined> {
  if (startPort <= 0) return undefined;

  const createServer = () =>
    http.createServer(async (req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (req.method === 'GET' && (urlPath === '/' || urlPath === '/board.html')) {
        let html = '<!doctype html><html><body><h3>board.html not built yet</h3></body></html>';
        if (fs.existsSync(UI_HTML_PATH)) {
          html = fs.readFileSync(UI_HTML_PATH, 'utf8');
        }
        const bridgeTag = `<script>window.__ANKA_WEB_BRIDGE__ = ${JSON.stringify({
          hostKind: HOST_KIND,
          apiBase: '',
        })};</script>`;
        html = html.includes('</head>') ? html.replace('</head>', `${bridgeTag}</head>`) : bridgeTag + html;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      if (req.method === 'POST' && urlPath === '/api/tool') {
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {
            name?: string;
            arguments?: Record<string, unknown>;
          };
          const toolName = String(body.name || '').trim();
          const reg = httpToolRegistry.get(toolName);
          if (!reg) {
            res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ isError: true, content: [{ type: 'text', text: `未知工具: ${toolName}` }] }));
            return;
          }
          const rawArgs = body.arguments && typeof body.arguments === 'object' ? body.arguments : {};
          const parsedArgs = reg.schema ? (reg.schema.parse(rawArgs) as Record<string, unknown>) : rawArgs;
          const result = await reg.handler(parsedArgs);
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify(result));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ isError: true, content: [{ type: 'text', text: msg }] }));
        }
        return;
      }

      if (req.method === 'POST' && urlPath === '/api/dispatch') {
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as { text?: string };
          const text = String(body.text || '').trim();
          if (text) {
            pendingHostEvents.push({
              id: `ev_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
              text,
              createdAt: new Date().toISOString(),
            });
            if (pendingHostEvents.length > 30) pendingHostEvents.shift();
          }
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: true, queued: pendingHostEvents.length }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: String(err) }));
        }
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    });

  for (let offset = 0; offset < 20; offset++) {
    const port = startPort + offset;
    const srv = createServer();
    const bound = await new Promise<boolean>((resolve) => {
      srv.once('error', () => resolve(false));
      srv.listen(port, '127.0.0.1', () => resolve(true));
    });
    if (bound) {
      return `http://127.0.0.1:${port}`;
    }
  }
  return undefined;
}

if (REQUESTED_WEB_PORT > 0) {
  activeWebUrl = await startLocalWebBridge(REQUESTED_WEB_PORT);
  if (activeWebUrl) {
    console.error(`[anka-2ch] Local Web UI (${HOST_KIND}) listening at ${activeWebUrl}`);
  }
}

const transport = new StdioServerTransport();
await server.connect(transport);
