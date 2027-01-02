import assert from 'node:assert/strict';
import test from 'node:test';
import { applicableLimit, availableKeySlots, costComparison, measurementFormats, previewRates } from './probe-evidence.ts';

test('client overlap never becomes a provider limit or a suggested setting', () => {
  const peak = { success: true, target: 10, observed: 10, overlap: 10, succeeded: 10 };
  assert.equal(applicableLimit(peak), undefined);
  assert.equal(applicableLimit({ ...peak, measured: 5, queued: true, reason: 'queued' }), undefined);
  assert.equal(applicableLimit({ ...peak, measured: 10 }), undefined);
  assert.equal(applicableLimit({ ...peak, declared: 6 }), 6);
  for (const extra of [{ limited: 1 }, { success: false }, { queued: true }, { reason: 'concurrency_unknown' },
    { declared: 0 }, { declared: -1 }, { declared: 2.1 }, { declared: 100001 }]) {
    assert.equal(applicableLimit({ ...peak, declared: 6, ...extra }), undefined);
  }
});

test('slot identity survives disabled keys, expiry, legacy keys and unavailable credentials', () => {
  const channel = {
    status: 'disabled', type: 'openai',
    credentials: { apiKey: 'legacy', apiKeys: ['off', 'ok', '', 'expired'] },
    disabledAPIKeys: [{ key: 'off' }, { key: 'expired', expiresAt: '2020-01-01T00:00:00Z' }],
  };
  assert.deepEqual(availableKeySlots(channel), [0, 2, 4]);
  for (const inactive of [{ status: 'archived' }, { type: 'gemini_vertex' }, { credentials: { isOAuth: true } },
    { credentials: undefined }, { settings: { realtime: { enabled: true } } }]) {
    assert.deepEqual(availableKeySlots({ ...channel, ...inactive }), []);
  }
});

test('format choices respect model restrictions, transports and enabled Realtime', () => {
  const channel = {
    baseURL: 'https://example.invalid/v1',
    defaultEndpoints: ['openai/chat_completions', 'openai/embeddings', 'openai/responses-ws'].map(apiFormat => ({ apiFormat })),
    endpoints: [{ apiFormat: 'anthropic/messages' }, { apiFormat: 'openai/responses', transport: 'websocket' }],
    settings: { modelProtocols: [{ model: 'pinned', apiFormats: ['anthropic/messages'] }] },
  };
  assert.deepEqual(measurementFormats(channel, 'free'), ['openai/chat_completions', 'anthropic/messages']);
  assert.deepEqual(measurementFormats(channel, 'pinned'), ['anthropic/messages']);
  assert.deepEqual(measurementFormats({ ...channel, settings: { realtime: { enabled: true } } }, 'free'), []);
});

test('only attributable same-unit charges can be compared, including genuine zero costs', () => {
  const bill = { provider: 'newapi', source: 'newapi_log', amount: '0', unit: 'USD' };
  const row = { success: true, billing: bill, difference: '-0.000068', expectedCost: '0.000068', expectedUnit: 'USD' };
  assert.deepEqual(costComparison(row), { ledger: bill, difference: '-0.000068', exact: true });
  for (const source of ['newapi_window', 'sub2api_window', 'usage_window']) {
    const observed = costComparison({ ...row, billing: { ...bill, source, amount: '0.000068' }, difference: '0' });
    assert.equal(observed.exact, false);
    assert.equal(observed.difference, '0');
  }
  for (const override of [{ success: false }, { expectedUnit: 'CNY' }, { expectedCost: undefined }, { priceReason: 'unit' },
    { billing: undefined }, { billing: { ...bill, unit: 'unknown' } }, { billing: { ...bill, unit: 'quota' } }]) {
    assert.equal(costComparison({ ...row, ...override }).difference, undefined);
  }
});

test('saved tariff preview does not flatten schedules, missing prices, tiers or cache-write variants', () => {
  const items = [
    { itemCode: 'prompt_tokens', pricing: { mode: 'usage_per_unit', usagePerUnit: 0 } },
    { itemCode: 'completion_tokens', pricing: { mode: 'usage_tiered' } },
    { itemCode: 'prompt_cached_tokens', pricing: { mode: 'usage_per_unit', usagePerUnit: '0.000001' } },
    { itemCode: 'prompt_write_cached_tokens', pricing: { mode: 'usage_per_unit', usagePerUnit: 4 }, promptWriteCacheVariants: [{}] },
  ];
  const rates = price => previewRates(price).map(row => row.rate);
  assert.deepEqual(rates({ items }), ['0', undefined, '0.000001', undefined]);
  assert.deepEqual(rates({ items, schedule: { overrides: [{}] } }), rates(null));
});
