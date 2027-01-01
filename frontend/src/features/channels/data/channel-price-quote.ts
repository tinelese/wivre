import { z } from 'zod';
import { apiRequest } from '@/lib/api-client';
import { modelPriceSchema, type Channel } from './schema';
import { providerPriceSources, quoteReasons, type QuoteReason } from './provider-prices';

const providerQuoteSchema = z.object({
  source: z.enum([...providerPriceSources, 'mixed', 'none']),
  reason: z.enum(quoteReasons).optional(),
  models: z.array(z.object({
    id: z.string().min(1),
    source: z.enum(providerPriceSources),
    // Keep the ID even on a malformed price so a duplicate cannot win.
    pricing: modelPriceSchema.nullable().catch(null),
  })),
}).refine(result => result.models.every(row => result.source === 'mixed' || row.source === result.source));

export async function requestChannelPrices(channel: Pick<Channel, 'id' | 'updatedAt'>, models: string[], signal: AbortSignal) {
  const response = await apiRequest<unknown>('/admin/channel-prices', {
    method: 'POST',
    requireAuth: true,
    signal,
    body: { channelID: channel.id, revision: channel.updatedAt, models },
  });
  return providerQuoteSchema.parse(response);
}

export function quoteFailure(error: unknown): QuoteReason {
  const status = error && typeof error === 'object' && 'status' in error ? error.status : null;
  if (status === 409) return 'changed';
  if (status === 401 || status === 403) return 'forbidden';
  return 'unavailable';
}
