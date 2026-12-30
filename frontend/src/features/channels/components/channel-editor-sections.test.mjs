import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const dialog = read('./channels-action-dialog.tsx');
const editorStyles = read('./channel-editor.css');
const dialogs = read('./channels-dialogs.tsx');
const state = ts.transpileModule(read('./channel-editor-state.ts'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
});
const { credentialTarget, modelChange, applyModelChange } = await import('data:text/javascript;base64,' + Buffer.from(state.outputText).toString('base64'));
const ast = ts.createSourceFile('channels-action-dialog.tsx', dialog, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const helpers = ast.statements
  .filter((node) => ts.isFunctionDeclaration(node) && ['hasCredentialEdits', 'editorPageForError'].includes(node.name?.text))
  .map((node) => 'export ' + node.getText(ast))
  .join('\n');
const { outputText } = ts.transpileModule(helpers, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
});
const { hasCredentialEdits, editorPageForError } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('editing another field preserves saved keys, including pristine credential arrays', () => {
  for (const state of [undefined, {}, { apiKey: false, apiKeys: [false] }, { vertexApiKeys: [{}], vertexServiceAccounts: [] }]) {
    assert.equal(hasCredentialEdits(state), false);
  }
  for (const state of [{ apiKey: true }, { apiKeys: [false, true] }, { vertexServiceAccounts: [{ jsonData: true }] }, { gcp: { region: true } }]) {
    assert.equal(hasCredentialEdits(state), true);
  }
  assert.match(dialog, /currentRow\?\.type === activeChannelType[\s\S]*?!hasCredentialEdits\(dirtyFields\.credentials\)/);
  assert.match(dialog, /keepSavedCredentials \|\| keepSavedClaudeOAuth[\s\S]*?delete updateInput\.credentials;/);
});

