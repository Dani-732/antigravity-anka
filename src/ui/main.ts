import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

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
  executor?: 'native' | 'external' | 'user';
  timestamp: string;
  content: string;
  translatedContent?: string;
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

interface Thread {
  id: string;
  board: string;
  title: string;
  dmName: string;
  dmTrip: string;
  ownerMode?: 'human_dm' | 'ai_dm';
  updatedAt: string;
  posts: Post[];
  activeAnka: ActiveAnka | null;
  publicRecap?: PublicRecap | null;
  autoDm?: AutoDmConfig;
  dmNotes: string;
  dmDocs?: DmDoc[];
  secretRolls: DiceRollRecord[];
}

interface ThreadPreviewLine {
  num: number;
  role: string;
  name: string;
  userId: string;
  snippet: string;
}

interface AccountSummary {
  id: string;
  handle: string;
  publicId?: string;
  kind: 'human' | 'ai';
  trip: string;
  createdAt: string;
}

interface ThreadSummary {
  id: string;
  board: string;
  title: string;
  dmName: string;
  ownerAccountId?: string;
  ownerHandle?: string;
  ownerPublicId?: string;
  ownerMode?: 'human_dm' | 'ai_dm';
  isOwner?: boolean;
  postCount: number;
  hasActiveAnka: boolean;
  ankaPrompt?: string;
  updatedAt: string;
  openingSnippet: string;
  recentPreviews: ThreadPreviewLine[];
  visitedRegularHandles: string[];
}

interface PersonalityTemplate {
  id: string;
  name: string;
  archetype: string;
  isCommonSense: boolean;
  defaultKeywords: string[];
  defaultCrossThreadChance: number;
}

interface RegularMemory {
  threadId: string;
  threadTitle: string;
  summary: string;
  metIds?: string[];
  createdAt: string;
}

interface RouteTarget {
  kind: 'native' | 'external';
  nativeModel?: 'flash_lite' | 'flash' | 'pro' | 'inherit';
  providerId?: string;
  model?: string;
}

interface ThreadMemoryBucket {
  threadId: string;
  threadTitle: string;
  summary: string;
  entries: Array<{ summary: string; metIds?: string[]; createdAt: string }>;
  lastActiveAt: string;
}

interface RegularProfile {
  id: string;
  publicId: string;
  templateId: string;
  templateName: string;
  archetype: string;
  isCommonSense: boolean;
  pinned: boolean;
  active: boolean;
  activityScore: number;
  originThreadTitle?: string;
  authoredThreadIds?: string[];
  triggerRule: {
    baseWeight: number;
    triggerKeywords: string[];
    crossThreadChance: number;
  };
  threadMemories?: Record<string, ThreadMemoryBucket>;
  memorySummary?: string;
  memories: RegularMemory[];
  seenThreadIds: string[];
  routeOverride?: RouteTarget | null;
}

interface SafeProviderView {
  id: string;
  name: string;
  provider: 'gemini' | 'vertex' | 'openai' | 'anthropic';
  baseUrl: string;
  defaultModel: string;
  temperature: number;
  apiKeyMasked: string;
  hasApiKey: boolean;
  hasServiceAccount?: boolean;
  serviceAccountEmail?: string;
  vertexProject?: string;
  vertexLocation?: string;
  cachedModels: string[];
}

interface SafeLlmConfig {
  providers: SafeProviderView[];
  routing: {
    defaultRegular: RouteTarget;
    defaultCrowd: RouteTarget;
    fallbackProviderId?: string;
    fallbackModel?: string;
    quickExternal?: {
      providerId?: string;
      model?: string;
    };
    translator?: {
      providerId?: string;
      model?: string;
    };
  };
  boardLanguageMode?: 'zh_board' | 'ja_2ch';
  maxNativeAgents: number;
  maxRegularsPerRound: number;
  maxRegularPoolSize?: number;
  enableCrowdBatch: boolean;
}

interface AaEntry {
  id: string;
  name: string;
  category: string;
  dir?: string;
  tags: string[];
  art: string;
  source: string;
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

interface HostModelOption {
  value: 'flash_lite' | 'flash' | 'pro' | 'inherit';
  label: string;
  shortLabel: string;
  hint: string;
}

interface HostProfile {
  kind: 'antigravity' | 'claude' | 'codex' | 'dsh' | 'generic';
  displayName: string;
  nativeSourceLabel: string;
  nativeBadgePrefix: string;
  models: HostModelOption[];
  webUrl?: string;
}

interface UiState {
  activeThreadId: string;
  hostProfile?: HostProfile;
  currentAccountId?: string;
  accounts?: AccountSummary[];
  isThreadOwner?: boolean;
  threads: ThreadSummary[];
  thread: Thread;
  regulars: RegularProfile[];
  templates?: PersonalityTemplate[];
  llmConfig: SafeLlmConfig;
  pendingDraft?: PendingDraft | null;
  pendingDrafts?: PendingDraft[];
  pendingDraftCount?: number;
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let state: UiState | null = null;
let currentView: 'board' | 'thread' = 'thread';
let dmOnlyFilter = false;
let uidFilter: string | null = null;
let manualDark: boolean | null = null;
let canSendMessage = false;
let aaItems: AaEntry[] = [];
let selectedAaDir = '';
const expandedAaDirs = new Set<string>(['内置经典', '2ch', 'アニメ・漫画', 'ゲーム', '本地导入', 'AAMZ在线']);
let aaInsertTarget: 'composer' | 'draft' | 'editor' = 'composer';
let selectedDraftId: string | null = null;
let draftBannerDismissedKey: string | null = null;
const seenDraftIds = new Set<string>();
let editorSource: { kind: 'composer' } | { kind: 'draft'; draftId: string | null } = { kind: 'composer' };
let editorPreviewOn = false;
let showTranslated = true;
const flippedPostNums = new Set<number>();
let autoDmWakeInFlight = false;
const PAGE_SIZE = 30;
let currentPage = 1;
let lastTotalPages = 1;
const AA_ZOOMS = [
  { label: 'AA:100%', size: '12px' },
  { label: 'AA:80%', size: '10px' },
  { label: 'AA:65%', size: '8.5px' },
];
let aaZoomIdx = 0;
let pollingInFlight = false;
let selectedDmDocId: string | null = null;
let dmDocTagFilter: string | null = null;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function resetDmDocEditor() {
  $<HTMLInputElement>('dm-doc-edit-id').value = '';
  $<HTMLInputElement>('dm-doc-title').value = '';
  $<HTMLInputElement>('dm-doc-tags').value = '';
  $<HTMLTextAreaElement>('dm-doc-content').value = '';
  $('dm-doc-editor-title').textContent = '新建资料页';
  $('dm-doc-status').textContent = '';
  $('btn-del-dm-doc').classList.add('hidden');
}

function loadDmDocToEditor(doc: DmDoc) {
  $<HTMLInputElement>('dm-doc-edit-id').value = doc.id;
  $<HTMLInputElement>('dm-doc-title').value = doc.title;
  $<HTMLInputElement>('dm-doc-tags').value = (doc.tags || []).join(', ');
  $<HTMLTextAreaElement>('dm-doc-content').value = doc.content;
  $('dm-doc-editor-title').textContent = '编辑资料页';
  $('dm-doc-status').textContent = `更新于 ${doc.updatedAt}`;
  $('btn-del-dm-doc').classList.remove('hidden');
}

function renderSecretDocs(s: UiState) {
  const docs = s.thread.dmDocs || [];
  const allTags = Array.from(new Set(docs.flatMap((d) => d.tags || [])));
  const tagBar = $('dm-doc-tag-filter');
  if (allTags.length === 0) {
    tagBar.innerHTML = '';
  } else {
    tagBar.innerHTML =
      `<button type="button" class="tag-pill ${!dmDocTagFilter ? 'active' : ''}" data-filter-tag="">全部(${docs.length})</button>` +
      allTags
        .map(
          (t) =>
            `<button type="button" class="tag-pill ${dmDocTagFilter === t ? 'active' : ''}" data-filter-tag="${escapeHtml(t)}">【${escapeHtml(t)}】</button>`,
        )
        .join('');
  }

  const q = ($<HTMLInputElement>('dm-doc-search')?.value || '').trim().toLowerCase();
  const filtered = docs.filter((d) => {
    if (dmDocTagFilter && !(d.tags || []).includes(dmDocTagFilter)) return false;
    if (q) {
      const hay = `${d.title}\n${(d.tags || []).join(' ')}\n${d.content}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const listEl = $('dm-docs-list');
  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="muted-text" style="padding:4px 0">${
      docs.length === 0 ? '本串暂无里设定档案，点右上角「＋ 新建档案」或在对话让主模型建档。' : '无匹配档案'
    }</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((d) => {
      const tagHtml = (d.tags || []).map((t) => `<span>【${escapeHtml(t)}】</span>`).join('');
      return `
        <div class="dm-doc-item ${d.id === selectedDmDocId ? 'active' : ''}" data-doc-id="${escapeHtml(d.id)}">
          <div class="dm-doc-item-title">
            <span>${escapeHtml(d.title)}</span>
            <span class="muted-text">${d.content.length}字</span>
          </div>
          <div class="dm-doc-item-meta">${tagHtml}<span>${escapeHtml(d.updatedAt)}</span></div>
        </div>
      `;
    })
    .join('');
}
const app = new App({ name: '2ch 安价跑团', version: '0.3.0' }, {});

// ---------------------------------------------------------------------------
// Toast & Helpers
// ---------------------------------------------------------------------------
function randomMaskId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

const TPL_DICE = '[检定名, 1d100]';
const TPL_ANKO =
  '\n<anko title="安科标题" crit="true">\n选项1\n选项2\n选项3\n</anko>\n';
const TPL_ANKA =
  '\n<anka mode="floor" offset="3">\n在这里填写安价题目\n</anka>\n';
const TPL_VOTE =
  '\n<anka mode="vote" prompt="投票安价题目">\n1. 选项一\n2. 选项二\n3. 选项三\n</anka>\n';

function insertAtCursor(el: HTMLTextAreaElement, text: string) {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  el.value = el.value.slice(0, start) + text + el.value.slice(end);
  const nextPos = start + text.length;
  el.focus();
  el.setSelectionRange(nextPos, nextPos);
}

function draftToUnifiedText(draft: PendingDraft): string {
  const prefix = (draft.content || '').trim();
  if (draft.kind === 'anka') {
    const mode = draft.ankaMode || 'floor';
    if (mode === 'vote') {
      const promptAttr = (draft.ankaPrompt || '投票安价').replace(/"/g, '');
      const opts = (draft.ankaOptions || []).map((o, i) => `${i + 1}. ${o}`).join('\n');
      const block = `<anka mode="vote" prompt="${promptAttr}">\n${opts}\n</anka>`;
      return prefix ? `${prefix}\n\n${block}` : block;
    }
    const offsetAttr = mode === 'floor' ? ` offset="${draft.ankaOffset ?? 3}"` : '';
    const block = `<anka mode="${mode}"${offsetAttr}>\n${draft.ankaPrompt || ''}\n</anka>`;
    return prefix ? `${prefix}\n\n${block}` : block;
  }
  if (draft.kind === 'anko') {
    const critAttr = draft.ankoCritSlot ? ' crit="true"' : '';
    const opts = (draft.ankoOptions || []).join('\n');
    const block = `<anko title="${(draft.ankoTitle || '安科选项').replace(/"/g, '')}"${critAttr}>\n${opts}\n</anko>`;
    return prefix ? `${prefix}\n\n${block}` : block;
  }
  let text = prefix;
  if (draft.diceExpr) {
    const diceTag = draft.diceLabel ? `[${draft.diceLabel}, ${draft.diceExpr}]` : `[${draft.diceExpr}]`;
    text = text ? `${text}\n\n${diceTag}` : diceTag;
  }
  return text;
}

function getDraftList(s: UiState | null): PendingDraft[] {
  if (!s) return [];
  if (Array.isArray(s.pendingDrafts)) return s.pendingDrafts;
  return s.pendingDraft ? [s.pendingDraft] : [];
}

function getDraftSummaryText(draft: PendingDraft): string {
  if (draft.kind === 'anka') return `安价：${(draft.ankaPrompt || '').slice(0, 32)}`;
  if (draft.kind === 'anko') return `安科：${(draft.ankoTitle || '').slice(0, 32)}`;
  const raw = (draft.content || '').replace(/\s+/g, ' ').trim();
  if (draft.kind === 'mask_post') {
    return `[马甲${draft.maskId ? ':' + draft.maskId : ''}] ${raw.slice(0, 30)}`;
  }
  return raw.slice(0, 38) || '(空草稿)';
}

function resetDraftEditor() {
  selectedDraftId = null;
  $<HTMLInputElement>('draft-edit-id').value = '';
  $<HTMLInputElement>('draft-is-mask').checked = false;
  $('draft-mask-row').classList.add('hidden');
  $<HTMLInputElement>('draft-mask-id').value = '';
  $<HTMLInputElement>('draft-mask-name').value = '';
  $<HTMLTextAreaElement>('draft-content').value = '';
  $<HTMLTextAreaElement>('draft-translated-content').value = '';
  ($<HTMLDetailsElement>('draft-tr-details')).open = false;
  $('draft-editor-title').textContent = '新建草稿';
  $('btn-discard-draft').classList.add('hidden');
}

function loadDraftToEditor(draft: PendingDraft) {
  selectedDraftId = draft.id;
  $<HTMLInputElement>('draft-edit-id').value = draft.id;
  const isMask = draft.kind === 'mask_post';
  $<HTMLInputElement>('draft-is-mask').checked = isMask;
  $('draft-mask-row').classList.toggle('hidden', !isMask);
  $<HTMLInputElement>('draft-mask-id').value = draft.maskId || '';
  $<HTMLInputElement>('draft-mask-name').value = draft.maskName || '';
  $<HTMLTextAreaElement>('draft-content').value = draftToUnifiedText(draft);
  const trVal = draft.translatedContent || '';
  $<HTMLTextAreaElement>('draft-translated-content').value = trVal;
  ($<HTMLDetailsElement>('draft-tr-details')).open = Boolean(trVal);
  const kindLabel =
    draft.kind === 'mask_post'
      ? '🎭 马甲草稿'
      : draft.kind === 'anko'
        ? '📋 安科草稿'
        : draft.kind === 'anka'
          ? '📢 安价草稿'
          : '📝 导游草稿';
  $('draft-editor-title').textContent = `编辑：${kindLabel}`;
  $('btn-discard-draft').classList.remove('hidden');
  $('btn-confirm-draft-wave').classList.toggle(
    'hidden',
    !state || state.llmConfig.providers.length === 0,
  );
}

function renderDraftDrawer() {
  const drafts = getDraftList(state);
  const listEl = $('draft-list');
  $('draft-drawer-subtitle').textContent =
    drafts.length > 0
      ? `共 ${drafts.length} 份待处理 · 可编辑、导入发送框或直接发布`
      : '暂无草稿 · 可点「＋ 新建」或等待 AI 提交';

  if (drafts.length === 0) {
    listEl.innerHTML = '<div class="muted-text" style="padding:6px">草稿箱为空</div>';
    if (selectedDraftId) resetDraftEditor();
    return;
  }

  const stillExists = drafts.find((d) => d.id === selectedDraftId);
  if (!stillExists && !$<HTMLTextAreaElement>('draft-content').value.trim()) {
    loadDraftToEditor(drafts[0]);
  }

  listEl.innerHTML = drafts
    .map((d, idx) => {
      const kindTag =
        d.kind === 'mask_post'
          ? '🎭 马甲'
          : d.kind === 'anko'
            ? '📋 安科'
            : d.kind === 'anka'
              ? '📢 安价'
              : '📝 导游';
      return `
        <div class="draft-card ${d.id === selectedDraftId ? 'active' : ''}" data-draft-id="${escapeHtml(d.id)}">
          <div class="draft-card-top">
            <strong>#${idx + 1} ${kindTag}</strong>
            <span class="muted-text">${escapeHtml(d.createdAt || '')}</span>
          </div>
          <div class="draft-card-snippet">${escapeHtml(getDraftSummaryText(d))}</div>
          <div class="draft-card-actions">
            <button type="button" class="btn btn-sm btn-draft-card-import" data-draft-id="${escapeHtml(d.id)}" title="导入到底部发送框">📥 导入</button>
            <button type="button" class="btn btn-sm btn-draft-card-editor" data-draft-id="${escapeHtml(d.id)}" title="在独立大编辑窗打开">⤢ 编辑</button>
            <button type="button" class="btn btn-sm btn-draft-card-del" data-draft-id="${escapeHtml(d.id)}" title="删除此草稿">🗑</button>
          </div>
        </div>
      `;
    })
    .join('');
}

function openDraftDrawer(focusDraftId?: string) {
  const drafts = getDraftList(state);
  if (focusDraftId) {
    const target = drafts.find((d) => d.id === focusDraftId);
    if (target) loadDraftToEditor(target);
  } else if (drafts.length > 0 && !drafts.some((d) => d.id === selectedDraftId)) {
    loadDraftToEditor(drafts[0]);
  }
  renderDraftDrawer();
  $('draft-drawer').classList.remove('hidden');
}

function importDraftToComposer(draft: PendingDraft) {
  const text = draftToUnifiedText(draft);
  const input = $<HTMLTextAreaElement>('post-input');
  input.value = text;
  const isMask = draft.kind === 'mask_post';
  $<HTMLInputElement>('chk-anon-mask').checked = isMask;
  $('mask-bar').classList.toggle('hidden', !isMask);
  if (isMask) {
    $<HTMLInputElement>('mask-id-input').value = draft.maskId || '';
    $<HTMLInputElement>('mask-name-input').value = draft.maskName || '';
  }
  if (currentView !== 'thread') setView('thread');
  input.focus();
  showToast('已导入到底部发送框');
}

function updateEditorPreview() {
  const text = $<HTMLTextAreaElement>('editor-textarea').value;
  $('editor-char-count').textContent = String(text.length);
  if (editorPreviewOn) {
    $('editor-preview').innerHTML = text.trim()
      ? renderPostContentHtml(text)
      : '<div class="muted-text">（预览为空）</div>';
  }
}

function closeAllDrawers(exceptId?: string) {
  for (const id of ['secret-drawer', 'regulars-drawer', 'draft-drawer', 'aa-drawer']) {
    if (id !== exceptId) {
      $(id).classList.add('hidden');
    }
  }
}

function openFullEditor(opts: {
  source: { kind: 'composer' } | { kind: 'draft'; draftId: string | null };
  text: string;
  isMask?: boolean;
  maskId?: string;
  maskName?: string;
}) {
  editorSource = opts.source;
  const isOwner = state?.isThreadOwner !== false;
  $<HTMLTextAreaElement>('editor-textarea').value = opts.text;
  const isMask = isOwner ? Boolean(opts.isMask) : true;
  const maskChk = $<HTMLInputElement>('editor-is-mask');
  maskChk.checked = isMask;
  maskChk.disabled = !isOwner;
  $('editor-mask-row').classList.toggle('hidden', !isMask);
  $('btn-editor-save-draft').classList.toggle('hidden', !isOwner);
  $<HTMLInputElement>('editor-mask-id').value = opts.maskId || '';
  $<HTMLInputElement>('editor-mask-name').value = opts.maskName || '';
  const badge = $('editor-source-badge');
  if (opts.source.kind === 'draft') {
    badge.textContent = opts.source.draftId ? '来自草稿箱' : '新建草稿';
    badge.classList.remove('hidden');
  } else {
    badge.textContent = '来自发送框';
    badge.classList.remove('hidden');
  }
  updateEditorPreview();
  $('modal-editor').classList.remove('hidden');
  $<HTMLTextAreaElement>('editor-textarea').focus();
}

const NATIVE_MODELS = ['flash_lite', 'flash', 'pro', 'inherit'] as const;

const FALLBACK_HOST_PROFILE: HostProfile = {
  kind: 'antigravity',
  displayName: 'Antigravity',
  nativeSourceLabel: '⚡ 反重力原生',
  nativeBadgePrefix: '原生',
  models: [
    { value: 'flash_lite', label: 'flash_lite (轻量)', shortLabel: 'flash_lite', hint: 'flash_lite' },
    { value: 'flash', label: 'flash (均衡)', shortLabel: 'flash', hint: 'flash' },
    { value: 'pro', label: 'pro (强推理)', shortLabel: 'pro', hint: 'pro' },
    { value: 'inherit', label: 'inherit (同主模型)', shortLabel: 'inherit', hint: 'inherit' },
  ],
};

function getActiveHostProfile(): HostProfile {
  return state?.hostProfile || FALLBACK_HOST_PROFILE;
}

let appliedHostKind: string | null = null;
function applyHostProfileToSelects(profile: HostProfile) {
  if (appliedHostKind === profile.kind) return;
  appliedHostKind = profile.kind;
  const fullSelectIds = ['route-reg-native', 'route-crowd-native', 'reg-route-native'];
  for (const id of fullSelectIds) {
    const sel = document.getElementById(id) as HTMLSelectElement | null;
    if (!sel) continue;
    const prev = sel.value || 'flash_lite';
    sel.innerHTML = '';
    for (const m of profile.models) {
      const opt = document.createElement('option');
      opt.value = m.value;
      opt.textContent = m.label;
      sel.appendChild(opt);
    }
    sel.value = prev;
  }
  const dmSelectIds = ['new-ai-model', 'autodm-model'];
  for (const id of dmSelectIds) {
    const sel = document.getElementById(id) as HTMLSelectElement | null;
    if (!sel) continue;
    const prev = sel.value || 'pro';
    sel.innerHTML = '';
    for (const m of profile.models.filter((x) => x.value !== 'inherit')) {
      const opt = document.createElement('option');
      opt.value = m.value;
      opt.textContent = m.label;
      sel.appendChild(opt);
    }
    sel.value = prev;
  }
}

function formatRouteShort(target: RouteTarget | null | undefined, providers: SafeProviderView[]): string {
  if (!target) return '跟随默认';
  if (target.kind === 'native') {
    const hp = getActiveHostProfile();
    const nm = target.nativeModel || 'flash_lite';
    const short = hp.models.find((m) => m.value === nm)?.shortLabel || nm;
    return `${hp.nativeBadgePrefix}(${short})`;
  }
  const p = providers.find((x) => x.id === target.providerId);
  if (!p) return '外部(未配置)';
  const modelName = target.model || p.defaultModel || p.cachedModels[0] || '未选模型';
  return `${p.name}/${modelName.slice(0, 18)}`;
}

function populateRouteSourceSelect(
  sel: HTMLSelectElement,
  providers: SafeProviderView[],
  includeFollowDefault = false,
) {
  sel.innerHTML = '';
  if (includeFollowDefault) {
    const opt = document.createElement('option');
    opt.value = '__default__';
    opt.textContent = '跟随默认常驻';
    sel.appendChild(opt);
  }
  const natOpt = document.createElement('option');
  natOpt.value = '__native__';
  natOpt.textContent = getActiveHostProfile().nativeSourceLabel;
  sel.appendChild(natOpt);
  for (const p of providers) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `🌐 ${p.name} (${p.provider})`;
    sel.appendChild(opt);
  }
}

const CUSTOM_MODEL_OPTION = '__custom__';

function syncExternalModelPicker(
  modelSel: HTMLSelectElement,
  modelInput: HTMLInputElement,
  providerId: string,
  providers: SafeProviderView[],
  desiredModel?: string,
) {
  const prov = providers.find((p) => p.id === providerId);
  if (!prov) {
    modelSel.classList.add('hidden');
    modelInput.classList.add('hidden');
    return;
  }
  const models = prov.cachedModels || [];
  const curModel = (desiredModel !== undefined ? desiredModel : readExternalModelValue(modelSel, modelInput)).trim();

  if (models.length === 0) {
    modelSel.classList.add('hidden');
    modelSel.innerHTML = '';
    modelInput.classList.remove('hidden');
    modelInput.value = curModel || prov.defaultModel || '';
    modelInput.placeholder = '输入模型名（或先在下方拉取模型）';
    return;
  }

  modelSel.innerHTML = '';
  for (const m of models) {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = m;
    modelSel.appendChild(opt);
  }
  const customOpt = document.createElement('option');
  customOpt.value = CUSTOM_MODEL_OPTION;
  customOpt.textContent = '✎ 手动输入其他模型…';
  modelSel.appendChild(customOpt);
  modelSel.classList.remove('hidden');

  if (!curModel) {
    const pick = prov.defaultModel && models.includes(prov.defaultModel) ? prov.defaultModel : models[0];
    modelSel.value = pick;
    modelInput.value = pick;
    modelInput.classList.add('hidden');
  } else if (models.includes(curModel)) {
    modelSel.value = curModel;
    modelInput.value = curModel;
    modelInput.classList.add('hidden');
  } else {
    modelSel.value = CUSTOM_MODEL_OPTION;
    modelInput.value = curModel;
    modelInput.classList.remove('hidden');
  }
}

function readExternalModelValue(
  modelSel: HTMLSelectElement,
  modelInput: HTMLInputElement,
): string {
  if (!modelSel.classList.contains('hidden') && modelSel.value && modelSel.value !== CUSTOM_MODEL_OPTION) {
    return modelSel.value.trim();
  }
  return modelInput.value.trim();
}

function bindExternalModelPicker(
  modelSel: HTMLSelectElement,
  modelInput: HTMLInputElement,
) {
  modelSel.addEventListener('change', () => {
    if (modelSel.value === CUSTOM_MODEL_OPTION) {
      modelInput.classList.remove('hidden');
      modelInput.focus();
    } else {
      modelInput.value = modelSel.value;
      modelInput.classList.add('hidden');
    }
  });
}

function syncRouteControls(
  sel: HTMLSelectElement,
  nativeSel: HTMLSelectElement,
  modelSel: HTMLSelectElement,
  modelInput: HTMLInputElement,
  providers: SafeProviderView[],
  resetModelValue = false,
) {
  const v = sel.value;
  if (v === '__default__') {
    nativeSel.classList.add('hidden');
    modelSel.classList.add('hidden');
    modelInput.classList.add('hidden');
    return;
  }
  if (v === '__native__') {
    nativeSel.classList.remove('hidden');
    modelSel.classList.add('hidden');
    modelInput.classList.add('hidden');
    if (resetModelValue && !nativeSel.value) nativeSel.value = 'flash_lite';
    return;
  }
  nativeSel.classList.add('hidden');
  syncExternalModelPicker(
    modelSel,
    modelInput,
    v,
    providers,
    resetModelValue ? '' : undefined,
  );
}

function writeRouteToInputs(
  target: RouteTarget | null | undefined,
  sel: HTMLSelectElement,
  nativeSel: HTMLSelectElement,
  modelSel: HTMLSelectElement,
  modelInput: HTMLInputElement,
  providers: SafeProviderView[],
  allowDefault = false,
) {
  populateRouteSourceSelect(sel, providers, allowDefault);
  if (!target && allowDefault) {
    sel.value = '__default__';
    modelInput.value = '';
    syncRouteControls(sel, nativeSel, modelSel, modelInput, providers, false);
    return;
  }
  if (!target || target.kind === 'native') {
    sel.value = '__native__';
    nativeSel.value = target?.nativeModel || 'flash_lite';
    syncRouteControls(sel, nativeSel, modelSel, modelInput, providers, false);
  } else {
    sel.value = target.providerId || '__native__';
    nativeSel.classList.add('hidden');
    syncExternalModelPicker(
      modelSel,
      modelInput,
      sel.value,
      providers,
      target.model || '',
    );
  }
}

function readRouteFromInputs(
  sel: HTMLSelectElement,
  nativeSel: HTMLSelectElement,
  modelSel: HTMLSelectElement,
  modelInput: HTMLInputElement,
): RouteTarget | null {
  const v = sel.value;
  if (v === '__default__') return null;
  if (v === '__native__') {
    const m = nativeSel.value;
    const nm = (NATIVE_MODELS as readonly string[]).includes(m)
      ? (m as RouteTarget['nativeModel'])
      : 'flash_lite';
    return { kind: 'native', nativeModel: nm };
  }
  const m = readExternalModelValue(modelSel, modelInput);
  return { kind: 'external', providerId: v, model: m || undefined };
}

function renderLlmModal(s: UiState) {
  const c = s.llmConfig;
  writeRouteToInputs(
    c.routing.defaultRegular,
    $<HTMLSelectElement>('route-reg-source'),
    $<HTMLSelectElement>('route-reg-native'),
    $<HTMLSelectElement>('route-reg-model-sel'),
    $<HTMLInputElement>('route-reg-model'),
    c.providers,
  );
  writeRouteToInputs(
    c.routing.defaultCrowd,
    $<HTMLSelectElement>('route-crowd-source'),
    $<HTMLSelectElement>('route-crowd-native'),
    $<HTMLSelectElement>('route-crowd-model-sel'),
    $<HTMLInputElement>('route-crowd-model'),
    c.providers,
  );

  const fbSel = $<HTMLSelectElement>('route-fallback-source');
  fbSel.innerHTML = '<option value="">无降级</option>';
  for (const p of c.providers) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `🌐 ${p.name} (${p.provider})`;
    fbSel.appendChild(opt);
  }
  fbSel.value = c.routing.fallbackProviderId || '';
  syncExternalModelPicker(
    $<HTMLSelectElement>('route-fallback-model-sel'),
    $<HTMLInputElement>('route-fallback-model'),
    fbSel.value,
    c.providers,
    c.routing.fallbackModel || '',
  );

