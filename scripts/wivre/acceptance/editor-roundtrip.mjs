import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

const model = 'probe-editor-roundtrip';
const alias = 'studio-response';
const name = 'Studio Responses';
const limits = { rpm: 60, tpm: 24000, maxConcurrent: 5, queueSize: 8, queueTimeoutMs: 15000 };
const formats = ['openai/responses', 'openai/responses-ws'];
const readChannel = 'query($id:ID!){node(id:$id){... on Channel{' +
  'id name updatedAt type baseURL status supportedModels defaultTestModel autoSyncSupportedModels ' +
  'credentials{isOAuth apiKeys} endpoints{apiFormat} policies{routingTier webSearch codexSpeed} ' +
  'settings{preferResponsesWebSocket http2ConnectionShards modelMappings{from to} ' +
  'transformOptions{forceArrayInputs reasoningEffortMapping{from to} maxImages imagePruneBatchSize} ' +
  'rateLimit{rpm tpm maxConcurrent queueSize queueTimeoutMs}}}}}';

// Use a dedicated loopback listener. Other channels in the showcase share a
// relay and may poll it independently while the editor is open. Fail on even
// a TCP connection to this disabled channel, including a WebSocket attempt.
export async function verifyEditorRoundtrip({ page, visit, gql, dest, mockKey, fixture }) {
  const app = new URL(page.url());
  assert.ok(app.protocol === 'http:' && app.hostname === '127.0.0.1' && app.pathname.startsWith('/studio/'));
  assert.ok(/^sk-qa-[a-f0-9]{32}$/.test(mockKey));
  const api = app.origin + '/studio/admin/graphql';
  const viewport = page.viewportSize();
  const editor = page.getByTestId('channel-editor');
  const item = id => editor.getByTestId(id);
  const byID = id => editor.locator('#channel-' + id);
  const tab = key => item('channel-editor-' + key);
  const forceArrays = item('editor-transforms').getByRole('checkbox', { name: 'Force Array Inputs', exact: true });
  const before = fixture.editorRequests;
  assert.ok(Number.isSafeInteger(before));
  let connections = 0;
  const isolated = createServer(socket => {
    connections += 1;
    socket.destroy();
  });
  await new Promise((resolve, reject) => {
    isolated.once('error', reject);
    isolated.listen(0, '127.0.0.1', resolve);
  });
  const localProvider = 'http://127.0.0.1:' + isolated.address().port + '/v1';
  const writes = [];
  const images = [];
  let id;
  let violation = false;
  let step = 'open the isolated channel directory';

  const guard = async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== app.origin) {
      // The surrounding smoke harness also blocks external static artwork.
      if (['xhr', 'fetch', 'document'].includes(request.resourceType())) violation = true;
      return route.abort();
    }
    let block = /\/(?:oauth|v1|admin\/channel-(?:probes|prices))(?:\/|$)/i.test(url.pathname);
    if (request.url() === api && request.method() === 'POST') {
      const { query, variables } = request.postDataJSON();
      const input = variables?.input;
      if (/\bcreateChannel\s*\(/.test(query)) {
        block = !!id || writes.length !== 0 || input?.type !== 'openai_responses' ||
          input.name !== name || input.baseURL !== localProvider || input.autoSyncSupportedModels === true ||
          input.credentials?.apiKeys?.length !== 1 || input.credentials.apiKeys[0] !== mockKey;
        writes.push('create');
      } else if (/\bupdateChannel\s*\(/.test(query)) {
        block = !id || variables.id !== id || !variables.expectedUpdatedAt || !input ||
          'credentials' in input || request.postData().includes(mockKey) ||
          (input.baseURL !== undefined && input.baseURL !== localProvider);
        writes.push('edit');
      } else {
        block = /\b(?:testChannel|detectChannelEndpoints|syncChannelModels|fetchModels|updateChannelStatus|updateChannelSettings|bulkEnableChannels|saveChannelEndpoints)\s*\(/.test(query) ||
          /\b\w*OAuth\w*\s*\(/.test(query);
      }
    }
    if (!block) return route.fallback();
    violation = true;
    return route.abort();
  };
  const watch = message => { if (message.text().includes(mockKey)) violation = true; };
  const passive = () => {
    assert.ok(!violation);
    assert.equal(fixture.editorRequests, before);
    assert.equal(connections, 0);
  };
  async function selectTab(key) {
    await tab(key).click();
    await expect(tab(key)).toHaveAttribute('aria-selected', 'true');
    await expect(editor.locator('#editor-page-' + key)).toBeVisible();
  }
  async function save(operation, button) {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === api && r.request().postData()?.includes('mutation ' + operation + '(')),
      button.click(),
    ]);
    const reply = await response.json();
    const row = operation === 'CreateChannel' ? reply.data?.createChannel : reply.data?.updateChannel;
    if (operation === 'CreateChannel' && row?.id) id = row.id;
    assert.ok(response.ok() && !reply.errors && row?.id && row.name === name && row.baseURL === localProvider);
    assert.ok(id === row.id && row.status === 'disabled');
    passive();
  }
  async function read(edited) {
    const { node } = await gql(readChannel, { id });
    assert.ok(node.id === id && node.name === name && node.type === 'openai_responses' && node.baseURL === localProvider);
    assert.equal(node.status, 'disabled');
    assert.ok(!node.autoSyncSupportedModels && node.defaultTestModel === model);
    assert.deepEqual(node.supportedModels, [model]);
    assert.ok(!node.credentials?.isOAuth && node.credentials?.apiKeys?.length === 1 && node.credentials.apiKeys[0] === mockKey);
    assert.deepEqual(node.endpoints.map(ep => ep.apiFormat).sort(), formats);
    assert.deepEqual(node.policies, { routingTier: 'preferred', webSearch: 'other_channels', codexSpeed: 'fast' });
    const settings = node.settings;
    assert.equal(settings.preferResponsesWebSocket, true);
    assert.equal(settings.http2ConnectionShards, 2);
    if (edited) {
      assert.deepEqual(settings.modelMappings, [{ from: alias, to: model }]);
      assert.deepEqual(settings.transformOptions, {
        forceArrayInputs: true, reasoningEffortMapping: [{ from: 'xhigh', to: 'high' }],
        maxImages: 8, imagePruneBatchSize: 2,
      });
      assert.deepEqual(settings.rateLimit, limits);
    } else {
      assert.ok(!settings.modelMappings?.length && !settings.rateLimit?.maxConcurrent);
    }
    return node.updatedAt;
  }
  async function checks() {
    await expect(tab('checks')).toHaveAttribute('aria-selected', 'true');
    await expect(item('editor-save-first')).toHaveCount(0);
    const capacity = item('probe-concurrency');
    const charge = item('probe-billing');
    await expect(item('checks-billing')).toHaveAttribute('aria-selected', 'true');
    await expect(charge).toHaveAttribute('aria-busy', 'false');
    await expect(item('start-billing')).toBeEnabled();
    await charge.getByTestId('probe-options').click();
    const source = charge.getByRole('combobox', { name: 'Billing source' });
    await expect(source).toHaveValue('auto');
    await source.selectOption('newapi');
    await expect(item('start-billing')).toBeEnabled();
    await source.selectOption('auto');
    await item('checks-tools').click();
    await expect(item('tool-model')).toHaveValue(model);
    for (const id of ['verify-all-tools', 'probe-scope', 'editor-open-test']) {
      await expect(item(id)).toBeVisible();
      await expect(item(id)).toBeEnabled();
    }
    await expect(item('verify-protocols')).toHaveCount(0);
    await expect(item('probe-scope')).toHaveValue('common');
    await item('probe-scope').selectOption('protocols');
    await expect(item('tool-cost-notice')).toContainText('3');
    await expect(item('protocol-report').locator('[data-format]')).toHaveCount(3);
    await item('probe-scope').selectOption('all');
    await expect(item('tool-cost-notice')).toContainText('7');
    await item('probe-scope').selectOption('common');
    await item('checks-concurrency').click();
    await expect(capacity).toHaveAttribute('aria-busy', 'false');
    await expect(item('start-concurrency')).toBeEnabled();
    const width = capacity.getByRole('combobox', { name: 'Parallel requests' });
    await expect(width).toHaveValue('5');
    await width.selectOption('1');
    await selectTab('routing');
    await selectTab('checks');
    await expect(width).toHaveValue('1');
    await width.selectOption('5');
    await item('checks-billing').click();
    await expect(item('cancel-tools')).toHaveCount(0);
    await expect(item('measured-charge')).toHaveCount(0);
    passive();
  }

  try {
    await page.route('**/*', guard);
    page.on('console', watch);
    await page.setViewportSize({ width: 1440, height: 980 });
    await visit('/channels');
    await page.getByTestId('add-channel-button').click();
    await item('provider-custom').click();
    await expect(editor).toHaveAttribute('data-mode', 'create');
    step = 'configure an HTTP Responses gateway';
    await item('api-format-select').click();
    await page.getByRole('option', { name: 'OpenAI (Responses)', exact: true }).click();
    await expect(item('oauth-start')).toHaveCount(0);
    await item('channel-name-input').fill(name);
    await item('channel-base-url-input').fill(localProvider);
    await item('responses-transport').click();
    await page.locator('[role=option][data-transport=prefer]').click();
    await expect(item('responses-transport')).toContainText('WebSocket first');
    await item('channel-model-input').fill(model);
    await expect(item('responses-transport')).toHaveAccessibleName('Responses transport · HTTP / WebSocket');
    await item('channel-add-model').click();
    await expect(item('default-test-model-select')).toHaveText(model);
    await item('channel-api-key-input').fill(mockKey);

    step = 'configure routing and connection settings';
    await selectTab('routing');
    for (const [menu, choice] of [['routing-tier', 'preferred'], ['web-search-policy', 'other_channels'], ['codex-speed-policy', 'fast']]) {
      await item(menu).click();
      await page.getByTestId(menu + '-' + choice).click();
    }
    await expect(item('remote-compaction-policy')).toHaveCount(0);
    await selectTab('transport');
    await item('channel-http2-shards-select').click();
    await page.getByRole('option', { name: '2', exact: true }).click();

    step = 'save without enabling or running checks';
    await selectTab('checks');
    await expect(item('editor-save-first')).toBeVisible();
    await expect(item('start-concurrency')).toHaveCount(0);
    await expect(item('verify-all-tools')).toHaveCount(0);
    assert.equal(writes.length, 0);
    await save('CreateChannel', item('editor-save-verify'));
    await expect(page.locator('[data-testid=channel-editor][data-mode=create]')).toHaveCount(0);
    await expect(editor).toHaveAttribute('data-mode', 'edit');
    await checks();
    const initialRevision = await read(false);

    step = 'edit model alias and request conversion';
    await selectTab('models');
    await item('editor-add-aliases').click();
    await byID('aliases-0-from').fill(alias);
    await byID('aliases-0-to').click();
    await page.locator('[cmdk-item]:visible').filter({ hasText: model }).click();
    await expect(byID('aliases-0-to')).toHaveValue(model);
    await forceArrays.click();
    await expect(forceArrays).toBeChecked();
    await item('editor-add-transforms').click();
    await byID('transforms-0-from').fill('xhigh');
    await byID('transforms-0-to').fill('high');
    step = 'verify image limit and pruning fields';
    await expect(byID('transforms-0-from')).toHaveValue('xhigh');
    await expect(byID('transforms-0-to')).toHaveValue('high');
    await expect(byID('image-batch')).toBeDisabled();
    await byID('max-images').fill('8');
    await expect(byID('max-images')).toHaveValue('8');
    await expect(byID('image-batch')).toBeEditable();
    await byID('image-batch').fill('2');
    await expect(byID('image-batch')).toHaveValue('2');
    step = 'save bounded request and queue limits';
    await selectTab('routing');
    for (const [field, value] of Object.entries(limits)) await item('channel-limit-' + field).fill(String(value));
    await save('UpdateChannel', item('channel-submit-button'));
    await expect(editor).toBeHidden();
    const revision = await read(true);
    assert.notEqual(revision, initialRevision);

    step = 'reopen and verify saved transport and credential state';
    await visit('/channels');
    const row = page.getByTestId('channel-cards').getByRole('article', { name, exact: true });
    await row.getByRole('button', { name: 'Edit · ' + name, exact: true }).click();
    await expect(editor).toHaveAttribute('data-mode', 'edit');
    await expect(tab('connect')).toHaveAttribute('aria-selected', 'true');
    await expect(item('channel-api-key-input')).toHaveValue('');
    await expect(item('channel-key-mask')).toHaveCount(1);
    await expect(item('channel-saved-key')).toHaveCount(0);
    await expect(item('channel-base-url-input')).toHaveValue(localProvider);
    await expect(item('api-format-select')).toHaveText('OpenAI (Responses)');
    await expect(item('responses-transport')).toContainText('WebSocket first');
    await expect(item('default-test-model-select')).toHaveText(model);
    await selectTab('transport');
    await expect(item('channel-http2-shards-select')).toHaveText('2');

    step = 'verify policy, limits, mappings and measurements on reload';
    await selectTab('routing');
    await expect(item('routing-tier')).toContainText('Preferred');
    await expect(item('web-search-policy')).toContainText('Other channels');
    await expect(item('codex-speed-policy')).toContainText('Fast');
    for (const [field, value] of Object.entries(limits)) await expect(item('channel-limit-' + field)).toHaveValue(String(value));
    await selectTab('models');
    await expect(item('editor-aliases-row')).toHaveCount(1);
    await expect(item('editor-transforms-row')).toHaveCount(1);
    for (const [field, value] of [['aliases-0-from', alias], ['aliases-0-to', model],
      ['transforms-0-from', 'xhigh'], ['transforms-0-to', 'high'], ['max-images', '8'], ['image-batch', '2']]) {
      await expect(byID(field)).toHaveValue(value);
    }
    await expect(forceArrays).toBeChecked();
    await selectTab('checks');
    await checks();
    assert.equal(await read(true), revision);
    assert.deepEqual(writes, ['create', 'edit']);

    step = 'capture validated non-credential tabs';
    await page.evaluate(() => document.fonts.ready);
    for (const key of ['checks', 'models', 'routing']) {
      await selectTab(key);
      await page.mouse.move(1, 1);
      await expect(item('channel-key-mask')).toBeHidden();
      await expect(item('channel-saved-key')).toHaveCount(0);
      await expect(page.locator('[data-sonner-toast][data-type=error]')).toHaveCount(0);
      assert.ok(await page.evaluate(secret => !document.body.innerText.includes(secret) &&
        [...document.querySelectorAll('input,textarea')].every(el => !el.value.includes(secret)), mockKey));
      images.push([key, await page.screenshot({ animations: 'disabled' })]);
    }
    await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(editor).toBeHidden();
    step = 'inspect all routes and stage a reversible override without saving';
    await row.getByTestId('channel-details-toggle').click();
    await expect(row.getByTestId('endpoint-inventory').locator('[data-format]')).toHaveCount(4);
    await row.getByTestId('open-detail-endpoints').click();
    const dialog = page.getByTestId('channel-endpoint-dialog');
    const routeList = dialog.getByTestId('endpoint-inventory');
    const search = routeList.locator('[data-format="openai/search"]');
    await expect(dialog).toBeVisible();
    await expect(routeList.locator('[data-format]')).toHaveCount(4);
    await expect(routeList.locator('[data-format="openai/responses-ws"]')).toHaveCount(1);
    await expect(search).toHaveAttribute('data-source', 'builtin');
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 870 });
      await expect.poll(() => dialog.evaluate(root => [root, ...root.querySelectorAll('.endpoint-entry,[role=tab]')]
        .every(element => element.scrollWidth <= element.clientWidth + 1))).toBe(true);
      images.push(['endpoints-' + width, await page.screenshot({ animations: 'disabled' })]);
    }
    await dialog.getByTestId('edit-endpoint-openai/search').click();
    await dialog.locator('#endpoint-path').fill('relative');
    await dialog.getByTestId('endpoint-stage').click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await dialog.locator('#endpoint-path').fill('/custom-search');
    await dialog.getByTestId('endpoint-stage').click();
    await expect(search).toHaveAttribute('data-source', 'override');
    await expect(search).toContainText('/custom-search');
    await expect(dialog.getByTestId('save-endpoints')).toBeEnabled();
    await dialog.getByTestId('endpoint-checks').click();
    await expect(dialog.getByTestId('verify-all-tools')).toHaveCount(0);
    await dialog.getByTestId('endpoint-routes').click();
    await dialog.getByTestId('remove-endpoint-openai/search').click();
    await expect(search).toHaveAttribute('data-source', 'builtin');
    await expect(dialog.getByTestId('save-endpoints')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    assert.equal(await read(true), revision);
    passive();
    assert.deepEqual(writes, ['create', 'edit']);
  } catch (error) {
    // The outer smoke runner captures failures. Discard any visible draft
    // before handing control back and omit Playwright's submitted values.
    await page.goto('about:blank').catch(() => page.close().catch(() => {}));
    const line = String(error?.stack ?? '').match(/editor-roundtrip[.]mjs:(\d+):\d+/)?.[1];
    const category = error?.name === 'TimeoutError' ? 'timeout' : error?.name === 'AssertionError' ? 'assertion' : 'operation';
    throw Error('Editor round trip failed during ' + step + (line ? ' at line ' + line : '') + ' (' + category + ')');
  } finally {
    await new Promise(resolve => isolated.close(resolve));
    page.off('console', watch);
    await page.unroute('**/*', guard).catch(() => {});
    if (id) {
      await gql('mutation($ids:[ID!]!){bulkDeleteChannels(ids:$ids)}', { ids: [id] })
        .catch(() => { throw Error('Editor round trip fixture cleanup failed'); });
    }
    if (viewport && !page.isClosed()) await page.setViewportSize(viewport);
  }
  passive();
  for (const [key, data] of images) writeFileSync(join(dest, 'editor-flow-' + key + '.png'), data);
  console.log('PASS disabled Responses channel, WebSocket preference, passive checks, edit and reload');
}
