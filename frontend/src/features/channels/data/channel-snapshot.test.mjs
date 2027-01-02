import assert from 'node:assert/strict';
import test from 'node:test';
import { loadChannelSchema } from './load-channel-schema.mjs';

await loadChannelSchema();
const { channelSnapshot, restoreOnlyChannels } = await import('./channel-snapshot.ts');
const base = {
  version: '1.4', timestamp: '2027-01-01T00:00:00Z',
  channels: Array.from({ length: 85 }, (_, i) => ({
    name: 'test-' + i, type: i === 80 ? 'codex' : 'openai', base_url: 'https://example.invalid/v1',
    status: ['enabled', 'disabled', 'archived'][i % 3],
    credentials: i === 80 ? { oauth: { access_token: 'fixture-access', refresh_token: 'fixture-refresh' } } : { apiKeys: ['fixture-a', 'fixture-b'] },
    supported_models: ['fixture'], default_test_model: 'fixture', ordering_weight: i,
    settings: { proxy: { type: 'http', url: 'http://proxy.invalid', password: 'fixture-proxy' } },
    policies: { stream: 'forbid' }, endpoints: [{ api_format: 'openai/chat_completions', path: '/custom' }],
    edges: {}, remark: 'fixture-note',
  })),
  channel_model_prices: [{ channel_name: 'test-0', model_id: 'fixture', reference_id: 'fixture-price' }],
};

test('owner backup keeps all 85 channels and prices while dropping history and project keys', async () => {
  const { rows, prices, file } = channelSnapshot(JSON.stringify({ ...base, api_keys: [{}], projects: [{}],
    models: [{}], usage_logs: [{}], usage_requests: [{}], system_configs: [{}] }));
  assert.equal(rows.length, 85);
  assert.equal(rows[80].oauth, true);
  assert.equal(rows[0].count, 2);
  assert.equal(rows[0].unknownDisabled, true);
  assert.equal(prices, 1);
  assert.deepEqual(JSON.parse(await file.text()), base);
  assert.doesNotMatch(JSON.stringify(rows), /fixture-|credentials|password/);
  assert.deepEqual(Object.entries(restoreOnlyChannels).filter(([,v]) => v === true).map(([k]) => k), ['includeChannels','includeModelPrices']);
  assert.equal(restoreOnlyChannels.channelConflictStrategy, 'error');
});
test('never turn a partial or masked export into a complete backup', () => {
  for (const patch of [{ credentials: null }, { credentials: { apiKeys: ['****'] } }, { edges: { requests: [{}] } }, { status: 'other' }]) {
    assert.throws(() => channelSnapshot(JSON.stringify({ ...base, channels: [{ ...base.channels[0], ...patch }] })));
  }
  assert.throws(() => channelSnapshot(JSON.stringify({ ...base, channels: [base.channels[0],base.channels[0]] })));
  assert.throws(() => channelSnapshot(JSON.stringify({ ...base, channels: [base.channels[1]] })));
  assert.throws(() => channelSnapshot(JSON.stringify({ format:'wivre.channels', version:1, channels:base.channels })));
});