  const qSel = $<HTMLSelectElement>('route-quick-ext-source');
  qSel.innerHTML = '<option value="">自动选用首个外部商</option>';
  for (const p of c.providers) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `🌐 ${p.name} (${p.provider})`;
    qSel.appendChild(opt);
  }
  qSel.value = c.routing.quickExternal?.providerId || '';
  syncExternalModelPicker(
    $<HTMLSelectElement>('route-quick-ext-model-sel'),
    $<HTMLInputElement>('route-quick-ext-model'),
    qSel.value,
    c.providers,
    c.routing.quickExternal?.model || '',
  );

  $<HTMLSelectElement>('route-lang-mode').value = c.boardLanguageMode === 'ja_2ch' ? 'ja_2ch' : 'zh_board';

  const trSel = $<HTMLSelectElement>('route-translator-source');
  trSel.innerHTML = '<option value="">自动选用首个外部商</option>';
  for (const p of c.providers) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `🌐 ${p.name} (${p.provider})`;
    trSel.appendChild(opt);
  }
  trSel.value = c.routing.translator?.providerId || '';
  syncExternalModelPicker(
    $<HTMLSelectElement>('route-translator-model-sel'),
    $<HTMLInputElement>('route-translator-model'),
    trSel.value,
    c.providers,
    c.routing.translator?.model || '',
  );

  $<HTMLInputElement>('llm-max-native').value = String(c.maxNativeAgents);
  $<HTMLInputElement>('llm-max-reg').value = String(c.maxRegularsPerRound);
  $<HTMLInputElement>('llm-crowd-batch').checked = c.enableCrowdBatch;

  const listEl = $('providers-list');
  if (c.providers.length === 0) {
    listEl.innerHTML = '<div class="muted-text">尚未登记外部提供商，可点击下方添加。</div>';
    return;
  }
  listEl.innerHTML = c.providers
    .map((p) => {
      const endpointSummary =
        p.provider === 'vertex'
          ? `${p.baseUrl ? escapeHtml(p.baseUrl) : `Vertex (${escapeHtml(p.vertexProject || '未设Project')} / ${escapeHtml(p.vertexLocation || 'global')})`}`
          : escapeHtml(p.baseUrl);
      const authSummary =
        p.provider === 'vertex'
          ? p.hasServiceAccount
            ? `JSON: ${escapeHtml(p.serviceAccountEmail || '已配置')}`
            : p.hasApiKey
              ? `Key: ${escapeHtml(p.apiKeyMasked)}`
              : '未填认证'
          : `Key: ${p.hasApiKey ? escapeHtml(p.apiKeyMasked) : '未填'}`;
      return `
      <div class="regular-card">
        <div class="regular-card-head">
          <div>
            <strong>${escapeHtml(p.name)}</strong>
            <span class="reg-chip">${escapeHtml(p.provider)}</span>
            <span class="reg-chip">${p.cachedModels.length} 模型</span>
          </div>
          <div style="display:flex;gap:3px">
            <button class="btn btn-sm btn-fetch-models" data-prov-id="${escapeHtml(p.id)}" title="在线拉取可用模型列表">🔄 模型</button>
            <button class="btn btn-sm btn-test-prov" data-prov-id="${escapeHtml(p.id)}" title="测试连通性">🔌 测</button>
            <button class="btn btn-sm btn-edit-prov" data-prov-id="${escapeHtml(p.id)}" title="编辑">✎</button>
            <button class="btn btn-sm btn-del-prov" data-prov-id="${escapeHtml(p.id)}" title="删除">✕</button>
          </div>
        </div>
        <div class="muted-text">
          ${endpointSummary} ｜ ${authSummary}
        </div>
      </div>
    `;
    })
    .join('');
}

