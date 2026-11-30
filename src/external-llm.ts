import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type ExternalProviderType = 'gemini' | 'vertex' | 'openai' | 'anthropic';
export type NativeModelName = 'flash_lite' | 'flash' | 'pro' | 'inherit';
export type BoardLanguageMode = 'zh_board' | 'ja_2ch';

export interface VertexServiceAccount {
  type?: string;
  project_id?: string;
  private_key_id?: string;
  private_key: string;
  client_email: string;
  token_uri?: string;
}

export interface LlmEndpointConfig {
  provider: ExternalProviderType;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  serviceAccountJson?: string;
  vertexProject?: string;
  vertexLocation?: string;
}

export interface ProviderEntry {
  id: string;
  name: string;
  provider: ExternalProviderType;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  temperature: number;
  cachedModels: string[];
  serviceAccountJson?: string;
  vertexProject?: string;
  vertexLocation?: string;
}

export interface RouteTarget {
  kind: 'native' | 'external';
  nativeModel?: NativeModelName;
  providerId?: string;
  model?: string;
}

export interface LlmRegistryConfig {
  providers: ProviderEntry[];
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
  boardLanguageMode: BoardLanguageMode;
  maxNativeAgents: number;
  maxRegularsPerRound: number;
  maxRegularPoolSize: number;
  enableCrowdBatch: boolean;
}

export interface SafeProviderView {
  id: string;
  name: string;
  provider: ExternalProviderType;
  baseUrl: string;
  defaultModel: string;
  temperature: number;
  apiKeyMasked: string;
  hasApiKey: boolean;
  hasServiceAccount: boolean;
  serviceAccountEmail?: string;
  vertexProject?: string;
  vertexLocation?: string;
  cachedModels: string[];
}

export interface SafeLlmConfigView {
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
  boardLanguageMode: BoardLanguageMode;
  maxNativeAgents: number;
  maxRegularsPerRound: number;
  maxRegularPoolSize: number;
  enableCrowdBatch: boolean;
}

export const DEFAULT_LLM_CONFIG: LlmRegistryConfig = {
  providers: [],
  routing: {
    defaultRegular: { kind: 'native', nativeModel: 'flash_lite' },
    defaultCrowd: { kind: 'native', nativeModel: 'flash_lite' },
  },
  boardLanguageMode: 'zh_board',
  maxNativeAgents: 3,
  maxRegularsPerRound: 4,
  maxRegularPoolSize: 12,
  enableCrowdBatch: true,
};

export function maskApiKey(key: string): string {
  const k = (key || '').trim();
  if (!k) return '';
  if (k.length <= 8) return '****';
  return `${k.slice(0, 4)}...${k.slice(-4)}`;
}

export function normalizeRouteTarget(
  raw: Partial<RouteTarget> | undefined,
  fallback: RouteTarget,
): RouteTarget {
  if (!raw || (raw.kind !== 'native' && raw.kind !== 'external')) {
    return { ...fallback };
  }
  if (raw.kind === 'native') {
    const nm = raw.nativeModel;
    const validNative: NativeModelName =
      nm === 'flash_lite' || nm === 'flash' || nm === 'pro' || nm === 'inherit'
        ? nm
        : 'flash_lite';
    return { kind: 'native', nativeModel: validNative };
  }
  return {
    kind: 'external',
    providerId: (raw.providerId || '').trim() || undefined,
    model: (raw.model || '').trim() || undefined,
  };
}

export function parseServiceAccountJson(raw: string | undefined): VertexServiceAccount | null {
  const txt = (raw || '').trim();
  if (!txt) return null;
  try {
    const obj = JSON.parse(txt) as Partial<VertexServiceAccount>;
    if (
      typeof obj.client_email === 'string' &&
      obj.client_email.trim() &&
      typeof obj.private_key === 'string' &&
      obj.private_key.includes('PRIVATE KEY')
    ) {
      return {
        type: obj.type,
        project_id: typeof obj.project_id === 'string' ? obj.project_id.trim() : undefined,
        private_key_id: typeof obj.private_key_id === 'string' ? obj.private_key_id.trim() : undefined,
        private_key: obj.private_key.replace(/\\n/g, '\n'),
        client_email: obj.client_email.trim(),
        token_uri:
          typeof obj.token_uri === 'string' && obj.token_uri.trim()
            ? obj.token_uri.trim()
            : 'https://oauth2.googleapis.com/token',
      };
    }
  } catch {
    // invalid json
  }
  return null;
}

export function resolveVertexBaseUrl(location?: string, customBaseUrl?: string): string {
  const custom = (customBaseUrl || '').trim().replace(/\/+$/, '');
  if (custom) return custom;
  const loc = (location || 'global').trim() || 'global';
  return loc === 'global'
    ? 'https://aiplatform.googleapis.com/v1'
    : `https://${loc}-aiplatform.googleapis.com/v1`;
}

export function resolveVertexProject(entry: {
  vertexProject?: string;
  serviceAccountJson?: string;
}): string {
  const explicit = (entry.vertexProject || '').trim();
  if (explicit) return explicit;
  const sa = parseServiceAccountJson(entry.serviceAccountJson);
  return sa?.project_id || '';
}

