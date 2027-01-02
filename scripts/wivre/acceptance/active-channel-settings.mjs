import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

// Use the same disposable workspace and loopback provider as the showcase.
// Settings exercises run after screenshots to keep the documented counts stable.
export async function verifyActiveSettings({ page, visit, gql, localProvider, mockKey, dest, fixture }) {
  const name = 'Provider checks';
  const supportedModels = ['probe-fixed', 'probe-open', 'probe-limited', 'probe-queued', 'probe-unauthorized'];
  const { createChannel: row } = await gql('mutation($input:CreateChannelInput!){createChannel(input:$input){id status}}', {
    input: { name, type: 'openai', baseURL: localProvider, credentials: { apiKeys: [mockKey + '-alternate', mockKey] },
      supportedModels, defaultTestModel: supportedModels[0] },
  });
  if (row.status !== 'disabled') {
    await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:disabled){id}}', {id: row.id});
  }
  const getSettings = async () => (await gql(
    'query($id:ID!){node(id:$id){... on Channel {status settings{rateLimit{maxConcurrent rpm tpm queueSize queueTimeoutMs}} channelModelPrices{modelID price{items{itemCode pricing{usagePerUnit}}}}}}}', {id: row.id},
  )).node;
  const open = async (title) => {
    await visit('/channels');
    await page.getByTestId('channel-cards').getByRole('article', {name, exact:true}).getByTestId('row-actions').click();
    await page.getByRole('menuitem', {name:title, exact:true}).click();
  };
  const dialog = page.getByRole('dialog');
  const panel = dialog.getByTestId('probe-concurrency');
  const field = dialog.getByRole('textbox', {name:'Concurrency', exact:true});
  const saveLimits = dialog.getByRole('button', {name: 'Save', exact: true});
  const rpm = dialog.getByTestId('channel-limit-rpm');
  const onPhone = async (label, control) => {
    const size = page.viewportSize();
    try {
      await page.setViewportSize({ width: 320, height: 776 });
      await page.evaluate(() => document.fonts.ready);
      await expect(control).toBeVisible();
      await expect.poll(() => dialog.evaluate(element => {
        const footer = [...element.querySelectorAll('[data-slot=dialog-footer]')].find(node => node.getClientRects().length);
        if (!footer) return false;
        const box = footer.getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1 &&
          element.scrollWidth <= element.clientWidth + 1 && footer.scrollWidth <= footer.clientWidth + 1;
      })).toBe(true);
      await expect.poll(() => control.evaluate(section => {
        const result = section.querySelector('.channel-measurement-result');
        const time = section.querySelector('time');
        const footer = [...section.closest('[role=dialog]').querySelectorAll('[data-slot=dialog-footer]')]
          .find(node => node.getClientRects().length);
        if (!footer) return false;
        return section.scrollWidth <= section.clientWidth + 1 && time.getBoundingClientRect().height < 30 &&
          section.querySelector('select.channel-check-model').clientWidth >= 190 &&
          [...section.querySelectorAll('select')].every(select => getComputedStyle(select).whiteSpace === 'nowrap') &&
          result.scrollWidth <= result.clientWidth + 1 &&
          [...section.querySelectorAll('button,tbody td,tbody th')].filter(node => node.getClientRects().length)
            .every(node => node.scrollWidth <= node.clientWidth + 1);
      })).toBe(true);
      await control.locator('.channel-measurement-result').evaluate(node => node.scrollIntoView({block:'start'}));
      await expect(control.locator('.channel-measurement-result')).toBeInViewport();
      await page.screenshot({ path:join(dest,label + '-320.png'), animations:'disabled' });
    } finally {
      await page.setViewportSize(size);
    }
  };
  const probe = async (model) => {
    await panel.getByRole('combobox', {name:'Model to check'}).selectOption(model);
    await panel.getByTestId('probe-key').selectOption('1');
    const ready = page.waitForResponse(r => r.url().endsWith('/admin/channel-probes'));
    await panel.getByRole('button', {name:'Check key concurrency'}).click();
    const response = await ready;
    assert.equal(response.status(), 200);
    assert.equal(response.request().postData().includes(mockKey), false);
    assert.equal((await response.text()).includes(mockKey), false);
    assert.equal(response.request().postDataJSON().keyIndex, 1);
    return response.json();
  };
  await open('Rate Limit');
  await expect(field).toHaveValue('');
  await expect(saveLimits).toBeDisabled();
  await rpm.fill('1.5');
  await expect(rpm).toHaveAttribute('aria-invalid', 'true');
  await expect(saveLimits).toBeDisabled();
  await rpm.fill('1e2');
  await expect(saveLimits).toBeDisabled();
  await rpm.fill('120');
  const queue = dialog.getByTestId('channel-limit-queueSize');
  await queue.fill('8');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(saveLimits).toBeDisabled();
  assert.deepEqual(fixture.chats, []);
  const fixed = await probe('probe-fixed');
  assert.equal(fixed.declared, 6);
  assert.equal(fixed.requests, 5);
  assert.equal(fixed.succeeded, 5);
  assert.equal(fixed.target, 5);
  assert.equal((await getSettings()).status, 'disabled');
  await expect(field).toHaveValue('');
  await expect(panel.getByTestId('declared-limit')).toHaveText('6');
  await expect(panel.getByTestId('apply-declared')).toBeEnabled();
  assert.ok(!(await getSettings()).settings?.rateLimit?.maxConcurrent);
  await panel.getByRole('combobox', {name:'Model to check'}).selectOption('probe-open');
  await expect(field).toHaveValue('');
  await probe('probe-fixed');
  await panel.getByTestId('apply-declared').click();
  await expect(field).toHaveValue('6');
  await expect(saveLimits).toBeEnabled();
  await dialog.getByTestId('channel-limit-queueTimeoutMs').scrollIntoViewIfNeeded();
  await expect(dialog.getByTestId('channel-limit-queueTimeoutMs')).toBeInViewport();
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path:join(dest,'probe-concurrency.png'), animations:'disabled' });
  await onPhone('probe-concurrency', panel);
  await dialog.getByRole('button', {name:'Save', exact:true}).click();
  await expect(dialog).toBeHidden();
  assert.equal((await getSettings()).settings.rateLimit.maxConcurrent, 6);
  assert.equal((await getSettings()).settings.rateLimit.rpm, 120);
  assert.equal((await getSettings()).settings.rateLimit.queueSize, 8);

  await open('Rate Limit');
  await expect(rpm).toHaveValue('120');
  await expect(queue).toHaveValue('8');
  await field.fill('3');
  await probe('probe-fixed');
  await expect(field).toHaveValue('3');
  const openLimit = await probe('probe-open');
  assert.equal(openLimit.declared, undefined);
  assert.equal(openLimit.observed, 5);
  assert.equal(openLimit.overlap, 5);
  assert.equal(openLimit.requests, 5);
  await expect(field).toHaveValue('3');
  assert.equal(openLimit.reason, 'concurrency_unknown');
  await expect(panel.getByTestId('unknown-limit')).toBeVisible();
  await expect(panel.getByTestId('apply-declared')).toHaveCount(0);
  const limited = await probe('probe-limited');
  assert.equal(limited.success, false);
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.declared, undefined);
  assert.equal(limited.limited, 5);
  await expect(panel.getByTestId('limited-count')).toContainText('429');
  const width = panel.getByRole('combobox', { name: 'Parallel requests' });
  await width.selectOption('10');
  const queued = await probe('probe-queued');
  assert.equal(queued.success, false);
  assert.equal(queued.queued, true);
  assert.equal(queued.reason, 'queued');
  assert.equal(queued.measured, 5);
  await expect(panel.getByTestId('stream-overlap')).toHaveText('5');
  await expect(panel.getByTestId('declared-limit')).toHaveText('—');
  await expect(panel.getByTestId('queue-detected')).toBeVisible();
  await expect(panel.getByTestId('apply-declared')).toHaveCount(0);
  await page.screenshot({ path:join(dest,'probe-queued.png'), animations:'disabled' });
  await width.selectOption('1');
  const denied = await probe('probe-unauthorized');
  assert.equal(denied.statusCode, 401);
  await expect(panel.getByRole('alert')).toContainText('HTTP 401');
  await expect(field).toHaveValue('3');
  await dialog.getByRole('button', {name:'Cancel', exact:true}).click();
  assert.equal((await getSettings()).settings.rateLimit.maxConcurrent, 6);
  assert.deepEqual(fixture.chats, [...Array(15).fill('probe-fixed'), ...Array(5).fill('probe-open'), ...Array(5).fill('probe-limited'),
    ...Array(10).fill('probe-queued'), 'probe-unauthorized']);
  console.log('PASS concurrency declaration, overlapping calls, rejected request, draft preservation and readback');

  await open('Model Price');
  const prices = page.getByTestId('channel-price-dialog');
  const billing = prices.getByTestId('probe-billing');
  await prices.getByTestId('price-billing').click();
  const mode = billing.getByRole('combobox', {name:'Billing source'});
  const beforeUnavailable = fixture.chats.length;
  await billing.getByTestId('probe-key').selectOption('0');
  const unavailable = page.waitForResponse(r => r.url().endsWith('/admin/channel-probes'));
  await billing.getByTestId('start-billing').click();
  const unavailableResult = await (await unavailable).json();
  assert.equal(unavailableResult.reason, 'billing_unavailable');
  assert.ok(!unavailableResult.requests);
  await billing.getByTestId('switch-to-local').click();
  await expect(billing.getByTestId('probe-options')).toContainText('Gateway pricing only');
  assert.equal(fixture.chats.length, beforeUnavailable);
  await billing.getByTestId('probe-options').click();
  await mode.selectOption('auto');
  await billing.getByTestId('probe-options').click();
  await billing.getByTestId('probe-key').selectOption('1');
  const measure = async (provider, amount, source) => {
    const before = fixture.chats.length;
    const ready = page.waitForResponse(r => r.url().endsWith('/admin/channel-probes'));
    await billing.getByTestId('start-billing').click();
    const response = await ready;
    assert.equal(response.status(), 200);
    assert.equal(response.request().postData().includes(mockKey), false);
    assert.equal(response.request().postDataJSON().keyIndex, 1);
    assert.equal(response.request().postDataJSON().provider, provider);
    const body = await response.text();
    assert.ok(!body.includes(mockKey) && !body.includes('private-usage') && !body.includes('remaining'));
    const info = JSON.parse(body);
    assert.equal(fixture.chats.length, before + 1);
    assert.deepEqual(info.usage, { inputTokens:48, outputTokens:12, cacheReadTokens:0, cacheWriteTokens:0 });
    await expect(billing.getByTestId('measured-usage').locator('tbody tr')).toHaveCount(4);
    await expect(billing.getByTestId('measured-usage').locator('[data-code=prompt_tokens] td').first()).toHaveText('48');
    await expect(billing.getByTestId('measured-usage').locator('[data-code=completion_tokens] td').first()).toHaveText('12');
    if (provider === 'local') {
      assert.equal(info.billing, undefined);
      await expect(billing.getByTestId('measured-charge')).toHaveCount(0);
    } else {
      assert.equal(info.billing.source, source);
      assert.equal(info.billing.amount, amount);
      assert.equal(info.billing.unit, 'USD');
      await expect(billing.getByTestId('measured-charge')).toHaveAttribute('data-amount', amount);
      await expect(billing.getByTestId('measured-charge')).toHaveAttribute('data-exact', String(source === 'newapi_log'));
      await expect(billing.locator('[data-source="' + source + '"]')).toBeVisible();
    }
    return info;
  };
  await measure('auto', '0.00019', 'sub2api_window');
  await billing.getByTestId('probe-options').click();
  await mode.selectOption('newapi');
  await measure('newapi', '0.000068', 'newapi_log');
  await mode.selectOption('sub2api');
  await measure('sub2api', '0.00019', 'sub2api_window');
  await mode.selectOption('local');
  await measure('local');
  await expect.poll(() => prices.evaluate(el => el.clientHeight <= innerHeight * .89)).toBe(true);
  assert.equal((await getSettings()).status, 'disabled');
  assert.deepEqual((await getSettings()).channelModelPrices ?? [], []);
  await billing.getByTestId('review-prices').click();
  await expect(prices.getByTestId('quote-key')).toHaveValue('1');
  await expect(prices.getByTestId('price-links').locator('li[data-selected=true]')).toContainText('probe-fixed');
  const requestQuote = async (channelID, models, button = prices.getByTestId('probe-price'), group) => {
    const ready = page.waitForResponse(r => r.url().endsWith('/admin/channel-prices') && r.request().method() === 'POST');
    await button.click();
    const response = await ready;
    assert.equal(response.status(), 200);
    const request = response.request().postDataJSON();
    assert.deepEqual(Object.keys(request).sort(), group ? ['channelID', 'group', 'keyIndex', 'models', 'revision'] : ['channelID', 'keyIndex', 'models', 'revision']);
    assert.equal(request.keyIndex, channelID === row.id ? 1 : 0);
    assert.equal(request.group, group);
    assert.equal(request.channelID, channelID);
    assert.ok(Number.isFinite(Date.parse(request.revision)));
    assert.deepEqual(request.models.toSorted(), models.toSorted());
    assert.equal((await response.text()).includes(mockKey), false);
    return response.json();
  };
  await expect(prices.getByTestId('probe-price')).toBeEnabled();
  const before = fixture.catalog;
  const inline = await requestQuote(row.id, supportedModels);
  assert.equal(inline.source, 'models');
  assert.deepEqual(inline.models.map(model => model.id), ['probe-fixed']);
  await expect(prices.getByTestId('price-custom')).toHaveAttribute('aria-pressed', 'true');
  await expect(prices.getByTestId('quote-source')).toHaveAttribute('data-source', 'models');
  await expect(prices.getByTestId('quote-skipped')).toHaveAttribute('data-reason', 'no_match');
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
  await prices.getByTestId('price-billing').click();
  await billing.getByTestId('probe-key').selectOption('1');
  await expect(billing.getByTestId('local-rate-preview')).toContainText('1.25');
  const priced = await measure('auto', '0.00019', 'sub2api_window');
  assert.equal(priced.expectedUnit, 'USD');
  assert.equal(priced.priceSource, 'channel');
  assert.equal(priced.expectedCost, '0.000102');
  assert.equal(priced.difference, '0.000088');
  await expect(billing.getByTestId('gateway-cost')).toHaveAttribute('data-amount', '0.000102');
  await expect(billing.getByTestId('charge-difference')).toHaveAttribute('data-amount', '0.000088');
  await page.screenshot({ path:join(dest,'probe-charge.png'), animations:'disabled' });
  await onPhone('probe-charge', billing);
  await prices.getByTestId('price-automatic').click();
  const none = await requestQuote(row.id, supportedModels.slice(1));
  assert.equal(none.source, 'none');
  await expect(prices.getByTestId('quote-status')).toHaveAttribute('data-reason', 'no_match');
  await expect(prices.getByTestId('price-automatic')).toHaveAttribute('aria-pressed', 'true');
  assert.deepEqual((await getSettings()).channelModelPrices, saved);
  await page.keyboard.press('Escape');
  console.log('PASS provider quotes and exact per-million units, no partial, unrelated or existing override writes');
  await verifyRelayQuotes({page, visit, gql, mockKey, prices, requestQuote, dest});
}

