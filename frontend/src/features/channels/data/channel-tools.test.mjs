import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CHANNEL_TOOLS,
  CHANNEL_TOOL_HISTORY_QUERY,
  TOOL_BATCH_SIZE,
  TOOL_HISTORY_DAYS,
  channelToolBatches,
  collectToolObservations,
  describeChannelTools,
  isChannelToolFormat,
  isSuccessfulProtocolProbe,
  toolHistoryVariables,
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

function execution(format, extra = {}) {
  return {
    channelID: channel.id,
    createdAt: '2026-12-30T16:00:00Z',
    modelID: 'mapped-model',
    status: 'completed',
    responseStatusCode: null,
    format,
    ...extra,
    request: {
      channelID: channel.id,
      createdAt: '2026-12-30T15:59:59Z',
      format,
      status: 'completed',
      source: 'api',
      ...extra.request,
    },
  };
}

function observations(groups, updatedAt = revision) {
  const node = { id: channel.id, updatedAt };
  for (const tool of CHANNEL_TOOLS) {
    node[tool] = { edges: (groups[tool] ?? []).map((item) => ({ node: item })) };
  }
  return collectToolObservations({ channels: { edges: [{ node }] } }, now).get(channel.id);
}

function describe(groups = {}, overrides = {}, reason = 'unverified') {
  return describeChannelTools({ ...channel, ...overrides }, observations(groups), reason, now);
}

function states(groups, overrides) {
  return describe(groups, overrides).map((item) => item.state);
}

test('declarations, model names and native routing never verify the four independent tools', () => {
  const tools = describe();
  assert.deepEqual(tools.map((info) => info.tool), ['search', 'alpha_search', 'image_generation', 'image_edit']);
  assert.deepEqual(tools[0].customFormats, [search]);
  assert.deepEqual(tools[0].configuredFormats, []);
  assert.deepEqual(tools[1].configuredFormats, [alpha]);
  assert.ok(tools.every((info) => info.state === 'unknown' && info.source === 'none'));
  assert.deepEqual(
    channel.defaultEndpoints.filter((ep) => !isChannelToolFormat(ep.apiFormat)).map((ep) => ep.apiFormat),
    ['openai/responses', 'openai/responses-ws']
  );
  for (const format of ['openai/chat_completions', 'openai/embeddings', 'gemini/contents', 'gemini/interactions']) {
    assert.equal(isChannelToolFormat(format), false);
  }
});

test('search cannot confirm Alpha Search or vice versa', () => {
  assert.deepEqual(states({ search: [execution(search)] }), ['confirmed', 'unknown', 'unknown', 'unknown']);
  const tools = describe({ alpha_search: [execution(alpha)] });
  assert.equal(tools[0].state, 'unknown');
  assert.equal(tools[1].state, 'confirmed');
  assert.equal(tools[1].format, alpha);
  assert.equal(tools[1].modelID, 'mapped-model');
  assert.equal(tools[1].observedAt, '2026-12-30T16:00:00Z');
  assert.equal(describe({ search: [execution(alpha)] })[0].state, 'unknown');
  assert.equal(describe({ search: [execution(search, { format: alpha })] })[0].state, 'unknown');
});

test('generation and editing are verified by inbound operation even on a shared image adapter', () => {
  assert.deepEqual(states({ image_generation: [execution(generate)] }), ['unknown', 'unknown', 'confirmed', 'unknown']);
  assert.deepEqual(states({ image_edit: [execution(edit)] }), ['unknown', 'unknown', 'unknown', 'confirmed']);
  for (const format of ['modelscope/image_generation', 'gemini/contents', 'gemini/interactions']) {
    const viaSharedFormat = execution(edit, { format, request: { source: 'playground' } });
    assert.deepEqual(states({ image_edit: [viaSharedFormat], image_generation: [viaSharedFormat] }),
      ['unknown', 'unknown', 'unknown', 'confirmed']);
  }
  for (const format of ['openai/responses', 'openai/chat_completions', 'anthropic/messages', 'gemini/contents', 'gemini/interactions']) {
    assert.ok(describe({ image_generation: [execution(format)], image_edit: [execution(format)] }).every((tool) => tool.state === 'unknown'));
  }
});