const vertexTokenCache = new Map<string, { token: string; expiresAt: number }>();

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export async function getVertexAccessToken(
  serviceAccountJson: string,
  signal?: AbortSignal,
): Promise<string> {
  const sa = parseServiceAccountJson(serviceAccountJson);
  if (!sa) {
    throw new Error('Vertex Service Account JSON 无效（需包含 client_email 和 private_key）');
  }
  const cacheKey = `${sa.client_email}|${sa.private_key_id || sa.private_key.slice(-24)}`;
  const cached = vertexTokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 120_000) {
    return cached.token;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const assertion = `${unsigned}.${signature}`;

  const resp = await fetch(tokenUri, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Vertex OAuth2 鉴权失败 (${resp.status}): ${errText.slice(0, 180)}`);
  }
  const data = (await resp.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Vertex OAuth2 未返回 access_token');
  }
  const expiresInMs = Math.max(300, Number(data.expires_in) || 3600) * 1000;
  vertexTokenCache.set(cacheKey, {
    token: data.access_token,
    expiresAt: Date.now() + expiresInMs,
  });
  return data.access_token;
}

export function isProviderConfigured(
  prov: Pick<ProviderEntry, 'provider' | 'baseUrl' | 'apiKey' | 'serviceAccountJson'>,
): boolean {
  if (prov.provider === 'vertex') {
    return Boolean(prov.serviceAccountJson?.trim() || prov.apiKey?.trim());
  }
  return Boolean(prov.baseUrl?.trim());
}

export function resolveProviderModel(
  prov: Pick<ProviderEntry, 'defaultModel' | 'cachedModels'>,
  explicitModel?: string,
): string {
  return (explicitModel || prov.defaultModel || prov.cachedModels[0] || '').trim();
}

export function resolveExternalEndpoint(
  cfg: LlmRegistryConfig,
  target: RouteTarget | undefined,
): LlmEndpointConfig | null {
  if (!target || target.kind !== 'external' || !target.providerId) return null;
  const prov = cfg.providers.find((p) => p.id === target.providerId);
  if (!prov || !isProviderConfigured(prov)) return null;
  const model = resolveProviderModel(prov, target.model);
  if (!model) return null;
  return {
    provider: prov.provider,
    baseUrl:
      prov.provider === 'vertex'
        ? resolveVertexBaseUrl(prov.vertexLocation, prov.baseUrl)
        : prov.baseUrl,
    apiKey: prov.apiKey,
    model,
    temperature: prov.temperature,
    serviceAccountJson: prov.serviceAccountJson,
    vertexProject: resolveVertexProject(prov),
    vertexLocation: prov.vertexLocation || 'global',
  };
}

export function resolveFallbackEndpoint(
  cfg: LlmRegistryConfig,
  excludeProviderId?: string,
): LlmEndpointConfig | null {
  const fbId = cfg.routing.fallbackProviderId;
  if (!fbId || fbId === excludeProviderId) return null;
  const prov = cfg.providers.find((p) => p.id === fbId);
  if (!prov || !isProviderConfigured(prov)) return null;
  const model = resolveProviderModel(prov, cfg.routing.fallbackModel);
  if (!model) return null;
  return {
    provider: prov.provider,
    baseUrl:
      prov.provider === 'vertex'
        ? resolveVertexBaseUrl(prov.vertexLocation, prov.baseUrl)
        : prov.baseUrl,
    apiKey: prov.apiKey,
    model,
    temperature: prov.temperature,
    serviceAccountJson: prov.serviceAccountJson,
    vertexProject: resolveVertexProject(prov),
    vertexLocation: prov.vertexLocation || 'global',
  };
}

export function formatRouteLabel(cfg: LlmRegistryConfig, target: RouteTarget): string {
  if (target.kind === 'native') {
    return `原生(${target.nativeModel || 'flash_lite'})`;
  }
  const prov = cfg.providers.find((p) => p.id === target.providerId);
  if (!prov) return '未指定外部API';
  const model = resolveProviderModel(prov, target.model) || '未选模型';
  return `${prov.name}/${model}`;
}

export class ExternalLlmStore {
  private filePath: string;

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'llm_config.json');
  }

  private normalizeProvider(raw: Partial<ProviderEntry>, idx: number): ProviderEntry {
    const prov: ExternalProviderType =
      raw.provider === 'gemini' ||
      raw.provider === 'vertex' ||
      raw.provider === 'anthropic' ||
      raw.provider === 'openai'
        ? raw.provider
        : 'openai';
    const id = (raw.id || `prov_${idx + 1}`).trim();
    const defaultModel = (raw.defaultModel || '').trim();
    const cached = Array.isArray(raw.cachedModels)
      ? [...new Set(raw.cachedModels.map((m) => String(m).trim()).filter(Boolean))]
      : [];
    if (defaultModel && !cached.includes(defaultModel)) cached.unshift(defaultModel);
    const serviceAccountJson =
      typeof raw.serviceAccountJson === 'string' && raw.serviceAccountJson.trim()
        ? raw.serviceAccountJson.trim()
        : undefined;
    const sa = parseServiceAccountJson(serviceAccountJson);
    const vertexProject =
      (typeof raw.vertexProject === 'string' ? raw.vertexProject.trim() : '') ||
      sa?.project_id ||
      undefined;
    const vertexLocation =
      prov === 'vertex'
        ? (typeof raw.vertexLocation === 'string' ? raw.vertexLocation.trim() : '') || 'global'
        : undefined;
    return {
      id,
      name: (raw.name || id).trim(),
      provider: prov,
      baseUrl: (raw.baseUrl || '').trim(),
      apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : '',
      defaultModel,
      temperature:
        typeof raw.temperature === 'number'
          ? Math.max(0.1, Math.min(1.5, raw.temperature))
          : 0.9,
      cachedModels: cached,
      serviceAccountJson,
      vertexProject,
      vertexLocation,
    };
  }

  private writeFile(cfg: LlmRegistryConfig): void {
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  load(): LlmRegistryConfig {
    if (!fs.existsSync(this.filePath)) {
      return structuredClone(DEFAULT_LLM_CONFIG);
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Record<string, unknown>;

      // Already new registry format
      if (Array.isArray(parsed.providers)) {
        const providers = (parsed.providers as Partial<ProviderEntry>[]).map((p, i) =>
          this.normalizeProvider(p, i),
        );
        const routingRaw = (parsed.routing as Partial<LlmRegistryConfig['routing']>) || {};
        return {
          providers,
          routing: {
            defaultRegular: normalizeRouteTarget(
              routingRaw.defaultRegular,
              DEFAULT_LLM_CONFIG.routing.defaultRegular,
            ),
            defaultCrowd: normalizeRouteTarget(
              routingRaw.defaultCrowd,
              DEFAULT_LLM_CONFIG.routing.defaultCrowd,
            ),
            fallbackProviderId: routingRaw.fallbackProviderId
              ? String(routingRaw.fallbackProviderId).trim()
              : undefined,
            fallbackModel: routingRaw.fallbackModel
              ? String(routingRaw.fallbackModel).trim()
              : undefined,
            quickExternal: routingRaw.quickExternal?.providerId
              ? {
                  providerId: String(routingRaw.quickExternal.providerId).trim(),
                  model: routingRaw.quickExternal.model
                    ? String(routingRaw.quickExternal.model).trim()
                    : undefined,
                }
              : undefined,
            translator: routingRaw.translator?.providerId
              ? {
                  providerId: String(routingRaw.translator.providerId).trim(),
                  model: routingRaw.translator.model
                    ? String(routingRaw.translator.model).trim()
                    : undefined,
                }
              : undefined,
          },
          boardLanguageMode: parsed.boardLanguageMode === 'ja_2ch' ? 'ja_2ch' : 'zh_board',
          maxNativeAgents: Math.max(1, Math.min(3, Number(parsed.maxNativeAgents) || 3)),
          maxRegularsPerRound: Math.max(1, Math.min(6, Number(parsed.maxRegularsPerRound) || 4)),
          maxRegularPoolSize: Math.max(4, Math.min(30, Number(parsed.maxRegularPoolSize) || 12)),
          enableCrowdBatch: parsed.enableCrowdBatch !== false,
        };
      }

      // Migrate legacy dual-tier (regular + crowd) config seamlessly without losing keys
      const providers: ProviderEntry[] = [];
      const regRaw = parsed.regular as Partial<LlmEndpointConfig> | undefined;
      if (regRaw?.baseUrl) {
        const provType =
          regRaw.provider === 'gemini' || regRaw.provider === 'anthropic' || regRaw.provider === 'openai'
            ? regRaw.provider
            : 'gemini';
        providers.push(
          this.normalizeProvider(
            {
              id: 'prov_1',
              name: provType === 'gemini' ? 'Google AI Studio' : 'API 提供商 1',
              provider: provType,
              baseUrl: regRaw.baseUrl,
              apiKey: regRaw.apiKey || '',
              defaultModel: regRaw.model || 'gemini-2.5-flash',
              temperature: regRaw.temperature ?? 0.9,
            },
            0,
          ),
        );
      }

      const crowdRaw = parsed.crowd as Partial<LlmEndpointConfig> | undefined;
      if (crowdRaw?.baseUrl && (parsed.crowdEnabled || crowdRaw.apiKey)) {
        const provType =
          crowdRaw.provider === 'gemini' ||
          crowdRaw.provider === 'anthropic' ||
          crowdRaw.provider === 'openai'
            ? crowdRaw.provider
            : 'openai';
        const isDs = crowdRaw.baseUrl.includes('deepseek');
        providers.push(
          this.normalizeProvider(
            {
              id: 'prov_2',
              name: isDs ? 'DeepSeek' : 'API 提供商 2',
              provider: provType,
              baseUrl: crowdRaw.baseUrl,
              apiKey: crowdRaw.apiKey || '',
              defaultModel: crowdRaw.model || 'deepseek-chat',
              temperature: crowdRaw.temperature ?? 0.95,
            },
            1,
          ),
        );
      }

      const legacyMode = String(parsed.mode || 'native_only');
      const hasP1 = providers.some((p) => p.id === 'prov_1');
      const hasP2 = providers.some((p) => p.id === 'prov_2');

      const migrated: LlmRegistryConfig = {
        providers,
        routing: {
          defaultRegular:
            legacyMode === 'external_only' && hasP1
              ? { kind: 'external', providerId: 'prov_1' }
              : { kind: 'native', nativeModel: 'flash_lite' },
          defaultCrowd:
            legacyMode !== 'native_only' && hasP2
              ? { kind: 'external', providerId: 'prov_2' }
              : legacyMode === 'external_only' && hasP1
                ? { kind: 'external', providerId: 'prov_1' }
                : { kind: 'native', nativeModel: 'flash_lite' },
          fallbackProviderId: hasP2 ? 'prov_2' : undefined,
        },
        boardLanguageMode: 'zh_board',
        maxNativeAgents: Math.max(1, Math.min(3, Number(parsed.maxNativeAgents) || 3)),
        maxRegularsPerRound: Math.max(1, Math.min(6, Number(parsed.maxExternalRegulars) || 4)),
        maxRegularPoolSize: 12,
        enableCrowdBatch: parsed.enableCrowdBatch !== false,
      };
      this.writeFile(migrated);
      return migrated;
    } catch {
      return structuredClone(DEFAULT_LLM_CONFIG);
    }
  }

  saveRouting(patch: {
    defaultRegular?: RouteTarget;
    defaultCrowd?: RouteTarget;
    fallbackProviderId?: string | null;
    fallbackModel?: string | null;
    quickExternal?: { providerId?: string; model?: string } | null;
    translator?: { providerId?: string; model?: string } | null;
    boardLanguageMode?: BoardLanguageMode;
    maxNativeAgents?: number;
    maxRegularsPerRound?: number;
    maxRegularPoolSize?: number;
    enableCrowdBatch?: boolean;
  }): LlmRegistryConfig {
    const cur = this.load();
    const nextQuickExternal =
      patch.quickExternal === null
        ? undefined
        : patch.quickExternal !== undefined
          ? patch.quickExternal.providerId?.trim()
            ? {
                providerId: patch.quickExternal.providerId.trim(),
                model: patch.quickExternal.model?.trim() || undefined,
              }
            : undefined
          : cur.routing.quickExternal;
    const nextTranslator =
      patch.translator === null
        ? undefined
        : patch.translator !== undefined
          ? patch.translator.providerId?.trim()
            ? {
                providerId: patch.translator.providerId.trim(),
                model: patch.translator.model?.trim() || undefined,
              }
            : undefined
          : cur.routing.translator;
    const next: LlmRegistryConfig = {
      ...cur,
      routing: {
        defaultRegular: patch.defaultRegular
          ? normalizeRouteTarget(patch.defaultRegular, cur.routing.defaultRegular)
          : cur.routing.defaultRegular,
        defaultCrowd: patch.defaultCrowd
          ? normalizeRouteTarget(patch.defaultCrowd, cur.routing.defaultCrowd)
          : cur.routing.defaultCrowd,
        fallbackProviderId:
          patch.fallbackProviderId === null
            ? undefined
            : patch.fallbackProviderId !== undefined
              ? patch.fallbackProviderId.trim() || undefined
              : cur.routing.fallbackProviderId,
        fallbackModel:
          patch.fallbackProviderId === null || patch.fallbackModel === null
            ? undefined
            : patch.fallbackModel !== undefined
              ? patch.fallbackModel.trim() || undefined
              : cur.routing.fallbackModel,
        quickExternal: nextQuickExternal,
        translator: nextTranslator,
      },
      boardLanguageMode:
        patch.boardLanguageMode === 'ja_2ch' || patch.boardLanguageMode === 'zh_board'
          ? patch.boardLanguageMode
          : cur.boardLanguageMode,
      maxNativeAgents: Math.max(
        1,
        Math.min(3, Number(patch.maxNativeAgents ?? cur.maxNativeAgents) || 3),
      ),
      maxRegularsPerRound: Math.max(
        1,
        Math.min(6, Number(patch.maxRegularsPerRound ?? cur.maxRegularsPerRound) || 4),
      ),
      maxRegularPoolSize: Math.max(
        4,
        Math.min(30, Number(patch.maxRegularPoolSize ?? cur.maxRegularPoolSize) || 12),
      ),
      enableCrowdBatch: patch.enableCrowdBatch ?? cur.enableCrowdBatch,
    };
    this.writeFile(next);
    return next;
  }

  upsertProvider(input: {
    id?: string;
    name: string;
    provider: ExternalProviderType;
    baseUrl?: string;
    apiKey?: string;
    defaultModel?: string;
    temperature?: number;
    cachedModels?: string[];
    serviceAccountJson?: string;
    vertexProject?: string;
    vertexLocation?: string;
  }): { config: LlmRegistryConfig; saved: ProviderEntry } {
    const cur = this.load();
    const id = (input.id || `prov_${Date.now().toString(36)}`).trim();
    const existing = cur.providers.find((p) => p.id === id);
    const keepKey =
      input.apiKey === undefined || input.apiKey === '' || input.apiKey.includes('...');
    const rawSa = typeof input.serviceAccountJson === 'string' ? input.serviceAccountJson.trim() : '';
    const mergedSa = rawSa ? rawSa : existing?.serviceAccountJson;
    if (input.provider === 'vertex' && rawSa && !parseServiceAccountJson(rawSa)) {
      throw new Error('Vertex Service Account JSON 格式无效（需包含有效的 client_email 与 private_key）');
    }
    const mergedModels =
      input.cachedModels && input.cachedModels.length > 0
        ? [...new Set([...input.cachedModels, ...(existing?.cachedModels ?? [])])]
        : (existing?.cachedModels ?? []);
    const saved = this.normalizeProvider(
      {
        id,
        name: input.name,
        provider: input.provider,
        baseUrl: input.baseUrl ?? existing?.baseUrl ?? '',
        apiKey: keepKey ? existing?.apiKey || '' : input.apiKey!.trim(),
        defaultModel: input.defaultModel !== undefined ? input.defaultModel : (existing?.defaultModel ?? ''),
        temperature: input.temperature ?? existing?.temperature ?? 0.9,
        cachedModels: mergedModels,
        serviceAccountJson: input.provider === 'vertex' ? mergedSa : undefined,
        vertexProject:
          input.provider === 'vertex'
            ? (input.vertexProject?.trim() || existing?.vertexProject || undefined)
            : undefined,
        vertexLocation:
          input.provider === 'vertex'
            ? (input.vertexLocation?.trim() || existing?.vertexLocation || 'global')
            : undefined,
      },
      cur.providers.length,
    );
    const idx = cur.providers.findIndex((p) => p.id === id);
    if (idx >= 0) cur.providers[idx] = saved;
    else cur.providers.push(saved);
    this.writeFile(cur);
    return { config: cur, saved };
  }

  deleteProvider(id: string): LlmRegistryConfig {
    const cur = this.load();
    cur.providers = cur.providers.filter((p) => p.id !== id);
    if (cur.routing.defaultRegular.providerId === id) {
      cur.routing.defaultRegular = { kind: 'native', nativeModel: 'flash_lite' };
    }
    if (cur.routing.defaultCrowd.providerId === id) {
      cur.routing.defaultCrowd = { kind: 'native', nativeModel: 'flash_lite' };
    }
    if (cur.routing.fallbackProviderId === id) {
      cur.routing.fallbackProviderId = undefined;
      cur.routing.fallbackModel = undefined;
    }
    if (cur.routing.quickExternal?.providerId === id) {
      cur.routing.quickExternal = undefined;
    }
    if (cur.routing.translator?.providerId === id) {
      cur.routing.translator = undefined;
    }
    this.writeFile(cur);
    return cur;
  }

  updateCachedModels(id: string, models: string[]): LlmRegistryConfig {
    const cur = this.load();
    const target = cur.providers.find((p) => p.id === id);
    if (target) {
      const merged = [...new Set([...models, target.defaultModel].filter(Boolean))];
      target.cachedModels = merged;
      this.writeFile(cur);
    }
    return cur;
  }

  getSafeView(): SafeLlmConfigView {
    const cfg = this.load();
    return {
      providers: cfg.providers.map((p) => {
        const sa = parseServiceAccountJson(p.serviceAccountJson);
        return {
          id: p.id,
          name: p.name,
          provider: p.provider,
          baseUrl: p.baseUrl,
          defaultModel: p.defaultModel,
          temperature: p.temperature,
          apiKeyMasked: maskApiKey(p.apiKey),
          hasApiKey: Boolean(p.apiKey.trim()),
          hasServiceAccount: Boolean(sa),
          serviceAccountEmail: sa?.client_email,
          vertexProject: p.vertexProject || sa?.project_id,
          vertexLocation: p.vertexLocation,
          cachedModels: p.cachedModels,
        };
      }),
      routing: cfg.routing,
      boardLanguageMode: cfg.boardLanguageMode,
      maxNativeAgents: cfg.maxNativeAgents,
      maxRegularsPerRound: cfg.maxRegularsPerRound,
      maxRegularPoolSize: cfg.maxRegularPoolSize,
      enableCrowdBatch: cfg.enableCrowdBatch,
    };
  }
}

// ---------------------------------------------------------------------------
// Fetch model list from provider (universal third-party & Vertex support)
// ---------------------------------------------------------------------------
export interface FetchModelsResult {
  models: string[];
  warning?: string;
}

function extractModelIdsFromPayload(payload: unknown): string[] {
  const out: string[] = [];
  const pushId = (raw: unknown) => {
    if (typeof raw === 'string') {
      const s = raw.replace(/^models\//, '').replace(/^publishers\/[^/]+\/models\//, '').trim();
      if (s) out.push(s);
    }
  };
  const collectList = (arr: unknown[]) => {
    for (const item of arr) {
      if (typeof item === 'string') {
        pushId(item);
      } else if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const methods = Array.isArray(rec.supportedGenerationMethods)
          ? (rec.supportedGenerationMethods as unknown[]).map(String)
          : null;
        if (methods && methods.length > 0 && !methods.includes('generateContent')) {
          continue;
        }
        pushId(rec.id ?? rec.name ?? rec.model ?? rec.modelId);
      }
    }
  };

  if (Array.isArray(payload)) {
    collectList(payload);
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.data)) collectList(obj.data);
    if (Array.isArray(obj.models)) collectList(obj.models);
    if (Array.isArray(obj.publisherModels)) collectList(obj.publisherModels);
    if (Array.isArray(obj.items)) collectList(obj.items);
  }
  return [...new Set(out)];
}

export async function fetchProviderModels(
  entry: Pick<
    ProviderEntry,
    'provider' | 'baseUrl' | 'apiKey' | 'serviceAccountJson' | 'vertexProject' | 'vertexLocation'
  >,
): Promise<FetchModelsResult> {
  const base = (entry.baseUrl || '').trim().replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    if (entry.provider === 'vertex') {
      const loc = (entry.vertexLocation || 'global').trim() || 'global';
      const v1Base = resolveVertexBaseUrl(loc, base);
      const v1betaBase = v1Base.includes('/v1beta1')
        ? v1Base
        : v1Base.replace(/\/v1$/, '/v1beta1');
      const headers: Record<string, string> = {};
      if (entry.serviceAccountJson?.trim()) {
        const token = await getVertexAccessToken(entry.serviceAccountJson, controller.signal);
        headers.Authorization = `Bearer ${token}`;
      } else if (entry.apiKey?.trim()) {
        headers['x-goog-api-key'] = entry.apiKey.trim();
      } else {
        throw new Error('请填写 Vertex Service Account JSON 或 API Key');
      }

      const candidates = [
        `${v1betaBase}/publishers/google/models`,
        `${v1Base}/publishers/google/models`,
      ];
      let lastErr = '';
      for (const endpoint of candidates) {
        const collected: string[] = [];
        let pageToken = '';
        let okOnce = false;
        for (let page = 0; page < 5; page++) {
          const sep = endpoint.includes('?') ? '&' : '?';
          const url = `${endpoint}${sep}pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
          const resp = await fetch(url, { headers, signal: controller.signal });
          if (!resp.ok) {
            const txt = await resp.text().catch(() => '');
            lastErr = `Vertex ${resp.status}: ${txt.slice(0, 140)}`;
            break;
          }
          okOnce = true;
          const data = (await resp.json()) as { nextPageToken?: string };
          collected.push(...extractModelIdsFromPayload(data));
          pageToken = typeof data.nextPageToken === 'string' ? data.nextPageToken : '';
          if (!pageToken) break;
        }
        const filtered = [...new Set(collected)]
          .filter((n) => !/^text-?embedding|^multimodalembedding/i.test(n))
          .sort();
        if (okOnce && filtered.length > 0) {
          return { models: filtered };
        }
      }
      return {
        models: [],
        warning: `Vertex 未返回可列举的模型（${lastErr || '服务账号可能仅含推理权限而无 Model Garden 列举权限'}），可直接手动输入任意模型 ID（如 gemini-2.5-flash / gemini-2.5-pro）。`,
      };
    }

    if (entry.provider === 'gemini') {
      const root = base || 'https://generativelanguage.googleapis.com/v1beta';
      const urlCandidates = /\/v\d/i.test(root)
        ? [`${root}/models`]
        : [`${root}/v1beta/models`, `${root}/models`];
      const authAttempts: Array<Record<string, string>> = [];
      if (entry.apiKey?.trim()) {
        authAttempts.push({ 'x-goog-api-key': entry.apiKey.trim() });
        authAttempts.push({ Authorization: `Bearer ${entry.apiKey.trim()}` });
      } else {
        authAttempts.push({});
      }

      let lastErr = '';
      for (const endpoint of urlCandidates) {
        for (const headers of authAttempts) {
          const collected: string[] = [];
          let pageToken = '';
          let okOnce = false;
          for (let page = 0; page < 5; page++) {
            const sep = endpoint.includes('?') ? '&' : '?';
            const url = `${endpoint}${sep}pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
            const resp = await fetch(url, { headers, signal: controller.signal });
            if (!resp.ok) {
              const txt = await resp.text().catch(() => '');
              lastErr = `Gemini ${resp.status}: ${txt.slice(0, 140)}`;
              break;
            }
            okOnce = true;
            const data = (await resp.json()) as { nextPageToken?: string };
            collected.push(...extractModelIdsFromPayload(data));
            pageToken = typeof data.nextPageToken === 'string' ? data.nextPageToken : '';
            if (!pageToken) break;
          }
          if (okOnce) {
            const ids = [...new Set(collected)]
              .filter((name) => name && !/^embedding|^text-embedding/i.test(name))
              .sort();
            return { models: ids };
          }
        }
      }
      throw new Error(lastErr || 'Gemini 拉取模型列表失败');
    }

    if (entry.provider === 'anthropic') {
      const root = base.replace(/\/messages$/, '');
      const urlCandidates = root.endsWith('/v1')
        ? [`${root}/models`]
        : [`${root}/v1/models`, `${root}/models`];
      const authAttempts: Array<Record<string, string>> = entry.apiKey?.trim()
        ? [
            { 'anthropic-version': '2023-06-01', 'x-api-key': entry.apiKey.trim() },
            { 'anthropic-version': '2023-06-01', Authorization: `Bearer ${entry.apiKey.trim()}` },
          ]
        : [{ 'anthropic-version': '2023-06-01' }];

      let lastErr = '';
      for (const url of urlCandidates) {
        for (const headers of authAttempts) {
          const resp = await fetch(url, { headers, signal: controller.signal });
          if (!resp.ok) {
            const txt = await resp.text().catch(() => '');
            lastErr = `Anthropic ${resp.status}: ${txt.slice(0, 140)}`;
            continue;
          }
          const data = await resp.json();
          return { models: extractModelIdsFromPayload(data).sort() };
        }
      }
      throw new Error(lastErr || 'Anthropic 拉取模型列表失败');
    }

    // OpenAI-compatible (/models or /v1/models)
    const root = base.replace(/\/chat\/completions$/, '').replace(/\/responses$/, '');
    const urlCandidates = /\/v\d+$/i.test(root)
      ? [`${root}/models`]
      : [`${root}/models`, `${root}/v1/models`];
    const headers: Record<string, string> = {};
    if (entry.apiKey?.trim()) headers.Authorization = `Bearer ${entry.apiKey.trim()}`;

    let lastErr = '';
    for (const url of urlCandidates) {
      const resp = await fetch(url, { headers, signal: controller.signal });
      if (!resp.ok) {
        const txt = await resp.text().catch(() => '');
        lastErr = `OpenAI兼容API ${resp.status}: ${txt.slice(0, 140)}`;
        continue;
      }
      const data = await resp.json();
      return { models: extractModelIdsFromPayload(data).sort() };
    }
    throw new Error(lastErr || 'OpenAI兼容API 拉取模型列表失败');
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Low-level provider call with 429 retry & optional fallback endpoint
// ---------------------------------------------------------------------------
async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGenerateContentEndpoint(
  url: string,
  headers: Record<string, string>,
  label: string,
  modelId: string,
  temperature: number,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number,
  signal: AbortSignal,
): Promise<string> {
  const buildBody = (includeThinkingConfig: boolean) => {
    const generationConfig: Record<string, unknown> = {
      temperature,
      maxOutputTokens: Math.max(1024, maxTokens),
    };
    if (includeThinkingConfig) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }
    return JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig,
    });
  };

  const maybeThinking = /gemini-(?:2\.5|3)/i.test(modelId);
  let resp = await fetch(url, {
    method: 'POST',
    signal,
    headers,
    body: buildBody(maybeThinking),
  });

  // Fallback without thinkingConfig if provider/model rejects it with HTTP 400
  if (!resp.ok && resp.status === 400 && maybeThinking) {
    const errText = await resp.text().catch(() => '');
    if (/thinkingConfig|thinking_config|Unknown name/i.test(errText)) {
      resp = await fetch(url, {
        method: 'POST',
        signal,
        headers,
        body: buildBody(false),
      });
    } else {
      const err = new Error(`${label} ${resp.status}: ${errText.slice(0, 180)}`) as Error & {
        status?: number;
      };
      err.status = resp.status;
      throw err;
    }
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const err = new Error(`${label} ${resp.status}: ${errText.slice(0, 180)}`) as Error & {
      status?: number;
    };
    err.status = resp.status;
    throw err;
  }

  const data = (await resp.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  };
  const parts = data.candidates?.[0]?.content?.parts || [];
  const nonThought = parts.filter((p) => !p.thought && p.text).map((p) => p.text!).join('').trim();
  const text = nonThought || parts.map((p) => p.text || '').join('').trim();
  if (!text) throw new Error(`${label} 返回空内容`);
  return text;
}

async function rawCallEndpoint(
  ep: LlmEndpointConfig,
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 200,
): Promise<string> {
  const base = (ep.baseUrl || '').replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 28000);

  try {
    if (ep.provider === 'vertex') {
      const loc = (ep.vertexLocation || 'global').trim() || 'global';
      const vertexBase = resolveVertexBaseUrl(loc, base);
      const rawModel = ep.model.trim();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (ep.serviceAccountJson?.trim()) {
        const token = await getVertexAccessToken(ep.serviceAccountJson, controller.signal);
        headers.Authorization = `Bearer ${token}`;
      } else if (ep.apiKey?.trim()) {
        headers['x-goog-api-key'] = ep.apiKey.trim();
      } else {
        throw new Error('Vertex AI 缺少 Service Account JSON 或 API Key');
      }

      let url: string;
      if (rawModel.startsWith('projects/')) {
        url = `${vertexBase}/${rawModel}:generateContent`;
      } else if (rawModel.startsWith('publishers/')) {
        const project = resolveVertexProject(ep);
        if (!project && ep.serviceAccountJson?.trim()) {
          throw new Error('Vertex AI 缺少 Project ID');
        }
        url = project
          ? `${vertexBase}/projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(loc)}/${rawModel}:generateContent`
          : `${vertexBase}/${rawModel}:generateContent`;
      } else {
        const modelId = rawModel.replace(/^models\//, '');
        const project = resolveVertexProject(ep);
        if (project) {
          url = `${vertexBase}/projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(loc)}/publishers/google/models/${encodeURIComponent(modelId)}:generateContent`;
        } else if (ep.apiKey?.trim()) {
          // Vertex AI Express Mode (no project required)
          url = `${vertexBase}/publishers/google/models/${encodeURIComponent(modelId)}:generateContent`;
        } else {
          throw new Error('Vertex AI 缺少 Project ID（请在 JSON 中包含 project_id 或手动填写）');
        }
      }

      return await callGenerateContentEndpoint(
        url,
        headers,
        'Vertex AI',
        rawModel,
        ep.temperature,
        systemPrompt,
        userPrompt,
        maxTokens,
        controller.signal,
      );
    } else if (ep.provider === 'gemini') {
      const modelId = ep.model.replace(/^models\//, '');
      const root = base || 'https://generativelanguage.googleapis.com/v1beta';
      const url = `${root}/models/${encodeURIComponent(modelId)}:generateContent`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (ep.apiKey) headers['x-goog-api-key'] = ep.apiKey;

      return await callGenerateContentEndpoint(
        url,
        headers,
        'AI Studio',
        modelId,
        ep.temperature,
        systemPrompt,
        userPrompt,
        maxTokens,
        controller.signal,
      );
    } else if (ep.provider === 'anthropic') {
      const endpoint = base.endsWith('/v1/messages')
        ? base
        : base.endsWith('/v1')
          ? `${base}/messages`
          : `${base}/v1/messages`;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'anthropic-version': '2023-06-01',
      };
      if (ep.apiKey) headers['x-api-key'] = ep.apiKey;

      const resp = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: JSON.stringify({
          model: ep.model,
          max_tokens: Math.max(1024, maxTokens),
          temperature: ep.temperature,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        const err = new Error(`Anthropic ${resp.status}: ${errText.slice(0, 180)}`) as Error & {
          status?: number;
        };
        err.status = resp.status;
        throw err;
      }
      const data = (await resp.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = data.content?.find((c) => c.type === 'text')?.text?.trim();
      if (!text) throw new Error('Anthropic API 返回空内容');
      return text;
    } else {
      const endpoint = base.endsWith('/chat/completions')
        ? base
        : `${base}/chat/completions`;

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (ep.apiKey) headers.Authorization = `Bearer ${ep.apiKey}`;

      const resp = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: JSON.stringify({
          model: ep.model,
          max_tokens: Math.max(2048, maxTokens),
          temperature: ep.temperature,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        const err = new Error(`OpenAI兼容API ${resp.status}: ${errText.slice(0, 180)}`) as Error & {
          status?: number;
        };
        err.status = resp.status;
        throw err;
      }
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
      };
      const text = (data.choices?.[0]?.message?.content || '').trim();
      if (!text) throw new Error('OpenAI兼容API 返回空内容');
      return text;
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function callEndpointWithRetry(
  primary: LlmEndpointConfig,
  systemPrompt: string,
  userPrompt: string,
  opts?: { maxTokens?: number; fallback?: LlmEndpointConfig | null },
): Promise<{ text: string; usedFallback: boolean }> {
  const maxTokens = opts?.maxTokens ?? 200;
  const delays = [1800, 4200];

  let lastErr: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const text = await rawCallEndpoint(primary, systemPrompt, userPrompt, maxTokens);
      return { text: cleanChuminOutput(text), usedFallback: false };
    } catch (err) {
      lastErr = err;
      const status = (err as { status?: number })?.status;
      if ((status === 429 || status === 503) && attempt < delays.length) {
        await sleep(delays[attempt]);
        continue;
      }
      break;
    }
  }

  if (opts?.fallback && opts.fallback.baseUrl && opts.fallback.model) {
    const text = await rawCallEndpoint(opts.fallback, systemPrompt, userPrompt, maxTokens);
    return { text: cleanChuminOutput(text), usedFallback: true };
  }

  throw lastErr;
}

export const ZH_BOARD_ETIQUETTE =
  'A岛/X岛/B岛/贴吧安科跑团风格（自然口语，不必每条硬凑）：称导游或po主，更新长文或AA后可夸「导游辛苦」「更新乙」「好耶」「快端上来罢」；吐槽/爆笑可用「草」「太草了」「典」「乐」「寄」「什么地狱笑话」「保底」；可适度点缀岛系颜文字如 (;´Д`) / ﾟ∀。 / (´・ω・｀) / ⊂彡☆))д`) / (`ε´ )；引用楼层直接写 >>楼层号。';

