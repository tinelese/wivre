import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

const sample = JSON.parse(readFileSync(new URL('../../../frontend/tests/fixtures/example.wivchannels', import.meta.url), 'utf8'));
const names = ['CI import draft', 'CI import keyed', 'CI import, CSV'];
const transfer = JSON.parse(readFileSync(new URL('../../../internal/server/api/testdata/channel-transfer.json', import.meta.url), 'utf8'));
const groups = ['enabled', 'disabled', 'archived'];
const transferred = groups.map(status => 'Portable ' + status);
const nativeNames = groups.map(status => 'Full backup ' + status);
const key = 'import-synthetic-value';
const csvKey = 'import-synthetic-csv';
const read = 'query ImportedChannels($names: [String!]!) { queryChannels(input: {first: 4, where: {nameIn: $names}}) {' +
  'edges { node { id name baseURL supportedModels defaultTestModel tags orderingWeight status credentials { apiKeys } } } } }';

// Runs only against browser-smoke's disposable instance. Read back real
// writes, then simulate an interrupted batch without creating 20 more rows.
export async function exerciseChannelImport(page, base, output, gql) {
  const original = page.viewportSize();
  const get = id => page.getByTestId('channel-import' + (id ? '-' + id : ''));
  const open = async () => {
    await page.getByTestId('channel-actions').getByRole('button', { name: /Bulk Import|批量导入/i }).click();
    await expect(get('format-wivchannels')).toHaveAttribute('aria-pressed', 'true');
    await expect(get('input')).toHaveValue('');
  };
  const imported = async (selected = names) => (await gql(read, { names: selected })).queryChannels.edges.map(({ node }) => node);
  const template = async extension => {
    const event = page.waitForEvent('download');
    await get('template').click();
    const file = await event;
    assert.equal(file.suggestedFilename(), 'wivre-channels.' + extension);
    const text = readFileSync(await file.path(), 'utf8');
    if (extension === 'wivchannels') assert.equal(JSON.parse(text).format, 'wivre.channels');
    else assert.ok(text.startsWith('type,name,baseURL,apiKey,supportedModels,defaultTestModel'));
    await file.delete();
  };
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
  const checkPrivacy = async () => {
    assert.ok(await page.evaluate(needles => {
      const rendered = document.body.innerText + JSON.stringify(localStorage) + JSON.stringify(sessionStorage);
      return needles.every(value => !rendered.includes(value));
    }, [key, csvKey]));
  };
  assert.equal((await imported()).length, 0);
  await page.route(base + '/admin/graphql', capture);
  try {
    await page.setViewportSize({ width: 1360, height: 900 });
    await open();
    await template('wivchannels');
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
    await checkPrivacy();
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
    await checkPrivacy();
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
      assert.deepEqual(saved.credentials.apiKeys ?? [], saved.name === names[1] ? [key] : []);
    }

    await open();
    await get('input').fill(JSON.stringify(file));
    await get('format-csv').click();
    await expect(get('input')).toHaveValue('');
    await template('csv');
    await get('input').fill('openai,"' + names[2] + '",https://example.test/v1,' + csvKey + ',a|b,b');
    await get('preview').click();
    await expect(get('key-1')).toHaveValue(csvKey);
    await checkPrivacy();
    await get('submit').click();
    await expect(get()).toHaveCount(0, { timeout: 16000 });
    const savedCSV = (await imported()).find(saved => saved.name === names[2]);
    assert.equal(savedCSV.status, 'disabled');
    assert.equal(savedCSV.defaultTestModel, 'b');
    assert.deepEqual(savedCSV.credentials.apiKeys, [csvKey]);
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
    assert.ok(await page.evaluate(needles => {
      const rendered = document.body.innerText + JSON.stringify(localStorage) + JSON.stringify(sessionStorage);
      return needles.every(value => !rendered.includes(value));
    }, [transfer.code, transfer.document.sealed, 'test-access', 'test-renew', 'test-fixture']));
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
        policies: { stream: 'forbid' }, remark: 'whole', endpoints: [{ api_format: 'openai/chat_completions', path: '/chat' }],
      })),
    };
    await get('file').setInputFiles({ name: 'channels.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(native)) });
    await get('preview').click();
    await expect(page.getByTestId('channel-backup')).toBeVisible();
    await expect(page.getByTestId('channel-backup').locator('input[type=password]')).toHaveCount(0);
    await expect(page.getByTestId('backup-submit')).toBeDisabled();
    for (const group of groups) await expect(page.getByTestId('backup-group-' + group)).toContainText('× 2');
    await checkPrivacy();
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
    await open();
    syntheticBatch = 1;
    const many = Array.from({ length: 21 }, (_, i) => ({ ...row, name: 'CI mock ' + i }));
    await get('input').fill(JSON.stringify({ ...sample, channels: many }));
    await get('preview').click();
    await get('submit').click();
    await expect(get('incomplete')).toContainText(/20.*21|21.*20/);
    await checkPrivacy();
    assert.deepEqual(mutations, [2, 1, 20, 1]);
    await expect(get('submit')).toHaveCount(0);
    await get('cancel').click();
    await expect(get()).toHaveCount(0);
    console.log('PASS channel templates, preview, duplicate protection, archived drafts, sealed transfer, status preservation, credential handling and interrupted batches');
  } finally {
    await page.unroute(base + '/admin/graphql', capture);
    const ids = [...await imported(), ...await imported(transferred), ...await imported(nativeNames)].map(row => row.id);
    if (ids.length) await gql('mutation($ids: [ID!]!) { bulkDeleteChannels(ids: $ids) }', { ids });
    await page.setViewportSize(original);
  }
}
