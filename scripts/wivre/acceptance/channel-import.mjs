import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

const sample = JSON.parse(readFileSync(new URL('../../../frontend/tests/fixtures/example.wivchannels', import.meta.url), 'utf8'));
const names = ['CI import draft', 'CI import keyed', 'CI import, CSV'];
const transfer = JSON.parse(readFileSync(new URL('../../../internal/server/api/testdata/channel-transfer.json', import.meta.url), 'utf8'));
const groups = ['enabled', 'disabled', 'archived'];
const transferred = groups.map(status => 'Portable ' + status);
const nativeNames = groups.map(status => 'Full backup ' + status);
const websiteName = 'Website import draft';
const key = 'import-synthetic-value';
const csvKey = 'import-synthetic-csv';
const read = 'query ImportedChannels($names: [String!]!) { queryChannels(input: {first: 4, where: {nameIn: $names}}) {' +
  'edges { node { id name baseURL supportedModels defaultTestModel tags orderingWeight status credentials { apiKeys } } } } }';

async function checkPrivacy(page, ...extra) {
  const hidden = await page.evaluate(values => {
    const rendered = location.href + document.body.innerText + JSON.stringify(localStorage) + JSON.stringify(sessionStorage);
    return values.every(value => !rendered.includes(value));
  }, [key, csvKey, ...extra]);
  assert.ok(hidden, 'Channel credentials, migration code or sealed content exposed');
}

// Check the actual browser download against the export endpoint. Keep both
// the archive and its separate transfer code out of screenshots and logs.
async function exportChannels({ page, base, ids, count }) {
  const control = name => page.getByTestId('channel-export-' + name);
  const all = ids.length === 0;
  if (all) await page.getByTestId('channel-tools').click();
  await control(all ? 'open' : 'selected').click();
  if (all) {
    await expect(control('submit')).toBeDisabled();
    await control('all').click();
    await expect(control('all')).toBeChecked();
  } else {
    await expect(control('all')).toHaveCount(0);
  }
  await expect(control('submit')).toBeEnabled();
  const [response] = await Promise.all([
    page.waitForResponse(res => res.url() === base + '/admin/channel-transfer/export' && res.request().method() === 'POST'),
    control('submit').click(),
  ]);
  assert.equal(response.status(), 200);
  const request = response.request().postDataJSON();
  assert.equal(request.all, all);
  assert.deepEqual([...(request.ids ?? [])].sort(), [...ids].sort());
  const result = await response.json();
  assert.equal(result.count, count);
  const password = control('code');
  await expect(password).toHaveAttribute('type', 'password');
  const code = await password.inputValue();
  assert.ok(code.length > 0 && code === result.code, 'Export did not display the matching transfer code');
  await checkPrivacy(page, code, result.document.sealed);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(control('download')).toBeInViewport({ ratio: 0.95 });
  await expect.poll(() => password.evaluate(input => {
    const dialog = input.closest('[role=dialog]');
    return dialog.scrollWidth - dialog.clientWidth;
  })).toBeLessThanOrEqual(1);
  const [download] = await Promise.all([page.waitForEvent('download'), control('download').click()]);
  try {
    const name = download.suggestedFilename();
    assert.match(name, /^wivre-channels-[\w.-]+\.json$/);
    const buffer = readFileSync(await download.path());
    const text = buffer.toString('utf8');
    const document = JSON.parse(text);
    assert.deepEqual(Object.keys(document).sort(), ['format', 'nonce', 'sealed']);
    assert.equal(document.format, 'wivre.channels');
    assert.ok(document.nonce && document.sealed && isDeepStrictEqual(document, result.document), 'Downloaded archive differs from export');
    assert.ok([key, csvKey, code, ...nativeNames, 'test-access', 'test-renew', 'test-fixture'].every(v => !text.includes(v)),
      'Export contains a transfer code or an unsealed channel field');
    return { code, file: { name, buffer, mimeType: 'application/json' } };
  } finally {
    await download.delete();
    await control('close').click();
    await expect(password).toHaveCount(0);
    await page.setViewportSize({ width: 1360, height: 900 });
    await checkPrivacy(page, code, result.document.sealed);
  }
}

