import assert from 'node:assert/strict';
import test from 'node:test';
import { displayEndpointBase, displayEndpointPath, endpointInventory, endpointPathHint } from './endpoint-inventory.ts';

test('all built-in tools and protocols survive the merge, with each override occupying one row', () => {
  const formats = ['openai/chat_completions', 'openai/embeddings', 'openai/image_generation', 'openai/image_edit',
    'openai/image_variation', 'openai/video', 'openai/moderations', 'openai/audio_speech', 'openai/audio_transcriptions',
    'openai/audio_translations', 'openai/decisions'];
  const defaultEndpoints = formats.map(apiFormat => ({ apiFormat }));
  const endpoints = [{ apiFormat: 'anthropic/messages' }, { apiFormat: 'openai/image_edit', path: '/images/custom' }];
  const rows = endpointInventory({ defaultEndpoints, endpoints });
  assert.deepEqual(rows.map(row => row.endpoint.apiFormat), [...formats, 'anthropic/messages']);
  assert.deepEqual(rows[3], { endpoint: endpoints[1], source: 'override', inactive: false });
  assert.equal(rows.at(-1).source, 'custom');
  assert.equal(rows[5].source, 'builtin');
  assert.equal(endpointInventory({ defaultEndpoints, endpoints: [endpoints[0]] })[3].source, 'builtin');
});

test('legacy transports use gateway identities without rewriting persisted settings', () => {
  const http = 'openai/responses';
  const ws = 'openai/responses-ws';
  const channel = {
    baseURL: 'wss://example.test/gateway#', defaultEndpoints: [{ apiFormat: ws }],
    endpoints: [{ apiFormat: http, transport: 'websocket', path: '/socket' }],
  };
  const before = structuredClone(channel);
  const rows = endpointInventory(channel);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].endpoint.apiFormat, ws);
  assert.equal(rows[0].source, 'override');
  assert.deepEqual(channel, before);
  const explicit = endpointInventory({ ...channel, defaultEndpoints: [{ apiFormat: http }], endpoints: [{ apiFormat: http, transport: 'http' }] });
  assert.equal(explicit[0].endpoint.baseURL, 'https://example.test/gateway#');
  assert.equal(explicit[0].endpoint.apiFormat, http);
});

test('endpoint projections hide URL credentials and query values while preserving path markers', () => {
  assert.equal(displayEndpointBase('https://user:secret@example.test:1234/v1?key=secret#'), 'https://example.test:1234/v1?…#');
  assert.equal(displayEndpointBase('wss://example.test/custom##'), 'wss://example.test/custom##');
  assert.equal(displayEndpointBase('invalid'), '…');
  assert.equal(displayEndpointPath('/v1/speech?key=example'), '/v1/speech…');
  assert.equal(displayEndpointPath('//user:secret@example.test'), '…');
});

test('path hints use the configured route first and leave custom and raw provider routes unresolved', () => {
  const channel = { type: 'openai_responses', baseURL: 'https://gateway.example/v1' };
  const search = { apiFormat: 'openai/search' };
  assert.equal(endpointPathHint(channel, search), '/alpha/search');
  assert.equal(endpointPathHint(channel, { apiFormat: 'openai/responses-ws' }), '/responses');
  assert.equal(endpointPathHint(channel, { ...search, path: '/custom?key=example' }), '/custom…');
  assert.equal(endpointPathHint(channel, { ...search, baseURL: 'https://gateway.example/special##' }), '');
  assert.equal(endpointPathHint({ ...channel, type: 'codex' }, search), '');
});
