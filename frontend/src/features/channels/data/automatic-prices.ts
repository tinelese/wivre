import { useQuery } from '@tanstack/react-query';
import { graphqlRequest } from '@/gql/graphql';
import type { ModelPrice } from './schema';

export type PriceLink = {
  modelID: string;
  referenceModel: string;
  provider: string;
  source: 'library' | 'catalog' | 'currency' | 'unmatched' | 'calendar' | 'peak' | 'offPeak';
  contextThresholds: number[];
  price: ModelPrice | null;
};

const automaticPrices = `
  query AutomaticChannelPrices($channelId: ID!) {
    automaticChannelPrices(channelId: $channelId) {
      modelID referenceModel provider source contextThresholds
      price { items { itemCode pricing { mode usagePerUnit } } }
    }
  }
`;

export function useAutomaticPrices(channelId?: string) {
  return useQuery({
    queryKey: ['automatic-channel-prices', channelId],
    enabled: !!channelId,
    // Keep a visible time-of-day quote current. Never wake hidden dialogs
    // or poll for static references.
    refetchInterval: query => {
      if (!query.state.data?.some(row => row.source === 'peak' || row.source === 'offPeak')) return false;
      const now = new Date();
      const next = [1, 4, 6, 10, 25].find(hour => hour > now.getUTCHours()) ?? 25;
      const boundary = new Date(now);
      boundary.setUTCHours(next, 0, 0, 0);
      return Math.max(1000, boundary.getTime() - now.getTime() + 500);
    },
    queryFn: async () => {
      const response = await graphqlRequest<{ automaticChannelPrices: PriceLink[] }>(automaticPrices, { channelId });
      return response.automaticChannelPrices;
    },
  });
}
