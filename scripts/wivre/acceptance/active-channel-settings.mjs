import assert from 'node:assert/strict';
import { join } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

// Use the same disposable workspace and loopback provider as the showcase.
// Settings exercises run after screenshots to keep the documented counts stable.
export async function verifyActiveSettings({ page, visit, gql, localProvider, mockKey, dest, fixture }) {
  const name = 'Provider checks';
  const supportedModels = ['probe-fixed', 'probe-open', 'probe-limited'];
  const { createChannel: row } = await gql('mutation($input:CreateChannelInput!){createChannel(input:$input){id status}}', {
    input: { name, type: 'openai', baseURL: localProvider, credentials: { apiKeys: [mockKey] },
      supportedModels, defaultTestModel: supportedModels[0] },
  });
  if (row.status !== 'enabled') {
    await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}', {id: row.id});
  }
  const getSettings = async () => (await gql(
    'query($id:ID!){node(id:$id){... on Channel {settings{rateLimit{maxConcurrent}} channelModelPrices{modelID price{items{itemCode pricing{usagePerUnit}}}}}}}', {id: row.id},
  )).node;
  const open = async (title) => {
    await visit('/channels');
    await page.getByTestId('channel-cards').getByRole('article', {name, exact:true}).getByTestId('row-actions').click();
    await page.getByRole('menuitem', {name:title, exact:true}).click();
  };
  const dialog = page.getByRole('dialog');
  const panel = dialog.getByTestId('probe-concurrency');
  const field = dialog.getByRole('spinbutton', {name:'Max Concurrent', exact:true});
  const probe = async (model) => {
    await panel.getByRole('combobox', {name:'Model to check'}).selectOption(model);
    const ready = page.waitForResponse(r => r.url().endsWith('/admin/channel-probes'));
    await panel.getByRole('button', {name:'Check key concurrency'}).click();
    const response = await ready;
    assert.equal(response.status(), 200);
    assert.equal(response.request().postData().includes(mockKey), false);
    assert.equal((await response.text()).includes(mockKey), false);
    return response.json();
  };
  await open('Rate Limit');
  await expect(field).toHaveValue('');
  assert.deepEqual(fixture.chats, []);
  const fixed = await probe('probe-fixed');
  assert.equal(fixed.declared, 6);
  assert.equal(fixed.requests, 1);
  await expect(field).toHaveValue('6');
  assert.ok(!(await getSettings()).settings?.rateLimit?.maxConcurrent);
  await panel.getByRole('combobox', {name:'Model to check'}).selectOption('probe-open');
  await expect(field).toHaveValue('');
  await probe('probe-fixed');
  await expect(field).toHaveValue('6');
  await page.screenshot({ path:join(dest,'probe-concurrency.png'), animations:'disabled' });
  await dialog.getByRole('button', {name:'Save', exact:true}).click();
  await expect(dialog).toBeHidden();
  assert.equal((await getSettings()).settings.rateLimit.maxConcurrent, 6);

  await open('Rate Limit');
  await field.fill('3');
  await probe('probe-fixed');
  await expect(field).toHaveValue('3');
  const openLimit = await probe('probe-open');
  assert.equal(openLimit.declared, undefined);
  assert.equal(openLimit.observed, 4);
  assert.equal(openLimit.requests, 7);
  await expect(field).toHaveValue('3');
  await panel.getByRole('button', {name:'Use 4 for this channel'}).click();
  await expect(field).toHaveValue('4');
  const limited = await probe('probe-limited');
  assert.equal(limited.success, false);
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.declared, undefined);
  await expect(field).toHaveValue('4');
  await dialog.getByRole('button', {name:'Cancel', exact:true}).click();
  assert.equal((await getSettings()).settings.rateLimit.maxConcurrent, 6);
  assert.deepEqual(fixture.chats, ['probe-fixed', 'probe-fixed', 'probe-fixed', ...Array(7).fill('probe-open'), 'probe-limited']);
  console.log('PASS concurrency declaration, overlapping calls, rejected request, draft preservation and readback');

  await open('Model Price');
  const prices = page.getByTestId('channel-price-dialog');
  await expect(prices.getByTestId('probe-price')).toBeEnabled();
  const before = fixture.catalog;
  await prices.getByTestId('probe-price').click();
  await expect(prices.getByTestId('price-custom')).toHaveAttribute('aria-pressed', 'true');
  assert.equal(fixture.catalog, before + 1);
  assert.deepEqual((await getSettings()).channelModelPrices ?? [], []);
  const priceChoices = prices.locator('[data-price-choice] [data-slot="select-value"]');
  await expect(priceChoices).toHaveCount(6);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => priceChoices.evaluateAll(elements => elements.filter(el =>
    el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1).map(el => el.textContent))).toEqual([]);
  await expect(page.locator('[data-sonner-toast][data-type=success]')).toHaveCount(0, {timeout:10000});
  await page.screenshot({ path:join(dest,'probe-prices.png'), animations:'disabled' });
  await prices.getByRole('button', {name:'Save', exact:true}).click();
  await expect(prices).toBeHidden();
  const saved = (await getSettings()).channelModelPrices;
  assert.deepEqual(saved.map(p => p.modelID), ['probe-fixed']);
  assert.deepEqual(Object.fromEntries(saved[0].price.items.map(x => [x.itemCode, Number(x.pricing.usagePerUnit)])),
    {prompt_tokens:1.25, completion_tokens:3.5, prompt_cached_tokens:0.1});
  await open('Model Price');
  await expect(prices.getByTestId('price-links').locator('li[data-source=override]')).toContainText('probe-fixed');
  await expect(prices.getByRole('button', {name:'Get provider prices · probe-fixed'})).toHaveCount(0);
  await page.keyboard.press('Escape');
  console.log('PASS provider quotes and exact per-million units, no partial, unrelated or existing override writes');
}

export async function verifyMarketSources({ page, visit, dest }) {
  await page.setViewportSize({width:390, height:844});
  await visit('/plugins?tab=market');
  const dialog = page.getByRole('dialog');
  const settings = page.getByTestId('manage-sources');
  const bundled = dialog.getByRole('checkbox');
  const save = async status => {
    const response = page.waitForResponse(r => r.url().endsWith('/admin/market-sources') && r.request().method() === 'PUT');
    await dialog.getByRole('button', {name:'Verify and save'}).click();
    assert.equal((await response).status(), status);
  };
  await settings.click();
  await expect(bundled).toBeChecked();
  await dialog.getByRole('button', {name:'Add source'}).click();
  for (const [field,value] of Object.entries({id:'studio',name:'Design Studio',indexURL:'http://example.invalid/registry.json', verificationKey:'invalid'})) {
    await dialog.getByTestId('source-'+field).fill(value);
  }
  await save(400);
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(page.locator('[data-sonner-toast][data-type=error]')).toHaveCount(0);
  await expect(dialog.getByTestId('source-id')).toHaveValue('studio');
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await page.screenshot({path:join(dest,'plugin-custom-market.png'), animations:'disabled'});
  await dialog.getByRole('button', {name:'Remove',exact:true}).click();
  await bundled.uncheck();
  await save(200);
  await expect(dialog).toBeHidden();
  await visit('/plugins?tab=market');
  await settings.click();
  await expect(bundled).not.toBeChecked();
  await expect(dialog.getByTestId('source-id')).toHaveCount(0);
  await bundled.check();
  await save(200);
  await expect(dialog).toBeHidden();
  console.log('PASS owner market source validation, disabled state persistence and offline catalog restore');
}
