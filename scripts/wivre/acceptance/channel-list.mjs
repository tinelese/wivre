import assert from 'node:assert/strict';
import { join } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

const optional = ['provider', 'tags', 'supportedModels', 'endpointProtocols', 'tools', 'remark', 'proxy', 'health', 'orderingWeight', 'createdAt'];
const visibility = (show) => Object.fromEntries(optional.map((id) => [id, show]));
const query = 'query { queryChannels(input: {first: 1, where: {name: "Studio test"}}) { edges { node {id updatedAt remark orderingWeight} } } }';
const update = 'mutation($id: ID!, $input: UpdateChannelInput!, $version: Time!) { updateChannel(id: $id, input: $input, expectedUpdatedAt: $version) { updatedAt } }';

// Run in browser-smoke's disposable instance immediately after creating Studio test.
export async function exerciseChannelList(page, base, output, gql) {
  const originalSize = page.viewportSize();
  const key = 'wivre:' + new URL(base).pathname + ':channels-table-column-visibility';
  const previous = await page.evaluate((k) => localStorage.getItem(k), key);
  const orderKey = key.replace('-visibility','-order');
  const previousOrder = await page.evaluate((k) => localStorage.getItem(k), orderKey);
  const cards = page.getByTestId('channel-cards');
  const row = cards.getByRole('article', { name: 'Studio test', exact: true });
  const cell = (field) => row.getByTestId('channel-' + field);
  const read = async () => (await gql(query)).queryChannels.edges[0].node;
  const original = await read();
  const replace = (input, version) => gql(update, { id: original.id, input, version });
  const writes = [];
  let readOnly = false;
  let failOnce = false;
  let readOnlyHistory = 0;
  const handle = async (route) => {
    const { operationName, variables } = route.request().postDataJSON();
    if (operationName === 'UpdateChannel') {
      writes.push(variables);
      if (failOnce) {
        failOnce = false;
        return route.fulfill({ json: { errors: [{ message: 'Fixture save failed' }] } });
      }
    }
    if (readOnly && operationName === 'Me') {
      const response = await route.fetch();
      const json = await response.json();
      Object.assign(json.data.me, { isOwner: false, scopes: ['read_channels'] });
      return route.fulfill({ response, json });
    }
    if (readOnly && operationName === 'ChannelToolHistory') readOnlyHistory++;
    return route.fallback();
  };
  const setColumns = async (value) => {
    await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [key, value]);
    await page.goto(base + '/channels', { waitUntil: 'domcontentloaded' });
    await expect(row).toBeVisible({ timeout: 16000 });
  };
  const resize = async (width) => {
    await page.setViewportSize({ width, height: 940 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect.poll(() => cards.evaluate((root) =>
      Math.max(...[root, ...root.querySelectorAll('article,.channel-line,.channel-options,.channel-controls,.channel-inline-form')].map(
        (el) => el.scrollWidth - el.clientWidth
      ))), { message: 'Channel list overflow at ' + width }).toBeLessThanOrEqual(1);
  };
  await page.route(base + '/admin/graphql', handle);
  try {
    await setColumns(visibility(true));
    for (const width of [2048, 1440, 1180, 820, 390, 320]) {
      await resize(width);
      const ids = await row.locator('[data-column]').evaluateAll((nodes) => nodes.map((node) => node.dataset.column));
      assert.deepEqual(ids.filter((id) => optional.includes(id)).sort(), [...optional].sort());
      await expect(row.locator('.channel-tool-trigger > [data-tool-summary="unknown"]')).toBeVisible();
      if (width === 2048) await expect(row.locator('.channel-options')).toHaveCount(0);
      if ([2048, 1440, 390].includes(width)) {
        await page.screenshot({ path: join(output, 'channel-list-' + width + '.png'), animations: 'disabled' });
      }
    }

    await resize(1440);
    await cell('remark').dblclick();
    await cell('remark-input').fill('Unsaved text');
    await cell('remark-input').press('Escape');
    await expect(cell('remark-input')).toHaveCount(0);
    await cell('weight').dblclick();
    await expect(cell('weight-input')).toHaveAttribute('aria-describedby', /.+/);
    await cell('weight-input').fill('101');
    await cell('weight-input').press('Enter');
    await expect(row.getByRole('alert')).toBeVisible();
    await cell('weight-cancel').click();
    assert.equal(writes.length, 0);

    await cell('remark').dblclick();
    await cell('remark-input').fill('第一行');
    await cell('remark-input').press('Shift+Enter');
    await cell('remark-input').pressSequentially('second line');
    await resize(390);
    const draft = '第一行\nsecond line';
    await expect(cell('remark-input')).toHaveValue(draft);
    failOnce = true;
    await cell('remark-input').press('Enter');
    await expect(row.getByRole('alert')).toBeVisible();
    await expect(cell('remark-input')).toHaveValue(draft);
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0].input, { remark: draft });
    assert.equal(writes[0].expectedUpdatedAt, original.updatedAt);
    await cell('remark-save').click();
    await expect(cell('remark')).toHaveText(draft);
    assert.equal((await read()).remark, draft);

    await resize(1440);
    await cell('details-toggle').click();
    await expect(cell('details')).toHaveAttribute('aria-busy', 'false');
    await cell('detail-remark').dblclick();
    await cell('detail-remark-input').fill('My draft');
    const staleVersion = (await read()).updatedAt;
    const external = await replace({ remark: 'Someone else' }, staleVersion);
    await assert.rejects(() => replace({ remark: 'Stale overwrite' }, staleVersion), /channel was updated concurrently/i);
    assert.equal((await read()).remark, 'Someone else');
    await expect(row.getByRole('alert')).toContainText('Someone else', { timeout: 14000 });
    const before = writes.length;
    await cell('detail-remark-input').press('Enter');
    await cell('detail-remark-input').blur();
    assert.equal(writes.length, before);
    await expect(cell('detail-remark-input')).toHaveValue('My draft');
    await cell('detail-remark-save').click();
    await expect(cell('remark')).toHaveText('My draft');
    assert.equal(writes.at(-1).expectedUpdatedAt, external.updateChannel.updatedAt);
    assert.deepEqual(writes.at(-1).input, { remark: 'My draft' });
    await cell('details-toggle').click();

    const weight = original.orderingWeight === 87 ? 88 : 87;
    await cell('weight-edit').click();
    await cell('weight-input').fill(String(weight));
    await cell('weight-input').blur();
    await expect(cell('weight')).toHaveText(String(weight));
    assert.deepEqual(writes.at(-1).input, { orderingWeight: weight });
    await cell('remark-edit').click();
    await cell('remark-input').fill('');
    await cell('remark-input').press('Enter');
    await expect(cell('remark')).toHaveAttribute('data-empty', 'true');
    const cleared = await read();
    assert.equal(cleared.remark ?? '', '');
    assert.equal(cleared.orderingWeight, weight);

    await setColumns(visibility(false));
    await expect(row.locator('[data-column]')).toHaveCount(3);
    await expect(row.locator('.channel-tool-trigger')).toHaveCount(0);
    const view = page.getByTestId('channel-columns');
    const order = () => row.locator('[data-column]').evaluateAll((nodes) =>
      nodes.map((node) => node.dataset.column).filter((id) => id === 'tools' || id === 'remark'));
    await view.click();
    const panel = page.locator('.channel-columns-dialog');
    await panel.getByRole('checkbox', { name: /^(Remark|备注)$/ }).click();
    await panel.getByRole('checkbox', { name: /^(Tools|工具)$/ }).click();
    await expect(cell('remark')).toBeVisible();
    await expect.poll(order).toEqual(['tools','remark']);
    // Move past the hidden health field, then ahead of tools.
    await page.getByTestId('channel-up-remark').click();
    await page.getByTestId('channel-up-remark').click();
    await expect.poll(order).toEqual(['remark','tools']);
    await page.keyboard.press('Escape');
    await page.reload();
    await expect(cell('remark')).toBeVisible();
    await expect.poll(order).toEqual(['remark','tools']);
    await view.click();
    await page.getByTestId('channel-column-reset').click();
    await expect.poll(order).toEqual(['tools','remark']);
    await expect(panel.getByRole('checkbox', { name: /^(Remark|备注)$/ })).toBeChecked();
    await page.keyboard.press('Escape');
    await resize(390);
    await view.click();
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('checkbox')).toHaveCount(10);
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth+1));
    await page.keyboard.press('Escape');
    await resize(1440);
    console.log('PASS visible channel controls, reorder persistence, reset and mobile column selection');

    readOnly = true;
    await setColumns(visibility(true));
    await expect(cell('status-switch')).toHaveCount(0);
    await expect(cell('endpoints')).toHaveCount(0);
    await expect(row.getByTestId('row-actions')).toHaveCount(0);
    await expect(cards.getByRole('checkbox')).toHaveCount(0);
    await cell('remark').dblclick();
    await expect(cell('remark-input')).toHaveCount(0);
    await cell('model-count').click();
    await expect(cell('details')).toBeVisible();
    await expect(row.locator('.channel-inline button')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    assert.equal(readOnlyHistory, 0);
    console.log('PASS channel list geometry, column persistence, inline edits, retries, conflict handling and read-only controls');
  } finally {
    await page.unroute(base + '/admin/graphql', handle);
    await page.evaluate(([k, value]) => value == null ? localStorage.removeItem(k) : localStorage.setItem(k, value), [key, previous]);
    await page.evaluate(([k, value]) => value == null ? localStorage.removeItem(k) : localStorage.setItem(k, value), [orderKey, previousOrder]);
    await page.setViewportSize(originalSize);
    const current = await read();
    if (current.updatedAt !== original.updatedAt) {
      await replace({ remark: original.remark ?? '', orderingWeight: original.orderingWeight }, current.updatedAt);
    }
    await page.goto(base + '/channels', { waitUntil: 'domcontentloaded' });
    await expect(row).toBeVisible();
  }
}
