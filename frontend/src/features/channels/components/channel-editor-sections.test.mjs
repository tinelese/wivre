import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { maskChannelKey } from '../data/channel-key-edits.ts';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const dialog = read('./channels-action-dialog.tsx');
const editorStyles = read('./channel-editor.css');
const picker = read('./channel-provider-picker.tsx');
const keyFields = read('./channel-key-fields.tsx');
const dialogs = read('./channels-dialogs.tsx');
const state = ts.transpileModule(read('./channel-editor-state.ts'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
});
const { credentialTarget, matchesProvider, modelChange, applyModelChange, supportsQuotaReserve } =
  await import('data:text/javascript;base64,' + Buffer.from(state.outputText).toString('base64'));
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
  assert.equal(editorPageForError('policies'), 'routing');
  assert.equal(editorPageForError('settings.providerQuota'), 'quota');
  assert.match(dialog, /showFields\(page, true, target\)/);
  assert.match(dialog, /reportIssue\('reliability', 'channel-retry-count'/);
  assert.match(dialog, /inputProps\('channel-retry-count'\)/);
});

test('one form pairs connection with models and gives every task a keyboard-accessible page with persistent actions', () => {
  assert.deepEqual(ast.parseDiagnostics.map((diagnostic) => diagnostic.messageText), []);
  assert.doesNotMatch(dialog, /channel-jump-|ChannelEditorNavigation|add-selected-models-button/);
  const navigation = read('./channel-editor-tabs.tsx');
  assert.doesNotMatch(dialog, /channel-advanced-fields|channel-advanced-toggle/);
  assert.match(dialog, /<EditorTabs value=\{activeTab\} onChange=\{selectTab\}/);
  assert.match(navigation, /role='tablist'/);
  assert.match(navigation, /role='tab'/);
  assert.match(navigation, /role='tabpanel'/);
  assert.match(navigation, /hidden=\{name !== active\}/);
  for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) assert.ok(navigation.includes("case '" + key + "'"));
  assert.deepEqual([...dialog.matchAll(/<EditorPage name='([^']+)'/g)].map(match => match[1]), ['connect','routing','models','transport','checks']);
  assert.match(dialog, /<EditorChecks channel=\{currentRow\} changed=\{hasUpstreamChanges \|\| pendingInput\}/);
  assert.match(dialog, /onSave=\{\(\) => saveEditor\('checks'\)\}/);
  assert.doesNotMatch(dialog, /saveProxyPreset/, 'private proxy credentials must stay scoped to the channel');
  assert.match(dialog, /<DialogFooter layout='inline' pinned>[\s\S]*form='channel-form'[\s\S]*data-testid='channel-submit-button'/);
  assert.doesNotMatch(editorStyles, /data-new=|data-page=|dialog-footer[^{}]*\{[^}]*display: none/);
  const expectedControls = {
    connection: ['channel-name-input', 'channel-base-url-input', 'channel-api-key-input', 'api-format-select', 'codex-transport', 'channel-key-strategy', 'channel-open-endpoints', 'channel-proxy-mode', 'channel-proxy-url', 'channel-test-proxy'],
    models: ['channel-fetch-models', 'channel-add-model', 'default-test-model-select', 'auto-sync-supported-models-checkbox'],
    routing: ['routing-tier', 'channel-stream-policy-select', 'codex-memory-policy', '<EditorAffinity'],
    quota: ['channel-quota-routing'],
    limits: ['<EditorLimits'],
    aliases: ['<EditorAliases'],
    transforms: ['<EditorTransforms'],
    runtime: ['channel-http-protocol-select', 'channel-http2-shards-select'],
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
    for (const control of expectedControls[page]) assert.ok(panel.includes(control.startsWith('<') ? control : "'" + control + "'"), page + ' should contain ' + control);
  }
});

