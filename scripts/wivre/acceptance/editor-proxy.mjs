import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

// Only for browser-smoke's disposable, English-language showcase. Each proxy
// answers the absolute-form GET itself. No fixture dials or forwards a URL.
export async function verifyEditorProxy({ page, visit, gql, dest, mockKey }) {
  const origin = new URL(page.url());
  assert.ok(origin.protocol === 'http:' && origin.hostname === '127.0.0.1' && origin.pathname.startsWith('/studio/'));
  assert.ok(/^sk-qa-[a-f0-9]{32}$/.test(mockKey), 'expected a generated showcase fixture');
  const endpoint = origin.origin + '/studio/admin/graphql';
  const draftKey = 'sk-qa-' + randomBytes(16).toString('hex');
  const retained = 'sk-qa-' + randomBytes(16).toString('hex');
  const username = 'editor-fixture';
  const password = randomBytes(16).toString('hex');
  const basic = Buffer.from(username + ':' + password).toString('base64');
  const privateError = 'fixture-detail-' + randomBytes(8).toString('hex');
  const sensitive = [mockKey, draftKey, retained, password, basic, privateError];
  const leaked = text => sensitive.some(value => text.includes(value));
  const addresses = {};
  const servers = [];
  const hits = [];
  let baseURL;
  let holdNext = false;
  let delayed;
  let savedID;
  let forbidden = false;
  let logged = false;
  let step = 'start loopback fixtures';
  const viewport = page.viewportSize();

  async function listen(route) {
    const server = createServer((req, res) => {
      const expected = route === 'direct' ? '/v1/models' : baseURL + '/models';
      const key = req.headers.authorization === 'Bearer ' + mockKey ? 'saved'
        : req.headers.authorization === 'Bearer ' + retained ? 'retained'
          : req.headers.authorization === 'Bearer ' + draftKey ? 'draft' : 'unknown';
      const auth = req.headers['proxy-authorization'];
      const proxyAuth = auth === undefined ? 'none' : auth === 'Basic ' + basic ? 'fixture' : 'unexpected';
      const valid = req.socket.remoteAddress === '127.0.0.1' && req.method === 'GET' && req.url === expected;
      hits.push({ route, key, proxyAuth, valid, closed: req.headers.connection === 'close' });
      res.setHeader('Content-Type', 'application/json');
      if (!valid || key === 'unknown' || proxyAuth === 'unexpected' || route === 'reject') {
        res.writeHead(route === 'reject' ? 503 : 400);
        res.end(JSON.stringify({ error: { message: privateError } }));
        return;
      }
      res.end(JSON.stringify({ object: 'list', data: [{ object: 'model', id: 'catalog-' + route }] }));
    });
    server.on('connect', (_req, socket) => { forbidden = true; socket.destroy(); });
    server.on('clientError', (_error, socket) => socket.destroy());
    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    addresses[route] = 'http://127.0.0.1:' + server.address().port;
  }

  // Guard the outgoing preview before it reaches the gateway. Leave valid
  // requests untouched so the selected transport and saved-key lookup run.
  const guard = async route => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    const { query, variables } = request.postDataJSON();
    if (/\bfetchModels\s*\(/.test(query)) {
      const input = variables?.input;
      const proxy = input?.proxy;
      const knownRoute = proxy?.type === 'disabled' && !proxy.url ||
        proxy?.type === 'url' && [addresses.saved, addresses.draft, addresses.reject].includes(proxy.url);
      if (input?.channelType === 'openai' && input.baseURL === baseURL && knownRoute &&
        (!input.channelID || input.channelID === savedID) && (!input.apiKey || input.apiKey === draftKey)) {
        if (holdNext) {
          holdNext = false;
          delayed = route;
          return;
        }
        return route.fallback();
      }
    } else if (!/\b(?:createChannel|updateChannel|updateChannelSettings|saveProxyPreset|syncChannelModels)\s*\(/.test(query)) {
      return route.fallback();
    }
    forbidden = true;
    return route.fulfill({ json: { errors: [{ message: 'Unexpected editor operation' }] } });
  };
  const watch = msg => { if (leaked(msg.text())) logged = true; };
  const draftName = 'Unsaved proxy preview';
  const savedName = 'Saved proxy preview';
  const read = async () => {
    const { queryChannels, proxyPresets } = await gql(
      'query($names:[String!]!){queryChannels(input:{first:3,where:{nameIn:$names}}){edges{node{' +
      'id name status updatedAt baseURL supportedModels defaultTestModel settings{proxy{type url disableConnectionReuse}}' +
      '}}} proxyPresets{url}}', { names: [draftName, savedName] });
    assert.ok(!proxyPresets.some(p => Object.values(addresses).includes(p.url)));
    return queryChannels.edges.map(({ node }) => node);
  };

  const editor = page.getByTestId('channel-editor');
  const control = name => editor.getByTestId('channel-' + name);
  const button = control('fetch-models');
  const keyInput = control('api-key-input');
  const proxyURL = control('proxy-url');
  const catalog = editor.locator('[data-editor-view="catalog"]');
  const choose = async name => {
    await control('proxy-mode').click();
    await page.getByRole('option', { name }).click();
  };
  const openSaved = async () => {
    await visit('/channels');
    const row = page.getByTestId('channel-cards').getByRole('article', { name: savedName, exact: true });
    await row.getByRole('button', { name: 'Edit · ' + savedName, exact: true }).click();
    await expect(editor).toHaveAttribute('data-mode', 'edit');
    await expect(control('editor-connect')).toBeVisible();
    await expect(proxyURL).toHaveValue(addresses.saved);
    await expect(keyInput).toHaveValue('');
    await expect(control('saved-key')).toHaveCount(0);
    assert.ok(!(await editor.innerText()).includes(mockKey));
  };
  const discard = async () => {
    await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Discard changes', exact: true }).click();
    await expect(editor).toBeHidden();
    assert.ok(await page.evaluate(values => {
      const text = document.body.innerText + JSON.stringify(localStorage) + JSON.stringify(sessionStorage);
      return values.every(value => !text.includes(value));
    }, sensitive));
  };

  const expectedHits = [];
  const errors = page.locator('[data-sonner-toast][data-type=error]');
  const preview = async (route, key, { auth = false, blocked = false } = {}) => {
    await expect(button).toBeEnabled();
    if (route === 'reject' || blocked) {
      await page.mouse.move(1, 1);
      await expect(errors).toHaveCount(0, { timeout: 10000 });
    }
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === endpoint && /\bfetchModels\s*\(/.test(r.request().postData() || '')),
      button.click(),
    ]);
    assert.ok(!forbidden && response.ok());
    const input = response.request().postDataJSON().variables.input;
    assert.equal(input.proxy.type, route === 'direct' ? 'disabled' : 'url');
    assert.equal(input.proxy.url, route === 'direct' ? undefined : addresses[route]);
    if (key === 'saved' || key === 'retained') {
      assert.equal(input.savedKeyIndex, key === 'saved' ? 0 : 1);
      assert.ok(Date.parse(input.expectedUpdatedAt));
      assert.ok(!response.request().postData().includes(retained));
      assert.ok(input.channelID === savedID && !input.apiKey && !response.request().postData().includes(mockKey));
    } else {
      assert.ok(!input.channelID && input.apiKey === draftKey);
    }
    const text = await response.text();
    assert.ok(!leaked(text));
    const payload = JSON.parse(text).data?.fetchModels;
    assert.ok(payload && !payload.fallback);
    if (!blocked) {
      expectedHits.push({ route, key, proxyAuth: auth ? 'fixture' : 'none', valid: true, closed: auth });
    }
    assert.deepEqual(hits, expectedHits);
    if (blocked || route === 'reject') {
      assert.ok(payload.error && !payload.models.length);
      await expect(errors.first()).toBeVisible();
      assert.ok(!leaked(await errors.first().innerText()));
      await expect(catalog).toBeHidden();
      return;
    }
    assert.ok(!payload.error && payload.models.length === 1 && payload.models[0].id === 'catalog-' + route);
    await expect(catalog).toBeVisible();
    await expect(catalog).toContainText('catalog-' + route);
    await editor.getByTestId('close-fetched-models').click();
    await expect(catalog).toBeHidden();
  };

  try {
    await listen('direct');
    baseURL = addresses.direct + '/v1';
    for (const route of ['saved', 'draft', 'reject']) await listen(route);
    page.on('console', watch);
    await page.route(endpoint, guard);
    await page.setViewportSize({ width: 1440, height: 940 });
    assert.equal((await read()).length, 0);

    step = 'create draft on Connect';
    await visit('/channels');
    await page.getByTestId('add-channel-button').click();
    await editor.getByTestId('provider-custom').click();
    await expect(editor).toHaveAttribute('data-mode', 'create');
    await expect(control('editor-connect')).toBeVisible();
    await control('name-input').fill(draftName);
    await expect(control('proxy-mode')).toHaveText('Gateway environment');
    await control('base-url-input').fill(baseURL);
    await keyInput.fill(draftKey);
    await choose(/^Custom URL/i);
    await expect(button).toBeDisabled();
    await proxyURL.fill(addresses.draft);
    await editor.locator('#channel-proxy-username').fill(username);
    await editor.locator('#channel-proxy-password').fill(password);
    await editor.getByRole('checkbox', { name: /new proxy connection/i }).click();
    step = 'preserve connection draft across transport tabs';
    await control('editor-transport').click();
    await control('editor-connect').click();
    await expect(proxyURL).toHaveValue(addresses.draft);
    step = 'authenticated model preview before creation';
    await preview('draft', 'draft', { auth: true });
    assert.equal((await read()).length, 0);
    step = 'discard unsaved channel';
    await discard();
    assert.equal((await read()).length, 0);

    step = 'prepare isolated edit fixture';
    const { createChannel } = await gql('mutation($input:CreateChannelInput!){createChannel(input:$input){id status}}', {
      input: { type: 'openai', name: savedName, baseURL, credentials: { apiKeys: [mockKey, retained] },
        settings: { proxy: { type: 'url', url: addresses.saved } }, autoSyncSupportedModels: false,
        supportedModels: ['stored-model'], defaultTestModel: 'stored-model' },
    });
    savedID = createChannel.id;
    if (createChannel.status !== 'disabled') {
      await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:disabled){id}}', { id: savedID });
    }
    const before = await read();
    assert.ok(before.length === 1 && before[0].id === savedID && before[0].settings.proxy.url === addresses.saved);

    step = 'reuse saved proxy by channel ID';
    await openSaved();
    await preview('saved', 'saved');
    step = 'override saved proxy with direct connection';
    await choose(/^Direct connection$/i);
    await preview('direct', 'saved');

    step = 'same host and different tenant must request a new key';
    await control('base-url-input').fill(addresses.direct + '/other/v1');
    await expect(editor.getByTestId('catalog-path-hint')).toBeVisible();
    await expect(button).toBeDisabled();
    await control('base-url-input').fill(baseURL);
    await expect(editor.getByTestId('catalog-path-hint')).toHaveCount(0);
    step = 'a retained key is resolved using the original slot';
    await control('manage-keys').click();
    const firstKey = editor.locator('#channel-key-panel').getByTestId('channel-key-row').first();
    await firstKey.getByTestId('channel-remove-key').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(firstKey.getByTestId('channel-undo-key')).toBeVisible();
    await editor.getByTestId('close-channel-keys').click();
    await preview('direct', 'retained');

    step = 'a slow catalog never takes focus from another tab';
    holdNext = true;
    await button.click();
    await expect.poll(() => Boolean(delayed)).toBe(true);
    await control('editor-routing').click();
    await control('routing-weight').fill('47');
    await control('routing-weight').focus();
    const received = page.waitForResponse(r => r.url() === endpoint && /\bfetchModels\s*\(/.test(r.request().postData() || ''));
    await delayed.fallback();
    delayed = undefined;
    await received;
    expectedHits.push({ route: 'direct', key: 'retained', proxyAuth: 'none', valid: true, closed: false });
    await expect(control('reopen-catalog')).toHaveCount(1);
    await expect(control('editor-routing')).toHaveAttribute('aria-selected', 'true');
    await expect(control('routing-weight')).toBeFocused();
    await expect(control('routing-weight')).toHaveValue('47');
    await expect(catalog).toBeHidden();
    await control('editor-connect').click();
    await control('reopen-catalog').click();
    await expect(catalog).toContainText('catalog-direct');
    await editor.getByTestId('close-fetched-models').click();
    assert.deepEqual(hits, expectedHits);

    step = 'protect stored key on a changed HTTP proxy';
    await choose(/^Custom URL/i);
    await proxyURL.fill(addresses.draft);
    if (await button.isEnabled()) await preview('draft', 'saved', { blocked: true });
    assert.deepEqual(hits, expectedHits);
    step = 'use the new draft key and route immediately';
    await keyInput.fill(draftKey);
    await preview('draft', 'draft');
    step = 'reject without retrying direct or saved route';
    await proxyURL.fill(addresses.reject);
    await preview('reject', 'draft');
    await expect(catalog.getByText('catalog-draft', { exact: true })).toHaveCount(0);
    assert.deepEqual(await read(), before);

    step = 'discard edits and reopen the original route';
    await discard();
    assert.deepEqual(await read(), before);
    await openSaved();
    await preview('saved', 'saved');
    assert.deepEqual(await read(), before);
    assert.deepEqual(hits, expectedHits);
    assert.ok(!logged && !forbidden);
    await visit('/channels');
    writeFileSync(join(dest, 'editor-proxy.json'), JSON.stringify({
      creationBeforeSave: true, discardedCreation: true, discardedEdit: true,
      storedKeyProtected: true, rejectionWithoutFallback: true, routes: hits.map(hit => hit.route),
    }, null, 2));
    console.log('PASS editor proxy preview before creation, draft changes, rejected route and discard readback');
  } catch (error) {
    // browser-smoke takes an automatic failure screenshot. Never leave a
    // populated draft on the page or propagate Playwright's input values.
    await page.goto('about:blank').catch(() => page.close().catch(() => {}));
    const line = String(error?.stack ?? '').match(/editor-proxy[.]mjs:(\d+):\d+/)?.[1];
    throw Error('Editor proxy acceptance failed during ' + step + (line ? ' at line ' + line : ''));
  } finally {
    page.off('console', watch);
    if (delayed) await delayed.abort().catch(() => {});
    await page.unroute(endpoint, guard).catch(() => {});
    for (const server of servers) {
      server.close();
      server.closeAllConnections();
    }
    if (savedID) {
      await gql('mutation($ids:[ID!]!){bulkDeleteChannels(ids:$ids)}', { ids: [savedID] })
        .catch(() => { throw Error('Editor proxy fixture cleanup failed'); });
    }
    if (viewport && !page.isClosed()) await page.setViewportSize(viewport);
  }
}
