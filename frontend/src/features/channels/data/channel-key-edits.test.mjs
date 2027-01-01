import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { replaceEqualDeep } from '@tanstack/react-query';
import { catalogKeySlot, channelKeys, hasEnabledCredential, keyDestination, maskChannelKey, planChannelKeys, sameKeySource } from './channel-key-edits.ts';

const source = { id: 'channel-1', type: 'openai', baseURL: 'https://service.invalid/v1' };
const saved = ['first-synthetic-key', 'second-synthetic-key'];

test('model preview uses the original slot of the first retained, enabled key', () => {
  const row = { ...source, credentials: { apiKey: saved[0], apiKeys: [...saved, 'third'] } };
  const plan = planChannelKeys(channelKeys(row), [], new Set([0]));
  assert.equal(catalogKeySlot(row, plan.retained, new Set()), 2);
  assert.equal(catalogKeySlot(row, plan.retained, new Set([saved[1]])), 3);
  assert.equal(catalogKeySlot(row, [], new Set()), undefined);
  assert.equal(catalogKeySlot(row, ['unsaved'], new Set()), undefined);
  assert.equal(catalogKeySlot({ ...row, type: 'gemini_vertex' }, plan.retained, new Set()), undefined);
});

test('ordinary API keys are appended in order without mutating the saved array', () => {
  for (const originals of [[saved[0]], saved]) {
    const copy = [...originals];
    const plan = planChannelKeys(originals, [' ', ' another-key ', saved[0], 'another-key', 'last-key']);
    assert.deepEqual(plan.keys, [...originals, 'another-key', 'last-key']);
    assert.deepEqual(plan.retained, originals);
    assert.equal(plan.skipped, 2);
    assert.deepEqual(originals, copy);
    assert.equal(planChannelKeys(originals, ['', saved[0]]).changed, false);
  }
});

test('only explicit removal or replacement drops an existing key', () => {
  const removed = new Set([0]);
  assert.deepEqual(planChannelKeys(saved, [saved[0], 'another-key'], removed).keys, [saved[1], 'another-key']);
  assert.deepEqual(planChannelKeys(saved, ['another-key'], new Set(), true).keys, ['another-key']);
  assert.deepEqual(planChannelKeys(saved, [], new Set(), true).keys, []);
  assert.deepEqual(planChannelKeys(saved, []).keys, saved);
  assert.equal(hasEnabledCredential([saved[0]], new Set([saved[0]])), false);
  assert.equal(hasEnabledCredential([saved[0]], new Set([saved[0]]), [{ credentialRef: 'account' }]), true);
  assert.equal(hasEnabledCredential([], new Set(['account']), [{ credentialRef: 'account' }]), false);
});

test('masks, account credentials and project JSON cannot become a flat API key', () => {
  assert.equal(maskChannelKey('short'), '••••');
  assert.equal(maskChannelKey('first-synthetic-key'), 'firs••••-key');
  for (const line of [maskChannelKey(saved[0]), 'xxxx****yyyy', '{"access_token":"sample"}', 'sk-ant-oat-sample',
    '__oauth__', 'vertex-sa:synthetic', '-----BEGIN PRIVATE KEY-----']) {
    assert.equal(planChannelKeys(saved, [line]).invalid, true);
  }
  assert.deepEqual(channelKeys({ ...source, credentials: { apiKey: saved[0], apiKeys: saved } }), saved);
  for (const channel of [
    { ...source, credentials: { isOAuth: true, apiKeys: saved } },
    { type: 'claudecode', credentials: { apiKeys: ['sk-ant-oat-sample'] } },
    { type: 'codex', credentials: { apiKey: '{"access_token":"sample"}' } },
    { type: 'anthropic_gcp', credentials: { gcp: { jsonData: 'sample' } } },
    { type: 'gemini_vertex', credentials: { vertexApiKeys: [{ apiKey: saved[0] }] } },
    { type: 'gemini_vertex', credentials: { apiKeys: [saved[0]], vertexApiKeys: [{ apiKey: saved[0] }] } },
  ]) assert.deepEqual(channelKeys(channel), []);
});

