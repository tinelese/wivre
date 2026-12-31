import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import * as keyEdits from '../data/channel-key-edits.ts';

// Execute the shipped component with controlled hooks and mutation boundaries. The
// returned JSX tree retains its real event handlers and status/count computations.
const { outputText } = ts.transpileModule(
  readFileSync(new URL('./channels-api-key-management-dialog.tsx', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023 } }
);

function manager({ row, latest, canWrite = true, statusUnavailable = false } = {}) {
  const ref = 'vertex-sa:synthetic-account';
  const state = [];
  let cursor = 0;
  let initialized = false;
  let disabled = false;
  const effects = [];
  const mutation = (mutateAsync = async () => {}) => ({ mutateAsync, isPending: false });
  const hooks = {
    useState(initial) {
      const slot = cursor++;
      if (!(slot in state)) state[slot] = initial;
      return [state[slot], (next) => { state[slot] = typeof next === 'function' ? next(state[slot]) : next; }];
    },
    useMemo: (compute) => compute(),
    useRef: (current) => ({ current }),
    useEffect: (effect) => { if (!initialized) effects.push(effect); },
  };
  const writes = [];
  const data = {
    useChannelDisabledAPIKeys: () => ({ data: disabled ? [{ key: ref }] : [], isLoading: false, isError: statusUnavailable }),
    useDisableChannelAPIKey: () => mutation(async () => { disabled = true; }),
    useEnableChannelAPIKey: () => mutation(async () => { disabled = false; }),
    useTestChannelAPIKey: () => mutation(async () => ({ keyPrefix: 'synthetic', success: true, latency: 1, disabled })),
    useUpdateChannel: (options) => mutation(async ({ input }) => {
      if (!options.verifyKeySource(latest ?? currentRow, input)) throw new Error('conflict');
      writes.push(input);
    }),
  };
  const currentRow = row ?? {
    id: 'channel-synthetic', type: 'gemini_vertex', name: 'synthetic',
    credentials: { apiKeys: ['synthetic-key'], vertexServiceAccounts: [{ credentialRef: ref, jsonData: '{}', projectID: 'synthetic' }] },
  };
  const modules = {
    react: hooks,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-i18next': { useTranslation: () => ({ t: (key) => key }) },
    '../context/channels-context': { useChannels: () => ({ setOpen() {} }) },
    '../data/channels': data,
    '../data/channel-key-edits': keyEdits,
    '@/hooks/usePermissions': { usePermissions: () => ({ channelPermissions: { canWrite } }) },
    sonner: { toast: { error() {}, info() {} } },
    '../data/vertex-service-account': {
      getVertexServiceAccountIdentity: () => ({ clientEmail: 'synthetic@example.invalid' }),
      maskVertexCredentialRef: () => 'masked',
    },
  };
  const exports = {};
  new Function('require', 'exports', outputText)((name) => modules[name] ?? new Proxy({}, { get: (_, key) => key }), exports);
  function render() {
    cursor = 0;
    let tree = exports.ChannelsAPIKeyManagementDialog({ open: true, currentRow, onOpenChange() {} });
    if (!initialized) {
      initialized = true;
      effects.forEach((effect) => effect());
      cursor = 0;
      tree = exports.ChannelsAPIKeyManagementDialog({ open: true, currentRow, onOpenChange() {} });
    }
    return tree;
  }
  return { render, writes, isServerDisabled: () => disabled };
}

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}

function accountRow(tree) {
  return nodes(tree).find((node) => node.type === 'TableRow' && node.props.children?.[0]?.props.className === 'font-medium');
}

async function toggle(manager, label) {
  const row = accountRow(manager.render());
  const button = nodes(row).find((node) => node.props?.['aria-label'] === `channels.dialogs.keyManagement.${label}`);
  assert.ok(button, `${label} action must be visible`);
  const popover = nodes(row).find((node) => node.type === 'Popover' && nodes(node).includes(button));
  popover.props.onOpenChange(true);
  const confirmation = nodes(accountRow(manager.render())).find(
    (node) => node.type === 'Popover' && node.props.open
  );
  await nodes(confirmation).find((node) => node.type === 'Button' && node.props.children === 'common.buttons.confirm').props.onClick();
}

