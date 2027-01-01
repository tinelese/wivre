import assert from 'node:assert/strict';
import test from 'node:test';
import { missingProviderPrices, providerPriceDrafts, referencePriceDraft } from './provider-prices.ts';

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

test('mixed catalog drafts retain source only for exact, unique and still missing IDs', () => {
  const unit = (itemCode, usagePerUnit) => ({itemCode, pricing:{mode:'usage_per_unit', usagePerUnit}});
  const pricing = {items:[unit('prompt_tokens','1.25'), unit('completion_tokens','6')]};
  const offers = [
    {id:'B', source:'sub2api', pricing},
    {id:'A', source:'new_api', pricing},
    {id:'C', source:'models', pricing},
    {id:'D', source:'new_api', pricing},
    {id:'D', source:'models', pricing:null},
    {id:'e', source:'models', pricing},
    {id:'custom', source:'sub2api', pricing},
    {id:'A-extra', source:'new_api', pricing},
  ];
  const drafts = exchange => providerPriceDrafts(['A','A','B','C','D','E','custom'], offers, new Set(['custom']), exchange);
  assert.deepEqual(drafts(''), []);
  assert.deepEqual(drafts('2').map(row => [row.modelId, row.origin, row.price.items[0].pricing.usagePerUnit]), [
    ['A','new_api','2.5'], ['B','sub2api','2.5'], ['C','models','2.5'],
  ]);
});

test('catalog imports reject conflicting charge modes and unrelated units even with a complete input/output pair', () => {
  const unit = (itemCode, usagePerUnit) => ({itemCode, pricing:{mode:'usage_per_unit', usagePerUnit}});
  const input = unit('prompt_tokens', '2');
  const output = unit('completion_tokens', '4');
  for (const items of [
    [{...input, pricing:{...input.pricing, flatFee:'8'}}, output],
    [input, {...output, pricing:{...output.pricing, usageTiered:{tiers:[]}}}],
    [input, output, unit('realtime_translation_audio_samples', '1')],
    [input, unit('completion_tokens', ['3'])],
    [input, output, {itemCode:'prompt_write_cached_tokens', pricing:{mode:'',usagePerUnit:'3'},
      promptWriteCacheVariants:[{variantCode:'five_min',pricing:input.pricing}]}],
  ]) {
    assert.deepEqual(missingProviderPrices(['a'], [{id:'a',pricing:{items}}], new Set()), []);
  }
});

test('reference drafts require explicit fixed same-ID rates and never apply a second currency conversion', () => {
  const items = ['prompt_tokens','completion_tokens'].map(itemCode => ({
    itemCode, pricing:{mode:'usage_per_unit', usagePerUnit:'0.000000875'},
  }));
  const link = {modelID:'A', referenceModel:'A', source:'catalog', contextThresholds:[], price:{items}};
  for (const source of ['library','catalog']) {
    assert.deepEqual(referencePriceDraft({...link, source}), {modelId:'A', origin:'reference', price:{items}});
  }
  for (const patch of [
    {price:null}, {price:{items:items.slice(0,1)}}, {referenceModel:'a'}, {contextThresholds:[200000]},
    {source:'peak'}, {source:'offPeak'}, {source:'currency'}, {price:{items,schedule:{timezone:'UTC'}}},
  ]) {
    assert.deepEqual(referencePriceDraft({...link, ...patch}), {modelId:'A',price:null});
  }
});
