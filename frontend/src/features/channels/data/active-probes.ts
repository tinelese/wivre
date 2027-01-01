import { apiRequest } from '@/lib/api-client';
import type { ChannelTool } from './channel-tools';
import type { Channel } from './schema';

export type BillingProvider = 'newapi' | 'sub2api';
export type ProbeTarget = Pick<Channel, 'id' | 'updatedAt'>;

export interface ProbeResult {
  success: boolean;
  statusCode?: number;
  reason?: string;
  declared?: number;
  observed?: number;
  requests?: number;
  target?: number;
  succeeded?: number;
  overlap?: number;
  limited?: number;
  billing?: {
    provider: BillingProvider;
    amount: string;
    unit: 'USD' | 'quota';
    source: 'newapi_log' | 'sub2api_window';
  };
}

// The server resolves credentials using the saved revision and numeric key slot.
export function runChannelProbe(channel: ProbeTarget, kind: ChannelTool | 'concurrency' | 'billing', model: string, keyIndex = 0,
  signal?: AbortSignal, options: { target?: number; provider?: BillingProvider } = {}) {
  return apiRequest<ProbeResult>('/admin/channel-probes', {
    method: 'POST', requireAuth: true, signal,
    body: { channelID: channel.id, revision: channel.updatedAt, kind, model, keyIndex, ...options },
  });
}

export function availableKeySlots(channel: Channel) {
  const { credentials } = channel;
  if (!credentials || credentials.isOAuth || channel.type === 'gemini_vertex' || channel.settings?.realtime?.enabled ||
      (channel.status !== 'enabled' && channel.status !== 'disabled')) return [];
  const keys = [...(credentials.apiKey ? [credentials.apiKey] : []), ...(credentials.apiKeys ?? [])];
  return keys.flatMap((key, index) => !key?.trim() || channel.disabledAPIKeys?.some(item =>
    item.key === key && !(item.expiresAt && Date.parse(item.expiresAt) < Date.now())) ? [] : [index]);
}