test('a tested disabled JSON credential becomes enabled after successful recovery', async () => {
  const view = manager();
  await toggle(view, 'disable');
  const testButton = nodes(accountRow(view.render())).find(
    (node) => node.props?.['aria-label'] === 'channels.dialogs.keyManagement.test'
  );
  await testButton.props.onClick();
  await toggle(view, 'enable');

  assert.equal(view.isServerDisabled(), false);
  const row = accountRow(view.render());
  assert.ok(nodes(row).some((node) => node.props?.['aria-label'] === 'channels.dialogs.keyManagement.disable'));
  assert.equal(nodes(row).some((node) => node.props?.children === 'channels.dialogs.keyManagement.disabled'), false);
});

const keyRow = () => ({
  id: 'channel-key-list', type: 'openai', name: 'sample', baseURL: 'https://example.invalid/v1',
  credentials: { apiKeys: ['first-synthetic-key', 'second-synthetic-key'] },
});

test('an ordinary import appends unique keys, and an explicit reveal shows a single key', async () => {
  const view = manager({ row: keyRow() });
  const rendered = () => nodes(view.render());
  const textarea = () => rendered().find((node) => node.type === 'Textarea');
  const reveal = () => rendered().find((node) => node.props?.['aria-label'] === 'channels.editor.showSaved 1');
  assert.equal(textarea().props.value, '');
  assert.equal(rendered().some((node) => node.props?.children === 'first-synthetic-key'), false);
  reveal().props.onClick();
  assert.equal(rendered().find((node) => node.props?.['data-testid'] === 'channel-saved-key').props.children, 'first-synthetic-key');
  assert.equal(textarea().props.value, '');
  textarea().props.onChange({ target: { value: 'first-synthetic-key\nthird-synthetic-key\nthird-synthetic-key' } });
  await rendered().find((node) => node.type === 'Button' && node.props.children?.includes?.('channels.dialogs.keyManagement.importButton')).props.onClick();
  assert.deepEqual(view.writes, [{ credentials: { apiKeys: ['first-synthetic-key', 'second-synthetic-key', 'third-synthetic-key'] } }]);
  assert.equal(rendered().some((node) => node.props?.['data-testid'] === 'channel-saved-key'), false);
});

test('missing write permission and account-only channels cannot edit a normal API key list', () => {
  assert.equal(manager({ row: keyRow(), canWrite: false }).render(), null);
  const row = { ...keyRow(), type: 'codex', credentials: { isOAuth: true, apiKey: '{"access_token":"sample"}' } };
  const tree = nodes(manager({ row }).render());
  assert.equal(tree.some((item) => item.type === 'Textarea'), false);
  assert.equal(tree.some((item) => item.props?.['data-testid'] === 'channel-saved-key'), false);
});

test('changed keys or destinations leave the pasted draft open without writing', async () => {
  const row = keyRow();
  for (const latest of [
    { ...row, credentials: null },
    { ...row, credentials: { apiKeys: ['other-key'] } },
    { ...row, endpoints: [{ apiFormat: 'openai/responses', baseURL: 'https://other.invalid' }] },
  ]) {
    const view = manager({ row, latest });
    const rendered = () => nodes(view.render());
    const textarea = () => rendered().find((node) => node.type === 'Textarea');
    textarea().props.onChange({ target: { value: 'synthetic-paste' } });
    await rendered().find((node) => node.type === 'Button' && node.props.children?.includes?.('channels.dialogs.keyManagement.importButton')).props.onClick();
    assert.deepEqual(view.writes, []);
    assert.equal(textarea().props.value, 'synthetic-paste');
  }
});

test('failed status reads cannot make a disabled key look available for batch changes', () => {
  const tree = nodes(manager({ row: keyRow(), statusUnavailable: true }).render());
  assert.equal(tree.find((node) => node.type === 'Textarea').props.disabled, true);
  assert.ok(tree.some((node) => node.props?.role === 'alert'));
});
