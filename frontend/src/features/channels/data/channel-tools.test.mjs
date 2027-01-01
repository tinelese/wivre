import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CHANNEL_TOOLS,
  describeChannelTools,
  isChannelToolFormat,
  isSuccessfulProtocolProbe,
} from './channel-tools.ts';

const now = Date.parse('2026-12-31T00:00:00Z');
const revision = '2026-12-29T10:00:00Z';
const search = 'openai/search';
const alpha = 'openai/alpha_search';
const generate = 'openai/image_generation';
const edit = 'openai/image_edit';
const channel = {
  id: 'channel-a',
  type: 'codex',
  updatedAt: revision,
  status: 'enabled',
  policies: { webSearch: 'native', imageGeneration: 'native', supportsWebSearch: true },
  settings: {},
  supportedModels: ['gpt-image-2', 'gpt-5-search-api'],
  defaultEndpoints: ['openai/responses', search, 'openai/responses-ws', alpha, generate, edit].map((apiFormat) => ({ apiFormat })),
  endpoints: [{ apiFormat: search }],
};

const sample = { source: 'probe', modelID: 'sample', observedAt: new Date(now).toISOString(), statusCode: 200, state: 'confirmed' };
function describe(tools = {}, overrides = {}, reason = 'unverified') {
  return describeChannelTools({ ...channel, ...overrides }, { id: channel.id, updatedAt: revision, tools }, reason);
}
function states(tools, overrides) {
  return describe(tools, overrides).map(info => info.state);
}

test('only a matching, explicit probe verifies a tool', () => {
  const success = { ...sample, format: search };
  const row = { id: channel.id, updatedAt: revision, tools: { search: success } };
  assert.equal(describeChannelTools(channel, row, 'unverified', 'other-model')[0].state, 'unknown');
  assert.equal(describeChannelTools(channel, row, 'unverified', 'sample')[0].state, 'confirmed');
  assert.deepEqual(states({ search: success }), ['confirmed', 'unknown', 'unknown', 'unknown']);
  assert.equal(describe({ search: { ...success, source: 'execution' } })[0].state, 'unknown');
  assert.equal(describe({ search: { ...success, format: alpha } })[0].state, 'unknown');
  assert.equal(describe({ search: success }, {updatedAt: new Date(now).toISOString()})[0].reason, 'configChanged');
  assert.equal(describe({ search: success }, {}, 'noPermission')[0].state, 'unknown');
  assert.deepEqual(describe()[0].customFormats, [search]);
  assert.deepEqual(describe().map(item => item.tool), CHANNEL_TOOLS);
  assert.ok(isChannelToolFormat(generate));
  assert.ok(isChannelToolFormat(edit));
  assert.ok(!isChannelToolFormat('gemini/contents'));
});

test('channel policy takes precedence over individual probe outcomes', () => {
  const all = Object.fromEntries(CHANNEL_TOOLS.map(tool => [tool, { ...sample, format: 'openai/' + tool }]));
  const disabled = CHANNEL_TOOLS.map(() => 'disabled');
  assert.deepEqual(states(all, { status: 'disabled' }), disabled);
  assert.deepEqual(states(all, { settings: { realtime: { enabled: true } } }), disabled);
  assert.deepEqual(states(all, { policies: { codexMemory: 'only' } }), disabled);
  assert.deepEqual(states(all, { settings: { codexSearchOnly: true } }), ['confirmed','disabled','disabled','disabled']);
  assert.deepEqual(states(all, { policies: { webSearch: 'mcp_only', imageGeneration: 'other_channels' } }), ['disabled','confirmed','disabled','disabled']);
});

test('verification requires a user action, never request history or polling', () => {
  const component = readFileSync(new URL('../components/channel-tools.tsx', import.meta.url), 'utf8');
  assert.match(component, /hasSystemScope\('write_channels'\)/);
  assert.match(component, /onClick=\{\(\) => verify\.mutate/);
  assert.doesNotMatch(component, /ChannelToolHistory|read_requests|refetchInterval|graphqlRequest/);
});

test('manual route detection cannot promote rate limits, rejected payloads or absent status codes', () => {
  const response = { supported: true, reason: 'supported', apiFormat: 'openai/responses', statusCode: 200 };
  assert.equal(isSuccessfulProtocolProbe(response), true);
  for (const statusCode of [undefined, null, 0, 199, 300, 400, 401, 403, 404, 422, 429, 503]) {
    assert.equal(isSuccessfulProtocolProbe({ ...response, statusCode }), false);
  }
  assert.equal(isSuccessfulProtocolProbe({ ...response, supported: false }), false);
  assert.equal(isSuccessfulProtocolProbe({ ...response, reason: 'rate_limited' }), false);
});

test('primary protocol is selected by identity while tool overrides and stale-edit checks are preserved', () => {
  const source = readFileSync(new URL('../components/channels-endpoints-dialog.tsx', import.meta.url), 'utf8');
  assert.match(source, /readOnly && ep\.apiFormat === primaryFormat/);
  assert.doesNotMatch(source, /readOnly && index === 0/);
  assert.match(source, /CHANNEL_CONFIGS\[channel\.type\]\?\.apiFormat/);
  assert.match(source, /readOnly \? endpoints\.filter\(\(ep\) => !isChannelToolFormat\(ep\.apiFormat\)\) : endpoints/);
  assert.match(source, /<ChannelToolsPanel channel=\{channel\}/);
  assert.match(source, /<EndpointTable endpoints=\{savedEndpoints\}>/);
  assert.match(source, /expectedUpdatedAt: initialChannel\.updatedAt/);
  assert.match(source, /if \(version !== probeVersion\.current\) return/);
  assert.match(source, /isSuccessfulProtocolProbe\(result\) && isRelayProtocol\(result\.apiFormat\)/);
});
