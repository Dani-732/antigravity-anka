import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface AaEntry {
  id: string;
  name: string;
  category: string;
  dir?: string;
  tags: string[];
  art: string;
  source: 'builtin' | 'custom' | 'mlt' | 'online';
}

export const BUILTIN_AA: AaEntry[] = [
  {
    id: 'yaruo-normal',
    name: '亚鲁欧・常规',
    category: '亚鲁欧',
    tags: ['亚鲁欧', 'yaruo', 'やる夫', '常规', '普通'],
    source: 'builtin',
    art: [
      '　 　 　 　 ＿＿＿_',
      '　 　 　 ／　　 　 　＼',
      '　　　／　 ─　 　 ─　＼',
      '　 ／ 　 （●） 　（●）　 ＼　＜ {{speech}}',
      '　 |　 　 　 （__人__）　 　 |',
      '　 ＼　 　 　｀ ⌒´ 　　／',
      '　 ／　　　 　 　 　 　 ＼',
    ].join('\n'),
  },
  {
    id: 'yaruo-smug',
    name: '亚鲁欧・得意',
    category: '亚鲁欧',
    tags: ['亚鲁欧', 'yaruo', '得意', '自信', '计划通'],
    source: 'builtin',
    art: [
      '　 　 　 　 ＿＿＿_',
      '　 　 　 ／　　 　 　＼',
      '　　　／　　─　 　 ─ ＼',
      '　 ／ 　　 （⌒） 　（⌒） ＼　＜ {{speech}}',
      '　 |　 　 　 　（__人__）　　 |',
      '　 ＼　 　 　 　｀ ⌒´　　／',
      '　 ／　　　　　　　　　　＼',
    ].join('\n'),
  },
  {
    id: 'yaruo-shock',
    name: '亚鲁欧・震惊',
    category: '亚鲁欧',
    tags: ['亚鲁欧', '震惊', '大失败', '惊讶', '惊恐'],
    source: 'builtin',
    art: [
      '　 　 　 　 ＿＿＿_',
      '　 　 　 ／　　 　 　＼',
      '　　　／　　 ＼ ,　, ／ ＼',
      '　 ／ 　　 （○）　 （○） ＼　＜ {{speech}}',
      '　 |　 　 　 　（__人__）　　 |',
      '　 ＼　 　 　 　|r┬-|　　／',
      '　 ／　　　　　 `ー\'´　　＼',
    ].join('\n'),
  },
  {
    id: 'yaruo-sweat',
    name: '亚鲁欧・流汗吐槽',
    category: '亚鲁欧',
    tags: ['亚鲁欧', '流汗', '无语', '吐槽', '汗'],
    source: 'builtin',
    art: [
      '　 　 　 　 ＿＿＿_',
      '　 　 　 ／　　 　 　＼',
      '　　　／　　─　 　 ─ ＼',
      '　 ／ 　　 （●） 　（●） ＼；　＜ {{speech}}',
      '　 |　 　 　 　（__人__）　　 |；',
      '　 ＼　 　 　 　｀ ⌒´　　／',
    ].join('\n'),
  },
  {
    id: 'yaranai-normal',
    name: '做不到夫・冷静',
    category: '做不到夫',
    tags: ['做不到夫', 'yaranai', 'やらない夫', '冷静', '吐槽', '常识人'],
    source: 'builtin',
    art: [
      '　 　 　 　 ＿＿＿_',
      '　 　 　 ／　　　　　＼',
      '　　　／　　 ＼　　／　＼',
      '　 ／　　 　（●） （●）　＼　＜ {{speech}}',
      '　 |　 　 　 　（__人__）　　 |',
      '　 ＼　 　 　 　｀ ⌒´　　／',
    ].join('\n'),
  },
  {
    id: 'yaranai-facepalm',
    name: '做不到夫・捂脸',
    category: '做不到夫',
    tags: ['做不到夫', '捂脸', '无语', '放弃思考', '大失败'],
    source: 'builtin',
    art: [
      '　　　　＿＿＿_',
      '　　 ／　　 　 　＼',
      '　／　　　　　　　　＼',
      '／　　 　 ─　 　 ─　＼　＜ {{speech}}',
      '|　　　　　　（__人__）　|',
      '＼　 　 　 　 ｀ ⌒´　／',
      '　/⌒ヽ　　　　　　 /⌒ヽ',
    ].join('\n'),
  },
  {
    id: 'mona-announce',
    name: '莫纳・举牌播报',
    category: '2ch经典',
    tags: ['莫纳', 'mona', '举牌', '通知', '导游', '安价'],
    source: 'builtin',
    art: [
      '　　　 ∧＿∧　　　／￣￣￣￣￣￣￣￣',
      '　　　（　´∀｀） ＜　{{speech}}',
      '　　　（　　　　）　 ＼＿＿＿＿＿＿＿＿',
      '　　　｜ ｜　|',
      '　　　（_＿）＿）',
    ].join('\n'),
  },
  {
    id: 'giko-tsukkomi',
    name: 'Giko猫・犀利吐槽',
    category: '2ch经典',
    tags: ['giko', '猫', '吐槽', '认真', '2ch'],
    source: 'builtin',
    art: [
      '　　　 ∧,,∧',
      '　　　(,,ﾟДﾟ) ＜ {{speech}}',
      '　　　(|　　|)',
      '　　　 |　　|～',
      '　　　 Ｕ""Ｕ',
    ].join('\n'),
  },
  {
    id: 'shobon-sad',
    name: '沮丧猫・(´・ω・`)',
    category: '2ch经典',
    tags: ['沮丧', 'shobon', '大失败', '委屈', '难过'],
    source: 'builtin',
    art: [
      '　　　 ∧＿∧',
      '　　　(´・ω・`) ＜ {{speech}}',
      '　　　(　　　　)',
      '　　　 `u---u\'',
    ].join('\n'),
  },
  {
    id: 'table-flip',
    name: '掀桌・(╯°□°)╯︵ ┻━┻',
    category: '动作特效',
    tags: ['掀桌', '愤怒', '大失败', '崩溃'],
    source: 'builtin',
    art: [
      '　　　　　　　　　　　　　 彡⌒ミ',
      '　　　 (╯°□°)╯︵ ┻━┻　＜ {{speech}}',
    ].join('\n'),
  },
  {
    id: 'crit-success-banner',
    name: '大成功特效横幅',
    category: '动作特效',
    tags: ['大成功', '骰子', '横幅', '特效'],
    source: 'builtin',
    art: [
      '┏━━━━━━━━━━━━━━━━━━┓',
      '┃  ★☆  CRITICAL SUCCESS !!  ☆★  ┃',
      '┃      {{speech}}      ┃',
      '┗━━━━━━━━━━━━━━━━━━┛',
    ].join('\n'),
  },
  {
    id: 'crit-fail-banner',
    name: '大失败特效横幅',
    category: '动作特效',
    tags: ['大失败', '骰子', '横幅', '特效'],
    source: 'builtin',
    art: [
      '▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓',
      '▓  💀💀  CRITICAL FAILURE !!  💀💀  ▓',
      '▓      {{speech}}      ▓',
      '▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓',
    ].join('\n'),
  },
  {
    id: 'status-panel',
    name: '角色状态面板框',
    category: '跑团UI',
    tags: ['状态', '面板', '属性', '框线', '跑团'],
    source: 'builtin',
    art: [
      '┌──────────【角色状态】──────────┐',
      '│ 姓名：{{speech}}',
      '│ HP ：100 / 100   SAN：60 / 60',
      '│ 状态：正常',
      '└───────────────────────────┘',
    ].join('\n'),
  },
  {
    id: 'scene-divider',
    name: '场景切换分割框',
    category: '跑团UI',
    tags: ['场景', '分割', '转场', '章节'],
    source: 'builtin',
    art: [
      '═══════════════════════════════',
      '   ◆ {{speech}} ◆',
      '═══════════════════════════════',
    ].join('\n'),
  },
];

