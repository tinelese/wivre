import { createFileRoute } from '@tanstack/react-router';
import { RouteGuard } from '@/components/route-guard';
import ChannelsManagement from '@/features/channels';

function ProtectedChannels() {
  return (
    <RouteGuard requiredScopes={['read_channels']} scopeLevel="system">
      <ChannelsManagement />
    </RouteGuard>
  );
}

export const Route = createFileRoute('/_authenticated/channels/')({
  validateSearch: (search: Record<string, unknown>): { channel?: string } => ({
    channel: typeof search.channel === 'string' && search.channel.length <= 200 ? search.channel : undefined,
  }),
  component: ProtectedChannels,
});