export const JA_2CH_ETIQUETTE =
  '自然な日本語の2ch/5ch VIP・やる夫スレ風レスで返信する。更新後は「乙」「更新乙」、ツッコミや爆笑は「草」「ワロタ」「ファッ！？」「これはひどい」「死亡フラグ」「期待」「安価下」や顔文字 (´・ω・｀) / ｷﾀ━━━━(ﾟ∀ﾟ)━━━━!! / Σ(ﾟДﾟ) / (;´Д｀) を文脈に合わせて自然に混ぜる（毎レス無理に盛らない）。アンカーは >>レス番号 の形式で書く。';

export const CHUMIN_BOARD_ETIQUETTE = ZH_BOARD_ETIQUETTE;

export function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;(gt|lt|quot|apos|#39);/gi, '&$1;')
    .replace(/&gt;/gi, '>')
    .replace(/&lt;/gi, '<')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

export async function callCrowdBatch(
  ep: LlmEndpointConfig,
  publicThreadText: string,
  count: number,
  fallback?: LlmEndpointConfig | null,
  sceneHint?: string,
  langMode: BoardLanguageMode = 'zh_board',
): Promise<string[]> {
  const isJa = langMode === 'ja_2ch';
  const sysPrompt = isJa
    ? `2ch/5ch やる夫スレの匿名住民（名無し）による短い日本語レスを複数生成する。JSON文字列配列のみ出力（各レス10〜60文字、口調バラバラ、余計な説明なし）。${JA_2CH_ETIQUETTE}`
    : `生成中文匿名版（A岛/X岛/贴吧安科串）互不相识的匿名网友短评。只输出 JSON 字符串数组，每条 8~50 字，口吻各异，无其他文字。${ZH_BOARD_ETIQUETTE}`;
  const hintLine = sceneHint ? `\n${sceneHint}` : '';
  const userPrompt = isJa
    ? `以下のスレ内容に対し、自然な日本語の2ch名無しレスを ${count} 件生成せよ（>>レス番号 可）：${hintLine}\n\n${publicThreadText}`
    : `基于以下串内容生成 ${count} 条匿名网友回复（可用 >>楼层）：${hintLine}\n\n${publicThreadText}`;

  const { text } = await callEndpointWithRetry(ep, sysPrompt, userPrompt, {
    maxTokens: Math.max(3072, count * 300),
    fallback,
  });

  try {
    const start = text.indexOf('[');
    const end = text.lastIndexOf(']');
    if (start !== -1 && end > start) {
      const arr = JSON.parse(text.slice(start, end + 1));
      if (Array.isArray(arr)) {
        const cleaned = arr
          .map((x) => cleanChuminOutput(String(x || '')))
          .filter((x) => x.length >= 4)
          .slice(0, count);
        if (cleaned.length > 0) return cleaned;
      }
    }
  } catch {
    // fallback: extract complete quoted JSON strings first
    const quoted: string[] = [];
    for (const m of text.matchAll(/"((?:[^"\\]|\\.)+)"/g)) {
      try {
        const val = cleanChuminOutput(JSON.parse(`"${m[1]}"`));
        if (val.length >= 6) quoted.push(val);
      } catch {
        // skip malformed
      }
    }
    if (quoted.length > 0) return quoted.slice(0, count);
  }

  return text
    .split('\n')
    .map((line) =>
      line
        .replace(/^[\[\s,\-*\d.、]+/, '')
        .replace(/[\]\s,]+$/, '')
        .replace(/^"(.*)"$/, '$1')
        .trim(),
    )
    .map(cleanChuminOutput)
    .filter((line) => line.length >= 6 && !line.startsWith('"'))
    .slice(0, count);
}