// ---------------------------------------------------------------------------
// Local AA Library Storage + AAMZ (aa.yaruyomi.com) Online Search
// ---------------------------------------------------------------------------
const YARUYOMI_BASE = 'https://aa.yaruyomi.com/matome-zip';
const YARUYOMI_INDEX_TTL_MS = 24 * 60 * 60 * 1000;

interface YaruyomiTreeNode {
  dir?: string;
  filename?: string;
  hash?: string;
  filesize?: number;
  isF?: boolean;
  child?: YaruyomiTreeNode[];
}

interface YaruyomiFlatFile {
  hash: string;
  dir: string;
  filename: string;
}

interface YaruyomiHeadingHit {
  hash: string;
  dir: string;
  filename: string;
  headings?: Array<{ heading: string; idx: number }>;
}

const ZH_TO_JA_HINTS: Array<[string, string[]]> = [
  ['亚鲁欧', ['やる夫']],
  ['做不到夫', ['やらない夫']],
  ['圣女', ['聖女', 'ジャンヌ']],
  ['魔女', ['魔女']],
  ['骑士', ['騎士', 'ナイト']],
  ['死灵', ['死霊', 'ネクロマンサー', 'アンデッド']],
  ['亡灵', ['アンデッド', '死霊', '幽霊']],
  ['骷髅', ['骸骨', 'スケルトン']],
  ['史莱姆', ['スライム']],
  ['精灵', ['エルフ']],
  ['恶魔', ['悪魔', 'デーモン']],
  ['吸血鬼', ['吸血鬼', 'ヴァンパイア']],
  ['勇者', ['勇者']],
  ['魔王', ['魔王']],
  ['法师', ['魔法使い', '魔導']],
  ['魔法师', ['魔法使い', '魔導']],
  ['女仆', ['メイド']],
  ['修女', ['シスター']],
  ['神父', ['神父']],
  ['龙', ['ドラゴン', '竜']],
  ['哥布林', ['ゴブリン']],
  ['灵体', ['幽霊', '霊']],
  ['幽灵', ['幽霊', 'ゴースト']],
  ['剑士', ['剣士', 'セイバー']],
  ['弓兵', ['アーチャー']],
  ['刺客', ['アサシン']],
  ['忍者', ['忍者']],
  ['武士', ['侍']],
  ['国王', ['王']],
  ['公主', ['姫']],
  ['猫', ['猫', 'ネコ']],
  ['狗', ['犬']],
  ['狼', ['狼']],
  ['天使', ['天使']],
  ['僵尸', ['ゾンビ']],
  ['墓地', ['墓']],
  ['乱葬岗', ['墓']],
  ['森林', ['森']],
  ['城堡', ['城']],
  ['教堂', ['教会']],
  ['酒馆', ['酒場']],
  ['背景', ['背景']],
  ['魔法阵', ['魔法陣']],
  ['法阵', ['魔法陣']],
  ['圣剑', ['エクスカリバー', '聖剣']],
  ['莫纳', ['モナー']],
];