async function roundTripChannels({ page, base, gql, open, get, imported, complete }) {
  const total = await gql('{ queryChannels(input:{first:1}){totalCount} }');
  await exportChannels({ page, base, ids: [], count: total.queryChannels.totalCount });
  // Only remove disposable rows created in this scenario. Preserve the
  // archived row as an independent check that the selection was respected.
  const selected = complete.filter(row => row.status !== 'archived');
  const ids = selected.map(row => row.id);
  const selectedNames = selected.map(row => row.name);
  assert.equal(ids.length, 2);
  for (const name of selectedNames) {
    const row = page.getByTestId('channel-cards').getByRole('article', { name, exact: true });
    await row.getByRole('checkbox').click();
    await expect(row).toHaveAttribute('data-selected', 'true');
  }
  const { code, file } = await exportChannels({ page, base, ids, count: ids.length });
  await gql('mutation($ids: [ID!]!) { bulkDeleteChannels(ids: $ids) }', { ids });
  assert.equal((await imported(selectedNames)).length, 0);
  await page.reload();
  await open();
  await get('file').setInputFiles(file);
  await get('preview').click();
  const submit = page.getByTestId('transfer-submit');
  await expect(submit).toBeDisabled();
  await page.getByTestId('transfer-code').fill(code);
  await submit.click();
  for (const row of selected) await expect(page.getByTestId('transfer-' + row.status)).toContainText(row.name);
  await expect(page.getByTestId('transfer-archived')).toHaveCount(0);
  await expect(submit).toBeDisabled();
  await checkPrivacy(page, code, JSON.parse(file.buffer.toString('utf8')).sealed);
  assert.equal((await imported(selectedNames)).length, 0, 'Preview should not create channels');
  await page.getByTestId('transfer-activate').check();
  await submit.click();
  await expect(page.getByTestId('channel-transfer')).toHaveCount(0, { timeout: 16000 });
  const restored = await imported(nativeNames);
  assert.equal(restored.length, complete.length);
  for (const { id, ...row } of complete) {
    const current = restored.find(saved => saved.name === row.name);
    assert.ok(current && isDeepStrictEqual(current, { ...row, id: current.id }), 'Restored channel differs from original');
    if (row.status === 'archived') assert.equal(current.id, id);
  }
  await checkPrivacy(page, code);
  console.log('PASS all-channel and selected exports, separate code, JSON download, preview, activation and persisted channel readback');
}

