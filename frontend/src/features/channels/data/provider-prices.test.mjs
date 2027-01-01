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

test('conversion requires a confirmed positive rate and keeps precise decimal text', () => {
  const unit = (itemCode, usagePerUnit) => ({ itemCode, pricing: { mode: 'usage_per_unit', usagePerUnit } });
  const items = [unit('prompt_tokens', '1.25'), unit('completion_tokens', '2.50'), unit('prompt_cached_tokens', '0.0000001')];
  const offers = [{id:'priced', pricing:{items}}];
  const quote = rate => missingProviderPrices(['priced'], offers, new Set(), rate);
  for (const rate of ['', '-1', '0', 'NaN', 'Infinity', '0.0', '1e9', '2,000']) assert.deepEqual(quote(rate), []);
  assert.deepEqual(quote('7.1')[0].price.items.map(row => row.pricing.usagePerUnit), ['8.875','17.75','0.00000071']);
  assert.equal(items[1].pricing.usagePerUnit, '2.50');
  offers[0].pricing.items = [...items, items[0]];
  assert.deepEqual(quote('7.1'), []);
  offers[0].pricing.items = [...items.slice(0, 2), unit('prompt_cached_tokens', '0')];
  assert.deepEqual(quote('1'), []);
});

test('cache lifetimes are converted separately and never invent a generic price', () => {
  const pricing = usagePerUnit => ({mode: 'usage_per_unit', usagePerUnit});
  const items = [
    {itemCode: 'prompt_tokens', pricing: pricing('1')},
    {itemCode: 'completion_tokens', pricing: pricing('2')},
    {itemCode: 'prompt_write_cached_tokens', pricing: {mode: ''}, promptWriteCacheVariants: [
      {variantCode: 'five_min', pricing: pricing('1.25')},
      {variantCode: 'one_hour', pricing: pricing('2.5')},
    ]},
  ];
  const [quote] = missingProviderPrices(['a'], [{id:'a', pricing:{items}}], new Set(), '3');
  const write = quote.price.items.at(-1);
  assert.deepEqual(write.pricing, {mode: ''});
  assert.deepEqual(write.promptWriteCacheVariants.map(v=>v.pricing.usagePerUnit), ['3.75', '7.5']);
});