function expandSearchTerms(query: string): string[] {
  const raw = query.trim();
  if (!raw) return [];
  const terms = new Set<string>([raw]);
  for (const [zh, jas] of ZH_TO_JA_HINTS) {
    if (raw.includes(zh)) {
      for (const j of jas) terms.add(j);
    }
  }
  return Array.from(terms).slice(0, 4);
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d{1,6});/g, (_, num) => {
      const code = parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#x([0-9a-fA-F]{1,6});/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function isLikelyAaBlock(raw: string): boolean {
  const text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trimEnd();
  if (text.length < 25 || text.length > 12000) return false;
  const lines = text.split('\n');
  if (lines.length < 3) return false;
  const firstLine = lines[0].trim();
  if (firstLine.startsWith('最終更新日') || firstLine.startsWith('http://') || firstLine.startsWith('https://')) {
    return false;
  }
  return true;
}

export class AaLibrary {
  private libPath: string;
  private yaruyomiIndexPath: string;
  private yaruyomiIndexMem: { fetchedAt: number; files: YaruyomiFlatFile[] } | null = null;

  constructor(dataDir: string) {
    const dir = path.join(dataDir, 'aa_library');
    fs.mkdirSync(dir, { recursive: true });
    this.libPath = path.join(dir, 'custom_aa.json');
    this.yaruyomiIndexPath = path.join(dir, 'yaruyomi_index.json');
  }