async function offlineDemo(browser, base, publicKey) {
  // Use the distributable file in a separate browser context without the
  // signed-in workspace. Do not launch the external protocol handler.
  const demo = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  const node = id => demo.locator('#' + id);
  let network = 0;
  await demo.route(/^https?:/, route => { network++; return route.abort(); });
  try {
    await demo.goto(new URL('../../../examples/wivre-import/index.html', import.meta.url).href);
    await expect(node('open-app')).toBeVisible();
    await expect(node('open-web')).toBeHidden();
    await expect(node('code')).toHaveAttribute('type', 'password');
    const firstCode = await node('code').inputValue();
    const firstLink = await node('open-app').getAttribute('href');
    assert.ok(firstCode.length === 43 && firstLink?.startsWith('wivre://import#') && !firstLink.includes(firstCode));
    await node('workspace').fill(base + '/v1');
    await expect(demo.locator('a[href]')).toHaveCount(0);
    await expect(node('download')).toBeDisabled();
    await node('prepare').click();
    await expect(demo.locator('#status[data-error]')).toBeVisible();
    await expect(node('workspace')).toBeFocused();
    await node('workspace').fill(base);
    await node('public-key').fill(publicKey);
    await node('prepare').click();
    await expect(node('open-web')).toBeVisible();
    await expect(node('separate')).toBeHidden();
    assert.ok(!(await node('code').inputValue()));
    const app = await node('open-app').getAttribute('href');
    const web = await node('open-web').getAttribute('href');
    assert.ok(app?.startsWith('wivre://import#') && web === base + '/channels#wivre-import=' + app.split('#')[1]);
    await demo.setViewportSize({ width: 320, height: 740 });
    await node('language').selectOption('zh-CN');
    await expect(demo.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect.poll(() => demo.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await node('sample').selectOption('batch');
    await expect(demo.locator('a[href]')).toHaveCount(0);
    await node('prepare').click();
    await expect(node('download')).toBeEnabled();
    await expect(node('copy-link')).toBeHidden();
    await expect(demo.locator('a[href]')).toHaveCount(0);
    const [file] = await Promise.all([demo.waitForEvent('download'), node('download').click()]);
    try {
      assert.equal(file.suggestedFilename(), 'wivre-channels.json');
      const text = readFileSync(await file.path(), 'utf8');
      const document = JSON.parse(text);
      assert.ok(document.wrappedKey && document.sealed && !document.code && !text.includes('Wivre demo'));
    } finally {
      await file.delete();
    }
    await node('clear').click();
    await expect(node('download')).toBeDisabled();
    await expect(node('workspace')).toHaveValue('');
    await expect(node('public-key')).toHaveValue('');
    assert.equal(network, 0);
  } finally {
    await demo.close();
  }
  console.log('PASS offline website demo, code separation, destination validation, link invalidation and batch file fallback');
}

async function websiteTransfer({ page, base, open, get, imported }) {
  // Exercise the same helper exposed to websites, with the recipient key
  // obtained through the owner-facing control on this prefixed installation.
  const { generateWivreImport } = await import('../../../examples/wivre-import/wivre-import.js');
  await open();
  const endpoint = base + '/admin/channel-transfer';
  const [recipient] = await Promise.all([
    page.waitForResponse(res => res.url() === endpoint + '/recipient' && res.request().method() === 'POST'),
    get('recipient').click(),
  ]);
  assert.equal(recipient.status(), 200);
  assert.deepEqual(recipient.request().postDataJSON(), {});
  const { publicKey } = await recipient.json();
  assert.ok(publicKey);
  await get('cancel').click();
  await expect(get()).toBeHidden();
  await offlineDemo(page.context().browser(), base, publicKey);
  const channel = {
    type: 'openai', name: websiteName, status: 'disabled', baseURL: 'https://example.test/v1',
    credentials: { apiKeys: [csvKey] }, supportedModels: ['fixture'], defaultTestModel: 'fixture',
    tags: ['web'], orderingWeight: 14,
  };
  const result = await generateWivreImport({ channels: [channel] }, { publicKey, workspace: base });
  assert.ok(!result.code && result.document.wrappedKey && result.document.sealed);
  assert.ok(result.webURL?.startsWith(base + '/channels#wivre-import=') && result.appURL?.startsWith('wivre://import#'));
  assert.ok([websiteName, csvKey].every(value => !result.json.includes(value) && !result.webURL.includes(value)));
  // A fresh navigation should strip the fragment and only preview. Never
  // print the URL, the sealed document or the channel credentials on failure.
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  const loads = [];
  const track = request => {
    if (request.url() !== endpoint || request.method() !== 'POST') return;
    const payload = request.postDataJSON();
    loads.push({
      targeted: !payload.code && isDeepStrictEqual(payload.document, result.document),
      confirmed: !!payload.confirm,
    });
  };
  page.on('request', track);
  try {
    await page.goto(result.webURL, { waitUntil: 'domcontentloaded' }).catch(() => { throw Error('Could not open website import'); });
    const preview = page.getByTestId('channel-transfer');
    await expect(preview.getByTestId('transfer-disabled')).toContainText(websiteName, { timeout: 16000 });
    await expect(preview.getByTestId('transfer-code')).toHaveCount(0);
    assert.ok(!new URL(page.url()).hash, 'Import fragment was retained');
    await checkPrivacy(page, result.document.sealed, result.document.wrappedKey);
    assert.deepEqual(loads, [{ targeted: true, confirmed: false }]);
    assert.equal((await imported([websiteName])).length, 0);
    await preview.getByTestId('transfer-submit').click();
    await expect(preview).toHaveCount(0, { timeout: 16000 });
    const saved = await imported([websiteName]);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].status, 'disabled');
    assert.equal(saved[0].orderingWeight, channel.orderingWeight);
    assert.deepEqual(saved[0].tags, channel.tags);
    assert.ok(isDeepStrictEqual(saved[0].credentials.apiKeys, channel.credentials.apiKeys));
    await page.reload();
    await expect(page.getByTestId('channel-cards')).toContainText(websiteName);
    await expect(preview).toHaveCount(0);
    assert.deepEqual(loads, [{ targeted: true, confirmed: false }, { targeted: true, confirmed: true }]);
  } finally {
    page.off('request', track);
  }
  console.log('PASS website helper to workspace, fragment removed, automatic preview, explicit commit and reload without replay');
}