// Exercise the real saved-channel API against a relay with an ID-only model list.
// The public price directories must never receive the saved model credential.
async function verifyRelayQuotes({page, visit, gql, mockKey, prices, requestQuote, dest}) {
  const name = 'Relay catalog';
  const ids = ['gpt-4o-mini', 'local-tariff'];
  let mode = 'plaza_disabled';
  let sentPrivateHeaders = false;
  let signedList = false;
  const relay = createServer((req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, {'Content-Type':'application/json'});
      res.end(JSON.stringify(body));
    };
    if (req.url === '/v1/models') {
      signedList ||= req.headers.authorization === 'Bearer ' + mockKey;
      return reply(200, {object:'list', data:ids.map(id => ({id}))});
    }
    sentPrivateHeaders ||= Boolean(req.headers.authorization || req.headers.cookie || req.headers['x-api-key']);
    if (mode === 'auth_required') return reply(403, {});
    if (req.url === '/api/v1/model-plaza') {
      if (mode === 'plaza_disabled') return reply(404, {code:404, message:'Model plaza is not enabled'});
      if (mode === 'plaza_groups') return reply(200, {code:0, data:{groups:[1,2].map(id => ({
        id, name:'Studio', rate_multiplier:id === 1 ? 1 : 0.75,
        models:[{name:ids[1], pricing:{billing_mode:'token', input_price:'0.000001', output_price:'0.000004'}}],
      }))}});
      if (mode === 'sub2api') return reply(200, {code:0, data:{groups:[{
        rate_multiplier:0.5,
        models:[{name:ids[0], pricing:{billing_mode:'token', input_price:'0.000001', output_price:'0.000004'}}],
      }]}});
    }
    if (req.url === '/api/pricing' && ['ambiguous','new_api'].includes(mode)) {
      return reply(200, {success:true, group_ratio:{basic:0.4, vip:0.25}, data:[{
        model_name:ids[1], enable_groups: mode === 'ambiguous' ? ['basic','vip'] : ['basic'],
        model_ratio:1.25, completion_ratio:6, quota_type:0,
      }]});
    }
    return reply(404, {});
  });
  relay.listen(0, '127.0.0.1');
  await once(relay, 'listening');
  try {
    const {createChannel: row} = await gql('mutation($input:CreateChannelInput!){createChannel(input:$input){id status}}', {
      input:{name, type:'openai', baseURL:'http://127.0.0.1:' + relay.address().port + '/v1',
        credentials:{apiKeys:[mockKey]}, supportedModels:ids, defaultTestModel:ids[0]},
    });
    if (row.status !== 'enabled') {
      await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}', {id:row.id});
    }
    const open = async () => {
      await visit('/channels');
      await page.getByTestId('channel-cards').getByRole('article', {name, exact:true}).getByTestId('row-actions').click();
      await page.getByRole('menuitem', {name:'Model Price', exact:true}).click();
    };
    await open();
    const single = prices.getByRole('button', {name:'Get provider prices · local-tariff', exact:true});
    for (const reason of ['plaza_disabled','auth_required','ambiguous']) {
      mode = reason;
      const quote = mode === 'ambiguous' ? await requestQuote(row.id, [ids[1]], single) : await requestQuote(row.id, ids);
      assert.equal(quote.reason, reason);
      assert.deepEqual(quote.models, []);
      const status = prices.getByTestId('quote-status');
      await expect(status).toHaveAttribute('data-reason', reason);
      await expect(status).not.toContainText('probe.');
      await expect(prices.getByTestId('price-automatic')).toHaveAttribute('aria-pressed', 'true');
      if (mode === 'plaza_disabled') {
        await expect(status).toContainText('Sub2API');
        await expect(prices.getByTestId('quote-reference')).toBeVisible();
        await page.screenshot({path:join(dest,'probe-plaza-disabled.png'), animations:'disabled'});
      }
    }
    assert.ok(signedList);
    const groups = prices.getByTestId('quote-group');
    const apply = prices.getByTestId('quote-apply-group');
    for (const [provider, selection, label, input, output] of [
      ['ambiguous', 'new_api:vip', 'vip · ×0.25', '0.625', '3.75'],
      ['plaza_groups', 'sub2api:2', 'Studio #2 · ×0.75', '0.75', '3'],
    ]) {
      mode = provider;
      if (mode === 'plaza_groups') await requestQuote(row.id, [ids[1]], single);
      await expect(groups).toHaveValue('');
      await expect(apply).toBeDisabled();
      await groups.selectOption(selection);
      await expect(apply).toBeEnabled();
      await page.screenshot({path:join(dest,'price-groups-' + mode + '.png'), animations:'disabled'});
      const fresh = await requestQuote(row.id, [ids[1]], apply, selection);
      assert.equal(fresh.group.id, selection);
      await expect(prices.getByTestId('quote-group-origin')).toHaveText(label);
      await expect(prices.getByTestId('price-per-unit-prompt_tokens')).toHaveValue(input);
      await expect(prices.getByTestId('price-per-unit-completion_tokens')).toHaveValue(output);
      await prices.getByRole('button', {name:'Cancel', exact:true}).click();
      await open();
    }
    await prices.getByTestId('quote-reference').click();
    await expect(prices.getByTestId('quote-source')).toHaveAttribute('data-source', 'reference');
    await prices.getByTestId('price-automatic').click();
    await prices.getByTestId('quote-manual').click();
    await expect(prices.getByTestId('price-per-unit-prompt_tokens').last()).toHaveValue('');
    await expect(prices.getByTestId('price-per-unit-completion_tokens').last()).toHaveValue('');
    await prices.getByRole('button', {name:'Cancel', exact:true}).click();
    await open();
    mode = 'new_api';
    assert.equal((await requestQuote(row.id, [ids[1]], single)).source, mode);
    await expect(prices.getByTestId('quote-source')).toHaveAttribute('data-source', mode);
    await expect(prices.getByTestId('price-per-unit-prompt_tokens')).toHaveValue('1');
    await expect(prices.getByTestId('price-per-unit-completion_tokens')).toHaveValue('6');
    await prices.getByTestId('price-per-unit-prompt_tokens').fill('9.25');
    await prices.getByTestId('price-automatic').click();
    mode = 'sub2api';
    assert.equal((await requestQuote(row.id, [ids[0]])).source, mode);
    await expect(prices.getByTestId('quote-source').last()).toHaveAttribute('data-source', mode);
    await expect(prices.getByTestId('price-per-unit-prompt_tokens').first()).toHaveValue('9.25');
    await expect(prices.getByTestId('price-per-unit-prompt_tokens').last()).toHaveValue('0.5');
    await expect(prices.getByTestId('price-per-unit-completion_tokens').last()).toHaveValue('2');
    await prices.getByRole('button', {name:'Cancel', exact:true}).click();
    const settings = (await gql('{systemGeneralSettings{currencyCode timezone}}')).systemGeneralSettings;
    const setCurrency = currencyCode => gql('mutation($input:UpdateSystemGeneralSettingsInput!){updateSystemGeneralSettings(input:$input)}',
      {input:{...settings, currencyCode}});
    try {
      await setCurrency('CNY');
      await open();
      const rate = prices.getByTestId('quote-exchange-rate');
      await expect(rate).toHaveValue('');
      await expect(single).toBeDisabled();
      await rate.fill('0');
      await expect(prices.getByTestId('probe-price')).toBeDisabled();
      await rate.fill('7.125');
      mode = 'new_api';
      await requestQuote(row.id, [ids[1]], single);
      await expect(prices.getByTestId('price-per-unit-prompt_tokens')).toHaveValue('7.125');
      await expect(prices.getByTestId('price-per-unit-completion_tokens')).toHaveValue('42.75');
      await expect(prices.getByTestId('price-exchange-rate')).toHaveValue('7.125');
      await prices.getByTestId('price-automatic').click();
      await expect(rate).toHaveValue('7.125');
      await gql('mutation($id:ID!){updateChannel(id:$id,input:{remark:"Changed during review"}){id}}', {id:row.id});
      const stale = page.waitForResponse(r => r.url().endsWith('/admin/channel-prices'));
      await prices.getByTestId('probe-price').click();
      assert.equal((await stale).status(), 409);
      await expect(prices.getByTestId('quote-status')).toHaveAttribute('data-reason', 'changed');
      await prices.getByTestId('price-custom').click();
      await expect(prices.getByTestId('price-per-unit-prompt_tokens')).toHaveValue('7.125');
      await prices.getByRole('button', {name:'Cancel', exact:true}).click();
    } finally {
      await setCurrency(settings.currencyCode);
    }
    assert.equal(sentPrivateHeaders, false);
    const readback = await gql('query($id:ID!){node(id:$id){... on Channel{channelModelPrices{modelID}}}}', {id:row.id});
    assert.deepEqual(readback.node.channelModelPrices ?? [], []);
    console.log('PASS public New API and Sub2API quotes, pricing restrictions, explicit references, manual drafts, conversion and stale revision rejection');
  } finally {
    await new Promise(resolve => relay.close(resolve));
  }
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