  private loadCustom(): AaEntry[] {
    if (!fs.existsSync(this.libPath)) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(this.libPath, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private saveCustom(entries: AaEntry[]): void {
    const tmp = `${this.libPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(entries, null, 2), 'utf8');
    fs.renameSync(tmp, this.libPath);
  }

  private yaruyomiDirLookup: Map<string, string> | null = null;

  private getYaruyomiDirLookup(): Map<string, string> {
    if (this.yaruyomiDirLookup) return this.yaruyomiDirLookup;
    const map = new Map<string, string>();
    try {
      let files: YaruyomiFlatFile[] | undefined = this.yaruyomiIndexMem?.files;
      if (!files && fs.existsSync(this.yaruyomiIndexPath)) {
        const cached = JSON.parse(fs.readFileSync(this.yaruyomiIndexPath, 'utf8')) as {
          files?: YaruyomiFlatFile[];
        };
        if (Array.isArray(cached?.files)) files = cached.files;
      }
      if (files) {
        for (const f of files) {
          const base = f.filename.replace(/\.mlt$/i, '');
          if (base && f.dir && !map.has(base)) {
            map.set(base, f.dir);
          }
        }
      }
    } catch {
      // ignore
    }
    this.yaruyomiDirLookup = map;
    return map;
  }

  private normalizeEntryDir(entry: AaEntry, dirLookup?: Map<string, string>): AaEntry {
    if (entry.dir && entry.dir.trim()) return entry;
    if (entry.source === 'builtin') {
      return { ...entry, dir: `/内置经典/${entry.category || '未分类'}` };
    }
    if (entry.source === 'mlt') {
      return { ...entry, dir: `/本地导入/${entry.category || '未分类'}` };
    }
    if (entry.source === 'online') {
      const lookup = dirLookup || this.getYaruyomiDirLookup();
      const matched = lookup.get(entry.category);
      if (matched) {
        return { ...entry, dir: `${matched}/${entry.category}` };
      }
      return { ...entry, dir: `/AAMZ在线/${entry.category || '未分类'}` };
    }
    return { ...entry, dir: `/自定义/${entry.category || '未分类'}` };
  }

  listAll(): AaEntry[] {
    const custom = this.loadCustom();
    const lookup = this.getYaruyomiDirLookup();
    let dirty = false;
    const enrichedCustom = custom.map((e) => {
      if (!e.dir && e.source === 'online') {
        const matched = lookup.get(e.category);
        if (matched) {
          dirty = true;
          return { ...e, dir: `${matched}/${e.category}` };
        }
      }
      return this.normalizeEntryDir(e, lookup);
    });
    if (dirty) {
      this.saveCustom(
        custom.map((e) => {
          if (!e.dir && e.source === 'online') {
            const matched = lookup.get(e.category);
            if (matched) return { ...e, dir: `${matched}/${e.category}` };
          }
          return e;
        }),
      );
    }
    return [
      ...BUILTIN_AA.map((e) => this.normalizeEntryDir(e, lookup)),
      ...enrichedCustom,
    ];
  }

  searchLocal(query?: string, category?: string, limit = 20): AaEntry[] {
    const all = this.listAll();
    const q = (query || '').trim().toLowerCase();
    const cat = (category || '').trim().toLowerCase();

    const filtered = all.filter((item) => {
      if (cat && item.category.toLowerCase() !== cat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.dir || '').toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
    return filtered.slice(0, limit);
  }

  getById(id: string): AaEntry | undefined {
    return this.listAll().find((e) => e.id === id);
  }

  renderWithSpeech(entry: AaEntry, speech?: string): string {
    const text = (speech || '').trim() || '……';
    return entry.art.includes('{{speech}}')
      ? entry.art.replace(/\{\{speech\}\}/g, text)
      : speech?.trim()
        ? `${entry.art}\n「${text}」`
        : entry.art;
  }

  saveEntry(entry: Omit<AaEntry, 'id'> & { id?: string }): AaEntry {
    const custom = this.loadCustom();
    const id = entry.id || `aa_${crypto.randomBytes(4).toString('hex')}`;
    const full: AaEntry = { ...entry, id };
    const idx = custom.findIndex((x) => x.id === id);
    if (idx >= 0) custom[idx] = full;
    else custom.push(full);
    this.saveCustom(custom);
    return full;
  }

  /**
   * Parse standard 2ch .mlt or .ast AA pack text.
   * .mlt uses [SPLIT] between arts; .ast uses [AA][Name] headers.
   */
  importMltText(content: string, packName: string): AaEntry[] {
    const custom = this.loadCustom();
    const created: AaEntry[] = [];
    const normalized = content.replace(/\r\n/g, '\n');

    if (normalized.includes('[AA][')) {
      // AST format
      const blocks = normalized.split(/^\[AA\]\[([^\]]*)\]\s*$/m);
      for (let i = 1; i < blocks.length; i += 2) {
        const title = (blocks[i] || `${packName}#${Math.ceil(i / 2)}`).trim();
        const art = (blocks[i + 1] || '').trimEnd();
        if (!art.trim()) continue;
        const entry: AaEntry = {
          id: `mlt_${crypto.randomBytes(4).toString('hex')}`,
          name: `${packName}・${title}`,
          category: packName,
          tags: [packName, title, 'mlt', 'ast'],
          art,
          source: 'mlt',
        };
        custom.push(entry);
        created.push(entry);
      }
    } else {
      // MLT format ([SPLIT] separator)
      const blocks = normalized.split(/^\[SPLIT\]\s*$/m);
      blocks.forEach((raw, idx) => {
        const art = raw.replace(/^\n+/, '').replace(/\n+$/, '');
        if (!art.trim()) return;
        const entry: AaEntry = {
          id: `mlt_${crypto.randomBytes(4).toString('hex')}`,
          name: `${packName} #${idx + 1}`,
          category: packName,
          tags: [packName, 'mlt'],
          art,
          source: 'mlt',
        };
        custom.push(entry);
        created.push(entry);
      });
    }

    if (created.length > 0) {
      this.saveCustom(custom);
    }
    return created;
  }

