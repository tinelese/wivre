import type { ModelPrice } from './schema';

type Offer = { id: string; pricing?: ModelPrice | null };

// Never overwrite a custom rate, select an approximate model ID, promote an
// incomplete rate to a zero, or choose between duplicate catalog entries.
export function missingProviderPrices(models: string[], offers: Offer[], overrides: Set<string>) {
  const index = new Map<string, ModelPrice | null>();
  for (const { id, pricing } of offers) index.set(id, index.has(id) ? null : pricing ?? null);
  return [...new Set(models)].flatMap(modelId => {
    const price = index.get(modelId);
    if (!price || overrides.has(modelId)) return [];
    const complete = ['prompt_tokens', 'completion_tokens'].every(code => {
      const rate = price.items.find(item => item.itemCode === code)?.pricing;
      const value = Number(rate?.usagePerUnit);
      return rate?.mode === 'usage_per_unit' && Number.isFinite(value) && value > 0;
    });
    return complete ? [{ modelId, price }] : [];
  });
}