test('all locales cover editor actions, messages and navigation', () => {
  const used = new Set([...dialog.matchAll(/'channels\.editor\.(\w+)'/g)].map((match) => match[1]));
  for (const source of [dialogs, picker, keyFields, read('./channel-editor-tabs.tsx'), read('./channels-api-key-management-dialog.tsx'), read('../data/channels.ts')]) {
    for (const match of source.matchAll(/'channels\.editor\.(\w+)'/g)) used.add(match[1]);
  }
  for (const locale of ['en', 'zh-CN', 'ja', 'ko', 'fr', 'es', 'ru']) {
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
  const preview = dialog.slice(dialog.indexOf('const handleFetchModels ='), dialog.indexOf('const handleSyncNow ='));
  assert.match(preview, /includeChannelID = sameTarget && !firstApiKey && \(!usingAccount \|\| hasSavedAccount\)/);
  assert.match(preview, /channelID: includeChannelID \? initialRow\?\.id : undefined/);
  assert.doesNotMatch(preview, /keyPlan\.retained|initialRow\?\.credentials\?\.apiKey\b/);
  assert.match(preview, /const savedKeyIndex = includeChannelID \? retainedSlot : undefined/);
  assert.match(preview, /expectedUpdatedAt: savedKeyIndex === undefined \? undefined : initialRow\?\.updatedAt/);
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

test('built-in and installed providers share a single searchable selector', () => {
  assert.doesNotMatch(dialog + editorStyles, /quick-provider-|wivre-quick-providers|channel-provider-preset/);
  assert.match(dialog, /\[showDirectory, setShowDirectory\] = useState\(!initialRow\)/);
  assert.equal(dialog.match(/<ChannelProviderPicker/g)?.length, 1);
  assert.match(dialog, /<PopoverContent[\s\S]*container=\{dialogContent\}[\s\S]*\{directory\}[\s\S]*<\/PopoverContent>/);
  assert.match(dialog, /data-testid='channel-provider-directory'>\{directory\}/);
  assert.match(picker, /providers\.map/);
  assert.match(picker, /presets\.map/);
  assert.match(picker, /data-preset=\{entry\.preset\?\.key\}/);
  assert.match(picker, /if \(matches\.length === 1 && enabled\.length === 1\) choose/);
  assert.match(picker, /providerHost\(provider\.baseURL\)/);
  assert.doesNotMatch(picker, /fetch\(|localStorage|dangerouslySetInnerHTML/);
  assert.match(dialog, /canUsePresets = open && !isEdit && !isDuplicate && hasSystemScope\('read_plugins'\)/);
  assert.match(dialog, /if \(!canUsePresets \|\| hasPresetCredentials/);
  assert.ok(matchesProvider('  ＣＯＤＥＸ   oauth ', ['openai', 'Codex OAuth']));
  assert.ok(matchesProvider('小米 MiMo', ['xiaomi', undefined, '小米 MIMO']));
  assert.ok(matchesProvider('openai chat', ['wivre.deepseek/chat', 'DeepSeek', 'OpenAI']));
  assert.equal(matchesProvider('openai other', ['wivre.deepseek/chat', 'DeepSeek', 'OpenAI']), false);
});

test('saved keys stay out of the input even when revealed and replacements require confirmation', () => {
  const defaults = dialog.slice(dialog.indexOf('defaultValues: {'), dialog.indexOf('const { dirtyFields }'));
  assert.match(defaults, /apiKey: undefined,\s*apiKeys: \[\]/);
  const keyInput = dialog.slice(dialog.indexOf("name='credentials.apiKeys'"), dialog.indexOf("data-testid='channel-api-key-input'"));
  assert.doesNotMatch(keyInput, /savedFlatKeys|originalSecret|readOnly=|keyPlan\.keys/);
  assert.match(keyFields, /visible = revealed === index && canWrite/);
  assert.match(keyFields, /visible && <code[^>]+data-testid='channel-saved-key'/);
  assert.match(dialog, /credentials\.apiKeys = keepSavedCredentials \? undefined : keyPlan\.keys/);
  assert.match(dialog, /replaceSavedSet = hasSavedKeys && \(replacing \|\| !sameTarget \|\| !usingFlatKeys \|\| !keyPlan.retained.length\)/);
  assert.match(dialog, /updateInput.credentials && replaceSavedSet\) \|\| resetsEndpoints\) && !confirmReplacement/);
  assert.match(dialog, /expectedUpdatedAt: currentRow.updatedAt/);
  assert.match(dialog, /if \(!hasDraftChanges && keepSavedCredentials\)/);
  assert.match(dialog, /if \(!props.open\) return null;/);
  assert.match(dialog, /channelPermissions.canWrite && \(!row \|\| row.credentials\)/);
});

test('only account usage readers can enable quota reserve', () => {
  for (const type of ['codex', 'claudecode']) {
    assert.ok(supportsQuotaReserve(type, 'official', true));
    assert.ok(supportsQuotaReserve(type, 'official', false, '{"access_token":"synthetic"}'));
    assert.equal(supportsQuotaReserve(type, 'third-party', true, '{"access_token":"synthetic"}'), false);
    assert.equal(supportsQuotaReserve(type, 'official', false, 'sk-ant-oat-synthetic'), false);
    assert.equal(supportsQuotaReserve(type, 'official', false, '{}'), false);
    assert.equal(supportsQuotaReserve(type, 'official', false), false);
  }
  assert.ok(supportsQuotaReserve('codex', 'auth-json', false, '{"tokens":{"access_token":"synthetic"}}'));
  assert.equal(supportsQuotaReserve('github_copilot', 'official', true), false);
  assert.match(dialog, /quotaReserve\.fiveHourPercent == null && quotaReserve\.sevenDayPercent == null/);
  assert.match(dialog, /data-testid='channel-legacy-reserve'[\s\S]*?setQuotaReserve\(null\)/);
  assert.match(dialog, /quotaReserve && !canConfigureReserve && !preserveLegacyReserve/);
});

test('masked rows reveal one value, cancel a removal and restore confirmed removals without writing', () => {
  const { outputText } = ts.transpileModule(keyFields, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023 },
  });
  const state = [];
  let cursor = 0;
  const jsx = (type, props) => ({ type, props });
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useState(initial) {
      const slot = cursor++;
      if (!(slot in state)) state[slot] = initial;
      return [state[slot], (next) => { state[slot] = next; }];
    } },
    'react-i18next': { useTranslation: () => ({ t: (key) => key }) },
    '../data/channel-key-edits': { maskChannelKey },
  };
  const exports = {};
  new Function('require', 'exports', outputText)((name) => modules[name] ?? new Proxy({}, { get: (_, key) => key }), exports);
  const keys = ['synthetic-first', 'synthetic-second'];
  const removed = new Set();
  function nodes(tree) {
    if (Array.isArray(tree)) return tree.flatMap(nodes);
    if (!tree || typeof tree !== 'object') return [];
    return [tree, ...nodes(tree.props?.children)];
  }
  function render(overrides = {}) {
    cursor = 0;
    return nodes(exports.ChannelSavedKeys({
      keys, removed, disabled: new Set(), canWrite: true, replacing: false, canRemoveLast: false, busy: false,
      onRemove: (indexes) => { indexes.forEach((index) => removed.add(index)); return true; },
      onRestore: (index) => removed.delete(index),
      ...overrides,
    }));
  }
  const controls = (id) => render().filter((node) => node.props?.['data-testid'] === id);
  const confirm = () => render().find((node) => node.type === 'ConfirmDialog').props;
  assert.deepEqual(render({ canWrite: false }), []);
  assert.deepEqual(controls('channel-key-mask').map((node) => node.props.children), keys.map(maskChannelKey));
  assert.deepEqual(controls('channel-saved-key'), []);
  for (const index of [0, 1]) {
    controls('channel-toggle-key')[index].props.onClick();
    assert.deepEqual(controls('channel-saved-key').map((node) => node.props.children), [keys[index]]);
  }
  controls('channel-remove-key')[0].props.onClick();
  assert.deepEqual(controls('channel-saved-key'), []);
  assert.equal(confirm().open, true);
  confirm().onOpenChange(false);
  assert.equal(removed.size, 0);
  controls('channel-remove-key')[0].props.onClick();
  confirm().handleConfirm();
  assert.deepEqual([...removed], [0]);
  assert.equal(controls('channel-remove-key')[0].props.disabled, true);
  controls('channel-undo-key')[0].props.onClick();
  assert.equal(removed.size, 0);
  assert.equal(controls('channel-remove-key').length, 2);
});