  private async fetchJson<T>(url: string, timeoutMs = 8000): Promise<T | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'anka-2ch-plugin/0.3 (+https://aa.yaruyomi.com)',
          Accept: 'application/json',
        },
      });
      if (!resp.ok) return null;
      return (await resp.json()) as T;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async getYaruyomiFileIndex(): Promise<YaruyomiFlatFile[]> {
    const now = Date.now();
    if (this.yaruyomiIndexMem && now - this.yaruyomiIndexMem.fetchedAt < YARUYOMI_INDEX_TTL_MS) {
      return this.yaruyomiIndexMem.files;
    }
    if (fs.existsSync(this.yaruyomiIndexPath)) {
      try {
        const cached = JSON.parse(fs.readFileSync(this.yaruyomiIndexPath, 'utf8')) as {
          fetchedAt?: number;
          files?: YaruyomiFlatFile[];
        };
        if (cached.fetchedAt && Array.isArray(cached.files) && now - cached.fetchedAt < YARUYOMI_INDEX_TTL_MS) {
          this.yaruyomiIndexMem = { fetchedAt: cached.fetchedAt, files: cached.files };
          return cached.files;
        }
      } catch {
        // ignore broken cache
      }
    }

    const tree = await this.fetchJson<YaruyomiTreeNode[]>(`${YARUYOMI_BASE}/file/list`, 10000);
    if (!Array.isArray(tree)) return this.yaruyomiIndexMem?.files || [];

    const files: YaruyomiFlatFile[] = [];
    const walk = (nodes: YaruyomiTreeNode[]) => {
      for (const n of nodes) {
        if (n.isF && n.hash && n.filename) {
          files.push({
            hash: n.hash,
            dir: n.dir || '',
            filename: n.filename,
          });
        }
        if (Array.isArray(n.child)) walk(n.child);
      }
    };
    walk(tree);

    this.yaruyomiIndexMem = { fetchedAt: now, files };
    try {
      const tmp = `${this.yaruyomiIndexPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.yaruyomiIndexMem), 'utf8');
      fs.renameSync(tmp, this.yaruyomiIndexPath);
    } catch {
      // non-fatal
    }
    return files;
  }

  /**
   * Online AA search backed by AAMZ Viewer (https://aa.yaruyomi.com/).
   * Combines heading search + cached file tree search, fetches top matching MLTs,
   * extracts clean AA entries, and caches them locally for instant reuse.
   */
  async searchOnlineAndCache(query: string, limit = 8): Promise<{ hits: AaEntry[]; note?: string }> {
    const q = query.trim();
    if (!q) return { hits: [], note: '请输入搜索关键词' };

    const terms = expandSearchTerms(q);
    const lowerTerms = terms.map((t) => t.toLowerCase());

    try {
      const [fileIndex, headingResultsArr] = await Promise.all([
        this.getYaruyomiFileIndex(),
        Promise.all(
          terms.slice(0, 2).map((t) =>
            this.fetchJson<YaruyomiHeadingHit[]>(
              `${YARUYOMI_BASE}/search/heading?search=${encodeURIComponent(t)}`,
              8000,
            ),
          ),
        ),
      ]);

      interface Candidate {
        hash: string;
        dir: string;
        filename: string;
        score: number;
        headingIdxs: Array<{ heading: string; idx: number }>;
      }
      const candidates = new Map<string, Candidate>();

      for (const list of headingResultsArr) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          if (!item?.hash || !item?.filename) continue;
          const existing = candidates.get(item.hash);
          const hs = Array.isArray(item.headings) ? item.headings : [];
          if (existing) {
            existing.score += 30;
            existing.headingIdxs.push(...hs);
          } else {
            const fnameLower = item.filename.toLowerCase();
            const nameBoost = lowerTerms.some((t) => fnameLower.includes(t)) ? 40 : 0;
            candidates.set(item.hash, {
              hash: item.hash,
              dir: item.dir || '',
              filename: item.filename,
              score: 50 + nameBoost + Math.min(20, hs.length * 4),
              headingIdxs: [...hs],
            });
          }
        }
      }

      for (const f of fileIndex) {
        const fname = f.filename.replace(/\.mlt$/i, '').toLowerCase();
        const fdir = f.dir.toLowerCase();
        let score = 0;
        for (const t of lowerTerms) {
          if (fname === t) score += 120;
          else if (fname.startsWith(t)) score += 90;
          else if (fname.includes(t)) score += 70;
          else if (fdir.includes(t)) score += 35;
        }
        if (score > 0) {
          const existing = candidates.get(f.hash);
          if (existing) existing.score += score;
          else {
            candidates.set(f.hash, {
              hash: f.hash,
              dir: f.dir,
              filename: f.filename,
              score,
              headingIdxs: [],
            });
          }
        }
      }

      const ranked = Array.from(candidates.values())
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);

      if (ranked.length === 0) {
        return {
          hits: [],
          note: `AAMZ (aa.yaruyomi.com) 未找到「${q}」${terms.length > 1 ? `（含日文映射：${terms.slice(1).join('/')}）` : ''}，可尝试日文关键词（如 魔女/聖女/やる夫/スライム/背景）。`,
        };
      }

      const contentResults = await Promise.all(
        ranked.map(async (c) => {
          const data = await this.fetchJson<{ contents?: string[]; filename?: string }>(
            `${YARUYOMI_BASE}/file/contents?hash=${encodeURIComponent(c.hash)}`,
            9000,
          );
          return { candidate: c, contents: Array.isArray(data?.contents) ? data!.contents : [] };
        }),
      );

      const existingCustom = this.loadCustom();
      const existingArtHashes = new Set(
        existingCustom.map((e) => crypto.createHash('sha1').update(e.art).digest('hex')),
      );

      const saved: AaEntry[] = [];
      const matchedFiles: string[] = [];

      for (const { candidate, contents } of contentResults) {
        if (contents.length === 0 || saved.length >= limit) continue;
        const cleanFile = candidate.filename.replace(/\.mlt$/i, '');
        matchedFiles.push(cleanFile);

        const pickedIndices: Array<{ idx: number; label: string }> = [];
        const usedIdx = new Set<number>();

        for (const h of candidate.headingIdxs.slice(0, 4)) {
          for (let offset = 1; offset <= 4; offset++) {
            const idx = h.idx + offset;
            if (idx >= contents.length || usedIdx.has(idx)) continue;
            const decoded = decodeHtmlEntities(contents[idx]).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trimEnd();
            if (isLikelyAaBlock(decoded)) {
              pickedIndices.push({ idx, label: h.heading.trim() });
              usedIdx.add(idx);
              break;
            }
          }
        }

        let currentHeading = '';
        const perFileCap = Math.min(limit - saved.length, Math.max(3, Math.ceil(limit / ranked.length)));
        for (let i = 0; i < contents.length && pickedIndices.length < perFileCap; i++) {
          const raw = decodeHtmlEntities(contents[i]).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trimEnd();
          const lines = raw.split('\n');
          if (lines.length === 1 && raw.trim().length > 0 && raw.trim().length <= 40 && !raw.includes('最終更新日')) {
            currentHeading = raw.trim();
            continue;
          }
          if (usedIdx.has(i)) continue;
          if (isLikelyAaBlock(raw)) {
            pickedIndices.push({ idx: i, label: currentHeading });
            usedIdx.add(i);
          }
        }

        for (const item of pickedIndices) {
          if (saved.length >= limit) break;
          const art = decodeHtmlEntities(contents[item.idx]).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trimEnd();
          const artHash = crypto.createHash('sha1').update(art).digest('hex');
          const id = `yy_${artHash.slice(0, 10)}`;
          const entryName = item.label ? `${cleanFile}・${item.label}` : `${cleanFile} #${item.idx + 1}`;

          if (existingArtHashes.has(artHash)) {
            const found = existingCustom.find((e) => e.id === id);
            if (found) saved.push(found);
            continue;
          }

          const remoteDir = candidate.dir ? `${candidate.dir}/${cleanFile}` : `/AAMZ在线/${cleanFile}`;
          const entry = this.saveEntry({
            id,
            name: entryName,
            category: cleanFile,
            dir: remoteDir,
            tags: Array.from(new Set([q, ...terms, cleanFile, item.label, 'online', 'yaruyomi'].filter(Boolean))),
            art,
            source: 'online',
          });
          existingArtHashes.add(artHash);
          saved.push(entry);
        }
      }

      if (saved.length === 0) {
        return {
          hits: [],
          note: `AAMZ 命中了文件（${matchedFiles.join('、')}），但未能提取出有效多行 AA。`,
        };
      }

      return {
        hits: saved,
        note: `已从 AAMZ (aa.yaruyomi.com) 获取并缓存 ${saved.length} 条 AA（来源：${matchedFiles.join('、')}）`,
      };
    } catch (err) {
      return {
        hits: [],
        note: `访问 AAMZ (aa.yaruyomi.com) 失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
}