export async function callBatchSummarizeMemories(
  ep: LlmEndpointConfig,
  items: Array<{ key: string; publicId: string; threadTitle: string; oldSummary: string; recentEntries: string[] }>,
  fallback?: LlmEndpointConfig | null,
  langMode: BoardLanguageMode = 'zh_board',
): Promise<Record<string, string>> {
  if (items.length === 0) return {};
  const isJa = langMode === 'ja_2ch';
  const sysPrompt = isJa
    ? '複数の2ch住民の指定スレにおける記憶を簡潔に要約する。JSONオブジェクトのみ出力。キーは入力の key、値は70文字以内の日本語要約（主なネタ・立場・顔見知り ID:xxxx を保持、余計な説明なし）。'
    : '将多位匿名版网友在各自指定跑团串里的记忆分别压缩精简。只输出 JSON 对象，键为输入中的 key（如 "ID::threadId"），值为 ≤75 字的该串专属精简记忆（保留核心梗、互动立场和熟人 ID:xxxx），无其他文字。';
  const body = items
    .map((it) =>
      isJa
        ? `key: ${it.key}\nID:${it.publicId}｜スレ: 「${it.threadTitle.slice(0, 20)}」\n旧要約：${it.oldSummary || 'なし'}\n新規：\n${it.recentEntries.map((e) => `- ${e}`).join('\n')}`
        : `key: ${it.key}\n网友: ID:${it.publicId}｜所属串: 《${it.threadTitle.slice(0, 20)}》\n旧摘要：${it.oldSummary || '无'}\n新增记录：\n${it.recentEntries.map((e) => `- ${e}`).join('\n')}`,
    )
    .join('\n\n');

  const { text } = await callEndpointWithRetry(ep, sysPrompt, body, {
    maxTokens: Math.max(2048, items.length * 220),
    fallback,
  });

  try {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const obj = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
      const out: Record<string, string> = {};
      for (const it of items) {
        const val = obj[it.key] ?? obj[it.publicId] ?? obj[`ID:${it.publicId}`];
        if (typeof val === 'string' && val.trim()) {
          out[it.key] = val.trim().slice(0, 120);
        }
      }
      return out;
    }
  } catch {
    // ignore malformed
  }
  return {};
}

