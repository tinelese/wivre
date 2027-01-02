import assert from 'node:assert/strict';
import { join } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

async function send(base, key, path, body, expected = 200) {
  const multipart = body instanceof FormData;
  const response = await fetch(base + path, {
    method: 'POST', signal: AbortSignal.timeout(18000),
    headers: { Authorization:'Bearer '+key, ...(multipart ? {} : {'Content-Type':'application/json'}) },
    body: multipart ? body : JSON.stringify(body),
  });
  const json = await response.json();
  assert.equal(response.status, expected, path+' HTTP '+response.status+' '+(json.error?.type ?? ''));
  if (expected === 200) {
    if (path.endsWith('/search')) assert.equal(json.output,'Local search result');
    else assert.ok(json.data?.[0]?.b64_json);
  }
}

const allTools = ['search', 'alpha_search', 'image_generation', 'image_edit'];
const isProbe = response => response.url().endsWith('/admin/channel-probes');

export async function probeTools(page, button, model, tools = allTools) {
  const responses = [];
  const collect = response => { if (isProbe(response)) responses.push(response); };
  page.on('response', collect);
  try {
    await button.click();
    const details = page.getByTestId('channel-tool-details');
    await details.getByTestId('tool-model').selectOption(model);
    await expect(details.getByTestId('verify-all-tools')).toHaveCount(1);
    await expect(details.getByTestId('probe-scope')).toHaveValue('common');
    await expect(details.getByTestId('tool-detail-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(details.locator('tbody button')).toHaveCount(tools.length);
    for (const tool of tools) await expect(details.getByTestId('verify-tool-' + tool)).toBeEnabled();
    await expect(details.getByTestId('tool-cost-notice')).toContainText(String(tools.length));
    await expect(details.locator('tr[data-tool-state="disabled"]')).toHaveCount(4 - tools.length);
    assert.equal(responses.length, 0, 'opening and selecting must not start checks');
    await details.getByTestId('verify-all-tools').click();
    await expect(details.locator('tr[data-tool-state="confirmed"]')).toHaveCount(tools.length, { timeout: 18000 });
    await expect(details.getByRole('table')).toHaveAttribute('aria-busy', 'false');
    assert.deepEqual(responses.map(r => r.request().postDataJSON().kind), tools);
    for (const response of responses) {
      const { kind, model: selected } = response.request().postDataJSON();
      assert.equal(selected, model);
      assert.equal(response.status(), 200, kind);
      assert.equal((await response.json()).success, true, kind);
      await expect(details.locator('tr[data-tool="' + kind + '"]')).toHaveAttribute('data-tool-state', 'confirmed');
    }
    await page.keyboard.press('Escape');
    await expect(details).toBeHidden();
  } finally {
    page.off('response', collect);
  }
}

// Hold one request in the disposable browser to exercise cancellation
// deterministically, without holding a real provider request open.
async function verifyInterruptions(page, base, details, button) {
  const path = base + '/admin/channel-probes';
  const model = 'another-image-model';
  const select = details.getByTestId('tool-model');
  const start = details.getByTestId('verify-all-tools');
  const row = tool => details.locator('tr[data-tool="' + tool + '"]');
  const calls = [];
  let held;
  let pause = false;
  const fixture = async route => {
    const { kind, model: selected } = route.request().postDataJSON();
    calls.push([selected, kind]);
    if (pause && kind === 'alpha_search') {
      held = route;
      return;
    }
    const json = kind === 'alpha_search'
      ? { success: false, reason: 'rejected', statusCode: 429 }
      : { success: true, statusCode: 200 };
    await route.fulfill({ json });
  };
  await page.route(path, fixture);
  try {
    await select.selectOption(model);
    await start.click();
    await expect(row('image_edit')).toHaveAttribute('data-tool-state', 'confirmed');
    await expect(row('alpha_search')).toHaveAttribute('data-tool-state', 'failed');
    await expect(row('alpha_search')).toContainText('HTTP 429');
    assert.deepEqual(calls.splice(0), allTools.map(tool => [model, tool]));

    await details.getByTestId('verify-tool-image_edit').click();
    await expect(row('image_edit')).toHaveAttribute('data-tool-state', 'confirmed');
    await expect(row('alpha_search')).toHaveAttribute('data-tool-state', 'failed');
    assert.deepEqual(calls.splice(0), [[model, 'image_edit']]);

    for (const action of ['cancel', 'reopen']) {
      pause = true;
      await start.click();
      await expect.poll(() => Boolean(held)).toBe(true);
      await expect(row('alpha_search')).toHaveAttribute('data-tool-state', 'checking');
      await expect(row('image_edit')).toHaveAttribute('data-tool-state', 'unknown');
      if (action === 'cancel') {
        await details.getByTestId('cancel-tools').click();
        await expect(details).toContainText('Cancelled');
      } else {
        await expect(select).toBeDisabled();
        await page.keyboard.press('Escape');
        await expect(details).toBeHidden();
        await expect(button.getByRole('status')).toBeVisible();
        await button.click();
        await expect(select).toHaveValue(model);
        await expect(row('alpha_search')).toHaveAttribute('data-tool-state', 'checking');
        await expect(details.getByTestId('cancel-tools')).toBeVisible();
      }
      await held.fulfill({ json: { success: true, statusCode: 200 } });
      held = undefined;
      await expect(start).toBeVisible();
      await expect(row('search')).toHaveAttribute('data-tool-state', 'confirmed');
      await expect(details.locator('tr[data-tool-state="unknown"]')).toHaveCount(action === 'cancel' ? 3 : 0);
      assert.deepEqual(calls.splice(0), (action === 'cancel' ? allTools.slice(0, 2) : allTools).map(tool => [model,tool]));
    }
    await select.selectOption('gpt-image-1');
  } finally {
    if (held) await held.abort();
    await page.unroute(path, fixture);
  }
}

// The adapter fixture intentionally treats a 422 as route existence. It must
// never become an HTTP success, nor does a protocol-only run call tools.
async function verifyScopedProtocols(page, base, details, channelID) {
  const calls = [];
  const graphql = base + '/admin/graphql';
  const operations = base + '/admin/channel-probes';
  const guard = async route => {
    const request = route.request();
    if (request.url() === operations) {
      calls.push('unexpected-tool');
      return route.abort();
    }
    if (request.method() !== 'POST') return route.fallback();
    const { query, variables } = request.postDataJSON();
    if (!query?.includes('detectChannelEndpoints(')) return route.fallback();
    calls.push(variables.input);
    return route.fulfill({ json: { data: { detectChannelEndpoints: { endpoints: [
      { apiFormat: 'openai/chat_completions', supported: true, reason: 'supported', statusCode: 200 },
      { apiFormat: 'openai/responses', supported: true, reason: 'supported', statusCode: 422 },
      { apiFormat: 'anthropic/messages', supported: true, reason: 'supported', statusCode: 201 },
    ] } } } });
  };
  await page.route(graphql, guard);
  await page.route(operations, guard);
  try {
    const picker = details.getByTestId('probe-scope');
    await picker.selectOption('tools');
    await expect(details.locator('tr[data-included="true"]')).toHaveCount(11);
    await expect(details.locator('tr[data-tool="video"]')).toHaveAttribute('data-included', 'false');
    await picker.selectOption('all');
    await expect(details.getByTestId('tool-cost-notice')).toContainText('14');
    await picker.selectOption('protocols');
    await expect(details.getByTestId('tool-cost-notice')).toContainText('3');
    assert.deepEqual(calls, []);
    await details.getByTestId('verify-all-tools').click();
    const report = details.getByTestId('protocol-report');
    await expect(report.locator('[data-passed="true"]')).toHaveCount(2);
    await expect(report.locator('[data-passed="false"]')).toContainText('HTTP 422');
    await details.getByTestId('tool-model').selectOption('another-image-model');
    await expect(report.locator('[data-passed="true"]')).toHaveCount(0);
    await details.getByTestId('tool-model').selectOption('gpt-image-1');
    await expect(report.locator('[data-passed="true"]')).toHaveCount(2);
    assert.deepEqual(calls, [{ channelID, model: 'gpt-image-1' }]);
  } finally {
    await page.unroute(graphql, guard);
    await page.unroute(operations, guard);
  }
}

export async function verifyStandaloneTools({ page, base, dest, visit, gql, key, mockKey, localProvider, standaloneCalls }) {
  assert.equal(new URL(localProvider).hostname, '127.0.0.1');
  const start = standaloneCalls.length;
  const search = 'Studio search';
  const images = 'Studio images';
  const names = [[search,'openai_responses','search-fixture'], [images,'openai','gpt-image-1']];
  const ids = [];
  for (const [name, type, model] of names) {
    const { createChannel: channel } = await gql(
      'mutation($input:CreateChannelInput!){createChannel(input:$input){id status}}', {
        input: { name, type, baseURL: localProvider, credentials: { apiKeys: [mockKey] },
          ...(name === search ? { policies: { imageGeneration: 'other_channels' } } : {}),
          supportedModels: name === images ? [model, 'another-image-model'] : [model], defaultTestModel: model },
      });
    ids.push(channel.id);
    if (channel.status !== 'enabled')
      await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}',{id:channel.id});
  }
  const button = (name) => page.getByTestId('channel-cards').getByRole('article', {name, exact: true}).getByTestId('channel-row-tools');
  const state = (name, tool) => button(name).locator('[data-tool="'+tool+'"]');
  const details = page.getByTestId('channel-tool-details');
  await visit('/channels');
  await expect(button(images).locator('[data-tool-summary="unknown"]')).toBeVisible();
  await button(images).click();
  await expect(details.locator('tr[data-tool-state="unknown"]')).toHaveCount(4);
  await expect(details.getByTestId('tool-cost-notice')).toContainText('charge');
  await details.getByTestId('tool-model').selectOption('another-image-model');
  await page.keyboard.press('Escape');
  assert.deepEqual(standaloneCalls.slice(start), []);
  // Ordinary activity is deliberately not used as verification evidence.
  await send(base, key, '/v1/images/generations', {model:'gpt-image-1',prompt:'local sample',n:1});
  await visit('/channels');
  await expect(button(images).locator('[data-tool-summary="unknown"]')).toBeVisible();
  await probeTools(page, button(search), 'search-fixture', ['search', 'alpha_search']);
  await expect(state(search,'image_generation')).toHaveAttribute('data-tool-state','disabled');
  await probeTools(page, button(images), 'gpt-image-1');
  await button(images).click();
  await expect(details.locator('tr[data-source="probe"]')).toHaveCount(4);
  await details.getByTestId('tool-model').selectOption('another-image-model');
  await expect(details.locator('tr[data-tool-state="unknown"]')).toHaveCount(4);
  await details.getByTestId('tool-model').selectOption('gpt-image-1');
  await expect(details.locator('tr[data-source="probe"]')).toHaveCount(4);
  await expect(details.locator('time')).toHaveCount(0);
  await page.screenshot({ path:join(dest,'channel-tool-observations.png'), animations:'disabled' });
  const toggle = details.getByTestId('tool-detail-toggle');
  await toggle.click();
  await expect(details.locator('time')).toHaveCount(4);
  await expect(details.getByTestId('endpoint-inventory').locator('[data-format]')).toHaveCount(11);
  await expect(details.getByTestId('tool-cost-notice')).toContainText('4');
  await expect(details.locator('tr[data-tool="video"]')).toHaveAttribute('data-included', 'false');
  await toggle.click();
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();

  const original = page.viewportSize();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await button(images).click();
    await expect(details).toBeVisible();
    await expect(page.locator('.channel-tool-popover')).toBeFocused();
    await expect.poll(() => details.evaluate(root => {
      const popover = root.closest('[data-slot="popover-content"]');
      const bounds = popover.getBoundingClientRect();
      return bounds.left >= 0 && bounds.right <= innerWidth + 1 && popover.scrollHeight <= popover.clientHeight + 1 &&
        [popover, root, ...root.querySelectorAll('th,td,button')].every(el => el.scrollWidth <= el.clientWidth + 1);
    })).toBe(true);
    await page.screenshot({ path:join(dest, 'channel-tools-' + width + '.png'), animations:'disabled' });
    await page.keyboard.press('Escape');
    await expect(details).toBeHidden();
  }
  await page.setViewportSize(original);
  await button(images).focus();
  await page.keyboard.press('Enter');
  await expect(details.getByTestId('tool-detail-toggle')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(button(images)).toBeFocused();
  await send(base, key, '/v1/images/generations',{model:'gpt-image-1',prompt:'fixture-unavailable'},400);
  await visit('/channels');
  await expect(state(images,'image_generation')).toHaveAttribute('data-tool-state','confirmed');
  await button(images).click();
  await verifyInterruptions(page, base, details, button(images));
  await verifyScopedProtocols(page, base, details, ids[1]);
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();
  await gql('mutation($id:ID!){updateChannel(id:$id,input:{remark:"revised"}){id}}',{id:ids[1]});
  await visit('/channels');
  await expect(button(images).locator('[data-tool-summary="unknown"]')).toBeVisible();
  await expect(state(search,'search')).toHaveAttribute('data-tool-state','confirmed');
  assert.deepEqual(standaloneCalls.slice(start), [
    '/v1/images/generations',
    '/v1/alpha/search', '/v1/alpha/search',
    '/v1/alpha/search', '/v1/alpha/search', '/v1/images/generations', '/v1/images/edits',
    '/v1/images/generations',
  ]);
  console.log('PASS one-click tool checks, policy skips, partial failure, single check, cancel, background continuation, narrow screens, revision reset');
}
