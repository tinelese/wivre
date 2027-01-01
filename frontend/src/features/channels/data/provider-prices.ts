import type { ModelPrice } from './schema';

type Offer = { id: string; pricing?: ModelPrice | null };

// Keep per-million prices in decimal notation, including very small cache
// charges. No guessed exchange rate, floating-point rounding or fallback to 0.
function positiveDecimal(value: unknown) {
  const text = String(value ?? '').trim();
  if (!/^\d{1,24}(?:\.\d{1,24})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const integer = BigInt(whole + fraction);
  return integer > BigInt(0) ? { integer, scale: fraction.length } : null;
}

export function validQuoteRate(value: string) {
  return positiveDecimal(value) !== null;
}

function convert(price: ModelPrice, exchange: string): ModelPrice | null {
  const rate = positiveDecimal(exchange);
  if (!rate || price.schedule) return null;
  const multiply = (value: unknown) => {
    const amount = positiveDecimal(value);
    if (!amount) return null;
    const scale = rate.scale + amount.scale;
    const digits = String(rate.integer * amount.integer).padStart(scale + 1, '0');
    const unit = scale ? (digits.slice(0, -scale) + '.' + digits.slice(-scale)).replace(/0+$/, '').replace(/\.$/, '') : digits;
    return positiveDecimal(unit) ? unit : null;
  };
  const items: ModelPrice['items'] = [];
  const seen = new Set<string>();
  for (const item of price.items) {
    if (seen.has(item.itemCode)) return null;
    seen.add(item.itemCode);
    const copy = { ...item };
    const variants = item.promptWriteCacheVariants;
    if (variants?.length) {
      if (item.itemCode !== 'prompt_write_cached_tokens') return null;
      const codes = new Set<string>();
      copy.promptWriteCacheVariants = [];
      for (const variant of variants) {
        if (codes.has(variant.variantCode) || variant.pricing.mode !== 'usage_per_unit') return null;
        codes.add(variant.variantCode);
        const unit = multiply(variant.pricing.usagePerUnit);
        if (!unit) return null;
        copy.promptWriteCacheVariants.push({ ...variant, pricing: { ...variant.pricing, usagePerUnit: unit } });
      }
    }
    // Multiple cache lifetimes can have distinct prices without a safe aggregate.
    if (!variants?.length || item.pricing.mode) {
      if (item.pricing.mode !== 'usage_per_unit') return null;
      const unit = multiply(item.pricing.usagePerUnit);
      if (!unit) return null;
      copy.pricing = { ...item.pricing, usagePerUnit: unit };
    }
    items.push(copy);
  }
  return seen.has('prompt_tokens') && seen.has('completion_tokens') ? { items } : null;
}

// Never overwrite a custom rate, select an approximate model ID, promote an
// incomplete rate to a zero, or choose between duplicate catalog entries.
export function missingProviderPrices(models: string[], offers: Offer[], overrides: Set<string>, exchange = '1') {
  const index = new Map<string, ModelPrice | null>();
  for (const { id, pricing } of offers) index.set(id, index.has(id) ? null : pricing ?? null);
  return [...new Set(models)].flatMap(modelId => {
    const offer = index.get(modelId);
    if (!offer || overrides.has(modelId)) return [];
    const price = convert(offer, exchange);
    return price ? [{ modelId, price }] : [];
  });
}
