import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const dialog = read('./channels-action-dialog.tsx');
const navigation = read('./channel-editor-sections.tsx');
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

test('navigation and the mounted form expose the same five tasks with two labeled sections apiece', () => {
  assert.deepEqual(ast.parseDiagnostics.map((diagnostic) => diagnostic.messageText), []);
  const pages = ['connection', 'models', 'routing', 'runtime', 'reliability'];
  const expectedControls = {
    connection: ['channel-name-input', 'channel-base-url-input', 'channel-api-key-input', 'api-format-select', 'codex-transport'],
    models: ['channel-fetch-models', 'add-selected-models-button', 'default-test-model-select', 'auto-sync-supported-models-checkbox'],
    routing: ['routing-tier', 'channel-stream-policy-select', 'channel-quota-routing', 'codex-memory-policy'],
    runtime: ['channel-http-protocol-select', 'channel-http2-shards-select'],
    reliability: ['response-timeout-mode', 'channel-realtime-timeout', 'channel-realtime-client-events-per-second'],
  };
  const panels = new Map();
  function visit(node) {
    if (ts.isJsxElement(node)) {
      const opening = node.openingElement.getText(ast);
      const key = opening.match(/id='channel-panel-(\w+)'/)?.[1];
      if (key) {
        assert.ok(opening.includes("hidden={section !== '" + key + "'}"));
        panels.set(key, node.getText(ast));
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.deepEqual([...panels.keys()], pages);
  for (const page of pages) {
    assert.ok(navigation.includes("key: '" + page + "'"));
    const panel = panels.get(page);
    assert.equal(panel.match(/<ChannelEditorSection\b/g)?.length, 2);
    for (const control of expectedControls[page]) assert.ok(panel.includes("'" + control + "'"), page + ' should contain ' + control);
  }
});

test('both locales cover editor actions, messages and navigation', () => {
  const used = new Set([...dialog.matchAll(/'channels\.editor\.(\w+)'/g)].map((match) => match[1]));
  for (const key of ['sections', 'connection', 'models', 'routing', 'runtime', 'reliability']) used.add(key);
  for (const locale of ['en', 'zh-CN']) {
    const messages = JSON.parse(read('../../../locales/' + locale + '/channels.json'));
    for (const key of used) assert.ok(messages['channels.editor.' + key], locale + ' needs ' + key);
    assert.match(messages['channels.editor.manage'], /\{\{count\}\}/);
    assert.match(messages['channels.editor.removeModel'], /\{\{model\}\}/);
  }
});