export async function callSummarizePublicRecap(
  ep: LlmEndpointConfig,
  threadTitle: string,
  prevRecap: string,
  newPostsText: string,
  fallback?: LlmEndpointConfig | null,
  langMode: BoardLanguageMode = 'zh_board',
): Promise<string> {
  const isJa = langMode === 'ja_2ch';
  const sysPrompt = isJa
    ? '2ch/5ch やる夫スレの公開ログ記録係。既存のあらすじと新規公開レスを統合し、150〜260文字の自然な日本語あらすじに要約せよ。主人公の現状・登場人物・重要なダイス/安価結果・現在の状況を保持し、公開レスに無い情報は捏造せず、見出しは付けない。'
    : '你是 2ch 安价/安科跑团记录员。将已有前情提要与新增公开楼层合并浓缩为 150~260 字简体中文前情提要。保留主角现状、已出场角色、关键骰点/安价结果与当前处境；严格基于公开楼层，不编造，不加前缀标题。';
  const userPrompt = isJa
    ? [
        `スレタイ：${threadTitle}`,
        prevRecap ? `これまでのあらすじ：\n${prevRecap}` : 'これまでのあらすじ：なし',
        `新規公開レス：\n${newPostsText}`,
      ].join('\n\n')
    : [
        `串标题：${threadTitle}`,
        prevRecap ? `已有前情提要：\n${prevRecap}` : '已有前情提要：无',
        `新增公开楼层：\n${newPostsText}`,
      ].join('\n\n');

  const { text } = await callEndpointWithRetry(ep, sysPrompt, userPrompt, {
    maxTokens: 2048,
    fallback,
  });
  return text.replace(/^(?:前情提要|摘要|总结|あらすじ)[：:\s]*/i, '').trim().slice(0, 420);
}