test('a manager may refresh status but cannot overwrite a newer key, binding or endpoint', () => {
  const row = { ...source, credentials: { apiKeys: saved }, updatedAt: '2026-01-01T00:00:00.123456Z' };
  assert.ok(sameKeySource(row, source, saved, [], []));
  for (const change of [
    { baseURL: 'https://other.invalid/v1' }, { type: 'gemini' },
    { endpoints: [{ apiFormat: 'openai/responses', baseURL: 'https://other.invalid' }] },
    { settings: { realtime: { enabled: true, baseURL: 'wss://other.invalid' } } },
    { credentials: { apiKeys: [...saved, 'other-key'] } }, { credentials: { apiKeys: saved.toReversed() } },
    { credentials: null }, { credentials: { isOAuth: true } },
  ]) assert.equal(sameKeySource({ ...row, ...change }, source, saved, [], []), false);
  const custom = { ...row, endpoints: [{ apiFormat: 'openai/responses', path: '/custom' }] };
  assert.ok(sameKeySource(custom, keyDestination(custom), saved, [], []));
  const binding = { apiKey: saved[0], projectID: 'project', region: 'global' };
  const account = { credentialRef: 'ref', projectID: 'project', region: 'global', jsonData: 'sample' };
  const vertex = { ...source, type: 'gemini_vertex', credentials: { vertexApiKeys: [binding], vertexServiceAccounts: [account] } };
  assert.ok(sameKeySource(vertex, vertex, [saved[0]], [binding], [account]));
  assert.equal(sameKeySource(vertex, vertex, [saved[0]], [{ ...binding, region: 'other' }], [account]), false);
  assert.equal(sameKeySource(vertex, vertex, [saved[0]], [binding], [{ ...account, jsonData: 'changed' }]), false);
});

test('a changed editor snapshot can only merge when submitted fields still agree', () => {
  const hooks = readFileSync(new URL('./channels.ts', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('channels.ts', hooks, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const merge = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === 'canMergeChannelEdit');
  const { outputText } = ts.transpileModule(merge.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2023 } });
  const canMerge = new Function('replaceEqualDeep', outputText + '\nreturn canMergeChannelEdit;')(replaceEqualDeep);
  const base = { ...source, name: 'original', credentials: { apiKeys: saved }, settings: { apiKeyStrategy: 'sticky' } };
  const input = { name: 'updated', credentials: { apiKeys: [...saved, 'new'] } };
  const latest = { ...base, credentials: { apiKeys: ['concurrent'] } };
  assert.equal(canMerge(base, latest, input, {}), false);
  assert.equal(canMerge(base, latest, { name: 'updated' }, {}), true);
  assert.equal(canMerge(base, { ...base, disabledAPIKeys: [{ key: saved[1] }] }, input, {}), true);
  assert.equal(canMerge(base, { ...base, credentials: null }, input, {}), false);
  assert.equal(canMerge(base, { ...base, endpoints: [{ baseURL: 'https://other.invalid' }] }, input, {}), false);
  assert.equal(canMerge(base, { ...base, settings: { realtime: { baseURL: 'wss://other.invalid' } } }, input, {}), false);
  assert.equal(canMerge(base, { ...base, name: 'concurrent' }, input, {}), false);
  assert.equal(canMerge(base, { ...base, settings: { apiKeyStrategy: 'priority' } }, input, { apiKeyStrategy: 'fixed' }), false);
  assert.match(hooks, /expectedUpdatedAt: \$expectedUpdatedAt/);
  assert.match(hooks, /expectedSourceUpdatedAt: \$expectedSourceUpdatedAt/);
  assert.match(hooks, /expectedSourceUpdatedAt: source\?\.updatedAt/);
  assert.match(hooks, /updateChannelRequest\(id, input, latest.updatedAt\)/);
  assert.match(hooks, /mergeChannelSettingsForUpdate\(latest.settings, patch\),\s*}, latest.updatedAt\)/);
});
