import { apiRequest } from '@/lib/api-client';
import type { ChannelTool } from './channel-tools';
import type { Channel } from './schema';

interface ProbeResult {
  success: boolean;
  statusCode?: number;
  reason?: string;
  declared?: number;
  observed?: number;
  requests?: number;
}

export function runChannelProbe(channel: Channel, kind: ChannelTool | 'concurrency', model: string, keyIndex = 0, signal?: AbortSignal) {
  return apiRequest<ProbeResult>('/admin/channel-probes', {
    method: 'POST', requireAuth: true, signal,
    body: { channelID: channel.id, revision: channel.updatedAt, kind, model, keyIndex },
  });
}