export async function callTranslateDmPost(
  ep: LlmEndpointConfig,
  content: string,
  fallback?: LlmEndpointConfig | null,
): Promise<string> {
  const sysPrompt =
    '你是资深 2ch/5ch やる夫スレ 熟肉翻译。将导游（スレ主）的日文正文（可能包含 ```aa 字符画小剧场、Markdown 标题加粗、>>楼层号、【🎲...】骰点结果、安科/安价块）完整翻译成自然地道的简体中文 2ch 熟肉。严格规则：\n1. 完整保留 ```aa ... ``` 里的 ASCII 字符画图形线条，只翻译其中的日文台词与旁白。\n2. 完整保留 【🎲...】、数值出目、>>楼层号、Markdown 标记（###、**、--- 等）。\n3. 直接输出译文全文，不要加任何前言、解释或外层代码块。';
  const { text } = await callEndpointWithRetry(ep, sysPrompt, content, {
    maxTokens: Math.max(4096, Math.min(8192, content.length * 2)),
    fallback,
  });
  return decodeHtmlEntities(text).trim();
}

export async function callBatchTranslatePosts(
  ep: LlmEndpointConfig,
  items: Array<{ num: number; text: string }>,
  fallback?: LlmEndpointConfig | null,
): Promise<Record<number, string>> {
  if (items.length === 0) return {};
  const sysPrompt =
    '你是资深 2ch/5ch やる夫スレ 熟肉翻译。将多条日文串民回帖批量翻译成自然地道的简体中文 2ch 熟肉风格。严格保留 >>楼层号、颜文字与「乙/草/w」等讨论串神韵，不加译注。只输出 JSON 对象，键为楼层号字符串（如 "158"），值为中文译文，无其他文字。';
  const payload: Record<string, string> = {};
  for (const it of items) {
    payload[String(it.num)] = it.text;
  }
  const userPrompt = JSON.stringify(payload, null, 2);

  const { text } = await callEndpointWithRetry(ep, sysPrompt, userPrompt, {
    maxTokens: Math.max(2048, items.length * 260),
    fallback,
  });

  try {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const obj = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
      const out: Record<number, string> = {};
      for (const it of items) {
        const val = obj[String(it.num)] ?? obj[`#${it.num}`];
        if (typeof val === 'string' && val.trim()) {
          out[it.num] = decodeHtmlEntities(val).trim();
        }
      }
      return out;
    }
  } catch {
    // ignore malformed json
  }
  return {};
}

function cleanChuminOutput(raw: string): string {
  return decodeHtmlEntities(
    raw
      .replace(/^```[\w]*\n?/i, '')
      .replace(/\n?```$/i, '')
      .replace(/^(?:回复|回帖|正文|#\d+)[：:]\s*/i, ''),
  ).trim();
}
