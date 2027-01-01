import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

const sample = JSON.parse(readFileSync(new URL('../../../plugins/migration/axonhub-channels/example.wivchannels', import.meta.url), 'utf8'));
const names = ['CI import draft', 'CI import keyed', 'CI import, CSV'];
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
  const imported = async () => (await gql(read, { names })).queryChannels.edges.map(({ node }) => node);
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
    const file = { ...sample, channels: names.slice(0, 2).map(name => ({ ...row, name })) };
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
      assert.equal(saved.status, 'disabled');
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
    console.log('PASS channel templates, preview, duplicate protection, disabled import, credential handling and interrupted batches');
  } finally {
    await page.unroute(base + '/admin/graphql', capture);
    const ids = (await imported()).map(row => row.id);
    if (ids.length) await gql('mutation($ids: [ID!]!) { bulkDeleteChannels(ids: $ids) }', { ids });
    await page.setViewportSize(original);
  }
}