let toastTimer: number | undefined;
function showToast(msg: string) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.add('hidden'), 2800);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function colorForUid(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) | 0;
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 55%, 42%)`;
}

function formatInlineMarkdown(escapedLine: string): string {
  return escapedLine
    .replace(/&gt;&gt;(\d+)/g, '<span class="anchor-link" data-target="$1">&gt;&gt;$1</span>')
    .replace(/`([^`\n]+)`/g, '<code class="md-code">$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
}

function renderPostContentHtml(content: string): string {
  const parts = content.split(/(```aa[\s\S]*?```)/g);
  return parts
    .map((part) => {
      if (part.startsWith('```aa') && part.endsWith('```')) {
        const inner = part.slice(5, -3).replace(/^\r?\n/, '').replace(/\r?\n$/, '');
        return `<pre class="aa-block">${escapeHtml(inner)}</pre>`;
      }
      const lines = part.split('\n');
      return lines
        .map((line) => {
          const escaped = escapeHtml(line);
          if (line.includes('【🎲')) {
            const cls = line.includes('大成功')
              ? 'dice-line crit-success'
              : line.includes('大失败')
                ? 'dice-line crit-fail'
                : 'dice-line';
            return `<span class="${cls}">${escaped}</span>`;
          }
          const trimmed = line.trim();
          if (/^([-*_])\1{2,}$/.test(trimmed)) {
            return '<hr class="md-hr" />';
          }
          const hMatch = line.match(/^\s*(#{1,4})\s+(.+)$/);
          if (hMatch) {
            const lvl = hMatch[1].length;
            return `<span class="md-h md-h${lvl}">${formatInlineMarkdown(escapeHtml(hMatch[2]))}</span>`;
          }
          if (/^\s*>\s+/.test(line) && !/^\s*>>/.test(line)) {
            const qText = line.replace(/^\s*>\s+/, '');
            return `<span class="md-quote">${formatInlineMarkdown(escapeHtml(qText))}</span>`;
          }
          const liMatch = line.match(/^\s*[-*]\s+(.+)$/);
          if (liMatch) {
            return `<span class="md-li">• ${formatInlineMarkdown(escapeHtml(liMatch[1]))}</span>`;
          }
          return formatInlineMarkdown(escaped);
        })
        .join('\n');
    })
    .join('');
}

function setView(view: 'board' | 'thread') {
  currentView = view;
  $('board-view').classList.toggle('hidden', view !== 'board');
  $('thread-view').classList.toggle('hidden', view !== 'thread');
  $('btn-toggle-view').textContent = view === 'board' ? '🧵 回串内' : '📋 目录';
  const isOwner = state?.isThreadOwner !== false;
  document.querySelectorAll('.thread-only').forEach((el) => {
    if (view !== 'thread') {
      el.classList.add('hidden');
    } else if (el.id === 'btn-secret-drawer' && !isOwner) {
      el.classList.add('hidden');
    } else {
      el.classList.remove('hidden');
    }
  });
  if (view === 'board' && state) {
    renderBoardDirectory(state);
  }
}

// ---------------------------------------------------------------------------
// Render Board Directory (2ch 板一覧)
// ---------------------------------------------------------------------------
function renderBoardDirectory(s: UiState) {
  const regLbl = formatRouteShort(s.llmConfig.routing.defaultRegular, s.llmConfig.providers);
  const crowdLbl = formatRouteShort(s.llmConfig.routing.defaultCrowd, s.llmConfig.providers);
  $('board-stats').textContent = `共 ${s.threads.length} 个串 · AI池活跃 ${s.regulars.filter((r) => r.active).length}/${s.regulars.length} · 路由:${regLbl}/${crowdLbl}`;

  // Populate board filter dropdown
  const boardSel = $<HTMLSelectElement>('board-filter-select');
  const prevBoard = boardSel.value;
  const boards = [...new Set(s.threads.map((t) => t.board))];
  boardSel.innerHTML = '<option value="">全部版块</option>';
  for (const b of boards) {
    const opt = document.createElement('option');
    opt.value = b;
    opt.textContent = b;
    if (b === prevBoard) opt.selected = true;
    boardSel.appendChild(opt);
  }

  const filterBoard = boardSel.value;
  const searchQ = $<HTMLInputElement>('board-search-input').value.trim().toLowerCase();
  const filtered = s.threads.filter((t) => {
    if (filterBoard && t.board !== filterBoard) return false;
    if (searchQ) {
      return (
        t.title.toLowerCase().includes(searchQ) ||
        t.openingSnippet.toLowerCase().includes(searchQ)
      );
    }
    return true;
  });

  const listEl = $('board-thread-list');
  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="muted-text" style="padding:16px">没有匹配的串，点击上方「＋ 新建串」开启吧！</div>';
    return;
  }

  listEl.innerHTML = filtered
    .map((t, idx) => {
      const activeCls = t.id === s.activeThreadId ? 'is-active-thread' : '';
      const ownerIdLabel = escapeHtml((t.ownerHandle || t.dmName).slice(0, 14));
      const ownerBadge = t.isOwner
        ? `<span class="reg-chip">★ 我的串 · ${ownerIdLabel}</span>`
        : `<span class="reg-chip">>>1 ${ownerIdLabel}</span>`;
      const ankaBadge = t.hasActiveAnka
        ? `<span class="winner-badge">📢 安价中: ${escapeHtml((t.ankaPrompt || '').slice(0, 18))}</span>`
        : '';
      const previewsHtml = t.recentPreviews
        .map(
          (p) =>
            `<div class="board-preview-line"><strong>#${p.num} ${escapeHtml(p.name)}</strong>: ${escapeHtml(p.snippet)}</div>`,
        )
        .join('');
      const regularsHtml = t.visitedRegularHandles.length
        ? `<div class="board-regulars-row">${t.visitedRegularHandles
            .map((h) => `<span class="reg-chip">${escapeHtml(h)}</span>`)
            .join('')}</div>`
        : '';

      return `
        <article class="board-card ${activeCls}" data-open-thread="${escapeHtml(t.id)}">
          <div class="board-card-head">
            <span><strong>${idx + 1}.</strong> [${escapeHtml(t.board)}] · ${t.postCount} レス · ${escapeHtml(t.updatedAt)}</span>
            <div>
              ${ownerBadge}
              ${ankaBadge}
              ${t.isOwner || t.ownerMode === 'ai_dm' ? `<button class="btn btn-sm btn-del-thread" data-del-thread="${escapeHtml(t.id)}" title="删除此串">🗑</button>` : ''}
            </div>
          </div>
          <div class="board-card-title">${escapeHtml(t.title)}</div>
          <div class="board-card-opening">${escapeHtml(t.openingSnippet)}</div>
          <div class="board-card-previews">${previewsHtml}</div>
          ${regularsHtml}
        </article>
      `;
    })
    .join('');
}

// ---------------------------------------------------------------------------
// Render Regulars Drawer
// ---------------------------------------------------------------------------
function renderRegularsDrawer(s: UiState) {
  const listEl = $('regulars-list');
  const providers = s.llmConfig.providers;
  const templates = s.templates || [];
  const activeCount = s.regulars.filter((r) => r.active).length;
  const maxPool = s.llmConfig.maxRegularPoolSize ?? 12;
  $('reg-pool-stats').textContent = `活跃 ${activeCount} / 总计 ${s.regulars.length}（上限 ${maxPool}）`;
  const capInput = $<HTMLInputElement>('reg-max-pool');
  if (document.activeElement !== capInput) {
    capInput.value = String(maxPool);
  }

  listEl.innerHTML = s.regulars
    .map((r) => {
      const pid = r.publicId || r.id;
      const buckets = Object.values(r.threadMemories || {}).sort((a, b) =>
        (b.lastActiveAt || '').localeCompare(a.lastActiveAt || ''),
      );
      let memHtml = '';
      if (buckets.length > 0) {
        memHtml = buckets
          .map((b) => {
            const sumLine = b.summary
              ? `<div class="muted-text"><strong>摘要：</strong>${escapeHtml(b.summary)}</div>`
              : '';
            const entriesHtml =
              b.entries && b.entries.length > 0
                ? `<ul class="regular-mem-list">${b.entries
                    .slice(-3)
                    .reverse()
                    .map((e) => `<li>${escapeHtml(e.summary)}</li>`)
                    .join('')}</ul>`
                : '';
            return `
              <div class="reg-bucket">
                <div class="reg-bucket-head">
                  <strong>📖 《${escapeHtml((b.threadTitle || b.threadId).slice(0, 18))}》</strong>
                  <button type="button" class="btn btn-sm btn-clear-bucket-mem" data-reg-id="${escapeHtml(r.id)}" data-thread-id="${escapeHtml(b.threadId)}" title="仅忘却此串记忆">忘却此串</button>
                </div>
                ${sumLine}
                ${entriesHtml}
              </div>
            `;
          })
          .join('');
      } else {
        memHtml = '<div class="muted-text" style="margin-top:4px">暂无分串记忆</div>';
      }

      const statusBadge = r.active
        ? `<span class="reg-chip">活跃 ${r.activityScore}</span>`
        : `<span class="reg-chip">💤 休眠</span>`;
      const tplBadge = `<span class="reg-chip">${escapeHtml(r.templateName || '自定义')}</span>`;
      const dmCount = r.authoredThreadIds?.length || 0;
      const authoredBadge = dmCount > 0 ? `<span class="reg-chip" style="background:#2b6cb0;color:#fff">👑 主持 ${dmCount} 串</span>` : '';
      const routeBadge = r.routeOverride
        ? `<span class="reg-chip">专属: ${escapeHtml(formatRouteShort(r.routeOverride, providers))}</span>`
        : '';
      const debutHtml = r.originThreadTitle
        ? `<div class="muted-text">出道串：《${escapeHtml(r.originThreadTitle.slice(0, 18))}》</div>`
        : '';

      return `
        <div class="regular-card" style="${r.active ? '' : 'opacity:0.65'}">
          <div class="regular-card-head">
            <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">
              <strong>ID:${escapeHtml(pid)}</strong>
              ${tplBadge}
              ${authoredBadge}
              ${r.isCommonSense ? '<span class="cs-badge">★常识</span>' : ''}
              ${r.pinned ? '<span class="reg-chip">📌</span>' : ''}
              ${statusBadge}
              ${routeBadge}
            </div>
            <div style="display:flex;gap:3px">
              <button class="btn btn-sm btn-promote-dm" data-reg-id="${escapeHtml(r.id)}" title="请这位 AI 用户当导游开一个新串">✨开串</button>
              <button class="btn btn-sm btn-edit-reg" data-reg-id="${escapeHtml(r.id)}" title="编辑性格与专属API">✎</button>
              <button class="btn btn-sm btn-pin-reg" data-reg-id="${escapeHtml(r.id)}" title="锁定/解锁">${r.pinned ? '解锁' : '📌'}</button>
              <button class="btn btn-sm btn-toggle-reg" data-reg-id="${escapeHtml(r.id)}" title="休眠/唤醒">${r.active ? '休眠' : '唤醒'}</button>
              <button class="btn btn-sm btn-clear-mem" data-reg-id="${escapeHtml(r.id)}" title="清空记忆">忘却</button>
              <button class="btn btn-sm btn-del-reg" data-reg-id="${escapeHtml(r.id)}" title="删除">✕</button>
            </div>
          </div>
          <div style="margin-bottom:4px">${escapeHtml(r.archetype)}</div>
          ${debutHtml}
          <div class="muted-text">
            关键词：${escapeHtml(r.triggerRule.triggerKeywords.join('、') || '无')} ｜ 跨串率：${r.triggerRule.crossThreadChance}% ｜ 足迹：${r.seenThreadIds.length} 串
          </div>
          ${memHtml}
        </div>
      `;
    })
    .join('');

  // Populate personality template selector
  const tplSel = $<HTMLSelectElement>('reg-template');
  const prevTpl = tplSel.value;
  tplSel.innerHTML = '<option value="custom">自定义性格</option>';
  for (const t of templates) {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = `模板：${t.name}`;
    tplSel.appendChild(opt);
  }
  if (prevTpl) tplSel.value = prevTpl;

  // Refresh route select in regular editor
  const regSel = $<HTMLSelectElement>('reg-route-source');
  const curVal = regSel.value;
  populateRouteSourceSelect(regSel, providers, true);
  if (curVal) regSel.value = curVal;
  syncRouteControls(
    regSel,
    $<HTMLSelectElement>('reg-route-native'),
    $<HTMLSelectElement>('reg-route-model-sel'),
    $<HTMLInputElement>('reg-route-model'),
    providers,
    false,
  );
}

// ---------------------------------------------------------------------------
// Render Main State
// ---------------------------------------------------------------------------
function normalizeUiLlmConfig(raw: unknown): SafeLlmConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (Array.isArray(obj.providers) && obj.routing && typeof obj.routing === 'object') {
    const r = obj.routing as Record<string, unknown>;
    const qe = r.quickExternal as { providerId?: string; model?: string } | undefined;
    const tr = r.translator as { providerId?: string; model?: string } | undefined;
    return {
      providers: obj.providers as SafeProviderView[],
      routing: {
        defaultRegular: (r.defaultRegular as RouteTarget) || { kind: 'native', nativeModel: 'flash_lite' },
        defaultCrowd: (r.defaultCrowd as RouteTarget) || { kind: 'native', nativeModel: 'flash_lite' },
        fallbackProviderId: typeof r.fallbackProviderId === 'string' ? r.fallbackProviderId : undefined,
        fallbackModel: typeof r.fallbackModel === 'string' ? r.fallbackModel : undefined,
        quickExternal: qe?.providerId ? { providerId: qe.providerId, model: qe.model } : undefined,
        translator: tr?.providerId ? { providerId: tr.providerId, model: tr.model } : undefined,
      },
      boardLanguageMode: obj.boardLanguageMode === 'ja_2ch' ? 'ja_2ch' : 'zh_board',
      maxNativeAgents: Number(obj.maxNativeAgents) || 3,
      maxRegularsPerRound: Number(obj.maxRegularsPerRound) || 4,
      maxRegularPoolSize: Number(obj.maxRegularPoolSize) || 12,
      enableCrowdBatch: obj.enableCrowdBatch !== false,
    };
  }
  // Graceful fallback if an older server.mjs process is still running in memory
  return {
    providers: [],
    routing: {
      defaultRegular: { kind: 'native', nativeModel: 'flash_lite' },
      defaultCrowd: { kind: 'native', nativeModel: 'flash_lite' },
    },
    maxNativeAgents: Number(obj.maxNativeAgents) || 3,
    maxRegularsPerRound: Number(obj.maxExternalRegulars) || 4,
    enableCrowdBatch: obj.enableCrowdBatch !== false,
  };
}

function render(nextState: UiState, scrollToBottom = false) {
  const prevCount = state?.thread.posts.length ?? 0;
  const prevId = state?.activeThreadId;
  const normalizedLlm = normalizeUiLlmConfig(nextState.llmConfig);
  const isLegacyServer = !Array.isArray((nextState.llmConfig as unknown as Record<string, unknown>)?.providers);
  state = {
    ...nextState,
    llmConfig: normalizedLlm,
    threads: Array.isArray(nextState.threads) ? nextState.threads : [],
    regulars: Array.isArray(nextState.regulars) ? nextState.regulars : [],
  };

  const { thread, threads, llmConfig } = state;

  // Thread selector
  const select = $<HTMLSelectElement>('thread-select');
  select.innerHTML = '';
  for (const t of threads) {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = `${t.hasActiveAnka ? '📢 ' : ''}${t.title.slice(0, 22)} (${t.postCount})`;
    if (t.id === thread.id) opt.selected = true;
    select.appendChild(opt);
  }

  $('board-name').textContent = thread.board;
  $('post-count').textContent = `${thread.posts.length} レス`;
  $('thread-title').textContent = thread.title;
  const regLbl = formatRouteShort(llmConfig.routing.defaultRegular, llmConfig.providers);
  const crowdLbl = formatRouteShort(llmConfig.routing.defaultCrowd, llmConfig.providers);
  $('mode-badge').textContent = isLegacyServer
    ? '⚠️ 请刷新MCP服务'
    : `常驻:${regLbl} | 路人:${crowdLbl}`;

  // Action bar buttons visibility
  $('btn-summon-chumin').classList.toggle('hidden', !canSendMessage && llmConfig.providers.length === 0);
  const extBtn = $('btn-run-external');
  extBtn.classList.toggle('hidden', llmConfig.providers.length === 0);
  if (llmConfig.providers.length > 0) {
    const q = llmConfig.routing.quickExternal;
    const qp =
      (q?.providerId && llmConfig.providers.find((p) => p.id === q.providerId)) ||
      llmConfig.providers[0];
    const qModel =
      (q?.providerId === qp.id ? q.model : '') || qp.defaultModel || qp.cachedModels[0] || '未选模型';
    extBtn.title = `仅外部API静默回复（${qp.name} / ${qModel}），绝不打扰主对话`;
  }

  // Filter chip
  const chip = $('filter-chip');
  if (uidFilter) {
    chip.textContent = `筛选 ID:${uidFilter} ✕`;
    chip.classList.remove('hidden');
  } else {
    chip.classList.add('hidden');
  }

  // Active Anka banner
  const banner = $('anka-banner');
  if (thread.activeAnka && thread.activeAnka.status === 'open') {
    banner.classList.remove('hidden');
    const tagEl = banner.querySelector('.anka-tag');
    if (tagEl) {
      tagEl.textContent = thread.activeAnka.mode === 'vote' ? '🗳️ 投票安价中' : '📢 安价进行中';
    }
    $('anka-prompt-text').textContent = thread.activeAnka.prompt;
    $('anka-target-text').textContent =
      thread.activeAnka.mode === 'vote'
        ? `共 ${thread.activeAnka.options?.length || 0} 个固定选项（票多胜出）`
        : thread.activeAnka.mode === 'floor'
          ? `目标 >>${thread.activeAnka.targetFloors.join(', >>')}`
          : '自由抢楼抽选';
    $('btn-resolve-anka').textContent = thread.activeAnka.mode === 'vote' ? '🗳️ 计票结算' : '🎯 结算安价';
  } else {
    banner.classList.add('hidden');
  }

  // Pending Drafts badge, non-blocking banner & drawer sync
  const drafts = getDraftList(state);
  const badge = $('draft-count-badge');
  if (drafts.length > 0) {
    badge.textContent = String(drafts.length);
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }

  const draftBanner = $('draft-banner');
  const draftKey = drafts.map((d) => d.id).join(',');
  let hasNewIncoming = false;
  for (const d of drafts) {
    if (!seenDraftIds.has(d.id)) {
      seenDraftIds.add(d.id);
      hasNewIncoming = true;
    }
  }
  if (drafts.length > 0) {
    const first = drafts[0];
    const prefixCnt = drafts.length > 1 ? `[共 ${drafts.length} 份] ` : '';
    $('draft-banner-text').textContent = prefixCnt + getDraftSummaryText(first);
    if (hasNewIncoming) {
      draftBannerDismissedKey = null;
      showToast(`📝 草稿箱收到新草稿（当前共 ${drafts.length} 份）`);
    }
    if (draftBannerDismissedKey !== draftKey) {
      draftBanner.classList.remove('hidden');
    } else {
      draftBanner.classList.add('hidden');
    }
  } else {
    draftBanner.classList.add('hidden');
    draftBannerDismissedKey = null;
  }
  if (!$('draft-drawer').classList.contains('hidden')) {
    renderDraftDrawer();
  }

  // Posts feed with pagination
  const container = $('posts-container');
  const visiblePosts = thread.posts.filter((p) => {
    if (dmOnlyFilter && p.role !== 'dm') return false;
    if (uidFilter && p.userId !== uidFilter) return false;
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(visiblePosts.length / PAGE_SIZE));
  const wasOnLastPage = currentPage >= lastTotalPages;
  if (thread.id !== prevId || scrollToBottom || (thread.posts.length > prevCount && wasOnLastPage)) {
    currentPage = totalPages;
  } else {
    currentPage = Math.max(1, Math.min(currentPage, totalPages));
  }
  lastTotalPages = totalPages;

  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const pagePosts = visiblePosts.slice(startIdx, startIdx + PAGE_SIZE);

  const pagBar = $('pagination-bar');
  if (visiblePosts.length > PAGE_SIZE) {
    pagBar.classList.remove('hidden');
    $('page-info').textContent = `${currentPage} / ${totalPages} 页 (共${visiblePosts.length}楼)`;
    ($<HTMLButtonElement>('btn-page-first')).disabled = currentPage <= 1;
    ($<HTMLButtonElement>('btn-page-prev')).disabled = currentPage <= 1;
    ($<HTMLButtonElement>('btn-page-next')).disabled = currentPage >= totalPages;
    ($<HTMLButtonElement>('btn-page-last')).disabled = currentPage >= totalPages;
  } else {
    pagBar.classList.add('hidden');
  }

  const isJaBoard = llmConfig.boardLanguageMode === 'ja_2ch';
  const untranslatedJaCount = thread.posts.filter((p) => {
    if (p.role !== 'chumin' && p.role !== 'dm') return false;
    if (p.translatedContent) return false;
    const stripped = p.content.replace(/```aa[\s\S]*?```/g, '').trim();
    if (!stripped) return false;
    return isJaBoard || /[\u3040-\u30ff]/.test(stripped);
  }).length;
  const batchTrBtn = $('btn-batch-translate');
  batchTrBtn.classList.toggle(
    'hidden',
    llmConfig.providers.length === 0 || (untranslatedJaCount === 0 && !isJaBoard),
  );
  batchTrBtn.textContent = untranslatedJaCount > 0 ? `🈸 批量翻译(${untranslatedJaCount})` : '🈸 批量翻译';

  const trToggleBtn = $('btn-toggle-translate');
  trToggleBtn.textContent = showTranslated ? '🌐 译文' : '🇯🇵 原文';
  trToggleBtn.classList.toggle('active', !showTranslated);

  container.innerHTML = pagePosts
    .map((p) => {
      const dmCls = p.role === 'dm' ? 'is-dm' : '';
      const winCls = p.ankaWinner ? 'is-winner' : '';
      const dmBadge = p.role === 'dm' ? `<span class="dm-badge">${isJaBoard ? '>>1' : '导游'}</span>` : '';
      const winBadge = p.ankaWinner ? '<span class="winner-badge">★安价中奖</span>' : '';
      const tripHtml = p.trip ? `<span class="post-trip">${escapeHtml(p.trip)}</span>` : '';
      const uidColor = colorForUid(p.userId);
      const hasTr = Boolean(p.translatedContent);
      const isFlipped = flippedPostNums.has(p.num);
      const displayTr = hasTr ? (showTranslated ? !isFlipped : isFlipped) : false;
      const bodyText = displayTr ? p.translatedContent! : p.content;
      const strippedForTr = p.content.replace(/```aa[\s\S]*?```/g, '').trim();
      const looksJapanese =
        (p.role === 'chumin' || p.role === 'dm') &&
        !hasTr &&
        Boolean(strippedForTr) &&
        (isJaBoard || /[\u3040-\u30ff]/.test(strippedForTr));
      const trBarHtml = hasTr
        ? `<div class="post-tr-bar"><button type="button" class="post-tr-btn btn-flip-tr" data-post-num="${p.num}">${displayTr ? '🇯🇵 查看日文原文' : '🇨🇳 查看中文译文'}</button></div>`
        : looksJapanese && llmConfig.providers.length > 0
          ? `<div class="post-tr-bar"><button type="button" class="post-tr-btn btn-tr-one" data-post-num="${p.num}">🌐 翻译此楼</button></div>`
          : '';
      const canAdopt =
        p.role === 'chumin' &&
        !p.personaId &&
        p.executor !== 'user';
      const adoptBtnHtml = canAdopt
        ? `<button type="button" class="post-tr-btn btn-adopt-passerby" data-floor="${p.num}" title="收录 ID:${escapeHtml(p.userId)} 进入 AI 用户池" style="margin-left:auto">+收录</button>`
        : '';
      return `
        <article class="post-card ${dmCls} ${winCls}" id="post-${p.num}" data-num="${p.num}">
          <div class="post-meta">
            <span class="post-num" data-quote="${p.num}" title="点击引用 >>${p.num}">${p.num}</span>
            <span class="post-name">${escapeHtml(p.name)}</span>
            ${tripHtml}
            ${dmBadge}
            ${winBadge}
            <span class="post-time">${escapeHtml(p.timestamp)}</span>
            <span class="post-uid" data-uid="${escapeHtml(p.userId)}" style="color:${uidColor}" title="点击筛选此 ID 发言">ID:${escapeHtml(p.userId)}</span>
            ${adoptBtnHtml}
          </div>
          <div class="post-body">${renderPostContentHtml(bodyText)}</div>
          ${trBarHtml}
        </article>
      `;
    })
    .join('');

  // Account badge + Account-bound 2ch ownership permissions
  const curAcc = (state.accounts || []).find((a) => a.id === state?.currentAccountId);
  const curAccPid = curAcc?.publicId ? ` (ID:${curAcc.publicId})` : '';
  $('btn-account-modal').textContent = `👤 ${curAcc ? curAcc.handle : '玩家1'}${curAccPid}`;

  const isOwner = state.isThreadOwner !== false;
  const isAiDmThread = thread.ownerMode === 'ai_dm';
  const roleToggleSpan = $('role-toggle-wrap').querySelector('span');
  const maskChk = $<HTMLInputElement>('chk-anon-mask');
  if (!isOwner) {
    maskChk.checked = true;
    maskChk.disabled = true;
    $('mask-bar').classList.remove('hidden');
    if (roleToggleSpan) {
      roleToggleSpan.textContent = curAcc?.publicId ? `🎭 匿名回帖(ID:${curAcc.publicId})` : '🎭 匿名回帖';
    }
    $('btn-send-post').textContent = '回帖';
    $('btn-secret-drawer').classList.add('hidden');
    $('btn-draft-drawer').classList.add('hidden');
    $('btn-theater-modal').classList.add('hidden');
    $('btn-resolve-anka').classList.add('hidden');
    $('btn-save-composer-draft').classList.add('hidden');
    $('btn-ins-anko').classList.add('hidden');
    $('btn-ins-anka').classList.add('hidden');
    $('btn-ins-vote').classList.add('hidden');
    $('secret-drawer').classList.add('hidden');
    $('draft-drawer').classList.add('hidden');
  } else {
    if (maskChk.disabled) {
      // Returning from a non-owner thread to an owned thread: restore DM posting mode automatically
      maskChk.disabled = false;
      maskChk.checked = false;
      $('mask-bar').classList.add('hidden');
    }
    if (roleToggleSpan) roleToggleSpan.textContent = '🎭 马甲';
    $('btn-send-post').textContent = '发送楼层';
    $('btn-secret-drawer').classList.toggle('hidden', currentView !== 'thread');
    $('btn-draft-drawer').classList.remove('hidden');
    $('btn-theater-modal').classList.remove('hidden');
    $('btn-resolve-anka').classList.remove('hidden');
    $('btn-save-composer-draft').classList.remove('hidden');
    $('btn-ins-anko').classList.remove('hidden');
    $('btn-ins-anka').classList.remove('hidden');
    $('btn-ins-vote').classList.remove('hidden');
  }
  const autoDm = thread.autoDm;
  const autoDmBtn = $('btn-autodm-modal');
  autoDmBtn.classList.toggle('hidden', !isOwner && !isAiDmThread);
  if (autoDm?.enabled) {
    autoDmBtn.textContent = `🤖 自动导游(${autoDm.turnsRun}/${autoDm.maxConsecutiveTurns})`;
    autoDmBtn.classList.add('active');
  } else {
    autoDmBtn.textContent = '🤖 自动导游';
    autoDmBtn.classList.remove('active');
  }
  if (autoDm?.enabled && canSendMessage && !autoDmWakeInFlight && autoDm.turnsRun < autoDm.maxConsecutiveTurns) {
    let lastDmFloor = 0;
    for (let i = thread.posts.length - 1; i >= 0; i--) {
      if (thread.posts[i].role === 'dm') {
        lastDmFloor = thread.posts[i].num;
        break;
      }
    }
    const repliesSinceDm = thread.posts.filter((p) => p.num > lastDmFloor && p.role === 'chumin').length;
    const anka = thread.activeAnka;
    const ankaHit = Boolean(
      autoDm.wakeOnAnkaHit &&
        anka &&
        anka.status === 'open' &&
        ((anka.mode === 'floor' && anka.targetFloors.some((f) => thread.posts.length >= f)) ||
          ((anka.mode === 'vote' || anka.mode === 'free_pick') && repliesSinceDm >= Math.max(3, autoDm.wakeAfterReplies))),
    );
    const shouldWake =
      (autoDm.lastWakeAtFloor ?? 0) < thread.posts.length &&
      (ankaHit || repliesSinceDm >= autoDm.wakeAfterReplies);
    if (shouldWake) {
      autoDmWakeInFlight = true;
      const reason = ankaHit ? '安价/投票已就绪' : `串民已回复 ${repliesSinceDm} 楼`;
      void (async () => {
        try {
          await callAppTool('app_save_auto_dm', {
            thread_id: thread.id,
            markWoken: true,
            incrementTurn: true,
          });
          const isJa = state?.llmConfig?.boardLanguageMode === 'ja_2ch';
          if (isJa) {
            const jaReason = ankaHit ? '安価・投票が成立' : `スレ民から ${repliesSinceDm} レス到着`;
            const jaPub =
              autoDm.publishMode === 'direct'
                ? 'post_as_dm で直接投稿すること（content は100%自然な日本語のみ記述し、translated_content は書かない・外部翻訳器が自動翻訳する；未決済の安価・投票があれば先に resolve_anka を実行）'
                : 'submit_draft で下書きに提出すること（content は100%自然な日本語のみ記述）';
            const jaTheater = autoDm.allowAutonomousTheater
              ? '（戦闘や連続イベントでは roll_dice を最大5回まで連続実行して一気に描き切ってよい）'
              : '';
            await sendToConversation(
              `[2ch純AIスレ主・自動起動] スレ ${thread.id}（「${thread.title}」）起動条件：${jaReason}（第 ${autoDm.turnsRun + 1}/${autoDm.maxConsecutiveTurns} 幕）。先に get_theater_brief(thread_id="${thread.id}", autonomous_mode=${autoDm.allowAutonomousTheater}) と get_dm_notes を確認し、2ch/やる夫スレのスレ主として100%日本語で次幕を進行せよ${jaTheater}。スレ内に中国語レスが混ざっていても内容を理解した上で日本語のみで返信すること。${jaPub}。`,
            );
          } else {
            const pubHint =
              autoDm.publishMode === 'direct'
                ? '请直接调用 post_as_dm 发布新导游楼（若安价已就绪请先 resolve_anka 结算）'
                : '请调用 submit_draft 将新导游楼推入草稿箱';
            const theaterHint = autoDm.allowAutonomousTheater
              ? '（允许在战斗/连贯事件内自主调用 roll_dice 连续推进 2~5 轮）'
              : '';
            await sendToConversation(
              `[2ch纯AI导游自动唤醒] 串 ${thread.id}（《${thread.title}》）触发条件：${reason}（第 ${autoDm.turnsRun + 1}/${autoDm.maxConsecutiveTurns} 幕）。请先调 get_theater_brief(autonomous_mode=${autoDm.allowAutonomousTheater}) 与 get_dm_notes 了解进度，然后扮演导游推进下一幕${theaterHint}；${pubHint}。`,
            );
          }
          showToast(`🤖 已自动唤醒 AI 导游（${reason}）`);
        } finally {
          autoDmWakeInFlight = false;
        }
      })();
    }
  }

  // Secret Drawer sync
  $('secret-thread-title').textContent = `${thread.title} · 仅你与主模型可见`;
  if (thread.id !== prevId) {
    flippedPostNums.clear();
    selectedDmDocId = null;
    dmDocTagFilter = null;
    resetDmDocEditor();
  }
  renderSecretDocs(state);

  const recapBox = $('public-recap-box');
  if (thread.publicRecap?.text) {
    recapBox.textContent = `（已涵盖至 #${thread.publicRecap.coveredUpToFloor} 楼 · ${thread.publicRecap.updatedAt}）\n${thread.publicRecap.text}`;
  } else {
    recapBox.textContent = '暂无（满 20 楼后每滑出 15 楼自动滚动总结，或点右侧手动生成）';
  }

  const notesEl = $<HTMLTextAreaElement>('dm-notes-input');
  if (document.activeElement !== notesEl) {
    notesEl.value = thread.dmNotes || '';
  }
  const secretList = $('secret-rolls-list');
  if (thread.secretRolls.length === 0) {
    secretList.innerHTML = '<li class="muted-text">暂无暗骰记录</li>';
  } else {
    secretList.innerHTML = [...thread.secretRolls]
      .reverse()
      .map(
        (r) =>
          `<li><strong>${escapeHtml(r.label || r.expr)}</strong>：${escapeHtml(r.expr)} = <strong>${r.total}</strong> <span class="muted-text">(${escapeHtml(r.createdAt)})</span></li>`,
      )
      .join('');
  }

  // Update Board Directory & Regulars drawer if visible
  if (currentView === 'board') renderBoardDirectory(state);
  if (!$('regulars-drawer').classList.contains('hidden')) renderRegularsDrawer(state);

  if (scrollToBottom || thread.id !== prevId || (thread.posts.length > prevCount && wasOnLastPage)) {
    requestAnimationFrame(() => {
      container.scrollTop = container.scrollHeight;
    });
  }
}

// ---------------------------------------------------------------------------
// Server Tool Caller (supports both MCP App Host & Built-in Local Web Bridge)
// ---------------------------------------------------------------------------
interface WebBridgeConfig {
  hostKind: string;
  apiBase: string;
}

function getWebBridge(): WebBridgeConfig | null {
  const w = window as unknown as { __ANKA_WEB_BRIDGE__?: WebBridgeConfig };
  return w.__ANKA_WEB_BRIDGE__ || null;
}

async function rawCallServerTool(
  name: string,
  args: Record<string, unknown>,
): Promise<{
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
}> {
  const bridge = getWebBridge();
  if (bridge) {
    const resp = await fetch(`${bridge.apiBase}/api/tool`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, arguments: args }),
    });
    return (await resp.json()) as {
      isError?: boolean;
      content?: Array<{ type: string; text?: string }>;
      structuredContent?: Record<string, unknown>;
    };
  }
  return (await app.callServerTool({ name, arguments: args })) as {
    isError?: boolean;
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
  };
}