test('only complete, current and matching evidence is accepted', () => {
  const sample = execution(search);
  for (const change of [
    { status: 'canceled' },
    { status: 'processing' },
    { channelID: 'other' },
    { modelID: ' ' },
    { request: { ...sample.request, source: 'test' } },
    { request: { ...sample.request, status: 'pending' } },
    { request: { ...sample.request, channelID: 'other' } },
    { request: { ...sample.request, format: 'openai/responses' } },
    { request: { ...sample.request, createdAt: revision } },
    { request: null },
    { createdAt: revision },
    { createdAt: '2026-12-28T10:00:00Z' },
    { createdAt: '2027-01-01T00:00:00Z' },
    { createdAt: 'invalid' },
    { responseStatusCode: undefined },
    { responseStatusCode: '200' },
  ]) {
    assert.equal(describe({ search: [{ ...sample, ...change }] })[0].state, 'unknown', JSON.stringify(change));
  }
  for (const responseStatusCode of [null, 200, 201, 299]) {
    assert.equal(describe({ search: [execution(search, { responseStatusCode })] })[0].state, 'confirmed');
  }
  const groups = { search: [sample] };
  assert.equal(describe(groups, { id: 'another-channel' })[0].state, 'unknown');
  assert.equal(describe(groups, { updatedAt: '2026-12-30T10:00:00Z' })[0].reason, 'configChanged');
  const expired = execution(search, { createdAt: '2026-12-23T14:00:00Z', request: { createdAt: '2026-12-23T13:59:59Z' } });
  assert.deepEqual(observations({ search: [expired] }, '2026-12-20T00:00:00Z').tools, {});
  assert.equal(describeChannelTools(channel, observations(groups), 'unverified', now + 7 * 86_400_000)[0].state, 'unknown');
});

test('latest failed call supersedes older successes and never means a disabled tool', () => {
  const old = execution(search);
  const later = { createdAt: '2026-12-30T19:00:00Z' };
  for (const error of [
    { status: 'failed' },
    { request: { status: 'failed' } },
    { status: 'failed', request: { channelID: 'retry-on-another-channel' } },
    ...[300, 400, 401, 403, 404, 429, 500, 503].map((responseStatusCode) => ({ responseStatusCode })),
  ]) {
    const latest = execution(search, { ...later, ...error });
    const result = describe({ search: [latest, old] })[0];
    assert.equal(result.state, 'failed');
    assert.equal(result.source, 'execution');
    assert.equal(result.observedAt, later.createdAt);
    assert.equal(describe({ search: [execution(search, later), { ...old, ...error }] })[0].state, 'confirmed');
  }
});

test('missing nodes, lost permissions and refetch errors cannot expose cached evidence', () => {
  for (const reason of ['noPermission', 'historyUnavailable', 'loading']) {
    const result = describe({ search: [execution(search)] }, {}, reason)[0];
    assert.equal(result.state, 'unknown');
    assert.equal(result.reason, reason);
    assert.equal(result.modelID, undefined);
  }
  assert.equal(collectToolObservations({ channels: { edges: null } }, now).size, 0);
  assert.equal(collectToolObservations({ channels: { edges: [null, { node: null }] } }, now).size, 0);
  assert.equal(describe({ search: [null, execution(search)] })[0].state, 'unknown');
  assert.deepEqual(observations({}, revision).tools, {});
});