test('channel field errors open the task that owns the field', () => {
  for (const field of ['name', 'baseURL', 'credentials', 'tags', 'remark']) {
    assert.equal(editorPageForError(field), 'connection');
  }
  for (const field of ['supportedModels', 'manualModels', 'autoSyncSupportedModels', 'autoSyncModelPattern', 'defaultTestModel']) {
    assert.equal(editorPageForError(field), 'models');
  }
  for (const field of ['policies', 'settings.providerQuota']) assert.equal(editorPageForError(field), 'routing');
  assert.match(dialog, /showFields\(page, true, target\)/);
  assert.match(dialog, /reportIssue\('reliability', 'channel-retry-count'/);
  assert.match(dialog, /inputProps\('channel-retry-count'\)/);
});

test('one form shows connection and models together, with shared advanced settings and a persistent footer', () => {
  assert.deepEqual(ast.parseDiagnostics.map((diagnostic) => diagnostic.messageText), []);
  assert.doesNotMatch(dialog, /channel-jump-|ChannelEditorNavigation|add-selected-models-button/);
  assert.match(dialog, /id='channel-advanced-fields'[^>]*hidden=\{!advanced\}/);
  assert.match(dialog, /data-testid='channel-advanced-toggle'[^>]*aria-controls='channel-advanced-fields'/);
  assert.match(dialog, /<DialogFooter layout='inline' pinned>[\s\S]*form='channel-form'[\s\S]*data-testid='channel-submit-button'/);
  assert.doesNotMatch(editorStyles, /data-new=|data-page=|dialog-footer[^{}]*\{[^}]*display: none/);
  const expectedControls = {
    connection: ['channel-name-input', 'channel-base-url-input', 'channel-api-key-input', 'api-format-select', 'codex-transport', 'channel-key-strategy', 'channel-open-endpoints'],
    models: ['channel-fetch-models', 'channel-add-model', 'default-test-model-select', 'auto-sync-supported-models-checkbox'],
    routing: ['routing-tier', 'channel-stream-policy-select', 'channel-quota-routing', 'codex-memory-policy'],
    runtime: ['channel-http-protocol-select', 'channel-http2-shards-select', 'channel-test-proxy'],
    reliability: ['response-timeout-mode', 'channel-realtime-timeout', 'channel-realtime-client-events-per-second'],
  };
  const panels = new Map();
  function visit(node) {
    if (ts.isJsxElement(node)) {
      const opening = node.openingElement.getText(ast);
      const key = opening.match(/id='channel-panel-(\w+)'/)?.[1];
      if (key) {
        assert.doesNotMatch(opening, /hidden=/);
        panels.set(key, node.getText(ast));
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  for (const page of Object.keys(expectedControls)) {
    const panel = panels.get(page);
    assert.ok(panel, page + ' must stay reachable');
    for (const control of expectedControls[page]) assert.ok(panel.includes("'" + control + "'"), page + ' should contain ' + control);
  }
});

test('both locales cover editor actions, messages and navigation', () => {
  const used = new Set([...dialog.matchAll(/'channels\.editor\.(\w+)'/g)].map((match) => match[1]));
  for (const match of dialogs.matchAll(/'channels\.editor\.(\w+)'/g)) used.add(match[1]);
  for (const locale of ['en', 'zh-CN']) {
    const messages = JSON.parse(read('../../../locales/' + locale + '/channels.json'));
    for (const key of used) assert.ok(messages['channels.editor.' + key], locale + ' needs ' + key);
    assert.match(messages['channels.editor.manage'], /\{\{count\}\}/);
    assert.match(messages['channels.editor.removeModel'], /\{\{model\}\}/);
  }
});

test('the service binding ignores paths, distinguishes host, scheme, port and client, and rejects invalid destinations', () => {
  const original = credentialTarget('openai', 'api-key', 'https://EXAMPLE.invalid:443/v1');
  assert.equal(original, credentialTarget('openai', 'api-key', 'https://example.invalid/v2'));
  for (const other of ['https://other.invalid/', 'http://example.invalid/', 'https://example.invalid:8443', 'wss://example.invalid']) {
    assert.notEqual(original, credentialTarget('openai', 'api-key', other));
  }
  assert.notEqual(original, credentialTarget('openai_responses', 'api-key', 'https://example.invalid/v1'));
  assert.notEqual(original, credentialTarget('openai', 'third-party', 'https://example.invalid/v1'));
  for (const invalid of ['', 'x', 'file:///v1', 'https://username@example.invalid']) {
    assert.equal(credentialTarget('openai', 'api-key', invalid), null);
  }
  assert.match(dialog, /if \(blockedFetch\) return;/);
  assert.match(dialog, /includeChannelID = isEdit && sameTarget && !hasCredentialEdits/);
  assert.match(dialog, /if \(generation !== catalogGeneration.current\) return;/);
});

test('single and bulk model additions never invert existing membership', () => {
  const supported = ['a', 'manual', 'b'];
  const manual = ['manual'];
  const change = modelChange(supported, ['b', 'c', 'c', 'manual']);
  assert.deepEqual(change, { add: ['c'], remove: [] });
  const next = applyModelChange(supported, manual, change);
  assert.deepEqual(next, { supported: ['a', 'manual', 'b', 'c'], manual: ['manual'] });
  const undo = modelChange(next.supported, [], change.add);
  assert.deepEqual(applyModelChange(next.supported, next.manual, undo), { supported, manual });
  assert.deepEqual(modelChange(supported, ['b', 'c'], ['a', 'b', 'gone']), { add: ['c'], remove: ['a'] });
  assert.deepEqual(modelChange(supported, ['c'], ['a', 'manual'], true), { add: ['c'], remove: [] });
  assert.match(dialog, /if \(change.remove.length\) setModelConfirmation\(change\)/);
});

test('a failed detail lookup cannot mount a partial editor, and duplication uses the transactional source ID', () => {
  assert.match(dialogs, /!detailsQuery.isFetching && !detailsQuery.isError && detailsQuery.data\?\.id === partialCurrentRow.id/);
  assert.match(dialogs, /channel-detail-error/);
  assert.match(dialog, /duplicateChannel.mutateAsync\(\{\s*sourceID: duplicateFromRow.id,/);
});