// Runs only against browser-smoke's disposable instance. Read back real
// writes, then simulate an interrupted batch without creating 20 more rows.
export async function exerciseChannelImport(page, base, output, gql) {
  const original = page.viewportSize();
  const get = id => page.getByTestId('channel-import' + (id ? '-' + id : ''));
  const open = async () => {
    await page.getByTestId('channel-actions').getByRole('button', { name: /Bulk Import|批量导入/i }).click();
    await expect(get('input')).toBeVisible();
    await expect(get('input')).toHaveValue('');
    await expect(get('choose')).toBeEnabled();
    await expect(get('preview')).toBeDisabled();
    await expect(get().locator('[data-testid^=channel-import-format-], [data-testid=channel-import-template]')).toHaveCount(0);
  };
  const imported = async (selected = names) => (await gql(read, { names: selected })).queryChannels.edges.map(({ node }) => node);
  const mutations = [];
  let syntheticBatch = 0;
  let appearedAfterPreview = false;
  const capture = async route => {
    if (route.request().headers()['content-type']?.includes('multipart/form-data')) return route.fallback();
    const { operationName, variables } = route.request().postDataJSON();
    if (appearedAfterPreview && operationName === 'QueryChannelNames') {
      appearedAfterPreview = false;
      return route.fulfill({ json: { data: { queryChannels: {
        edges: [{ cursor: 'fixture', node: { name: names[0] } }],
        pageInfo: { hasNextPage: false, endCursor: 'fixture' },
      } } } });
    }
    if (operationName !== 'ImportChannelBatch') return route.fallback();
    const rows = Object.values(variables);
    mutations.push(rows.length);
    if (!syntheticBatch) return route.fallback();
    if (syntheticBatch++ === 1) {
      const data = Object.fromEntries(rows.map(({ name }, n) => ['row' + n, { id: 'mock-' + n, name, status: 'disabled' }]));
      return route.fulfill({ json: { data } });
    }
    return route.fulfill({ json: { errors: [{ message: key }] } });
  };
  assert.equal((await imported()).length, 0);
  await page.route(base + '/admin/graphql', capture);
  try {
    await page.setViewportSize({ width: 1360, height: 900 });
    await open();
    const row = sample.channels[0];
    const file = { ...sample, channels: names.slice(0, 2).map((name, i) => ({ ...row, name, status: i ? 'disabled' : 'archived' })) };
    const invalid = [
      { ...row, name: 'studio TEST' },
      { ...row, name: 'Unknown', apiKey: key },
      { ...row, name: 'Unsafe', baseURL: 'javascript:alert(1)' },
    ];
    await get('input').fill(JSON.stringify({ ...sample, channels: invalid }));
    await get('preview').click();
    await expect(get('error').locator('li')).toHaveCount(3);
    await expect(get('submit')).toBeDisabled();
    await checkPrivacy(page);
    await get('back').click();
    await get('file').setInputFiles({
      name: 'migration.wivchannels',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(file)),
    });
    await get('preview').click();
    await expect(get('submit')).toBeEnabled();
    // A name can become unavailable between validation and confirmation.
    // Rechecking must block the entire batch, including previously valid rows.
    appearedAfterPreview = true;
    await get('submit').click();
    await expect(get('error').locator('li')).toHaveCount(1);
    await expect(get('submit')).toBeDisabled();
    assert.deepEqual(mutations, []);
    await get('back').click();
    await get('preview').click();
    await expect(get('submit')).toBeEnabled();
    await expect(get('row-1')).toContainText(row.baseURL);
    await expect(get('row-1')).toContainText(row.tags[0]);
    await expect(get('key-1')).toHaveValue('');
    await expect(get('key-2')).toHaveAttribute('type', 'password');
    await expect(get('input')).toHaveCount(0);
    await page.screenshot({ path: join(output, 'channel-import.png'), animations: 'disabled' });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 740 });
      await expect(get('submit')).toBeInViewport({ ratio: 0.96 });
      await expect.poll(() => get().evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
    await get('key-2').fill('abcd****xyz');
    await expect(get('submit')).toBeDisabled();
    await get('key-2').fill(key);
    await checkPrivacy(page);
    assert.deepEqual(mutations, []);
    await get('submit').click();
    await expect(get()).toHaveCount(0, { timeout: 16000 });
    await page.setViewportSize({ width: 1360, height: 900 });
    const rows = await imported();
    assert.equal(rows.length, 2);
    for (const saved of rows) {
      assert.equal(saved.status, saved.name === names[0] ? 'archived' : 'disabled');
      assert.equal(saved.orderingWeight, row.orderingWeight);
      assert.equal(saved.baseURL, row.baseURL);
      assert.deepEqual(saved.tags, row.tags);
      assert.deepEqual(saved.supportedModels, row.supportedModels);
      assert.equal(saved.defaultTestModel, row.defaultTestModel);
      assert.ok(saved.credentials);
      assert.ok(isDeepStrictEqual(saved.credentials.apiKeys ?? [], saved.name === names[1] ? [key] : []));
    }

    await open();
    // The same field must recognize quoted CSV and JSON without a format switch.
    await get('input').fill('openai,"' + names[2] + '",https://example.test/v1,' + csvKey + ',a|b,b');
    await get('preview').click();
    await expect(get('key-1')).toHaveAttribute('type', 'password');
    assert.ok(await get('key-1').inputValue() === csvKey);
    await checkPrivacy(page);
    await get('submit').click();
    await expect(get()).toHaveCount(0, { timeout: 16000 });
    const savedCSV = (await imported()).find(saved => saved.name === names[2]);
    assert.equal(savedCSV.status, 'disabled');
    assert.equal(savedCSV.defaultTestModel, 'b');
    assert.ok(isDeepStrictEqual(savedCSV.credentials.apiKeys, [csvKey]));
    assert.deepEqual(mutations, [2, 1]);

    await open();
    await get('input').fill(JSON.stringify(transfer.document));
    await get('preview').click();
    const transferControl = part => page.getByTestId('transfer-' + part);
    await expect(transferControl('code')).toHaveAttribute('type', 'password');
    await expect(transferControl('submit')).toBeDisabled();
    await transferControl('code').fill(transfer.code);
    await transferControl('submit').click();
    for (const status of groups) await expect(transferControl(status)).toContainText('Portable ' + status);
    await expect(transferControl('submit')).toBeDisabled();
    assert.equal((await imported(transferred)).length, 0);
    await checkPrivacy(page, transfer.code, transfer.document.sealed, 'test-access', 'test-renew', 'test-fixture');
    await expect(transferControl('enabled').getByTestId('transfer-auth')).toContainText('× 2');
    await expect(transferControl('archived').getByTestId('transfer-auth')).toContainText('× 2');
    await expect(transferControl('disabled').getByTestId('transfer-auth')).toHaveText('OAuth');
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 14000 });
    await page.screenshot({ path: join(output, 'channel-transfer.png'), animations: 'disabled' });
    await page.setViewportSize({ width: 320, height: 740 });
    await expect(transferControl('submit')).toBeInViewport({ ratio: 0.96 });
    await transferControl('activate').check();
    await transferControl('submit').click();
    await expect(page.getByTestId('channel-transfer')).toHaveCount(0, { timeout: 16000 });
    await page.setViewportSize({ width: 1360, height: 900 });
    const restored = await imported(transferred);
    assert.equal(restored.length, 3);
    for (const status of groups) {
      const channel = restored.find(item => item.name === 'Portable ' + status);
      assert.equal(channel.status, status);
      if (status !== 'disabled') assert.equal(channel.credentials.apiKeys.length, 2);
    }
    await open();
    const native = {
      version: '1.4', timestamp: '2027-01-01T00:00:00Z', channels: groups.map((status, i) => ({
        type: 'openai', name: nativeNames[i], base_url: 'https://example.invalid/v1', status,
        default_test_model: 'fixture', supported_models: ['fixture'], credentials: { apiKeys: [key, csvKey] },
        tags: ['roundtrip', status], ordering_weight: 20 + i,
        policies: { stream: 'forbid' }, remark: 'whole', endpoints: [{ api_format: 'openai/chat_completions', path: '/chat' }],
      })),
    };
    await get('file').setInputFiles({ name: 'channels.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(native)) });
    await get('preview').click();
    await expect(page.getByTestId('channel-backup')).toBeVisible();
    await expect(page.getByTestId('channel-backup').locator('input[type=password]')).toHaveCount(0);
    await expect(page.getByTestId('backup-submit')).toBeDisabled();
    for (const group of groups) await expect(page.getByTestId('backup-group-' + group)).toContainText('× 2');
    await checkPrivacy(page);
    await page.getByTestId('backup-confirm').check();
    await page.getByTestId('backup-submit').click();
    await expect(page.getByTestId('channel-backup')).toHaveCount(0, { timeout: 16000 });
    const complete = await imported(nativeNames);
    assert.equal(complete.length, 3);
    for (const status of groups) {
      const saved = complete.find(item => item.name === 'Full backup ' + status);
      assert.equal(saved.status, status);
      assert.equal(saved.credentials.apiKeys.length, 2);
    }
    await roundTripChannels({ page, base, gql, open, get, imported, complete });
    await websiteTransfer({ page, base, open, get, imported });
    await open();
    syntheticBatch = 1;
    const many = Array.from({ length: 21 }, (_, i) => ({ ...row, name: 'CI mock ' + i }));
    await get('input').fill(JSON.stringify({ ...sample, channels: many }));
    await get('preview').click();
    await get('submit').click();
    await expect(get('incomplete')).toContainText(/20.*21|21.*20/);
    await checkPrivacy(page);
    assert.deepEqual(mutations, [2, 1, 20, 1]);
    await expect(get('submit')).toHaveCount(0);
    await get('cancel').click();
    await expect(get()).toHaveCount(0);
    console.log('PASS automatic channel format detection, preview, duplicate protection, archived drafts, sealed transfer, status preservation, credential handling and interrupted batches');
  } finally {
    await page.unroute(base + '/admin/graphql', capture);
    const ids = [...await imported(), ...await imported(transferred), ...await imported([...nativeNames, websiteName])].map(row => row.id);
    if (ids.length) await gql('mutation($ids: [ID!]!) { bulkDeleteChannels(ids: $ids) }', { ids });
    await page.setViewportSize(original);
  }
}