async function callAppTool(name: string, args: Record<string, unknown> = {}, scroll = false) {
  try {
    const res = await rawCallServerTool(name, args);
    if (res.isError) {
      const msg = res.content?.find((c) => c.type === 'text')?.text || '操作失败';
      showToast(`错误：${msg}`);
      return null;
    }
    if (res.structuredContent && (res.structuredContent as Record<string, unknown>).thread) {
      const next = res.structuredContent as unknown as UiState;
      if (next.hostProfile) applyHostProfileToSelects(next.hostProfile);
      render(next, scroll);
    }
    return res;
  } catch (err) {
    showToast(`调用失败：${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

async function sendToConversation(text: string): Promise<boolean> {
  const bridge = getWebBridge();
  if (bridge) {
    try {
      await fetch(`${bridge.apiBase}/api/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text).catch(() => {});
      }
      const hp = getActiveHostProfile();
      showToast(`📋 指令已入队并复制，粘贴给 ${hp.displayName} 对话即可执行`);
      return true;
    } catch (err) {
      showToast(`发送失败：${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }
  if (!canSendMessage) {
    showToast('当前视图不支持直接向对话发送指令');
    return false;
  }
  try {
    await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text }],
    });
    showToast('已发送给主模型处理…');
    return true;
  } catch (err) {
    showToast(`发送失败：${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Event Bindings
// ---------------------------------------------------------------------------
function bindEvents() {
  // Toggle Board Directory / Thread View
  $('btn-toggle-view').addEventListener('click', () => {
    setView(currentView === 'board' ? 'thread' : 'board');
  });

  $('btn-board-new').addEventListener('click', () => {
    ($<HTMLInputElement>('new-mode-human')).checked = true;
    ($<HTMLInputElement>('new-ai-seed-guided')).checked = true;
    $<HTMLInputElement>('new-dm-name').value = '导游';
    populateAiOwnerSelect();
    syncNewThreadModeUi();
    $('modal-new-thread').classList.remove('hidden');
  });

  $('board-filter-select').addEventListener('change', () => {
    if (state) renderBoardDirectory(state);
  });
  $('board-search-input').addEventListener('input', () => {
    if (state) renderBoardDirectory(state);
  });

  $('board-thread-list').addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;
    const delBtn = target.closest<HTMLElement>('.btn-del-thread');
    if (delBtn) {
      e.stopPropagation();
      const tid = delBtn.dataset.delThread!;
      if (state && state.threads.length <= 1) {
        showToast('至少需要保留 1 个串');
        return;
      }
      if (!window.confirm('确认删除此串及其所有楼层？此操作不可撤销。')) return;
      const res = await callAppTool('app_delete_thread', { thread_id: tid });
      if (res) showToast('已删除该串');
      return;
    }
    const card = target.closest<HTMLElement>('.board-card');
    if (card?.dataset.openThread) {
      uidFilter = null;
      await callAppTool('app_get_state', { thread_id: card.dataset.openThread }, true);
      setView('thread');
    }
  });

  // Thread switch
  $('thread-select').addEventListener('change', async (e) => {
    const id = (e.target as HTMLSelectElement).value;
    uidFilter = null;
    await callAppTool('app_get_state', { thread_id: id }, true);
    if (currentView === 'board') setView('thread');
  });

  $('btn-dm-only').addEventListener('click', () => {
    dmOnlyFilter = !dmOnlyFilter;
    $('btn-dm-only').classList.toggle('active-toggle', dmOnlyFilter);
    if (state) render(state);
  });

  $('filter-chip').addEventListener('click', () => {
    uidFilter = null;
    if (state) render(state);
  });

  $('btn-theme').addEventListener('click', () => {
    const isDark = document.body.classList.contains('theme-dark');
    manualDark = !isDark;
    document.body.classList.toggle('theme-dark', manualDark);
  });

  // Secret Drawer
  $('btn-secret-drawer').addEventListener('click', () => {
    const opening = $('secret-drawer').classList.contains('hidden');
    if (opening) closeAllDrawers('secret-drawer');
    $('secret-drawer').classList.toggle('hidden');
    if (state && !$('secret-drawer').classList.contains('hidden')) {
      renderSecretDocs(state);
    }
  });
  $('btn-close-drawer').addEventListener('click', () => {
    $('secret-drawer').classList.add('hidden');
  });

  // DM Lorebook Docs events
  $('dm-doc-search').addEventListener('input', () => {
    if (state) renderSecretDocs(state);
  });
  $('dm-doc-tag-filter').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-filter-tag]');
    if (!btn || !state) return;
    const tag = btn.dataset.filterTag || '';
    dmDocTagFilter = dmDocTagFilter === tag ? null : tag || null;
    renderSecretDocs(state);
  });
  $('btn-new-dm-doc').addEventListener('click', () => {
    selectedDmDocId = null;
    resetDmDocEditor();
    if (state) renderSecretDocs(state);
    $('dm-doc-title').focus();
  });
  $('dm-docs-list').addEventListener('click', (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>('.dm-doc-item');
    if (!item || !state) return;
    const docId = item.dataset.docId;
    const doc = (state.thread.dmDocs || []).find((d) => d.id === docId);
    if (!doc) return;
    selectedDmDocId = doc.id;
    loadDmDocToEditor(doc);
    renderSecretDocs(state);
  });
  $('dm-doc-suggest-tags').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-suggest-tag]');
    if (!btn) return;
    const tag = btn.dataset.suggestTag || '';
    if (!tag) return;
    const input = $<HTMLInputElement>('dm-doc-tags');
    const cur = input.value
      .split(/[,，、\s]+/)
      .map((x) => x.trim().replace(/^【|】$/g, ''))
      .filter(Boolean);
    if (cur.includes(tag)) {
      input.value = cur.filter((x) => x !== tag).join(', ');
    } else {
      cur.push(tag);
      input.value = cur.join(', ');
    }
  });
  $('btn-save-dm-doc').addEventListener('click', async () => {
    if (!state) return;
    const title = $<HTMLInputElement>('dm-doc-title').value.trim();
    if (!title) return showToast('请先填写资料页标题');
    const tags = $<HTMLInputElement>('dm-doc-tags')
      .value.split(/[,，、]+/)
      .map((x) => x.trim().replace(/^【|】$/g, ''))
      .filter(Boolean);
    const content = $<HTMLTextAreaElement>('dm-doc-content').value;
    const docId = $<HTMLInputElement>('dm-doc-edit-id').value.trim() || undefined;
    $('dm-doc-status').textContent = '保存中…';
    const res = await callAppTool('app_save_dm_doc', {
      thread_id: state.activeThreadId,
      doc_id: docId,
      title,
      tags,
      content,
    });
    if (res) {
      const savedId = res.content?.find((c) => c.type === 'text')?.text?.trim();
      if (savedId) {
        selectedDmDocId = savedId;
        $<HTMLInputElement>('dm-doc-edit-id').value = savedId;
        $('btn-del-dm-doc').classList.remove('hidden');
        $('dm-doc-editor-title').textContent = '编辑资料页';
      }
      $('dm-doc-status').textContent = '已保存（仅DM可见）';
      showToast(`档案「${title}」已保存`);
    } else {
      $('dm-doc-status').textContent = '保存失败';
    }
  });
  $('btn-del-dm-doc').addEventListener('click', async () => {
    if (!state) return;
    const docId = $<HTMLInputElement>('dm-doc-edit-id').value.trim();
    if (!docId) return;
    const res = await callAppTool('app_delete_dm_doc', {
      thread_id: state.activeThreadId,
      doc_id: docId,
    });
    if (res) {
      selectedDmDocId = null;
      resetDmDocEditor();
      showToast('已删除该资料档案');
    }
  });
  $('btn-refresh-recap').addEventListener('click', async () => {
    if (!state) return;
    const btn = $<HTMLButtonElement>('btn-refresh-recap');
    btn.disabled = true;
    showToast('正在用默认 API 总结公开楼层前情提要…');
    try {
      const res = await callAppTool('app_refresh_recap', { thread_id: state.activeThreadId });
      const msg = res?.content?.find((c) => c.type === 'text')?.text;
      if (msg) showToast(msg);
    } finally {
      btn.disabled = false;
    }
  });
  $('btn-save-notes').addEventListener('click', async () => {
    const notes = $<HTMLTextAreaElement>('dm-notes-input').value;
    $('notes-status').textContent = '保存中…';
    const res = await callAppTool('app_update_dm_notes', {
      thread_id: state?.activeThreadId,
      notes,
    });
    $('notes-status').textContent = res ? '已保存（仅DM可见）' : '保存失败';
  });
  $('btn-roll-secret').addEventListener('click', async () => {
    const expr = $<HTMLInputElement>('secret-dice-expr').value.trim() || '1d100';
    const label = $<HTMLInputElement>('secret-dice-label').value.trim();
    const res = await callAppTool('app_roll_dice', {
      thread_id: state?.activeThreadId,
      expr,
      label,
      secret: true,
    });
    if (res) {
      const text = res.content?.find((c) => c.type === 'text')?.text || '';
      showToast(`暗骰：${text}`);
      $<HTMLInputElement>('secret-dice-label').value = '';
    }
  });

  // Regulars Drawer
  $('btn-regulars-drawer').addEventListener('click', () => {
    const drawer = $('regulars-drawer');
    if (drawer.classList.contains('hidden')) closeAllDrawers('regulars-drawer');
    drawer.classList.toggle('hidden');
    if (!drawer.classList.contains('hidden') && state) {
      renderRegularsDrawer(state);
    }
  });
  $('btn-close-regulars').addEventListener('click', () => {
    $('regulars-drawer').classList.add('hidden');
  });
  $('btn-compress-memories').addEventListener('click', async () => {
    const btn = $<HTMLButtonElement>('btn-compress-memories');
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      showToast('正在用默认 API 批量精简分串记忆…');
      const res = await callAppTool('app_compress_regular_memories', {});
      const txt = res?.content?.find((c) => c.type === 'text')?.text;
      if (txt) showToast(txt);
    } finally {
      btn.disabled = false;
    }
  });

  const resetRegularForm = () => {
    $<HTMLInputElement>('reg-edit-id').value = '';
    $<HTMLInputElement>('reg-public-id').value = '';
    $<HTMLTextAreaElement>('reg-archetype').value = '';
    $<HTMLInputElement>('reg-keywords').value = '';
    $<HTMLInputElement>('reg-commonsense').checked = false;
    $<HTMLInputElement>('reg-cross').value = '50';
    const tplSel = $<HTMLSelectElement>('reg-template');
    if (tplSel.options.length > 0) tplSel.selectedIndex = 0;
    const routeSel = $<HTMLSelectElement>('reg-route-source');
    if (routeSel.options.length > 0) {
      routeSel.value = '__default__';
      routeSel.dispatchEvent(new Event('change'));
    }
  };
  $('btn-reset-regular').addEventListener('click', () => {
    resetRegularForm();
    showToast('已重置编辑表单');
  });

  $('btn-rand-reg-id').addEventListener('click', () => {
    $<HTMLInputElement>('reg-public-id').value = randomMaskId();
  });

  $('reg-template').addEventListener('change', () => {
    const tid = $<HTMLSelectElement>('reg-template').value;
    const tpl = state?.templates?.find((t) => t.id === tid);
    if (!tpl) return;
    $<HTMLTextAreaElement>('reg-archetype').value = tpl.archetype;
    $<HTMLInputElement>('reg-keywords').value = tpl.defaultKeywords.join(',');
    $<HTMLInputElement>('reg-commonsense').checked = tpl.isCommonSense;
    $<HTMLInputElement>('reg-cross').value = String(tpl.defaultCrossThreadChance);
  });

  $('reg-route-source').addEventListener('change', () => {
    if (!state) return;
    syncRouteControls(
      $<HTMLSelectElement>('reg-route-source'),
      $<HTMLSelectElement>('reg-route-native'),
      $<HTMLSelectElement>('reg-route-model-sel'),
      $<HTMLInputElement>('reg-route-model'),
      state.llmConfig.providers,
      true,
    );
  });
  bindExternalModelPicker(
    $<HTMLSelectElement>('reg-route-model-sel'),
    $<HTMLInputElement>('reg-route-model'),
  );

  $('btn-save-regular').addEventListener('click', async () => {
    const editId = $<HTMLInputElement>('reg-edit-id').value.trim() || undefined;
    const publicId = $<HTMLInputElement>('reg-public-id').value.trim() || undefined;
    const templateId = $<HTMLSelectElement>('reg-template').value;
    const archetype = $<HTMLTextAreaElement>('reg-archetype').value.trim();
    if (!archetype) {
      showToast('请选择性格模板或填写性格描述');
      return;
    }
    const keywords = $<HTMLInputElement>('reg-keywords').value
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const isCommonSense = $<HTMLInputElement>('reg-commonsense').checked;
    const crossThreadChance = parseInt($<HTMLInputElement>('reg-cross').value, 10) || 50;
    const routeOverride = readRouteFromInputs(
      $<HTMLSelectElement>('reg-route-source'),
      $<HTMLSelectElement>('reg-route-native'),
      $<HTMLSelectElement>('reg-route-model-sel'),
      $<HTMLInputElement>('reg-route-model'),
    );
    const res = await callAppTool('app_save_regular', {
      id: editId,
      publicId,
      templateId,
      archetype,
      isCommonSense,
      triggerKeywords: keywords,
      crossThreadChance,
      routeOverride,
    });
    if (res) {
      resetRegularForm();
      const txt = res.content?.find((c) => c.type === 'text')?.text;
      showToast(txt || 'AI 用户已保存');
    }
  });
  $('regulars-list').addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;
    const regId = target.dataset.regId;
    if (!regId) return;
    if (target.classList.contains('btn-promote-dm') && state) {
      const reg = state.regulars.find((r) => r.id === regId);
      if (reg) {
        $('regulars-drawer').classList.add('hidden');
        ($<HTMLInputElement>('new-mode-ai')).checked = true;
        populateAiOwnerSelect(reg.id);
        syncNewThreadModeUi();
        $<HTMLInputElement>('new-dm-name').value = `ID:${reg.publicId}`;
        $('modal-new-thread').classList.remove('hidden');
      }
      return;
    }
    if (target.classList.contains('btn-edit-reg') && state) {
      const reg = state.regulars.find((r) => r.id === regId);
      if (!reg) return;
      $<HTMLInputElement>('reg-edit-id').value = reg.id;
      $<HTMLInputElement>('reg-public-id').value = reg.publicId || '';
      $<HTMLSelectElement>('reg-template').value = reg.templateId || 'custom';
      $<HTMLTextAreaElement>('reg-archetype').value = reg.archetype;
      $<HTMLInputElement>('reg-keywords').value = reg.triggerRule.triggerKeywords.join(',');
      $<HTMLInputElement>('reg-commonsense').checked = reg.isCommonSense;
      $<HTMLInputElement>('reg-cross').value = String(reg.triggerRule.crossThreadChance);
      writeRouteToInputs(
        reg.routeOverride,
        $<HTMLSelectElement>('reg-route-source'),
        $<HTMLSelectElement>('reg-route-native'),
        $<HTMLSelectElement>('reg-route-model-sel'),
        $<HTMLInputElement>('reg-route-model'),
        state.llmConfig.providers,
        true,
      );
      $<HTMLDetailsElement>('reg-editor-details').open = true;
      $('reg-public-id').focus();
    } else if (target.classList.contains('btn-pin-reg')) {
      await callAppTool('app_toggle_regular_state', { id: regId, field: 'pinned' });
      showToast('已切换锁定状态');
    } else if (target.classList.contains('btn-toggle-reg')) {
      await callAppTool('app_toggle_regular_state', { id: regId, field: 'active' });
      showToast('已切换休眠/唤醒状态');
    } else if (target.classList.contains('btn-clear-bucket-mem')) {
      const tid = target.dataset.threadId;
      if (tid) {
        await callAppTool('app_clear_regular_memory', { id: regId, thread_id: tid });
        showToast('已忘却该串记忆');
      }
    } else if (target.classList.contains('btn-clear-mem')) {
      await callAppTool('app_clear_regular_memory', { id: regId });
      showToast('已清空该常驻 ID 跨串记忆');
    } else if (target.classList.contains('btn-del-reg')) {
      await callAppTool('app_delete_regular', { id: regId });
      showToast('已删除常驻 ID');
    }
  });

  // Provider Registry & Routing Modal
  const bindRouteSelectChange = (
    selId: string,
    nativeId: string,
    modelSelId: string,
    modelInputId: string,
  ) => {
    $(selId).addEventListener('change', () => {
      if (!state) return;
      syncRouteControls(
        $<HTMLSelectElement>(selId),
        $<HTMLSelectElement>(nativeId),
        $<HTMLSelectElement>(modelSelId),
        $<HTMLInputElement>(modelInputId),
        state.llmConfig.providers,
        true,
      );
    });
    bindExternalModelPicker(
      $<HTMLSelectElement>(modelSelId),
      $<HTMLInputElement>(modelInputId),
    );
  };
  bindRouteSelectChange('route-reg-source', 'route-reg-native', 'route-reg-model-sel', 'route-reg-model');
  bindRouteSelectChange('route-crowd-source', 'route-crowd-native', 'route-crowd-model-sel', 'route-crowd-model');

  const bindExternalOnlyRoute = (selId: string, modelSelId: string, modelInputId: string) => {
    $(selId).addEventListener('change', () => {
      if (!state) return;
      const selVal = $<HTMLSelectElement>(selId).value;
      syncExternalModelPicker(
        $<HTMLSelectElement>(modelSelId),
        $<HTMLInputElement>(modelInputId),
        selVal,
        state.llmConfig.providers,
        '',
      );
    });
    bindExternalModelPicker(
      $<HTMLSelectElement>(modelSelId),
      $<HTMLInputElement>(modelInputId),
    );
  };
  bindExternalOnlyRoute('route-fallback-source', 'route-fallback-model-sel', 'route-fallback-model');
  bindExternalOnlyRoute('route-quick-ext-source', 'route-quick-ext-model-sel', 'route-quick-ext-model');
  bindExternalOnlyRoute('route-translator-source', 'route-translator-model-sel', 'route-translator-model');

  let probedProvModels: string[] = [];

  const updateProbeStatusText = (models: string[], note?: string) => {
    probedProvModels = [...new Set(models.map((m) => m.trim()).filter(Boolean))];
    const el = $('prov-probe-status');
    if (note) {
      el.textContent = note;
    } else if (probedProvModels.length > 0) {
      const preview = probedProvModels.slice(0, 4).join(', ');
      el.textContent = `✅ 已获取 ${probedProvModels.length} 个模型（${preview}${probedProvModels.length > 4 ? ' …' : ''}），保存后可在上方各路由独立选择`;
    } else {
      el.textContent = '';
    }
  };

  const syncProvTypeUi = () => {
    const t = $<HTMLSelectElement>('prov-type').value;
    const isVertex = t === 'vertex';
    $('prov-vertex-box').classList.toggle('hidden', !isVertex);
    const baseInput = $<HTMLInputElement>('prov-baseurl');
    const keyInput = $<HTMLInputElement>('prov-apikey');
    if (isVertex) {
      baseInput.placeholder = '可选：自定义反代 Base URL（留空自动按 Location 生成 Vertex 端点）';
      keyInput.placeholder = '可选：Vertex Express API Key（使用下方 JSON 认证时留空）';
    } else if (t === 'gemini') {
      baseInput.placeholder = 'Base URL（如 https://generativelanguage.googleapis.com/v1beta 或第三方代理）';
      keyInput.placeholder = 'API Key（编辑时留空保持原值）';
    } else if (t === 'anthropic') {
      baseInput.placeholder = 'Base URL（如 https://api.anthropic.com 或兼容代理）';
      keyInput.placeholder = 'API Key（编辑时留空保持原值）';
    } else {
      baseInput.placeholder = 'Base URL（如 https://api.deepseek.com/v1 / https://openrouter.ai/api/v1）';
      keyInput.placeholder = 'API Key（编辑时留空保持原值）';
    }
  };

  const parseVertexJsonPreview = (raw: string) => {
    const txt = raw.trim();
    if (!txt) {
      $('prov-vertex-hint').textContent = '支持标准服务账号 JSON（自动 RS256 换取 OAuth2 Token）';
      return;
    }
    try {
      const obj = JSON.parse(txt) as { client_email?: string; project_id?: string; private_key?: string };
      if (obj.client_email && obj.private_key?.includes('PRIVATE KEY')) {
        if (obj.project_id && !$<HTMLInputElement>('prov-vertex-project').value.trim()) {
          $<HTMLInputElement>('prov-vertex-project').value = obj.project_id;
        }
        $('prov-vertex-hint').textContent = `✅ 已识别服务账号：${obj.client_email}${obj.project_id ? ` (project: ${obj.project_id})` : ''}`;
      } else {
        $('prov-vertex-hint').textContent = '⚠️ JSON 缺少 client_email 或 private_key 字段';
      }
    } catch {
      $('prov-vertex-hint').textContent = '⚠️ JSON 格式不完整，请粘贴完整的服务账号密钥 JSON';
    }
  };

  $('prov-type').addEventListener('change', syncProvTypeUi);
  $('prov-vertex-json').addEventListener('input', () => {
    parseVertexJsonPreview($<HTMLTextAreaElement>('prov-vertex-json').value);
  });
  $('prov-vertex-file').addEventListener('change', () => {
    const fileInput = $<HTMLInputElement>('prov-vertex-file');
    const file = fileInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const txt = typeof reader.result === 'string' ? reader.result : '';
      $<HTMLTextAreaElement>('prov-vertex-json').value = txt;
      parseVertexJsonPreview(txt);
      showToast(`已导入 ${file.name}`);
      fileInput.value = '';
    };
    reader.readAsText(file);
  });

  const resetProvForm = () => {
    $<HTMLInputElement>('prov-edit-id').value = '';
    $<HTMLInputElement>('prov-name').value = '';
    $<HTMLSelectElement>('prov-type').value = 'openai';
    $<HTMLInputElement>('prov-baseurl').value = '';
    $<HTMLInputElement>('prov-apikey').value = '';
    $<HTMLInputElement>('prov-temp').value = '0.9';
    $<HTMLInputElement>('prov-vertex-project').value = '';
    $<HTMLInputElement>('prov-vertex-location').value = 'global';
    $<HTMLTextAreaElement>('prov-vertex-json').value = '';
    $('prov-vertex-hint').textContent = '支持标准服务账号 JSON（自动 RS256 换取 OAuth2 Token）';
    $('prov-key-hint').textContent = '';
    updateProbeStatusText([]);
    syncProvTypeUi();
  };
  syncProvTypeUi();

  $('btn-llm-modal').addEventListener('click', () => {
    if (state) renderLlmModal(state);
    $('modal-llm').classList.remove('hidden');
  });
  $('btn-close-llm').addEventListener('click', () => {
    $('modal-llm').classList.add('hidden');
  });
  $('btn-reset-prov-form').addEventListener('click', resetProvForm);

  $('btn-save-routing').addEventListener('click', async () => {
    const defaultRegular = readRouteFromInputs(
      $<HTMLSelectElement>('route-reg-source'),
      $<HTMLSelectElement>('route-reg-native'),
      $<HTMLSelectElement>('route-reg-model-sel'),
      $<HTMLInputElement>('route-reg-model'),
    ) || { kind: 'native', nativeModel: 'flash_lite' };
    const defaultCrowd = readRouteFromInputs(
      $<HTMLSelectElement>('route-crowd-source'),
      $<HTMLSelectElement>('route-crowd-native'),
      $<HTMLSelectElement>('route-crowd-model-sel'),
      $<HTMLInputElement>('route-crowd-model'),
    ) || { kind: 'native', nativeModel: 'flash_lite' };
    const fb = $<HTMLSelectElement>('route-fallback-source').value || null;
    const fbModel = fb
      ? readExternalModelValue(
          $<HTMLSelectElement>('route-fallback-model-sel'),
          $<HTMLInputElement>('route-fallback-model'),
        ) || null
      : null;
    const qProvId = $<HTMLSelectElement>('route-quick-ext-source').value.trim();
    const qModel = qProvId
      ? readExternalModelValue(
          $<HTMLSelectElement>('route-quick-ext-model-sel'),
          $<HTMLInputElement>('route-quick-ext-model'),
        )
      : '';
    const quickExternal = qProvId ? { providerId: qProvId, model: qModel || undefined } : null;
    const trProvId = $<HTMLSelectElement>('route-translator-source').value.trim();
    const trModel = trProvId
      ? readExternalModelValue(
          $<HTMLSelectElement>('route-translator-model-sel'),
          $<HTMLInputElement>('route-translator-model'),
        )
      : '';
    const translator = trProvId ? { providerId: trProvId, model: trModel || undefined } : null;
    const boardLanguageMode =
      $<HTMLSelectElement>('route-lang-mode').value === 'ja_2ch' ? 'ja_2ch' : 'zh_board';
    const res = await callAppTool('app_save_routing', {
      defaultRegular,
      defaultCrowd,
      fallbackProviderId: fb,
      fallbackModel: fbModel,
      quickExternal,
      translator,
      boardLanguageMode,
      maxNativeAgents: parseInt($<HTMLInputElement>('llm-max-native').value, 10) || 3,
      maxRegularsPerRound: parseInt($<HTMLInputElement>('llm-max-reg').value, 10) || 4,
      enableCrowdBatch: $<HTMLInputElement>('llm-crowd-batch').checked,
    });
    if (res) showToast('路由与语风配置已保存！');
  });

  // Translation global toggle & batch/single translate buttons
  $('btn-toggle-translate').addEventListener('click', () => {
    showTranslated = !showTranslated;
    flippedPostNums.clear();
    if (state) render(state);
    showToast(showTranslated ? '🌐 已切换为中文译文视图' : '🇯🇵 已切换为日文原文视图');
  });

  $('btn-batch-translate').addEventListener('click', async () => {
    const btn = $<HTMLButtonElement>('btn-batch-translate');
    if (!state || btn.disabled) return;
    btn.disabled = true;
    try {
      showToast('🌐 正在调用独立翻译商批量翻译…');
      const res = await callAppTool('app_translate_posts', { thread_id: state.thread.id }, false);
      const txt = res?.content?.find((c) => c.type === 'text')?.text;
      if (txt) showToast(txt);
    } finally {
      btn.disabled = false;
    }
  });

  $('posts-container').addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;
    const flipBtn = target.closest<HTMLElement>('.btn-flip-tr');
    if (flipBtn) {
      const num = parseInt(flipBtn.dataset.postNum || '', 10);
      if (num > 0) {
        if (flippedPostNums.has(num)) flippedPostNums.delete(num);
        else flippedPostNums.add(num);
        if (state) render(state);
      }
      return;
    }
    const trBtn = target.closest<HTMLButtonElement>('.btn-tr-one');
    if (trBtn && state && !trBtn.disabled) {
      const num = parseInt(trBtn.dataset.postNum || '', 10);
      if (num > 0) {
        trBtn.disabled = true;
        try {
          showToast(`🌐 正在翻译 #${num} 楼…`);
          const res = await callAppTool(
            'app_translate_posts',
            { thread_id: state.thread.id, post_nums: [num] },
            false,
          );
          const txt = res?.content?.find((c) => c.type === 'text')?.text;
          if (txt) showToast(txt);
        } finally {
          trBtn.disabled = false;
        }
      }
    }
  });

  $('btn-probe-prov-models').addEventListener('click', async () => {
    const btn = $<HTMLButtonElement>('btn-probe-prov-models');
    if (btn.disabled) return;
    const provider = $<HTMLSelectElement>('prov-type').value;
    const baseUrl = $<HTMLInputElement>('prov-baseurl').value.trim();
    const apiKey = $<HTMLInputElement>('prov-apikey').value.trim();
    const providerId = $<HTMLInputElement>('prov-edit-id').value.trim() || undefined;
    const serviceAccountJson = $<HTMLTextAreaElement>('prov-vertex-json').value.trim();
    const vertexProject = $<HTMLInputElement>('prov-vertex-project').value.trim();
    const vertexLocation = $<HTMLInputElement>('prov-vertex-location').value.trim() || 'global';
    if (provider !== 'vertex' && !baseUrl) {
      showToast('请先填写 Base URL 再拉取模型');
      return;
    }
    btn.disabled = true;
    try {
      showToast('正在在线拉取可用模型…');
      const res = await callAppTool(
        'app_probe_models',
        {
          provider_id: providerId,
          provider,
          baseUrl: baseUrl || undefined,
          apiKey: apiKey || undefined,
          serviceAccountJson: provider === 'vertex' && serviceAccountJson ? serviceAccountJson : undefined,
          vertexProject: provider === 'vertex' && vertexProject ? vertexProject : undefined,
          vertexLocation: provider === 'vertex' ? vertexLocation : undefined,
        },
        false,
      );
      const sc = res?.structuredContent as { models?: string[]; warning?: string } | undefined;
      const models = Array.isArray(sc?.models) ? sc.models : [];
      updateProbeStatusText(models, sc?.warning);
      const txt = res?.content?.find((c) => c.type === 'text')?.text;
      showToast(txt || `已拉取 ${models.length} 个模型`);
    } finally {
      btn.disabled = false;
    }
  });

  $('btn-save-provider').addEventListener('click', async () => {
    const id = $<HTMLInputElement>('prov-edit-id').value.trim() || undefined;
    const name = $<HTMLInputElement>('prov-name').value.trim();
    const provider = $<HTMLSelectElement>('prov-type').value;
    const baseUrl = $<HTMLInputElement>('prov-baseurl').value.trim();
    const apiKey = $<HTMLInputElement>('prov-apikey').value.trim();
    const temperature = parseFloat($<HTMLInputElement>('prov-temp').value) || 0.9;
    const serviceAccountJson = $<HTMLTextAreaElement>('prov-vertex-json').value.trim();
    const vertexProject = $<HTMLInputElement>('prov-vertex-project').value.trim();
    const vertexLocation = $<HTMLInputElement>('prov-vertex-location').value.trim() || 'global';
    if (!name || (provider !== 'vertex' && !baseUrl)) {
      showToast(
        provider === 'vertex'
          ? '请填写提供商名称'
          : '请填写名称和 Base URL',
      );
      return;
    }
    const res = await callAppTool('app_save_provider', {
      id,
      name,
      provider,
      baseUrl: baseUrl || undefined,
      apiKey: apiKey || undefined,
      temperature,
      cachedModels: probedProvModels.length > 0 ? probedProvModels : undefined,
      serviceAccountJson: provider === 'vertex' && serviceAccountJson ? serviceAccountJson : undefined,
      vertexProject: provider === 'vertex' && vertexProject ? vertexProject : undefined,
      vertexLocation: provider === 'vertex' ? vertexLocation : undefined,
    });
    if (res) {
      resetProvForm();
      if (state) renderLlmModal(state);
      showToast(`提供商「${name}」已保存！请在上方路由分配中选择具体模型`);
    }
  });

  $('providers-list').addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;
    const provId = target.dataset.provId;
    if (!provId || !state) return;
    if (target.classList.contains('btn-fetch-models')) {
      const btn = target as HTMLButtonElement;
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        showToast('正在在线拉取模型列表…');
        const res = await callAppTool('app_fetch_models', { provider_id: provId });
        if (res && state) {
          renderLlmModal(state);
          if ($<HTMLInputElement>('prov-edit-id').value.trim() === provId) {
            const updated = state.llmConfig.providers.find((x) => x.id === provId);
            if (updated) updateProbeStatusText(updated.cachedModels);
          }
        }
        const txt = res?.content?.find((c) => c.type === 'text')?.text;
        if (txt) showToast(txt);
      } finally {
        btn.disabled = false;
      }
    } else if (target.classList.contains('btn-test-prov')) {
      const btn = target as HTMLButtonElement;
      if (btn.disabled) return;
      const prov = state.llmConfig.providers.find((x) => x.id === provId);
      let testModel = prov?.cachedModels[0] || prov?.defaultModel || '';
      if (!testModel) {
        const entered = window.prompt('该提供商尚未拉取模型，请输入一个要测试的模型 ID（如 gemini-2.5-flash / deepseek-chat）：');
        if (!entered || !entered.trim()) return;
        testModel = entered.trim();
      }
      btn.disabled = true;
      try {
        showToast(`正在使用 ${testModel} 测试连通性…`);
        const res = await callAppTool('app_test_provider', { provider_id: provId, model: testModel });
        const txt = res?.content?.find((c) => c.type === 'text')?.text;
        if (txt) showToast(txt);
      } finally {
        btn.disabled = false;
      }
    } else if (target.classList.contains('btn-edit-prov')) {
      const p = state.llmConfig.providers.find((x) => x.id === provId);
      if (!p) return;
      $<HTMLInputElement>('prov-edit-id').value = p.id;
      $<HTMLInputElement>('prov-name').value = p.name;
      $<HTMLSelectElement>('prov-type').value = p.provider;
      syncProvTypeUi();
      $<HTMLInputElement>('prov-baseurl').value = p.baseUrl;
      $<HTMLInputElement>('prov-apikey').value = '';
      $<HTMLInputElement>('prov-temp').value = String(p.temperature);
      $<HTMLInputElement>('prov-vertex-project').value = p.vertexProject || '';
      $<HTMLInputElement>('prov-vertex-location').value = p.vertexLocation || 'global';
      $<HTMLTextAreaElement>('prov-vertex-json').value = '';
      $('prov-vertex-hint').textContent = p.hasServiceAccount
        ? `✅ 已保存服务账号：${p.serviceAccountEmail || '已配置'}（留空保持原值）`
        : '支持标准服务账号 JSON（自动 RS256 换取 OAuth2 Token）';
      $('prov-key-hint').textContent = p.hasApiKey
        ? `已保存 Key：${p.apiKeyMasked}（留空保持不变）`
        : p.provider === 'vertex' && p.hasServiceAccount
          ? '当前使用 Vertex Service Account JSON 认证'
          : '尚未设置 Key';
      updateProbeStatusText(p.cachedModels);
      $<HTMLDetailsElement>('prov-editor-details').open = true;
      $('prov-name').focus();
    } else if (target.classList.contains('btn-del-prov')) {
      if (!window.confirm('确认删除此 API 提供商？')) return;
      const res = await callAppTool('app_delete_provider', { id: provId });
      if (res) {
        if (state) renderLlmModal(state);
        showToast('已删除提供商');
      }
    }
  });

  // Direct External API & Native Wave / Auto-reply helper
  let waveInFlight = false;
  const hasNativeRoute = () => {
    if (!state) return false;
    const r = state.llmConfig.routing;
    if (r.defaultRegular.kind === 'native' || r.defaultCrowd.kind === 'native') return true;
    return state.regulars.some((p) => p.active && p.routeOverride?.kind === 'native');
  };
  const hasExternalRoute = () => {
    if (!state || state.llmConfig.providers.length === 0) return false;
    const r = state.llmConfig.routing;
    if (r.defaultRegular.kind === 'external' || r.defaultCrowd.kind === 'external') return true;
    return state.regulars.some((p) => p.active && p.routeOverride?.kind === 'external');
  };

  const triggerExternalWave = async (threadId?: string, useQuickExternal = false) => {
    if (!state || state.llmConfig.providers.length === 0 || waveInFlight) return;
    const tid = threadId || state.thread.id;
    const btn = $<HTMLButtonElement>('btn-run-external');
    waveInFlight = true;
    btn.disabled = true;
    showToast(useQuickExternal ? '正在仅用外部 API 静默生成回复…' : '串民正在赶来回复…');
    try {
      const res = await callAppTool(
        'app_run_external_wave',
        { thread_id: tid, use_quick_external: useQuickExternal },
        true,
      );
      const txt = res?.content?.find((c) => c.type === 'text')?.text;
      if (txt) showToast(txt);
    } finally {
      waveInFlight = false;
      btn.disabled = false;
    }
  };

  const triggerUnifiedWave = async (threadId?: string) => {
    if (!state) return;
    const tid = threadId || state.thread.id;
    const wantExt = hasExternalRoute();
    const wantNative = hasNativeRoute();
    if (wantExt) {
      await triggerExternalWave(tid, false);
    }
    if (wantNative) {
      if (canSendMessage) {
        const hp = getActiveHostProfile();
        const cmd =
          hp.kind === 'antigravity'
            ? `[2ch面板] 请用 run_workflow 执行 chumin_wave.py 为串 ${tid} 召唤一波串民。`
            : `[2ch面板] 请先调 plan_chumin_wave 与 get_public_thread，再派发 chumin 子代理（按各任务的 hostModel）分波生成串 ${tid} 的回复，并调用 batch_post_chumin 写入。`;
        await sendToConversation(cmd);
      } else if (!wantExt) {
        showToast(`当前路由为 ${getActiveHostProfile().displayName} 宿主模型，请在主对话中召唤串民`);
      }
    } else if (!wantExt) {
      showToast(`请先在「⚙️ API」配置外部 API 或切换到 ${getActiveHostProfile().displayName} 宿主路由`);
    }
  };

  const triggerAutoReplyIfEnabled = (threadId?: string) => {
    if (!$<HTMLInputElement>('chk-auto-reply').checked) return;
    void triggerUnifiedWave(threadId);
  };

  $('btn-run-external').addEventListener('click', () => {
    void triggerExternalWave(undefined, true);
  });

  // Inline template insert buttons (Composer & Draft Modal)
  $('btn-ins-dice').addEventListener('click', () => insertAtCursor($<HTMLTextAreaElement>('post-input'), TPL_DICE));
  $('btn-ins-anko').addEventListener('click', () => insertAtCursor($<HTMLTextAreaElement>('post-input'), TPL_ANKO));
  $('btn-ins-anka').addEventListener('click', () => insertAtCursor($<HTMLTextAreaElement>('post-input'), TPL_ANKA));
  $('btn-ins-vote').addEventListener('click', () => insertAtCursor($<HTMLTextAreaElement>('post-input'), TPL_VOTE));
  $('btn-draft-ins-dice').addEventListener('click', () => insertAtCursor($<HTMLTextAreaElement>('draft-content'), TPL_DICE));
  $('btn-draft-ins-anko').addEventListener('click', () => insertAtCursor($<HTMLTextAreaElement>('draft-content'), TPL_ANKO));
  $('btn-draft-ins-anka').addEventListener('click', () => insertAtCursor($<HTMLTextAreaElement>('draft-content'), TPL_ANKA));
  $('btn-draft-ins-vote').addEventListener('click', () => insertAtCursor($<HTMLTextAreaElement>('draft-content'), TPL_VOTE));

  // Anon mask toggle & random ID
  $('chk-anon-mask').addEventListener('change', () => {
    const isAnon = $<HTMLInputElement>('chk-anon-mask').checked;
    $('mask-bar').classList.toggle('hidden', !isAnon);
  });
  $('btn-rand-mask-id').addEventListener('click', () => {
    $<HTMLInputElement>('mask-id-input').value = randomMaskId();
  });

  // Send Post (unified: supports inline [label, 1d100], <anko>, <anka>)
  $('btn-send-post').addEventListener('click', async () => {
    const sendBtn = $<HTMLButtonElement>('btn-send-post');
    if (sendBtn.disabled) return;
    const input = $<HTMLTextAreaElement>('post-input');
    const content = input.value.trim();
    if (!content) return;
    const isOwner = state?.isThreadOwner !== false;
    const isAnon = isOwner ? $<HTMLInputElement>('chk-anon-mask').checked : true;
    const maskId = $<HTMLInputElement>('mask-id-input').value.trim();
    const maskName = $<HTMLInputElement>('mask-name-input').value.trim();
    sendBtn.disabled = true;
    try {
      const res = await callAppTool(
        'app_post',
        {
          thread_id: state?.activeThreadId,
          role: isAnon ? 'chumin' : 'dm',
          name: isAnon && maskName ? maskName : undefined,
          mask_id: isAnon && maskId ? maskId : undefined,
          content,
        },
        true,
      );
      if (res) {
        input.value = '';
        triggerAutoReplyIfEnabled(state?.activeThreadId);
      }
    } finally {
      sendBtn.disabled = false;
    }
  });

  // Drafts Side Drawer & Dedicated Full Text Editor events
  $('btn-draft-drawer').addEventListener('click', () => {
    const drawer = $('draft-drawer');
    if (drawer.classList.contains('hidden')) {
      closeAllDrawers('draft-drawer');
      openDraftDrawer();
    } else {
      drawer.classList.add('hidden');
    }
  });
  $('btn-close-draft-drawer').addEventListener('click', () => $('draft-drawer').classList.add('hidden'));
  $('btn-open-draft').addEventListener('click', () => openDraftDrawer());
  $('btn-banner-hide-draft').addEventListener('click', () => {
    draftBannerDismissedKey = getDraftList(state).map((d) => d.id).join(',');
    $('draft-banner').classList.add('hidden');
  });

  $('draft-is-mask').addEventListener('change', () => {
    $('draft-mask-row').classList.toggle('hidden', !$<HTMLInputElement>('draft-is-mask').checked);
  });
  $('btn-draft-rand-id').addEventListener('click', () => {
    $<HTMLInputElement>('draft-mask-id').value = randomMaskId();
  });
  $('btn-draft-new').addEventListener('click', () => {
    resetDraftEditor();
    renderDraftDrawer();
    $<HTMLTextAreaElement>('draft-content').focus();
  });
  $('btn-draft-clear-all').addEventListener('click', async () => {
    if (getDraftList(state).length === 0) return;
    await callAppTool('app_discard_draft', { clear_all: true });
    resetDraftEditor();
    renderDraftDrawer();
    showToast('草稿箱已清空');
  });

  $('draft-list').addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;
    const importBtn = target.closest<HTMLElement>('.btn-draft-card-import');
    if (importBtn) {
      e.stopPropagation();
      const d = getDraftList(state).find((x) => x.id === importBtn.dataset.draftId);
      if (d) importDraftToComposer(d);
      return;
    }
    const editBtn = target.closest<HTMLElement>('.btn-draft-card-editor');
    if (editBtn) {
      e.stopPropagation();
      const d = getDraftList(state).find((x) => x.id === editBtn.dataset.draftId);
      if (d) {
        loadDraftToEditor(d);
        renderDraftDrawer();
        openFullEditor({
          source: { kind: 'draft', draftId: d.id },
          text: draftToUnifiedText(d),
          isMask: d.kind === 'mask_post',
          maskId: d.maskId,
          maskName: d.maskName,
        });
      }
      return;
    }
    const delBtn = target.closest<HTMLElement>('.btn-draft-card-del');
    if (delBtn) {
      e.stopPropagation();
      const id = delBtn.dataset.draftId;
      if (!id) return;
      await callAppTool('app_discard_draft', { draft_id: id });
      if (selectedDraftId === id) resetDraftEditor();
      renderDraftDrawer();
      showToast('已删除草稿');
      return;
    }
    const card = target.closest<HTMLElement>('.draft-card');
    if (card) {
      const d = getDraftList(state).find((x) => x.id === card.dataset.draftId);
      if (d) {
        loadDraftToEditor(d);
        renderDraftDrawer();
      }
    }
  });

  $('btn-save-draft-edit').addEventListener('click', async () => {
    const content = $<HTMLTextAreaElement>('draft-content').value.trim();
    if (!content) return showToast('草稿正文不能为空');
    const isMask = $<HTMLInputElement>('draft-is-mask').checked;
    const draftId = $<HTMLInputElement>('draft-edit-id').value.trim() || undefined;
    const translatedContent = $<HTMLTextAreaElement>('draft-translated-content').value.trim() || undefined;
    const res = await callAppTool('app_save_draft', {
      draft_id: draftId,
      thread_id: state?.activeThreadId,
      kind: isMask ? 'mask_post' : 'dm_post',
      content,
      translated_content: translatedContent,
      mask_id: isMask ? $<HTMLInputElement>('draft-mask-id').value.trim() || undefined : undefined,
      mask_name: isMask ? $<HTMLInputElement>('draft-mask-name').value.trim() || undefined : undefined,
    });
    if (res) {
      const list = getDraftList(state);
      if (!draftId && list.length > 0) loadDraftToEditor(list[list.length - 1]);
      renderDraftDrawer();
      showToast(draftId ? '草稿修改已保存' : '已新建草稿');
    }
  });

  $('btn-import-draft-composer').addEventListener('click', () => {
    const content = $<HTMLTextAreaElement>('draft-content').value;
    if (!content.trim()) return showToast('当前草稿为空');
    const isMask = $<HTMLInputElement>('draft-is-mask').checked;
    importDraftToComposer({
      id: selectedDraftId || 'temp',
      threadId: state?.activeThreadId || '',
      kind: isMask ? 'mask_post' : 'dm_post',
      content,
      maskId: $<HTMLInputElement>('draft-mask-id').value.trim() || undefined,
      maskName: $<HTMLInputElement>('draft-mask-name').value.trim() || undefined,
      createdAt: '',
    });
  });

  $('btn-draft-open-editor').addEventListener('click', () => {
    openFullEditor({
      source: { kind: 'draft', draftId: selectedDraftId },
      text: $<HTMLTextAreaElement>('draft-content').value,
      isMask: $<HTMLInputElement>('draft-is-mask').checked,
      maskId: $<HTMLInputElement>('draft-mask-id').value.trim(),
      maskName: $<HTMLInputElement>('draft-mask-name').value.trim(),
    });
  });

  $('btn-draft-ins-aa').addEventListener('click', () => {
    aaInsertTarget = 'draft';
    $('aa-drawer').classList.remove('hidden');
    void loadAaLocal($<HTMLInputElement>('aa-search-input').value.trim());
  });

  $('btn-discard-draft').addEventListener('click', async () => {
    const id = $<HTMLInputElement>('draft-edit-id').value.trim();
    if (!id) {
      resetDraftEditor();
      return;
    }
    const res = await callAppTool('app_discard_draft', { draft_id: id });
    resetDraftEditor();
    renderDraftDrawer();
    const txt = res?.content?.find((c) => c.type === 'text')?.text;
    showToast(txt || '已删除草稿');
  });

  const confirmDraft = async (runWave: boolean) => {
    const content = $<HTMLTextAreaElement>('draft-content').value.trim();
    if (!content) return showToast('正文不能为空');
    const draftId = $<HTMLInputElement>('draft-edit-id').value.trim() || undefined;
    const isMask = $<HTMLInputElement>('draft-is-mask').checked;
    const existing = draftId ? getDraftList(state).find((d) => d.id === draftId) : undefined;
    const targetThreadId = existing?.threadId || state?.activeThreadId;
    const translatedContent = $<HTMLTextAreaElement>('draft-translated-content').value.trim() || undefined;
    const payload: Record<string, unknown> = {
      draft_id: draftId,
      thread_id: targetThreadId,
      kind: isMask ? 'mask_post' : 'dm_post',
      content,
      translated_content: translatedContent,
      run_external_wave: runWave,
    };
    if (isMask) {
      payload.mask_id = $<HTMLInputElement>('draft-mask-id').value.trim() || undefined;
      payload.mask_name = $<HTMLInputElement>('draft-mask-name').value.trim() || undefined;
    }

    if (runWave) showToast('正在发布并调用外部 API 盖楼…');
    const res = await callAppTool('app_confirm_draft', payload, true);
    if (res) {
      const txt = res.content?.find((c) => c.type === 'text')?.text;
      if (txt) showToast(txt);
      resetDraftEditor();
      const remaining = getDraftList(state);
      if (remaining.length > 0) {
        loadDraftToEditor(remaining[0]);
      } else {
        if (!runWave) triggerAutoReplyIfEnabled(targetThreadId);
      }
      renderDraftDrawer();
    }
  };
  $('btn-confirm-draft').addEventListener('click', () => void confirmDraft(false));
  $('btn-confirm-draft-wave').addEventListener('click', () => void confirmDraft(true));

  // Composer -> Save to Drafts / Open Full Editor
  $('btn-save-composer-draft').addEventListener('click', async () => {
    const content = $<HTMLTextAreaElement>('post-input').value.trim();
    if (!content) return showToast('发送框内容为空');
    const isMask = $<HTMLInputElement>('chk-anon-mask').checked;
    const res = await callAppTool('app_save_draft', {
      thread_id: state?.activeThreadId,
      kind: isMask ? 'mask_post' : 'dm_post',
      content,
      mask_id: isMask ? $<HTMLInputElement>('mask-id-input').value.trim() || undefined : undefined,
      mask_name: isMask ? $<HTMLInputElement>('mask-name-input').value.trim() || undefined : undefined,
    });
    if (res) {
      showToast('已存入草稿箱');
      if (!$('draft-drawer').classList.contains('hidden')) renderDraftDrawer();
    }
  });

  $('btn-open-editor').addEventListener('click', () => {
    openFullEditor({
      source: { kind: 'composer' },
      text: $<HTMLTextAreaElement>('post-input').value,
      isMask: $<HTMLInputElement>('chk-anon-mask').checked,
      maskId: $<HTMLInputElement>('mask-id-input').value.trim(),
      maskName: $<HTMLInputElement>('mask-name-input').value.trim(),
    });
  });

  $('btn-close-editor').addEventListener('click', () => {
    const text = $<HTMLTextAreaElement>('editor-textarea').value;
    if (editorSource.kind === 'composer') {
      $<HTMLTextAreaElement>('post-input').value = text;
    } else {
      $<HTMLTextAreaElement>('draft-content').value = text;
    }
    $('modal-editor').classList.add('hidden');
  });

  $('editor-is-mask').addEventListener('change', () => {
    $('editor-mask-row').classList.toggle('hidden', !$<HTMLInputElement>('editor-is-mask').checked);
  });
  $('btn-editor-rand-id').addEventListener('click', () => {
    $<HTMLInputElement>('editor-mask-id').value = randomMaskId();
  });
  $('btn-ed-aa').addEventListener('click', () => {
    aaInsertTarget = 'editor';
    $('aa-drawer').classList.remove('hidden');
    void loadAaLocal($<HTMLInputElement>('aa-search-input').value.trim());
  });
  $('btn-ed-dice').addEventListener('click', () => {
    insertAtCursor($<HTMLTextAreaElement>('editor-textarea'), TPL_DICE);
    updateEditorPreview();
  });
  $('btn-ed-anko').addEventListener('click', () => {
    insertAtCursor($<HTMLTextAreaElement>('editor-textarea'), TPL_ANKO);
    updateEditorPreview();
  });
  $('btn-ed-anka').addEventListener('click', () => {
    insertAtCursor($<HTMLTextAreaElement>('editor-textarea'), TPL_ANKA);
    updateEditorPreview();
  });
  $('btn-ed-vote').addEventListener('click', () => {
    insertAtCursor($<HTMLTextAreaElement>('editor-textarea'), TPL_VOTE);
    updateEditorPreview();
  });
  $('editor-textarea').addEventListener('input', updateEditorPreview);
  $('btn-editor-preview-toggle').addEventListener('click', () => {
    editorPreviewOn = !editorPreviewOn;
    $('editor-preview').classList.toggle('hidden', !editorPreviewOn);
    $('btn-editor-preview-toggle').classList.toggle('active', editorPreviewOn);
    updateEditorPreview();
  });

  $('btn-editor-sync-composer').addEventListener('click', () => {
    const isOwner = state?.isThreadOwner !== false;
    const text = $<HTMLTextAreaElement>('editor-textarea').value;
    const isMask = isOwner ? $<HTMLInputElement>('editor-is-mask').checked : true;
    $<HTMLTextAreaElement>('post-input').value = text;
    $<HTMLInputElement>('chk-anon-mask').checked = isMask;
    $('mask-bar').classList.toggle('hidden', !isMask);
    if (isMask) {
      $<HTMLInputElement>('mask-id-input').value = $<HTMLInputElement>('editor-mask-id').value.trim();
      $<HTMLInputElement>('mask-name-input').value = $<HTMLInputElement>('editor-mask-name').value.trim();
    }
    $('modal-editor').classList.add('hidden');
    $<HTMLTextAreaElement>('post-input').focus();
    showToast('已同步到发送框');
  });

  $('btn-editor-save-draft').addEventListener('click', async () => {
    const content = $<HTMLTextAreaElement>('editor-textarea').value.trim();
    if (!content) return showToast('正文不能为空');
    const isMask = $<HTMLInputElement>('editor-is-mask').checked;
    const draftId = editorSource.kind === 'draft' ? editorSource.draftId || undefined : undefined;
    const origDraft = draftId ? getDraftList(state).find((d) => d.id === draftId) : undefined;
    const res = await callAppTool('app_save_draft', {
      draft_id: draftId,
      thread_id: state?.activeThreadId,
      kind: isMask ? 'mask_post' : 'dm_post',
      content,
      translated_content: origDraft?.translatedContent || undefined,
      mask_id: isMask ? $<HTMLInputElement>('editor-mask-id').value.trim() || undefined : undefined,
      mask_name: isMask ? $<HTMLInputElement>('editor-mask-name').value.trim() || undefined : undefined,
    });
    if (res) {
      showToast(draftId ? '草稿已更新' : '已存入草稿箱');
      if (draftId) $<HTMLTextAreaElement>('draft-content').value = content;
      if (!$('draft-drawer').classList.contains('hidden')) renderDraftDrawer();
    }
  });

  const publishFromFullEditor = async () => {
    const pubBtn = $<HTMLButtonElement>('btn-editor-publish');
    if (pubBtn.disabled) return;
    const content = $<HTMLTextAreaElement>('editor-textarea').value.trim();
    if (!content) return showToast('正文不能为空');
    const isOwner = state?.isThreadOwner !== false;
    const isMask = isOwner ? $<HTMLInputElement>('editor-is-mask').checked : true;
    const maskId = isMask ? $<HTMLInputElement>('editor-mask-id').value.trim() || undefined : undefined;
    const maskName = isMask ? $<HTMLInputElement>('editor-mask-name').value.trim() || undefined : undefined;

    pubBtn.disabled = true;
    try {
      if (editorSource.kind === 'draft' && editorSource.draftId) {
        const targetDraftId = editorSource.draftId;
        const origDraft = getDraftList(state).find((d) => d.id === targetDraftId);
        const res = await callAppTool(
          'app_confirm_draft',
          {
            draft_id: targetDraftId,
            thread_id: state?.activeThreadId,
            kind: isMask ? 'mask_post' : 'dm_post',
            content,
            translated_content: origDraft?.translatedContent || undefined,
            mask_id: maskId,
            mask_name: maskName,
          },
          true,
        );
        if (res) {
          $('modal-editor').classList.add('hidden');
          resetDraftEditor();
          if (!$('draft-drawer').classList.contains('hidden')) renderDraftDrawer();
          showToast('草稿已发布');
          if (getDraftList(state).length === 0) triggerAutoReplyIfEnabled();
        }
        return;
      }

      const res = await callAppTool(
        'app_post',
        {
          thread_id: state?.activeThreadId,
          role: isMask ? 'chumin' : 'dm',
          content,
          mask_id: maskId,
          name: maskName,
        },
        true,
      );
      if (res) {
        $<HTMLTextAreaElement>('post-input').value = '';
        $('modal-editor').classList.add('hidden');
        showToast('已发布楼层');
        triggerAutoReplyIfEnabled();
      }
    } finally {
      pubBtn.disabled = false;
    }
  };
  $('btn-editor-publish').addEventListener('click', () => void publishFromFullEditor());
  $('editor-textarea').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void publishFromFullEditor();
    }
  });

  $('post-input').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      $('btn-send-post').click();
    }
  });

  $('btn-resolve-anka').addEventListener('click', async () => {
    await callAppTool('app_resolve_anka', { thread_id: state?.activeThreadId }, true);
  });

  $('btn-save-reg-cap').addEventListener('click', async () => {
    const cap = Math.max(4, Math.min(30, parseInt($<HTMLInputElement>('reg-max-pool').value, 10) || 12));
    const res = await callAppTool('app_prune_regulars', { max_pool_size: cap });
    const txt = res?.content?.find((c) => c.type === 'text')?.text;
    showToast(txt || `常驻上限已设为 ${cap}`);
  });
  $('btn-prune-inactive-reg').addEventListener('click', async () => {
    const res = await callAppTool('app_prune_regulars', { purge_inactive: true });
    const txt = res?.content?.find((c) => c.type === 'text')?.text;
    showToast(txt || '已清理不活跃常驻');
  });

  // AA Theater Modal events
  $('btn-theater-modal').addEventListener('click', () => {
    $('modal-theater').classList.remove('hidden');
    $<HTMLTextAreaElement>('theater-prompt-input').focus();
  });
  $('btn-close-theater').addEventListener('click', () => $('modal-theater').classList.add('hidden'));
  $('btn-cancel-theater').addEventListener('click', () => $('modal-theater').classList.add('hidden'));
  $('btn-submit-theater').addEventListener('click', async () => {
    if (!state) return;
    const topic = $<HTMLTextAreaElement>('theater-prompt-input').value.trim();
    const autoRoll = $<HTMLInputElement>('theater-autonomous-chk').checked;
    const langMode = state.llmConfig.boardLanguageMode === 'ja_2ch' ? 'ja_2ch（日文原文+中文译文）' : 'zh_board（中文）';
    $('modal-theater').classList.add('hidden');
    $<HTMLTextAreaElement>('theater-prompt-input').value = '';
    const msg = [
      `[2ch AA小剧场绘制] 串 ${state.thread.id}（《${state.thread.title}》）｜语风：${langMode}｜自主骰点推进：${autoRoll ? '开启' : '关闭'}。`,
      topic ? `本幕主题/要求：${topic}` : '本幕主题：自动承接最新楼层与已结算的安科/安价推进剧情。',
      `请先调用 get_theater_brief(thread_id="${state.thread.id}", autonomous_mode=${autoRoll}) 获取可用 AA 目录与规范，按规范绘制高质量 AA 小剧场并调用 submit_draft 推入草稿箱。`,
    ].join('\n');
    await sendToConversation(msg);
    showToast('🎭 已向 AI 发起 AA 小剧场绘制指令');
  });

  // Pure AI DM (Auto-DM) Modal events
  const renderAutoDmModal = () => {
    if (!state) return;
    const cfg = state.thread.autoDm || {
      enabled: false,
      publishMode: 'draft' as const,
      wakeAfterReplies: 4,
      wakeOnAnkaHit: true,
      allowAutonomousTheater: true,
      maxConsecutiveTurns: 5,
      turnsRun: 0,
      model: 'pro' as const,
    };
    $<HTMLInputElement>('autodm-enabled').checked = cfg.enabled;
    $<HTMLSelectElement>('autodm-publish-mode').value = cfg.publishMode;
    $<HTMLInputElement>('autodm-wake-replies').value = String(cfg.wakeAfterReplies);
    $<HTMLInputElement>('autodm-max-turns').value = String(cfg.maxConsecutiveTurns);
    $<HTMLInputElement>('autodm-wake-anka').checked = cfg.wakeOnAnkaHit;
    $<HTMLInputElement>('autodm-auto-theater').checked = cfg.allowAutonomousTheater;
    $<HTMLSelectElement>('autodm-model').value = cfg.model || 'pro';
    $('autodm-turn-badge').textContent = `已连推 ${cfg.turnsRun} / ${cfg.maxConsecutiveTurns} 幕`;
    $('autodm-bound-info').textContent = cfg.boundConversationId
      ? `已绑定专属对话：${cfg.boundConversationTitle || 'AI导游'} (${cfg.boundConversationId})`
      : '当前未绑定独立对话（将唤醒当前打开面板的对话）';
  };

  $('btn-autodm-modal').addEventListener('click', () => {
    renderAutoDmModal();
    $('modal-autodm').classList.remove('hidden');
  });
  $('btn-close-autodm').addEventListener('click', () => $('modal-autodm').classList.add('hidden'));

  $('btn-save-autodm').addEventListener('click', async () => {
    if (!state) return;
    const res = await callAppTool('app_save_auto_dm', {
      thread_id: state.thread.id,
      enabled: $<HTMLInputElement>('autodm-enabled').checked,
      publishMode: $<HTMLSelectElement>('autodm-publish-mode').value,
      wakeAfterReplies: Math.max(1, Math.min(20, parseInt($<HTMLInputElement>('autodm-wake-replies').value, 10) || 4)),
      maxConsecutiveTurns: Math.max(1, Math.min(30, parseInt($<HTMLInputElement>('autodm-max-turns').value, 10) || 5)),
      wakeOnAnkaHit: $<HTMLInputElement>('autodm-wake-anka').checked,
      allowAutonomousTheater: $<HTMLInputElement>('autodm-auto-theater').checked,
      model: $<HTMLSelectElement>('autodm-model').value,
    });
    if (res) {
      renderAutoDmModal();
      showToast('🤖 纯 AI 导游设置已保存');
    }
  });

  $('btn-autodm-reset-turns').addEventListener('click', async () => {
    if (!state) return;
    await callAppTool('app_save_auto_dm', { thread_id: state.thread.id, resetTurns: true });
    renderAutoDmModal();
    showToast('🔄 已重置连续推演计数');
  });

  $('btn-autodm-step-now').addEventListener('click', async () => {
    if (!state) return;
    const cfg = state.thread.autoDm;
    const autoTheater = cfg ? cfg.allowAutonomousTheater : true;
    const pubDirect = cfg?.publishMode === 'direct';
    const isJa = state.llmConfig?.boardLanguageMode === 'ja_2ch';
    $('modal-autodm').classList.add('hidden');
    if (isJa) {
      await sendToConversation(
        `[2ch純AIスレ主・次幕進行] スレ ${state.thread.id}（「${state.thread.title}」）の純AIスレ主として次幕を進行せよ：先に get_theater_brief(thread_id="${state.thread.id}", autonomous_mode=${autoTheater}) と get_dm_notes を確認し、未決済の安価・投票があれば resolve_anka で決済した上で、100%自然な日本語2ch/やる夫スレ文体でAA劇場と本文を執筆し${pubDirect ? ' post_as_dm で直接投稿（content のみ、translated_content 不要・自動翻訳）' : ' submit_draft で下書き提出'}すること。`,
      );
    } else {
      await sendToConversation(
        `[2ch纯AI导游手动催更] 请作为串 ${state.thread.id}（《${state.thread.title}》）的纯 AI 导游推进下一幕：先调 get_theater_brief(thread_id="${state.thread.id}", autonomous_mode=${autoTheater}) 与 get_dm_notes，如有待结算安价/投票请先 resolve_anka，再编写剧情与 AA 小剧场并${pubDirect ? '直接调用 post_as_dm 发布' : '调用 submit_draft 推入草稿箱'}。`,
      );
    }
    showToast('▶ 已催更 AI 导游推进一幕');
  });

  $('btn-autodm-create-conv').addEventListener('click', async () => {
    if (!state) return;
    const model = $<HTMLSelectElement>('autodm-model').value || 'pro';
    const isJa = state.llmConfig?.boardLanguageMode === 'ja_2ch';
    $('modal-autodm').classList.add('hidden');
    const langRule = isJa
      ? '【日文2ch纯日语环境】当前为 ja_2ch 双语模式：请务必用 100% 纯日文编写新对话的初始 prompt（扮演 2ch/5ch やる夫スレ スレ主），要求它全程用纯日文思考、记录与发帖，调用 post_as_dm 时只填纯日文 content、不要自己写 translated_content（由独立翻译商自动翻成中文，避免中文语料污染）；串内若有中文回复，看懂大意即可，对外一律纯日文回复。'
      : '';
    await sendToConversation(
      `[2ch纯AI导游创建专属对话] 请阅读 conversations 技能，使用 ConversationService/CreateConversation 为串 ${state.thread.id}（《${state.thread.title}》）创建一个独立的纯 AI 导游新对话（title="【AI导游】${state.thread.title.slice(0, 24)}", model="${model}", tags=["anka-2ch","auto-dm"]），在初始 prompt 中嘱咐它读取 get_dm_notes、get_theater_brief 与 get_auto_dm_status 并负责独立主持该串；${langRule}创建完成后调用 configure_auto_dm(thread_id="${state.thread.id}", bound_conversation_id=<新对话ID>, bound_conversation_title=<标题>) 完成绑定。`,
    );
    showToast('✨ 已请求创建专属 AI 导游新对话');
  });

  $('btn-autodm-rotate-conv').addEventListener('click', async () => {
    if (!state) return;
    const model = $<HTMLSelectElement>('autodm-model').value || 'pro';
    const isJa = state.llmConfig?.boardLanguageMode === 'ja_2ch';
    $('modal-autodm').classList.add('hidden');
    const langRule = isJa
      ? '【日文2ch纯日语环境】当前为 ja_2ch 模式：新对话的初始 prompt 请全部用纯日文编写，要求它全程纯日文主持，post_as_dm 只填纯日文 content、不写 translated_content（由独立翻译商自动翻译）。'
      : '';
    await sendToConversation(
      `[2ch纯AI导游换新对话续跑] 请先为串 ${state.thread.id}（《${state.thread.title}》）调用 save_checkpoint 存档最新主线与伏笔，再使用 ConversationService/CreateConversation 创建一个干净的新导游对话（title="【AI导游·续】${state.thread.title.slice(0, 22)}", model="${model}", tags=["anka-2ch","auto-dm"]），在初始 prompt 中仅注入 thread_id 并指示它通过 get_dm_notes(含checkpoint) + get_theater_brief 接管主持；${langRule}最后调 configure_auto_dm 绑定新对话 ID 并 reset_turns=true。`,
    );
    showToast('🔄 已请求存档并换新导游对话续跑');
  });

  // Account Switcher & Manager Modal
  const renderAccountModal = () => {
    if (!state) return;
    const listEl = $('accounts-list');
    const humans = (state.accounts || []).filter((a) => a.kind === 'human');
    listEl.innerHTML = humans
      .map((a) => {
        const isCur = a.id === state?.currentAccountId;
        return `
          <div class="regular-card">
            <div class="regular-card-head">
              <div>
                <strong>${escapeHtml(a.handle)}</strong>
                <span class="reg-chip">${escapeHtml(a.trip)}</span>
                <span class="muted-text">${escapeHtml(a.id)}</span>
              </div>
              <div>
                ${
                  isCur
                    ? '<span class="winner-badge">当前登录</span>'
                    : `<button type="button" class="btn btn-sm btn-primary btn-switch-acc" data-acc-id="${escapeHtml(a.id)}">切换</button>`
                }
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  };

  $('btn-account-modal').addEventListener('click', () => {
    renderAccountModal();
    $('modal-account').classList.remove('hidden');
  });
  $('btn-close-account').addEventListener('click', () => $('modal-account').classList.add('hidden'));
  $('accounts-list').addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('.btn-switch-acc');
    if (!btn?.dataset.accId) return;
    const res = await callAppTool('app_switch_account', { account_id: btn.dataset.accId });
    if (res) {
      renderAccountModal();
      const txt = res.content?.find((c) => c.type === 'text')?.text;
      showToast(txt || '账号已切换');
    }
  });
  $('btn-create-account').addEventListener('click', async () => {
    const handle = $<HTMLInputElement>('acc-new-handle').value.trim();
    const tripSeed = $<HTMLInputElement>('acc-new-trip').value.trim() || undefined;
    if (!handle) return showToast('请输入新账号昵称');
    const res = await callAppTool('app_save_account', {
      handle,
      trip_seed: tripSeed,
      switch_to: true,
    });
    if (res) {
      $<HTMLInputElement>('acc-new-handle').value = '';
      $<HTMLInputElement>('acc-new-trip').value = '';
      renderAccountModal();
      showToast(`已创建并切换至账号：${handle}`);
    }
  });

  // Action Bar: unified route-aware wave button
  $('btn-summon-chumin').addEventListener('click', () => {
    void triggerUnifiedWave();
  });

  // AA Zoom toggle
  $('btn-aa-zoom').addEventListener('click', () => {
    aaZoomIdx = (aaZoomIdx + 1) % AA_ZOOMS.length;
    const z = AA_ZOOMS[aaZoomIdx];
    document.documentElement.style.setProperty('--aa-font-size', z.size);
    $('btn-aa-zoom').textContent = z.label;
  });

  // AA Library Drawer (AAMZ-style directory tree + right-side preview list)
  interface AaTreeNode {
    name: string;
    path: string;
    count: number;
    children: Map<string, AaTreeNode>;
  }

  const getAaDirParts = (item: AaEntry): string[] => {
    const raw = (item.dir || `/${item.source === 'builtin' ? '内置经典' : '其他'}/${item.category || '未分类'}`)
      .replace(/^\/+|\/+$/g, '');
    return raw ? raw.split('/').filter(Boolean) : ['未分类'];
  };

  const renderAaItemsOnly = () => {
    const listEl = $('aa-list');
    const filtered = selectedAaDir
      ? aaItems.filter((item) => {
          const fullPath = getAaDirParts(item).join('/');
          return fullPath === selectedAaDir || fullPath.startsWith(`${selectedAaDir}/`);
        })
      : aaItems;

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="muted-text">当前目录下没有匹配的 AA，可切换左侧分类或点击「🌐 搜公开站」</div>';
      return;
    }
    listEl.innerHTML = filtered
      .map(
        (item) => `
          <div class="aa-item" data-aa-id="${escapeHtml(item.id)}" title="点击插入到当前编辑框">
            <div class="aa-item-head">
              <span>${escapeHtml(item.name)}</span>
              <span class="muted-text">${escapeHtml(getAaDirParts(item).slice(-2).join(' / '))}</span>
            </div>
            <pre class="aa-item-preview">${escapeHtml(item.art)}</pre>
          </div>
        `,
      )
      .join('');
  };

  const renderAaTree = () => {
    const treeEl = $('aa-tree');
    const root: AaTreeNode = { name: '', path: '', count: aaItems.length, children: new Map() };
    for (const item of aaItems) {
      const parts = getAaDirParts(item);
      let curr = root;
      let acc = '';
      for (const part of parts) {
        acc = acc ? `${acc}/${part}` : part;
        let child = curr.children.get(part);
        if (!child) {
          child = { name: part, path: acc, count: 0, children: new Map() };
          curr.children.set(part, child);
        }
        child.count++;
        curr = child;
      }
    }

    const html: string[] = [
      `<div class="aa-tree-node ${selectedAaDir === '' ? 'active' : ''}" data-aa-dir="">
        <span class="aa-tree-toggle">📚</span>
        <span class="aa-tree-label">全部本地 AA</span>
        <span class="aa-tree-count">${aaItems.length}</span>
      </div>`,
    ];

    const walk = (node: AaTreeNode, depth: number) => {
      const sorted = Array.from(node.children.values()).sort((a, b) => {
        if (a.name === '内置经典') return -1;
        if (b.name === '内置经典') return 1;
        return a.name.localeCompare(b.name, 'ja');
      });
      for (const ch of sorted) {
        const hasKids = ch.children.size > 0;
        const isOpen = expandedAaDirs.has(ch.path);
        const pad = 4 + depth * 12;
        html.push(
          `<div class="aa-tree-node ${selectedAaDir === ch.path ? 'active' : ''}" style="padding-left:${pad}px" data-aa-dir="${escapeHtml(ch.path)}" data-has-kids="${hasKids ? '1' : '0'}" title="${escapeHtml(ch.path)}">
            <span class="aa-tree-toggle">${hasKids ? (isOpen ? '▾' : '▸') : '·'}</span>
            <span class="aa-tree-label">${escapeHtml(ch.name)}</span>
            <span class="aa-tree-count">${ch.count}</span>
          </div>`,
        );
        if (hasKids && isOpen) {
          walk(ch, depth + 1);
        }
      }
    };
    walk(root, 0);
    treeEl.innerHTML = html.join('');
  };

  const renderAaList = (items: AaEntry[], resetDir = false) => {
    aaItems = items;
    if (resetDir) selectedAaDir = '';
    if (selectedAaDir) {
      const hasMatch = items.some((it) => {
        const p = getAaDirParts(it).join('/');
        return p === selectedAaDir || p.startsWith(`${selectedAaDir}/`);
      });
      if (!hasMatch) selectedAaDir = '';
    }
    renderAaTree();
    renderAaItemsOnly();
  };

  const loadAaLocal = async (query = '') => {
    const res = await callAppTool('app_list_aa', { query });
    const items = (res?.structuredContent as { items?: AaEntry[] } | undefined)?.items || [];
    renderAaList(items, Boolean(query));
  };

  $('btn-open-aa').addEventListener('click', () => {
    aaInsertTarget = 'composer';
    const drawer = $('aa-drawer');
    drawer.classList.toggle('hidden');
    if (!drawer.classList.contains('hidden')) {
      void loadAaLocal($<HTMLInputElement>('aa-search-input').value.trim());
    }
  });
  $('btn-close-aa').addEventListener('click', () => $('aa-drawer').classList.add('hidden'));
  $('btn-aa-search-local').addEventListener('click', () => {
    void loadAaLocal($<HTMLInputElement>('aa-search-input').value.trim());
  });
  $('aa-search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void loadAaLocal($<HTMLInputElement>('aa-search-input').value.trim());
    }
  });
  $('btn-aa-search-online').addEventListener('click', async () => {
    const q = $<HTMLInputElement>('aa-search-input').value.trim();
    if (!q) return showToast('请先输入搜索关键词');
    showToast(`正在检索公开 AA 站「${q}」…`);
    const res = await callAppTool('app_search_online_aa', { query: q });
    const sc = res?.structuredContent as { items?: AaEntry[]; note?: string } | undefined;
    if (sc?.items) {
      // Expand returned remote dirs so user sees them in tree immediately
      for (const it of sc.items) {
        const parts = getAaDirParts(it);
        let acc = '';
        for (const part of parts.slice(0, -1)) {
          acc = acc ? `${acc}/${part}` : part;
          expandedAaDirs.add(acc);
        }
      }
      renderAaList(sc.items, true);
    }
    const msg = sc?.note || res?.content?.find((c) => c.type === 'text')?.text;
    if (msg) showToast(msg);
  });
  $('btn-import-mlt').addEventListener('click', async () => {
    const packName = $<HTMLInputElement>('mlt-pack-name').value.trim();
    const content = $<HTMLTextAreaElement>('mlt-content').value;
    if (!packName || !content.trim()) return showToast('请填写角色包名和 .mlt/.ast 内容');
    const res = await callAppTool('app_import_mlt', { pack_name: packName, content });
    const sc = res?.structuredContent as { items?: AaEntry[]; imported?: number } | undefined;
    if (sc?.items) renderAaList(sc.items, true);
    showToast(`已导入 ${sc?.imported ?? 0} 个 AA！`);
    $<HTMLTextAreaElement>('mlt-content').value = '';
  });
  $('aa-tree').addEventListener('click', (e) => {
    const node = (e.target as HTMLElement).closest<HTMLElement>('.aa-tree-node');
    if (!node) return;
    const dir = node.dataset.aaDir ?? '';
    const hasKids = node.dataset.hasKids === '1';
    if (hasKids && dir) {
      if (selectedAaDir === dir) {
        if (expandedAaDirs.has(dir)) expandedAaDirs.delete(dir);
        else expandedAaDirs.add(dir);
      } else {
        expandedAaDirs.add(dir);
      }
    }
    selectedAaDir = dir;
    renderAaTree();
    renderAaItemsOnly();
  });
  $('aa-list').addEventListener('click', (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>('.aa-item');
    if (!card) return;
    const entry = aaItems.find((x) => x.id === card.dataset.aaId);
    if (!entry) return;
    const speech = $<HTMLInputElement>('aa-speech-input').value.trim() || '……';
    const rendered = entry.art.includes('{{speech}}')
      ? entry.art.replace(/\{\{speech\}\}/g, speech)
      : entry.art;
    const block = '```aa\n' + rendered + '\n```\n';
    const targetEl =
      aaInsertTarget === 'editor' && !$('modal-editor').classList.contains('hidden')
        ? $<HTMLTextAreaElement>('editor-textarea')
        : aaInsertTarget === 'draft' && !$('draft-drawer').classList.contains('hidden')
          ? $<HTMLTextAreaElement>('draft-content')
          : $<HTMLTextAreaElement>('post-input');
    insertAtCursor(targetEl, block);
    if (targetEl.id === 'editor-textarea') updateEditorPreview();
    $('aa-drawer').classList.add('hidden');
    showToast(`已插入 AA：${entry.name}`);
  });

  // New Thread Modal
  $('btn-close-new-modal').addEventListener('click', () => $('modal-new-thread').classList.add('hidden'));
  const populateAiOwnerSelect = (preselectId?: string) => {
    const sel = $<HTMLSelectElement>('new-ai-owner');
    sel.innerHTML = '<option value="">🎲 新建随机 AI 用户（自动加入 AI 用户池）</option>';
    for (const r of state?.regulars || []) {
      const opt = document.createElement('option');
      opt.value = r.id;
      const dmTag = r.authoredThreadIds?.length ? ` [👑主持${r.authoredThreadIds.length}串]` : '';
      opt.textContent = `👤 ID:${r.publicId} · ${r.templateName || '自定义'}${dmTag}`;
      sel.appendChild(opt);
    }
    if (preselectId) sel.value = preselectId;
  };

  // New Thread modal dual-mode toggle (Human DM vs Standalone AI DM)
  const syncNewThreadModeUi = () => {
    const isAi = $<HTMLInputElement>('new-mode-ai').checked;
    const isRandom = $<HTMLInputElement>('new-ai-seed-random').checked;
    $('new-human-section').classList.toggle('hidden', isAi);
    $('new-ai-section').classList.toggle('hidden', !isAi);
    $('new-ai-guided-fields').classList.toggle('hidden', isRandom);
    $('new-ai-random-hint').classList.toggle('hidden', !isRandom);
    if (isAi) populateAiOwnerSelect($<HTMLSelectElement>('new-ai-owner').value || undefined);
    const dmInput = $<HTMLInputElement>('new-dm-name');
    if (isAi && dmInput.value.trim() === '导游') dmInput.value = 'AI导游';
    if (!isAi && dmInput.value.trim() === 'AI导游') dmInput.value = '导游';
    $('btn-confirm-new-thread').textContent = isAi ? '🤖 创建并启动 AI 导游' : '创建并开串';
  };
  $('new-mode-human').addEventListener('change', syncNewThreadModeUi);
  $('new-mode-ai').addEventListener('change', syncNewThreadModeUi);
  $('new-ai-seed-guided').addEventListener('change', syncNewThreadModeUi);
  $('new-ai-seed-random').addEventListener('change', syncNewThreadModeUi);

  $('btn-confirm-new-thread').addEventListener('click', async () => {
    const isAi = $<HTMLInputElement>('new-mode-ai').checked;
    const board = $<HTMLInputElement>('new-board').value.trim() || 'VIP・安价跑团版';
    const dmName = $<HTMLInputElement>('new-dm-name').value.trim() || (isAi ? 'AI导游' : '导游');

    if (!isAi) {
      const title = $<HTMLInputElement>('new-title').value.trim();
      const opening = $<HTMLTextAreaElement>('new-opening').value.trim();
      if (!title || !opening) return showToast('标题和 1 楼开篇正文不能为空');
      const res = await callAppTool(
        'app_create_thread',
        {
          owner_mode: 'human_dm',
          title,
          board,
          dm_name: dmName,
          opening_post: opening,
          dm_notes: $<HTMLTextAreaElement>('new-dm-notes').value,
        },
        true,
      );
      if (res) {
        $('modal-new-thread').classList.add('hidden');
        $<HTMLInputElement>('new-title').value = '';
        $<HTMLTextAreaElement>('new-opening').value = '';
        $<HTMLTextAreaElement>('new-dm-notes').value = '';
        setView('thread');
        showToast('新串已创建！');
        const newTid = (res.structuredContent as { activeThreadId?: string } | undefined)?.activeThreadId;
        triggerAutoReplyIfEnabled(newTid);
      }
      return;
    }

    // Standalone AI DM mode
    const seedMode = $<HTMLInputElement>('new-ai-seed-random').checked ? 'random' : 'guided';
    const aiTitle = $<HTMLInputElement>('new-ai-title').value.trim();
    const aiConcept = $<HTMLTextAreaElement>('new-ai-concept').value.trim();
    if (seedMode === 'guided' && !aiTitle && !aiConcept) {
      return showToast('请至少填写标题或核心玩法摘要，或切换到「完全随机盲盒」');
    }
    const aiModel = $<HTMLSelectElement>('new-ai-model').value || 'pro';
    const aiOwnerId = $<HTMLSelectElement>('new-ai-owner').value.trim() || undefined;
    const pickedRegular = aiOwnerId ? state?.regulars.find((r) => r.id === aiOwnerId) : undefined;
    const wakeReplies = Math.max(1, Math.min(20, parseInt($<HTMLInputElement>('new-ai-wake').value, 10) || 4));
    const maxTurns = Math.max(1, Math.min(30, parseInt($<HTMLInputElement>('new-ai-max-turns').value, 10) || 5));

    const res = await callAppTool(
      'app_create_thread',
      {
        owner_mode: 'ai_dm',
        ai_owner_id: aiOwnerId,
        title: aiTitle || (seedMode === 'random' ? '【AI导游盲盒筹备中…】' : '【AI导游筹备中…】'),
        board,
        dm_name: pickedRegular && dmName === 'AI导游' ? `ID:${pickedRegular.publicId}` : dmName,
        ai_model: aiModel,
        ai_wake_after_replies: wakeReplies,
        ai_max_turns: maxTurns,
      },
      true,
    );
    if (res) {
      const newTid = (res.structuredContent as { activeThreadId?: string } | undefined)?.activeThreadId || '';
      $('modal-new-thread').classList.add('hidden');
      $<HTMLInputElement>('new-ai-title').value = '';
      $<HTMLTextAreaElement>('new-ai-concept').value = '';
      setView('thread');
      showToast('🤖 AI 导游串已建，正在创建专属导游对话并筹备 1 楼开篇…');

      const isJa = state?.llmConfig?.boardLanguageMode === 'ja_2ch';
      const personaDesc = pickedRegular
        ? `导游身份：原本就是本版块的 ID:${pickedRegular.publicId}（性格倾向：${pickedRegular.archetype}），决定亲自开一个新串当导游（>>1），带着自身口吻主持本串。`
        : '导游身份：本版块的新开串导游（>>1）。';
      const seedDesc =
        seedMode === 'random'
          ? '开串方式：🎲 完全随机盲盒（自行依托 2ch/5ch 安价/安科经典玩法随机决定题材、主角代理 AA、数值/玩法机制与世界观，用 configure_auto_dm 的 rename_title 设好正式串标题）。'
          : `开串方式：🎯 给定方向——标题：${aiTitle || '（自行拟定）'}｜核心玩法摘要：${aiConcept || '（无额外描述）'}。请自行判断输入是否缺少关键游玩细节，依托 2ch/5ch 常见安价/安科机制（如周刷新、属性骰、安科表、投票/指定楼层安价、AA小剧场等）主动补足可玩性与规则设定。`;
      const langDesc = isJa
        ? '【日文2ch纯日语环境】当前为 ja_2ch 双语模式：请务必用 100% 纯日文编写新对话的初始 prompt（扮演日本 2ch/5ch やる夫スレ スレ主），要求它全程用纯日文设计世界观、写里设定与发帖；调用 post_as_dm 时只填纯日文 content、不要自己写 translated_content（由外部独立翻译商自动翻成中文，避免中文语料污染）；串内若有中文回复，看懂大意即可，对外回复一律 100% 日文。'
        : '';

      await sendToConversation(
        [
          `[2ch新建AI导游串] 请按 conversations 技能调用 ConversationService/CreateConversation，为新串 ${newTid} 创建一个独立的纯 AI 导游专属对话（model="${aiModel}", tags=["anka-2ch","auto-dm"]）。`,
          personaDesc,
          seedDesc,
          langDesc,
          `请在新对话的初始 prompt 中明确指示该独立导游：1) 玩家在本串中是普通追更串民，严禁剧透里设定；2) 先用 save_dm_doc 建好世界观/规则/角色里设定，用 search_aa/get_aa 准备主角 AA，若未定标题则调 configure_auto_dm(thread_id="${newTid}", rename_title=...) 定好标题；3) 直接调用 post_as_dm 发布精彩的 #1 楼开篇（可附首个安科或投票安价）；4) 后续根据串民回复持续主持。创建对话后，请在当前对话调用 configure_auto_dm(thread_id="${newTid}", bound_conversation_id=<新对话ID>, bound_conversation_title=<标题>) 完成绑定。`,
        ]
          .filter(Boolean)
          .join('\n'),
      );
    }
  });

  // Export Modal
  $('btn-export').addEventListener('click', async () => {
    const res = await callAppTool('app_export_markdown', {
      thread_id: state?.activeThreadId,
      include_dm_notes: false,
    });
    const md = (res?.structuredContent as { markdown?: string } | undefined)?.markdown || '';
    $<HTMLTextAreaElement>('export-textarea').value = md;
    $('modal-export').classList.remove('hidden');
  });
  $('btn-close-export').addEventListener('click', () => $('modal-export').classList.add('hidden'));
  $('btn-copy-export').addEventListener('click', async () => {
    const text = $<HTMLTextAreaElement>('export-textarea').value;
    try {
      await navigator.clipboard.writeText(text);
      showToast('已复制战报到剪贴板');
    } catch {
      $<HTMLTextAreaElement>('export-textarea').select();
      document.execCommand('copy');
      showToast('已复制战报');
    }
  });

  // Pagination & Floor Jump
  const jumpToFloor = (num: number) => {
    if (!state) return;
    const visible = state.thread.posts.filter((p) => {
      if (dmOnlyFilter && p.role !== 'dm') return false;
      if (uidFilter && p.userId !== uidFilter) return false;
      return true;
    });
    const idx = visible.findIndex((p) => p.num === num);
    if (idx === -1) {
      showToast(`未找到 #${num} 楼（可能被筛选隐藏）`);
      return;
    }
    const targetPage = Math.floor(idx / PAGE_SIZE) + 1;
    if (targetPage !== currentPage) {
      currentPage = targetPage;
      render(state);
    }
    requestAnimationFrame(() => {
      const el = document.getElementById(`post-${num}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('flash-highlight');
        setTimeout(() => el.classList.remove('flash-highlight'), 1400);
      }
    });
  };

  const goPage = (p: number) => {
    if (!state) return;
    currentPage = Math.max(1, Math.min(p, lastTotalPages));
    render(state);
    $('posts-container').scrollTop = 0;
  };

  $('btn-page-first').addEventListener('click', () => goPage(1));
  $('btn-page-prev').addEventListener('click', () => goPage(currentPage - 1));
  $('btn-page-next').addEventListener('click', () => goPage(currentPage + 1));
  $('btn-page-last').addEventListener('click', () => goPage(lastTotalPages));

  const handleJumpInput = () => {
    const raw = $<HTMLInputElement>('jump-input').value.trim();
    if (!raw || !state) return;
    const pageMatch = /^[pP页](\d+)$/.exec(raw);
    if (pageMatch) {
      goPage(parseInt(pageMatch[1], 10));
      $<HTMLInputElement>('jump-input').value = '';
      return;
    }
    const floorMatch = /^#?(\d+)$/.exec(raw);
    if (floorMatch) {
      jumpToFloor(parseInt(floorMatch[1], 10));
      $<HTMLInputElement>('jump-input').value = '';
      return;
    }
    showToast('请输入楼层号（如 15）或页码（如 p2）');
  };
  $('btn-jump-go').addEventListener('click', handleJumpInput);
  $('jump-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleJumpInput();
    }
  });

  // Delegated interactions inside posts container
  const container = $('posts-container');
  const popover = $('anchor-popover');

  container.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.classList.contains('btn-adopt-passerby')) {
      const btn = target as HTMLButtonElement;
      const floor = parseInt(target.dataset.floor || '', 10);
      if (!isNaN(floor) && state && !btn.disabled) {
        btn.disabled = true;
        void (async () => {
          try {
            const res = await callAppTool('app_adopt_passerby', {
              thread_id: state!.thread.id,
              floor,
            });
            if (res) {
              const first = res.content?.[0];
              const msg = (first && 'text' in first && typeof first.text === 'string' ? first.text : '') || `已收录 #${floor} 楼`;
              showToast(`★ ${msg}`);
            }
          } finally {
            btn.disabled = false;
          }
        })();
      }
      return;
    }
    if (target.classList.contains('post-num')) {
      const num = target.dataset.quote;
      const input = $<HTMLTextAreaElement>('post-input');
      input.value = `${input.value ? input.value + '\n' : ''}>>${num}\n`;
      input.focus();
      showToast(`已引用 >>${num}`);
      return;
    }
    if (target.classList.contains('post-uid')) {
      const uid = target.dataset.uid || null;
      uidFilter = uidFilter === uid ? null : uid;
      if (state) render(state);
      return;
    }
    if (target.classList.contains('anchor-link')) {
      const num = parseInt(target.dataset.target || '', 10);
      if (!isNaN(num)) jumpToFloor(num);
    }
  });

  container.addEventListener('mouseover', (e) => {
    const target = e.target as HTMLElement;
    if (!target.classList.contains('anchor-link') || !state) return;
    const num = parseInt(target.dataset.target || '0', 10);
    const post = state.thread.posts.find((p) => p.num === num);
    if (!post) return;
    const hasTr = Boolean(post.translatedContent);
    const isFlipped = flippedPostNums.has(post.num);
    const displayTr = hasTr ? (showTranslated ? !isFlipped : isFlipped) : false;
    const bodyText = displayTr ? post.translatedContent! : post.content;
    popover.innerHTML = `
      <div class="post-meta">
        <span class="post-num">${post.num}</span>
        <span class="post-name">${escapeHtml(post.name)}</span>
        <span class="post-time">${escapeHtml(post.timestamp)}</span>
      </div>
      <div class="post-body" style="padding-left:0">${renderPostContentHtml(bodyText)}</div>
    `;
    const rect = target.getBoundingClientRect();
    popover.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 370))}px`;
    popover.style.top = `${Math.max(10, Math.min(rect.bottom + 6, window.innerHeight - 180))}px`;
    popover.classList.remove('hidden');
  });

  container.addEventListener('mouseout', (e) => {
    const target = e.target as HTMLElement;
    if (target.classList.contains('anchor-link')) {
      popover.classList.add('hidden');
    }
  });

  // Global Escape key and backdrop click to close open modals
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll<HTMLElement>('.modal:not(.hidden)').forEach((m) => {
      m.classList.add('hidden');
    });
  });
  document.querySelectorAll<HTMLElement>('.modal').forEach((m) => {
    m.addEventListener('click', (e) => {
      if (e.target === m) m.classList.add('hidden');
    });
  });
}

// ---------------------------------------------------------------------------
// MCP App Boot
// ---------------------------------------------------------------------------
function applyThemeFromHost(theme?: 'light' | 'dark') {
  if (!theme) return;
  applyDocumentTheme(theme);
  if (manualDark === null) {
    document.body.classList.toggle('theme-dark', theme === 'dark');
  }
}

bindEvents();

app.ontoolresult = (result) => {
  const sc = result.structuredContent as Record<string, unknown> | undefined;
  if (sc && sc.thread) {
    render(sc as unknown as UiState);
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyThemeFromHost(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function init() {
  const bridge = getWebBridge();
  if (bridge) {
    canSendMessage = true;
  } else {
    await app.connect();
    const ctx = app.getHostContext();
    if (ctx?.theme) applyThemeFromHost(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

    const caps = app.getHostCapabilities() as Record<string, unknown> | undefined;
    canSendMessage = Boolean(caps && caps.message);
  }

  if (!state) {
    await callAppTool('app_get_state', {}, true);
  }

  // Default to Board Directory when there are multiple threads, else Thread view
  if (state && state.threads.length > 1) {
    setView('board');
  } else {
    setView('thread');
  }

  // Silent auto-sync
  const silentSync = async () => {
    if (pollingInFlight || document.hidden) return;
    pollingInFlight = true;
    try {
      const res = await rawCallServerTool('app_get_state', { thread_id: state?.activeThreadId });
      const next = res.structuredContent as unknown as UiState | undefined;
      if (!next?.thread) return;
      if (next.hostProfile) applyHostProfileToSelects(next.hostProfile);
      const prevDraftSig = getDraftList(state).map((d) => `${d.id}:${d.createdAt}`).join(',');
      const nextDraftSig = getDraftList(next).map((d) => `${d.id}:${d.createdAt}`).join(',');
      const changed =
        !state ||
        next.activeThreadId !== state.activeThreadId ||
        next.thread.posts.length !== state.thread.posts.length ||
        next.thread.updatedAt !== state.thread.updatedAt ||
        next.threads.length !== state.threads.length ||
        nextDraftSig !== prevDraftSig;
      if (changed) {
        render(next, false);
      }
    } catch {
      // ignore transient poll errors
    } finally {
      pollingInFlight = false;
    }
  };

  window.setInterval(silentSync, 2000);
  window.addEventListener('focus', () => {
    silentSync();
  });
}

init();
