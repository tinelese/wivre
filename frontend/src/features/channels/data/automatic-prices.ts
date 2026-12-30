import { useQuery } from '@tanstack/react-query';
import { graphqlRequest } from '@/gql/graphql';
import type { ModelPrice } from './schema';

export type PriceLink = {
  modelID: string;
  referenceModel: string;
  provider: string;
  source: 'library' | 'catalog' | 'currency' | 'unmatched';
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
    queryFn: async () => {
      const response = await graphqlRequest<{ automaticChannelPrices: PriceLink[] }>(automaticPrices, { channelId });
      return response.automaticChannelPrices;
    },
  });
}
