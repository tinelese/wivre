import assert from 'node:assert/strict';
import test from 'node:test';
import { missingProviderPrices } from './provider-prices.ts';

test('provider prices require exact unique IDs, complete pairs and no manual price', () => {
  const item = (itemCode, usagePerUnit) => ({ itemCode, pricing: { mode: 'usage_per_unit', usagePerUnit } });
  const pricing = { items: [item('prompt_tokens', '1.25'), item('completion_tokens', '5'), item('prompt_cached_tokens', '0.1')] };
  const offers = ['a','a-2','manual','duplicate','duplicate','other'].map(id => ({ id, pricing }));
  offers.push({ id: 'partial', pricing: { items: pricing.items.slice(0, 1) } });
  offers.push({ id: 'invalid', pricing: { items: [pricing.items[0], item('completion_tokens', 'NaN')] } });
  const result = missingProviderPrices(['a','a','A-2','manual','duplicate','partial','invalid','unlisted'], offers, new Set(['manual']));
  assert.deepEqual(result, [{ modelId: 'a', price: pricing }]);
});
