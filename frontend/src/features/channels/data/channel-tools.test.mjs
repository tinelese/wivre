import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CHANNEL_TOOLS,
  channelProbePlans,
  HTTP_PROBE_FORMATS,
  describeChannelTools,
  isChannelToolFormat,
  isSuccessfulProtocolProbe,
  suggestedToolFormats,
  verifyChannelTools,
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
  assert.equal(describe({ search: { ...success, statusCode: 429 } })[0].state, 'unknown');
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
  assert.deepEqual(states(all, { status: 'disabled' }), CHANNEL_TOOLS.map(() => 'confirmed'));
  assert.deepEqual(states(all, { status: 'archived' }), disabled);
  assert.deepEqual(states(all, { settings: { realtime: { enabled: true } } }), disabled);
  assert.deepEqual(states(all, { policies: { codexMemory: 'only' } }), disabled);
  assert.deepEqual(states(all, { settings: { codexSearchOnly: true } }), ['confirmed','disabled','disabled','disabled']);
  assert.deepEqual(states(all, { policies: { webSearch: 'mcp_only', imageGeneration: 'other_channels' } }), ['disabled','confirmed','disabled','disabled']);
});

test('verification requires a user action, never request history or polling', () => {
  const component = readFileSync(new URL('../components/channel-tools.tsx', import.meta.url), 'utf8');
  assert.match(component, /hasSystemScope\('write_channels'\)/);
  assert.match(component, /onClick=\{running \? task\.cancel : verifyAll\}/);
  assert.match(component, /probe\.verifyTool/);
  assert.match(component, /task\.start\(/);
  assert.doesNotMatch(component, /useLayoutEffect\(\(\) => \(\) => controller/);
  assert.doesNotMatch(component, /ChannelToolHistory|read_requests|refetchInterval|graphqlRequest/);
});

test('one batch serializes enabled tools, isolates failures and discards old results', async () => {
  const model = 'gpt-image-2';
  const previous = Object.fromEntries(CHANNEL_TOOLS.map(tool => [tool, { ...sample, modelID: model, format: 'openai/' + tool }]));
  const calls = [];
  const progress = [];
  let inFlight = 0;
  const controller = new AbortController();
  await verifyChannelTools({
    tools: describe(previous), model, signal: controller.signal,
    probe: async (tool, selected, signal) => {
      calls.push([tool, selected, signal, ++inFlight]);
      await Promise.resolve();
      inFlight--;
      if (tool === 'search') throw new Error('offline');
      if (tool === 'image_generation') return { success: false, statusCode: 429, reason: 'rejected' };
      return { success: true, statusCode: 200 };
    },
    onProgress: snapshot => progress.push(snapshot),
  });
  assert.deepEqual(calls, CHANNEL_TOOLS.map(tool => [tool, model, controller.signal, 1]));
  assert.deepEqual(progress.map(step => step.current), [...CHANNEL_TOOLS, undefined]);
  assert.deepEqual(progress.map(step => Object.keys(step.results).length), [0, 1, 2, 3, 4]);
  const { results } = progress.at(-1);
  assert.deepEqual(states(results), ['failed','confirmed','failed','confirmed']);
  assert.equal(results.search.reason, 'error');
  assert.equal(results.image_generation.statusCode, 429);
  assert.equal(results.image_edit.modelID, model);
});

test('policy, insufficient permissions, missing models and pre-cancellation suppress requests', async () => {
  const calls = [];
  const controller = new AbortController();
  const run = (tools, model = 'sample') => verifyChannelTools({
    tools, model, signal: controller.signal,
    probe: async tool => { calls.push(tool); return { success: true, statusCode: 200 }; },
    onProgress: () => {},
  });
  await run(describe({}, { settings: { codexSearchOnly: true } }));
  await run(describe({}, { status: 'archived' }));
  await run(describe({}, {}, 'noPermission'));
  await run(describe(), '');
  controller.abort();
  await run(describe());
  assert.deepEqual(calls, ['search']);
});

test('empty and inconsistent replies cannot confirm tools or interrupt later checks', async () => {
  const replies = [null, {success: true}, {success: true, statusCode: 500, reason: 'unexpected payload'}, {success: true, statusCode: 200}];
  let results;
  await verifyChannelTools({
    tools: describe(), model: 'sample', signal: new AbortController().signal,
    probe: async () => replies.shift(),
    onProgress: snapshot => { results = snapshot.results; },
  });
  assert.deepEqual(states(results), ['failed','failed','failed','confirmed']);
  assert.equal(results.image_generation.reason, 'error');
});

test('an aborted batch never publishes a late result or starts another tool', async () => {
  const controller = new AbortController();
  const snapshots = [];
  const calls = [];
  await verifyChannelTools({
    tools: describe(), model: 'sample', signal: controller.signal,
    probe: async tool => {
      calls.push(tool);
      if (tool === 'alpha_search') controller.abort();
      return { success: true, statusCode: 200 };
    },
    onProgress: snapshot => snapshots.push(snapshot),
  });
  assert.deepEqual(calls, ['search','alpha_search']);
  assert.equal(snapshots.length, 2);
  assert.deepEqual(states(snapshots.at(-1).results), ['confirmed','unknown','unknown','unknown']);
});

test('conflicts and permission changes invalidate partial results, channel locks stop the batch', async () => {
  for (const [status, expected] of [[401, 'noPermission'], [403, 'noPermission'], [409, 'configChanged'], [429, 'busy']]) {
    const calls = [];
    let last;
    await verifyChannelTools({
      tools: describe(), model: 'sample', signal: new AbortController().signal,
      probe: async tool => {
        calls.push(tool);
        if (tool === 'alpha_search') throw Object.assign(new Error('stopped'), { status });
        return { success: true, statusCode: 200 };
      },
      onProgress: snapshot => { last = snapshot; },
    });
    assert.deepEqual(calls, ['search','alpha_search']);
    assert.equal(last.stopped, expected);
    assert.deepEqual(Object.keys(last.results), status === 429 ? ['search'] : []);
  }
});

test('a successful standalone probe can be staged once without replacing a configured tool', () => {
  const verified = (tool, code = 200) => ({
    tool, format: 'openai/' + tool, state: 'confirmed', source: 'probe', statusCode: code,
  });
  const choices = new Set([search, alpha, generate, edit]);
  const observed = [verified('search'), verified('alpha_search', 429), verified('image_generation'), verified('image_edit')];
  assert.deepEqual(suggestedToolFormats(observed, choices, { endpoints: [{apiFormat: edit}] }), [search, generate]);
  assert.deepEqual(suggestedToolFormats(observed, choices, { defaultEndpoints: [{apiFormat:'gemini/contents'}] }), [search]);
  assert.deepEqual(suggestedToolFormats(observed, new Set([alpha]), {}), []);
  assert.deepEqual(suggestedToolFormats(observed, choices, channel), []);
  assert.deepEqual(suggestedToolFormats([{ ...verified('image_edit'), state: 'failed' }], choices, {}), []);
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
  const inventory = readFileSync(new URL('../components/endpoint-inventory.tsx', import.meta.url), 'utf8');
  assert.match(inventory, /apiFormat === primaryFormat/);
  assert.doesNotMatch(inventory, /index === 0|isChannelToolFormat/);
  assert.match(inventory, /CHANNEL_CONFIGS\[channel\.type\]\?\.apiFormat/);
  assert.match(source, /<ChannelToolsPanel channel=\{channel\}/);
  assert.match(source, /<EndpointInventory channel=\{draftChannel\} rows=\{rows\}/);
  assert.match(source, /locked=\{!writable \|\| editing \|\| dirty\}/);
  assert.match(source, /expectedUpdatedAt: initialChannel\.updatedAt/);
  assert.match(source, /initialChannel\.updatedAt !== channel\.updatedAt/);
  assert.match(source, /add-detected-protocols/);
  assert.match(source, /isSuccessfulProtocolProbe\(result\) && isRelayProtocol\(result\.apiFormat\)/);
});

test('a disabled draft can be checked one operation at a time without enabling it', async () => {
  const ops = ['embeddings','moderations','image_variation','audio_speech','audio_transcriptions','audio_translations','decisions','video'];
  const rows = describe({}, { status: 'disabled', defaultEndpoints: ops.map(tool => ({apiFormat: 'openai/' + tool})) });
  assert.deepEqual(rows.slice(4).map(row => row.tool), ops);
  for (const kind of ops) assert.ok(isChannelToolFormat('openai/' + kind));
  assert.equal(isChannelToolFormat('openai/responses'), false);
  const calls = [];
  let latest;
  await verifyChannelTools({
    tools: rows.filter(row => row.tool === 'video'), model: 'test', signal: new AbortController().signal,
    probe: async name => { calls.push(name); return { success: false, statusCode: 202, reason: 'accepted' }; },
    onProgress: step => { latest = step; },
  });
  assert.deepEqual(calls, ['video']);
  assert.equal(latest.results.video.state, 'accepted');
  assert.equal(rows.every(row => row.source === 'none'), true);
  const dedicated = describe({}, {settings:{codexImageOnly:true}, endpoints:[{apiFormat:'openai/embeddings'}]});
  assert.equal(dedicated.at(-1).state, 'disabled');
});

test('one scope picker builds the entire chargeable plan, independent of expanded details', () => {
  const extra = ['embeddings', 'moderations', 'video'].map(tool => ({ apiFormat: 'openai/' + tool }));
  const rows = describe({}, { endpoints: extra, policies: { webSearch: 'other_channels' } });
  const plans = channelProbePlans(rows, true);
  assert.deepEqual(HTTP_PROBE_FORMATS, ['openai/chat_completions', 'openai/responses', 'anthropic/messages']);
  assert.deepEqual(plans.map(plan => [plan.scope, plan.limit, plan.discover]), [
    ['common', 3, false], ['protocols', 3, true], ['tools', 5, false], ['all', 8, true],
  ]);
  assert.deepEqual(plans[0].tools.map(item => item.tool), ['alpha_search', 'image_generation', 'image_edit']);
  assert.deepEqual(plans[1].tools, []);
  assert.deepEqual(plans[3].tools, plans[2].tools);
  for (const plan of plans) {
    assert.equal(plan.tools.some(row => row.tool === 'video' || row.state === 'disabled'), false);
  }
  assert.deepEqual(channelProbePlans(describe({}, { status: 'archived' }), false), []);
  assert.deepEqual(channelProbePlans(describe({}, { settings: { realtime: { enabled: true } } }), false), []);
});
