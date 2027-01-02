import { endpointInventory } from './endpoint-inventory.ts';
import type { Channel, ModelPrice } from './schema';

export type BillingProvider = 'auto' | 'newapi' | 'sub2api' | 'local';
export type ProbeTarget = Pick<Channel, 'id' | 'updatedAt'>;
export type TokenItem = 'prompt_tokens' | 'completion_tokens' | 'prompt_cached_tokens' | 'prompt_write_cached_tokens';
export type ProbeUsage = { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number };
export type ProbeCostItem = { itemCode: TokenItem; quantity: number; subtotal: string; pricePerMillion?: string; variant?: 'five_min' | 'one_hour' };

export interface ProbeResult {
  success: boolean;
  statusCode?: number;
  reason?: string;
  apiFormat?: string;
  declared?: number;
  measured?: number;
  queued?: boolean;
  observed?: number;
  requests?: number;
  target?: number;
  succeeded?: number;
  overlap?: number;
  limited?: number;
  usage?: ProbeUsage;
  costItems?: ProbeCostItem[];
  expectedCost?: string;
  expectedUnit?: string;
  difference?: string;
  priceSource?: 'channel' | 'library' | 'catalog';
  priceReason?: 'unpriced' | 'usage' | 'unit';
  billing?: {
    provider: 'usage' | 'newapi' | 'sub2api';
    amount: string;
    unit: 'USD' | 'CNY' | 'quota' | 'unknown';
    source: 'newapi_log' | 'newapi_window' | 'sub2api_window' | 'usage_window';
  };
}

const supportedHTTP = new Set(['openai/chat_completions', 'openai/responses', 'anthropic/messages', 'gemini/contents']);

export function measurementFormats(channel: Channel, model: string) {
  const restriction = channel.settings?.modelProtocols?.find(rule => rule.model === model && rule.enabled !== false);
  return endpointInventory(channel).flatMap(({ endpoint, inactive }) => {
    const format = endpoint.apiFormat;
    return !inactive && supportedHTTP.has(format) && (!restriction || restriction.apiFormats.includes(format)) ? [format] : [];
  });
}

// Auth slots follow ChannelCredentials.GetAllAPIKeys, including legacy keys.
// Never renumber the slots after filtering disabled entries.
export function availableKeySlots(channel: Channel) {
  const { credentials } = channel;
  if (!credentials || credentials.isOAuth || channel.type === 'gemini_vertex' || channel.settings?.realtime?.enabled ||
      (channel.status !== 'enabled' && channel.status !== 'disabled')) return [];
  const keys = [...(credentials.apiKey ? [credentials.apiKey] : []), ...(credentials.apiKeys ?? [])];
  return keys.flatMap((key, index) => !key?.trim() || channel.disabledAPIKeys?.some(item =>
    item.key === key && !(item.expiresAt && Date.parse(item.expiresAt) < Date.now())) ? [] : [index]);
}

export function applicableLimit(result: ProbeResult) {
  const value = result.declared;
  if (!result.success || result.limited || result.queued || result.reason || !value ||
    !Number.isSafeInteger(value) || value < 1 || value > 100000) return;
  return value;
}

export function costComparison(result: ProbeResult) {
  const ledger = result.success && result.billing?.amount ? result.billing : undefined;
  const exact = ledger?.source === 'newapi_log';
  const comparable = !!ledger && (ledger.unit === 'USD' || ledger.unit === 'CNY')
    && ledger.unit === result.expectedUnit && result.expectedCost != null && !result.priceReason;
  return { ledger, exact, difference: comparable ? result.difference : undefined };
}

export const tokenRows = [
  { itemCode: 'prompt_tokens', usage: 'inputTokens', label: 'probe.review.input' },
  { itemCode: 'completion_tokens', usage: 'outputTokens', label: 'price.itemCodes.completion_tokens' },
  { itemCode: 'prompt_cached_tokens', usage: 'cacheReadTokens', label: 'channels.dialogs.fetchModels.cacheRead' },
  { itemCode: 'prompt_write_cached_tokens', usage: 'cacheWriteTokens', label: 'channels.dialogs.fetchModels.cacheWrite' },
] as const;

// A rate preview must never silently flatten a time schedule, tier, or
// cache-write TTL. The final bill is computed by the gateway with the
// observed usage and its selected pricing policy.
export function previewRates(price?: ModelPrice | null) {
  return tokenRows.map(row => {
    const item = price?.items.find(entry => entry.itemCode === row.itemCode);
    const flat = !price?.schedule?.overrides?.length && !item?.promptWriteCacheVariants?.length
      && item?.pricing.mode === 'usage_per_unit' && item.pricing.usagePerUnit != null;
    return { ...row, rate: flat ? String(item.pricing.usagePerUnit) : undefined };
  });
}