test('routing policies override evidence and dedicated Codex search excludes Alpha Search', () => {
  const all = {
    search: [execution(search)],
    alpha_search: [execution(alpha)],
    image_generation: [execution(generate)],
    image_edit: [execution(edit)],
  };
  const none = ['disabled', 'disabled', 'disabled', 'disabled'];
  assert.deepEqual(states(all, { status: 'disabled' }), none);
  assert.deepEqual(states(all, { status: 'archived' }), none);
  assert.deepEqual(states(all, { settings: { realtime: { enabled: true } } }), none);
  assert.deepEqual(states(all, { policies: { codexMemory: 'only' } }), none);
  assert.deepEqual(states(all, { policies: { webSearch: 'mcp_only' } }), ['disabled', 'confirmed', 'confirmed', 'confirmed']);
  assert.deepEqual(states(all, { policies: { imageGeneration: 'other_channels' } }), ['confirmed', 'confirmed', 'disabled', 'disabled']);
  assert.deepEqual(states(all, { settings: { codexImageOnly: true } }), ['disabled', 'disabled', 'confirmed', 'confirmed']);
  const searchOnly = { settings: { codexSearchOnly: true } };
  assert.deepEqual(states(all, { ...searchOnly, policies: { webSearch: 'mcp_only' } }), ['confirmed', 'disabled', 'disabled', 'disabled']);
  assert.deepEqual(states(all, { ...searchOnly, policies: { webSearch: 'other_channels' } }), none);
  assert.deepEqual(states(all, { settings: { codexSearchOnly: true, codexImageOnly: true } }), ['confirmed', 'disabled', 'confirmed', 'confirmed']);
  assert.equal(describe(all, { status: 'disabled' })[0].source, 'policy');
});

test('stable, revision-sensitive batches cover all visible rows without sending secrets or test traffic', () => {
  const channels = [channel, { ...channel, id: 'b' }, { ...channel, id: 'ignored', status: 'disabled' }, channel];
  const batches = channelToolBatches(channels);
  assert.deepEqual(batches[0].ids, ['b', 'channel-a']);
  assert.deepEqual(channelToolBatches(channels.toReversed()), batches);
  assert.notDeepEqual(channelToolBatches([{ ...channel, updatedAt: '2026-12-30T10:00:00Z' }]), channelToolBatches([channel]));
  const large = Array.from({ length: TOOL_BATCH_SIZE * 2 + 5 }, (_, i) => ({ ...channel, id: String(i) }));
  const groups = channelToolBatches(large);
  assert.deepEqual(groups.map((group) => group.ids.length), [TOOL_BATCH_SIZE, TOOL_BATCH_SIZE, 5]);
  assert.deepEqual(new Set(groups.flatMap(({ ids }) => ids)), new Set(large.map((row) => row.id)));
  assert.deepEqual(toolHistoryVariables(groups[2].ids, now), {
    ids: groups[2].ids, first: 5, since: new Date(now - TOOL_HISTORY_DAYS * 86_400_000).toISOString(),
  });
  assert.match(CHANNEL_TOOL_HISTORY_QUERY, /where: \{idIn: \$ids\}/);
  assert.equal(CHANNEL_TOOL_HISTORY_QUERY.match(/executions\(first: 1, orderBy: \{field: CREATED_AT, direction: DESC\}/g)?.length, 4);
  assert.equal(CHANNEL_TOOL_HISTORY_QUERY.match(/hasRequestWith: \[\{sourceIn: \[api, playground\], statusIn: \[completed, failed\]/g)?.length, 4);
  for (const tool of CHANNEL_TOOLS) assert.ok(CHANNEL_TOOL_HISTORY_QUERY.includes(`format: "openai/${tool}"`));
  assert.doesNotMatch(CHANNEL_TOOL_HISTORY_QUERY, /mutation|requestBody|responseBody|responseChunks|headers|apiKey|credentials|requestURL|errorMessage/i);
  const component = readFileSync(new URL('../components/channel-tools.tsx', import.meta.url), 'utf8');
  assert.match(component, /hasSystemScope\('read_channels'\) && hasSystemScope\('read_requests'\)/);
  assert.match(component, /enabled && canRead \? channelToolBatches\(channels\) : \[\]/);
  assert.match(component, /refetchIntervalInBackground: false/);
  assert.match(component, /queryKey: \['channel-tool-history', user\?\.id, ids, revisions\]/);
  assert.match(component, /query\.isSuccess && !query\.isPaused && !query\.isStale/);
  assert.match(component, /data-testid='channel-row-tools'/);
  assert.doesNotMatch(component, /detectChannelEndpoints|useTestChannel|X-Project-ID|\bfetch\(/i);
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
