import type { NativeModelName } from './external-llm.js';

export type HostKind = 'antigravity' | 'claude' | 'codex' | 'dsh' | 'generic';

export interface HostModelOption {
  value: NativeModelName;
  label: string;
  shortLabel: string;
  hint: string;
}

export interface HostProfile {
  kind: HostKind;
  displayName: string;
  nativeSourceLabel: string;
  nativeBadgePrefix: string;
  models: HostModelOption[];
  webUrl?: string;
}

const PROFILES: Record<HostKind, Omit<HostProfile, 'webUrl'>> = {
  antigravity: {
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
  },
  claude: {
    kind: 'claude',
    displayName: 'Claude Code',
    nativeSourceLabel: '⚡ Claude 模型',
    nativeBadgePrefix: 'Claude',
    models: [
      { value: 'flash_lite', label: 'haiku (轻量高速)', shortLabel: 'haiku', hint: 'haiku' },
      { value: 'flash', label: 'sonnet (均衡主力)', shortLabel: 'sonnet', hint: 'sonnet' },
      { value: 'pro', label: 'opus (强推理)', shortLabel: 'opus', hint: 'opus' },
      { value: 'inherit', label: 'inherit (同主模型)', shortLabel: 'inherit', hint: 'inherit' },
    ],
  },
  codex: {
    kind: 'codex',
    displayName: 'Codex',
    nativeSourceLabel: '⚡ Codex 模型',
    nativeBadgePrefix: 'Codex',
    models: [
      { value: 'flash_lite', label: 'mini (轻量高速)', shortLabel: 'mini', hint: 'mini' },
      { value: 'flash', label: 'default (均衡主力)', shortLabel: 'default', hint: 'default' },
      { value: 'pro', label: 'high (强推理)', shortLabel: 'high', hint: 'high' },
      { value: 'inherit', label: 'inherit (同主模型)', shortLabel: 'inherit', hint: 'inherit' },
    ],
  },
  dsh: {
    kind: 'dsh',
    displayName: 'dsh (DeepSeek)',
    nativeSourceLabel: '⚡ dsh 宿主模型',
    nativeBadgePrefix: 'dsh',
    models: [
      { value: 'flash_lite', label: 'fast (轻量高速)', shortLabel: 'fast', hint: 'deepseek-chat' },
      { value: 'flash', label: 'balanced (均衡主力)', shortLabel: 'balanced', hint: 'deepseek-chat' },
      { value: 'pro', label: 'reasoner (深度思考)', shortLabel: 'reasoner', hint: 'deepseek-reasoner' },
      { value: 'inherit', label: 'inherit (同主模型)', shortLabel: 'inherit', hint: 'inherit' },
    ],
  },
  generic: {
    kind: 'generic',
    displayName: 'Host Agent',
    nativeSourceLabel: '⚡ 宿主 Agent 模型',
    nativeBadgePrefix: 'Agent',
    models: [
      { value: 'flash_lite', label: '轻量模型 (fast)', shortLabel: 'fast', hint: 'fast' },
      { value: 'flash', label: '均衡模型 (balanced)', shortLabel: 'balanced', hint: 'balanced' },
      { value: 'pro', label: '强推理模型 (strong)', shortLabel: 'strong', hint: 'strong' },
      { value: 'inherit', label: '同主模型 (inherit)', shortLabel: 'inherit', hint: 'inherit' },
    ],
  },
};

export function normalizeHostKind(raw: string | undefined): HostKind {
  const s = (raw || '').trim().toLowerCase();
  if (s === 'claude' || s === 'claude-code' || s === 'claude_code' || s === 'claude-desktop') {
    return 'claude';
  }
  if (s === 'codex' || s === 'openai-codex') return 'codex';
  if (s === 'dsh' || s === 'deepseek-harness' || s === 'deepseek') return 'dsh';
  if (s === 'generic' || s === 'cli' || s === 'web') return 'generic';
  return 'antigravity';
}

export function getHostProfile(kind: HostKind, webUrl?: string): HostProfile {
  return {
    ...PROFILES[kind],
    webUrl,
  };
}

export function mapModelForHost(kind: HostKind, model: NativeModelName | undefined): string {
  const m = model || 'flash_lite';
  const found = PROFILES[kind].models.find((x) => x.value === m);
  return found ? found.shortLabel : m;
}
