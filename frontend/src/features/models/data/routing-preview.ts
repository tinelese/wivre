import type { RoutingTier } from '@/features/channels/data/schema';
import type { ModelChannelConnection } from './models';

const tierOrder: Record<RoutingTier, number> = { preferred: 0, standard: 1, fallback: 2 };

// Show only the static ordering. We cannot know request-time quota, affinity,
// the active API key's overrides or which channel is next in the rotation.
// Sort peers by name so the backend's weight sort never implies a selection.
export function comparePreviewChannels(a: ModelChannelConnection, b: ModelChannelConnection) {
  return Number(a.channel.status !== 'enabled') - Number(b.channel.status !== 'enabled')
    || tierOrder[a.channel.policies?.routingTier ?? 'standard'] - tierOrder[b.channel.policies?.routingTier ?? 'standard']
    || a.priority - b.priority
    || a.channel.name.localeCompare(b.channel.name);
}
