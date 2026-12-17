import type { GeminiKeyConfig, OpenAIProviderConfig, ProviderKeyConfig } from '@/types';
import { maskApiKey } from '@/utils/format';
import type { StatusBarData } from '@/utils/recentRequests';
import {
  getOpenAIKeyCount,
  getOpenAIUsageStatsCoverage,
  type OpenAIUsageStatsCoverage,
} from '@/utils/openAIKeyEntries';
import {
  getOpenAIProviderKey,
  getOpenAIProviderRecentStatusData,
  getOpenAIProviderRecentWindowStats,
  getOpenAIProviderTotalStats,
  getProviderConfigKey,
  getProviderRecentStatusData,
  getProviderRecentWindowStats,
  getProviderTotalStats,
  hasDisableAllModelsRule,
  type ProviderRecentUsageMap,
} from '../utils';

export type ProviderKind =
  | 'gemini'
  | 'interactions'
  | 'codex'
  | 'xai'
  | 'meta'
  | 'claude'
  | 'vertex'
  | 'openai';

export const PROVIDER_KINDS: readonly ProviderKind[] = [
  'gemini',
  'interactions',
  'codex',
  'xai',
  'meta',
  'claude',
  'vertex',
  'openai',
];

interface ProviderRowBase {
  /** Stable render key (kind + the config's own composite key) */
  key: string;
  kind: ProviderKind;
  /** Index in the owning provider's original array; used by edit/delete/toggle callbacks */
  originalIndex: number;
  /** Table identity column: name for OpenAI, masked key for others */
  label: string;
  /** Sort key for name: name for OpenAI, otherwise the first non-empty value among prefix/baseUrl/proxyUrl/authIndex */
  sortName: string;
  baseUrl: string;
  priority?: number;
  modelNames: string[];
  modelCount: number;
  /** For OpenAI, the actual number of non-empty API keys; 1 for others */
  keyCount: number;
  enabled: boolean;
  stats: { success: number; failure: number };
  /** OpenAI keyless requests cannot be covered by CPA's api-key-usage. */
  usageStatsCoverage: OpenAIUsageStatsCoverage;
  /** Success count in the recent window, used by recent-success sorting */
  recentSuccess: number;
  statusData: StatusBarData;
  /** Keyword search match string (lowercase) */
  haystack: string;
}

export type ProviderRow =
  | (ProviderRowBase & { kind: 'gemini'; raw: GeminiKeyConfig })
  | (ProviderRowBase & { kind: 'interactions'; raw: GeminiKeyConfig })
  | (ProviderRowBase & { kind: 'codex' | 'xai' | 'meta' | 'claude' | 'vertex'; raw: ProviderKeyConfig })
  | (ProviderRowBase & { kind: 'openai'; raw: OpenAIProviderConfig });

export interface BuildProviderRowsInput {
  gemini: GeminiKeyConfig[];
  interactions?: GeminiKeyConfig[];
  codex: ProviderKeyConfig[];
  xai?: ProviderKeyConfig[];
  meta?: ProviderKeyConfig[];
  claude: ProviderKeyConfig[];
  vertex: ProviderKeyConfig[];
  openai: OpenAIProviderConfig[];
  usageByProvider: ProviderRecentUsageMap;
}

const collectModelNames = (models?: { name: string }[]): string[] =>
  (models ?? []).map((model) => model.name).filter(Boolean);

const buildHaystack = (parts: Array<string | undefined>): string =>
  parts
    .map((part) =>
      String(part ?? '')
        .trim()
        .toLowerCase()
    )
    .filter(Boolean)
    .join('\n');

const getKeyConfigSortName = (config: GeminiKeyConfig | ProviderKeyConfig): string =>
  [config.prefix, config.baseUrl, config.proxyUrl, config.authIndex]
    .map((value) => String(value ?? '').trim())
    .find(Boolean) ?? '';

function buildKeyConfigRow(
  kind: 'gemini' | 'interactions' | 'codex' | 'xai' | 'meta' | 'claude' | 'vertex',
  config: GeminiKeyConfig | ProviderKeyConfig,
  originalIndex: number,
  usageByProvider: ProviderRecentUsageMap
): ProviderRow {
  const modelNames = collectModelNames(config.models);
  return {
    key: `${kind}:${getProviderConfigKey(config, originalIndex)}`,
    kind,
    originalIndex,
    label: maskApiKey(config.apiKey),
    sortName: getKeyConfigSortName(config),
    baseUrl: config.baseUrl ?? '',
    priority: config.priority,
    modelNames,
    modelCount: modelNames.length,
    keyCount: 1,
    enabled: !hasDisableAllModelsRule(config.excludedModels),
    stats: getProviderTotalStats(usageByProvider, kind, config.apiKey, config.baseUrl),
    usageStatsCoverage: 'full',
    recentSuccess: getProviderRecentWindowStats(
      usageByProvider,
      kind,
      config.apiKey,
      config.baseUrl
    ).success,
    statusData: getProviderRecentStatusData(usageByProvider, kind, config.apiKey, config.baseUrl),
    haystack: buildHaystack([
      config.apiKey,
      config.prefix,
      config.baseUrl,
      config.proxyUrl,
      config.authIndex,
    ]),
    raw: config,
  } as ProviderRow;
}

function buildOpenAIRow(
  provider: OpenAIProviderConfig,
  originalIndex: number,
  usageByProvider: ProviderRecentUsageMap
): ProviderRow {
  const modelNames = collectModelNames(provider.models);
  const apiKeyEntries = provider.apiKeyEntries ?? [];
  return {
    key: `openai:${getOpenAIProviderKey(provider, originalIndex)}`,
    kind: 'openai',
    originalIndex,
    label: provider.name,
    sortName: provider.name,
    baseUrl: provider.baseUrl ?? '',
    priority: provider.priority,
    modelNames,
    modelCount: modelNames.length,
    keyCount: getOpenAIKeyCount(apiKeyEntries),
    enabled: provider.disabled !== true,
    stats: getOpenAIProviderTotalStats(provider, usageByProvider),
    usageStatsCoverage: getOpenAIUsageStatsCoverage(apiKeyEntries),
    recentSuccess: getOpenAIProviderRecentWindowStats(provider, usageByProvider).success,
    statusData: getOpenAIProviderRecentStatusData(provider, usageByProvider),
    haystack: buildHaystack([
      provider.name,
      provider.prefix,
      provider.baseUrl,
      provider.authIndex,
      ...apiKeyEntries.flatMap((entry) => [entry.apiKey, entry.proxyUrl]),
    ]),
    raw: provider,
  };
}

export function buildProviderRows({
  gemini,
  interactions = [],
  codex,
  xai = [],
  meta = [],
  claude,
  vertex,
  openai,
  usageByProvider,
}: BuildProviderRowsInput): ProviderRow[] {
  return [
    ...gemini.map((config, index) => buildKeyConfigRow('gemini', config, index, usageByProvider)),
    ...interactions.map((config, index) =>
      buildKeyConfigRow('interactions', config, index, usageByProvider)
    ),
    ...codex.map((config, index) => buildKeyConfigRow('codex', config, index, usageByProvider)),
    ...xai.map((config, index) => buildKeyConfigRow('xai', config, index, usageByProvider)),
    ...meta.map((config, index) => buildKeyConfigRow('meta', config, index, usageByProvider)),
    ...claude.map((config, index) => buildKeyConfigRow('claude', config, index, usageByProvider)),
    ...vertex.map((config, index) => buildKeyConfigRow('vertex', config, index, usageByProvider)),
    ...openai.map((provider, index) => buildOpenAIRow(provider, index, usageByProvider)),
  ];
}
