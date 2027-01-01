import assert from 'node:assert/strict';
import test from 'node:test';
import { editorCapabilities, pinnedSocketCount } from './editor-capabilities.ts';

const make = (type, primary, extra = {}) => editorCapabilities({ type, primary, models: ['a', 'b'], ...extra });
const responses = 'openai/responses';
const ws = 'openai/responses-ws';
const chat = 'openai/chat_completions';

test('API keys expose transport and supported routing without impersonating an account', () => {
  const api = make('openai_responses', responses);
  assert.ok(api.transport && api.speedTier && api.memory && api.search);
  assert.ok(!api.images && !api.identity && !api.dedicatedTools && !api.speedAliases);
  const key = make('codex', responses);
  assert.ok(key.transport && key.remoteCompaction && key.speedAliases && key.dedicatedTools);
  assert.ok(key.images && key.search && !key.identity);
  assert.equal(make('codex', responses, { account: true }).identity, true);
  assert.equal(make('fenno', responses).speedAliases, true);
  const channel = make('openai', chat);
  assert.ok(channel.images && channel.speedTier);
  assert.ok(!channel.search && !channel.transport);
});

test('custom channel protocols enable specific controls and the two search formats are distinct', () => {
  const saved = { defaultEndpoints: [{ apiFormat: chat }], endpoints: [{ apiFormat: 'openai/alpha_search' }] };
  let features = make('openai_responses', responses, { saved });
  assert.ok(!features.search && !features.images && !features.transport);
  saved.endpoints.push({ apiFormat: 'openai/search' }, { apiFormat: 'openai/image_edit' }, { apiFormat: responses });
  features = make('deepseek', chat, { saved });
  assert.ok(features.search && features.images && features.transport && !features.speedTier);
  assert.ok(!make('xai_subscription', responses, { account: true }).transport);
  assert.ok(!make('zenmux_video', 'zenmux/video').memory);
  assert.ok(make('gemini_vertex', 'gemini/contents').images);
  assert.ok(!make('deepseek', chat, { saved: { ...saved, endpoints: [{ apiFormat: 'gemini/contents' }] } }).images);
});

test('realtime does not activate the retained HTTP configuration', () => {
  const features = make('openai', chat, { saved: { endpoints: [{ apiFormat: responses }] }, realtime: true });
  assert.ok(!features.images && !features.search && !features.speedTier && !features.memory && !features.transport);
});

test('an explicit model restriction outranks a preference until the rule is turned off', () => {
  const protocols = [{ model: 'a', apiFormats: [ws] }, { model: 'b', apiFormats: [ws], enabled: false }];
  assert.equal(pinnedSocketCount(protocols), 1);
  assert.ok(!make('openai_responses', responses, { protocols }).allPinned);
  protocols[1].enabled = true;
  assert.equal(pinnedSocketCount(protocols), 2);
  assert.ok(make('openai_responses', responses, { protocols }).allPinned);
});
