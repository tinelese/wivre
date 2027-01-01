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

export async function probeTools(page, button, model, tools) {
  await button.click();
  const details = page.getByTestId('channel-tool-details');
  await details.getByTestId('tool-model').selectOption(model);
  for (const tool of tools) {
    const response = page.waitForResponse(res => res.url().endsWith('/admin/channel-probes'));
    await details.getByTestId('verify-' + tool).click();
    const result = await response;
    assert.equal(result.status(), 200, tool);
    assert.equal((await result.json()).success, true, tool);
    await expect(details.locator('li[data-tool="' + tool + '"]')).toHaveAttribute('data-tool-state', 'confirmed');
  }
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();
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
          supportedModels: name === images ? [model, 'another-image-model'] : [model], defaultTestModel: model },
      });
    ids.push(channel.id);
    if (channel.status !== 'enabled')
      await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}',{id:channel.id});
  }
  const button = (name) => page.getByTestId('channel-cards').getByRole('article', {name, exact: true}).getByTestId('channel-row-tools');
  const state = (name, tool) => button(name).locator('[data-tool="'+tool+'"]');
  await visit('/channels');
  await expect(button(images).locator('[data-tool-summary="unknown"]')).toBeVisible();
  await button(images).click();
  await expect(page.getByTestId('channel-tool-details').locator('li[data-tool-state="unknown"]')).toHaveCount(4);
  await page.keyboard.press('Escape');
  assert.deepEqual(standaloneCalls.slice(start), []);
  // Ordinary activity is deliberately not used as verification evidence.
  await send(base, key, '/v1/images/generations', {model:'gpt-image-1',prompt:'local sample',n:1});
  await visit('/channels');
  await expect(button(images).locator('[data-tool-summary="unknown"]')).toBeVisible();
  await probeTools(page, button(search), 'search-fixture', ['search']);
  await expect(state(search,'alpha_search')).toHaveAttribute('data-tool-state','unknown');
  await probeTools(page, button(search), 'search-fixture', ['alpha_search']);
  await probeTools(page, button(images), 'gpt-image-1', ['image_generation', 'image_edit']);
  await expect(state(images,'search')).toHaveAttribute('data-tool-state','unknown');
  await button(images).click();
  await expect(page.getByTestId('channel-tool-details').locator('li[data-source="probe"]')).toHaveCount(2);
  await page.getByTestId('tool-model').selectOption('another-image-model');
  await expect(page.getByTestId('channel-tool-details').locator('li[data-tool-state="unknown"]')).toHaveCount(4);
  await page.getByTestId('tool-model').selectOption('gpt-image-1');
  await expect(page.getByTestId('channel-tool-details').locator('li[data-source="probe"]')).toHaveCount(2);
  await page.screenshot({ path:join(dest,'channel-tool-observations.png'), animations:'disabled' });
  await page.keyboard.press('Escape');
  await send(base, key, '/v1/images/generations',{model:'gpt-image-1',prompt:'fixture-unavailable'},400);
  await visit('/channels');
  await expect(state(images,'image_generation')).toHaveAttribute('data-tool-state','confirmed');
  await gql('mutation($id:ID!){updateChannel(id:$id,input:{remark:"revised"}){id}}',{id:ids[1]});
  await visit('/channels');
  await expect(button(images).locator('[data-tool-summary="unknown"]')).toBeVisible();
  await expect(state(search,'search')).toHaveAttribute('data-tool-state','confirmed');
  assert.deepEqual(standaloneCalls.slice(start),['/v1/images/generations','/v1/alpha/search','/v1/alpha/search','/v1/images/generations','/v1/images/edits','/v1/images/generations']);
  console.log('PASS explicit tool probes, isolated model and channel, no history dependence, reset after edits');
}
