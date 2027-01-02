import { apiRequest } from '@/lib/api-client';
import type { ChannelTool } from './channel-tools';
import type { BillingProvider, ProbeResult, ProbeTarget } from './probe-evidence';

export { availableKeySlots } from './probe-evidence';
export type { BillingProvider, ProbeResult, ProbeTarget } from './probe-evidence';

// Tools opened from a compact row can use normal credential selection.
// For a pinned key send only its original numeric index and saved revision.
export function runChannelProbe(channel: ProbeTarget, kind: ChannelTool | 'concurrency' | 'billing', model: string,
  keyIndex?: number, signal?: AbortSignal, options: { target?: number; provider?: BillingProvider; apiFormat?: string } = {}) {
  return apiRequest<ProbeResult>('/admin/channel-probes', {
    method: 'POST', requireAuth: true, signal,
    body: { channelID: channel.id, revision: channel.updatedAt, kind, model, keyIndex, ...options },
  });
}
