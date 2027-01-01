import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { gatewayAdapter, matchingModelIDs, matchesProvider, modelChange, parseModelIDs, providerHost } from './channel-editor-state.ts';

test('only service hostnames are shown or searched, never connection details', () => {
  assert.equal(providerHost('https://EXAMPLE.invalid:8443/private?account=hidden#fragment'), 'example.invalid');
  assert.equal(providerHost('wss://gateway.example.invalid/v1#'), 'gateway.example.invalid');
  for (const address of [undefined, '', 'https://operator@example.invalid/', 'https://user:pass@example.invalid/', 'file:///tmp/model', 'invalid']) {
    assert.equal(providerHost(address), '');
  }
});

test('custom gateways use an existing wire adapter and never guess one from an arbitrary format', () => {
  for (const [format, provider, type] of [
    ['openai/chat_completions', 'openai', 'openai'],
    ['openai/responses', 'openai', 'openai_responses'],
    ['anthropic/messages', 'anthropic', 'anthropic'],
    ['gemini/contents', 'gemini', 'gemini'],
  ]) {
    assert.deepEqual(gatewayAdapter(format), { provider, type });
  }
  assert.equal(gatewayAdapter('openai/realtime-ws'), undefined);
  assert.equal(gatewayAdapter('unknown'), undefined);
});

test('model paste preserves namespaced IDs, case and manual ownership when mixed with current models', () => {
  const values = parseModelIDs(' vendor/A\r\nvendor/B\n vendor/A\tlocal-id, vendor/a， older-id ,, ');
  assert.deepEqual(values, ['vendor/A', 'vendor/B', 'local-id', 'vendor/a', 'older-id']);
  assert.deepEqual(modelChange(['vendor/B', 'older-id'], values), {
    add: ['vendor/A', 'local-id', 'vendor/a'], remove: [],
  });
  assert.deepEqual(parseModelIDs(' \n,，\r\n\t'), []);
});

test('inline model search keeps catalog order and excludes selected IDs without touching the catalog', () => {
  const catalog = Object.freeze(['x/a', 'x/other', 'X/A-2', 'x/a', 'a', 'X/A-3']);
  assert.deepEqual(matchingModelIDs(catalog, ['x/a'], '  x/A '), ['X/A-2', 'X/A-3']);
  assert.deepEqual(matchingModelIDs(catalog, ['x/other'], ''), ['x/a', 'X/A-2', 'a', 'X/A-3']);
  assert.deepEqual(matchingModelIDs(catalog, [], 'x/a, a'), []);
  assert.deepEqual(matchingModelIDs(catalog, [], 'y/a'), []);
});

// Render the same directory used by the dialog with an in-memory input,
// avoiding any network, account or browser setup in this unit suite.
function directory() {
  const source = readFileSync(new URL('./channel-provider-picker.tsx', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023 },
  });
  const jsx = (type, props) => ({ type, props });
  const actions = [];
  let query = '';
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useLayoutEffect() {},
      useRef: (initial) => ({ current: initial }),
      useState: () => [query, (next) => { query = next; }],
    },
    'react-i18next': { useTranslation: () => ({ t: (key) => key }) },
    '../data/config_channels': { getDefaultBaseURL: (type) => 'https://' + type + '.example.invalid/v1' },
    './channel-editor-state': { matchesProvider, providerHost },
  };
  const exports = {};
  new Function('require', 'exports', outputText)((name) => modules[name] ?? new Proxy({}, { get: (_, key) => key }), exports);
  const options = {
    providers: ['openai', 'anthropic', 'gemini', 'codex', 'xiaomi', 'github_copilot', 'openrouter', 'siliconflow', 'ollama'].map((key) =>
      ({ key, label: key, icon: key, channelTypes: [key] })),
    presets: [{ key: 'example/new', plugin: 'Installed', provider: {
      name: 'Test service', protocol: 'openai', baseURL: 'https://example.test/private?value=hidden',
    } }],
    editing: false,
    hasCredentials: false,
    onSelect: (key) => actions.push(key),
    onPreset: ({ key }) => actions.push(key),
  };
  function nodes(tree) {
    if (Array.isArray(tree)) return tree.flatMap(nodes);
    if (!tree || typeof tree !== 'object') return [];
    return [tree, ...nodes(tree.props?.children)];
  }
  function render(overrides = {}) {
    const tree = exports.ChannelProviderPicker({ ...options, ...overrides });
    const children = nodes(tree);
    const search = children.find((node) => node.props['data-testid'] === 'provider-search');
    return {
      options: children.filter((node) => node.props.role === 'option').map((node) => node.props),
      type: (value) => search.props.onChange({ target: { value } }),
      enter: (composing = false) => tree.props.onKeyDown({
        key: 'Enter', target: search.props.ref.current, nativeEvent: { isComposing: composing }, preventDefault() {},
      }),
      custom: children.find((node) => node.props['data-testid'] === 'provider-custom'),
    };
  }
  return { render, actions };
}

test('directory selection is explicit, IME-safe and local to its current results', () => {
  const { render, actions } = directory();
  assert.equal(render().options.filter((option) => option['aria-selected']).length, 0);
  assert.equal(render({ current: 'openai' }).options.find((option) => option['aria-selected'])['data-testid'], 'provider-openai');
  render().type('OpenAI');
  render().enter();
  assert.deepEqual(actions, []);
  render().type('ＣＯＤＥＸ OAuth');
  render().enter(true);
  assert.deepEqual(actions, []);
  render().enter();
  render().type('openrouter.example.invalid');
  render().enter();
  render().type('硅基流动');
  render().enter();
  render().type('Sub2API');
  render().enter();
  render().type('unlisted.example.invalid');
  render().enter();
  assert.deepEqual(actions, ['codex', 'openrouter', 'siliconflow', 'custom']);
  render().custom.props.onClick();
  assert.equal(actions.length, 5);
  assert.equal(actions.at(-1), 'custom');
});

test('a plugin can be located by domain and cannot replace a credential-bearing draft', () => {
  const { render, actions } = directory();
  render().type('hidden');
  assert.equal(render().options.length, 0);
  render().type('example.test');
  const locked = render({ hasCredentials: true });
  assert.equal(locked.options.length, 1);
  assert.equal(locked.options[0].disabled, true);
  locked.enter();
  locked.options[0].onClick();
  assert.deepEqual(actions, []);
  render().enter();
  assert.deepEqual(actions, ['example/new']);
  render().type('oauth');
  assert.ok(render().options.length > 0);
  assert.equal(render({ editing: true }).options.length, 0);
});
