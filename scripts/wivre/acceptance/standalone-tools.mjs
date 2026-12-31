import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

export async function imageSamples(base, key, model) {
  await send(base, key, '/v1/images/generations', { model, prompt: 'local sample', n: 1 });
  const edit = new FormData();
  edit.append('model',model);
  edit.append('prompt','local sample');
  edit.append('image',new Blob([readFileSync(new URL('../../../frontend/public/wivre-mark.png', import.meta.url))], { type:'image/png' }),'mark.png');
  await send(base, key, '/v1/images/edits', edit);
}

// Use real request and execution records from an isolated gateway. The
// only provider is browser-smoke's loopback fixture. Count all tool calls.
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
          supportedModels: [model], defaultTestModel: model },
      });
    ids.push(channel.id);
    if (channel.status !== 'enabled')
      await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}',{id:channel.id});
  }
  const button = (name) => page.getByTestId('channel-cards').getByRole('article', {name, exact: true}).getByTestId('channel-row-tools');
  const state = (name, tool) => button(name).locator('[data-tool="'+tool+'"]');
  const refresh = async () => {
    const response = page.waitForResponse((res) => res.url().endsWith('/admin/graphql') &&
      res.request().postData()?.includes('query ChannelToolHistory') &&
      res.request().postData()?.includes(ids[1]), { timeout: 16000 });
    await visit('/channels');
    const result = await (await response).json();
    if (result.errors) throw Error('ChannelToolHistory: '+result.errors[0].message.slice(0,200));
    for (const id of ids) {
      const row = result.data.channels.edges.find(({node})=>node.id===id)?.node;
      assert.ok(row, 'Missing channel for tool history');
      for (const format of ['search','alpha_search','image_generation','image_edit']) {
        const record = row[format].edges[0]?.node;
        if (record) {
          assert.equal(record.channelID, id);
          console.log('Tool result', format, record.format, record.request.format, record.status, record.request.status,
            record.responseStatusCode, record.request.source, record.request.channelID === id, record.request.createdAt, row.updatedAt);
        }
      }
    }
    await expect(button(images)).toBeVisible();
  };
  await refresh();
  await expect(button(images).locator('[data-tool-summary="unknown"]')).toBeVisible();
  await button(images).click();
  await expect(page.getByTestId('channel-tool-details').locator('li[data-tool-state="unknown"]')).toHaveCount(4);
  await page.keyboard.press('Escape');
  assert.deepEqual(standaloneCalls.slice(start), []);
  await send(base, key, '/v1/alpha/search', { model: 'search-fixture', commands: { search_query: [{ q: 'local sample' }] } });
  await imageSamples(base, key, 'gpt-image-1');
  await refresh();
  await expect(state(search,'search')).toHaveAttribute('data-tool-state','confirmed');
  await expect(state(search,'alpha_search')).toHaveAttribute('data-tool-state','unknown');
  await expect(state(images,'image_generation')).toHaveAttribute('data-tool-state','confirmed');
  await expect(state(images,'image_edit')).toHaveAttribute('data-tool-state','confirmed');
  await expect(state(images,'search')).toHaveAttribute('data-tool-state','unknown');
  await button(images).click();
  const details = page.getByTestId('channel-tool-details').filter({ hasText:'gpt-image-1' });
  await expect(details).toBeVisible();
  await expect(details.locator('li[data-source="execution"]')).toHaveCount(2);
  await details.getByRole('button').click();
  await expect(details.locator('ul')).toHaveAttribute('aria-busy','false');
  await page.screenshot({ path:join(dest,'channel-tool-observations.png'), animations:'disabled' });
  await page.keyboard.press('Escape');
  await send(base, key, '/v1/images/generations',{model:'gpt-image-1',prompt:'fixture-unavailable'},400);
  await refresh();
  await expect(state(images,'image_generation')).toHaveAttribute('data-tool-state','failed');
  await expect(state(images,'image_edit')).toHaveAttribute('data-tool-state','confirmed');
  await gql('mutation($id:ID!){updateChannel(id:$id,input:{remark:"revised"}){id}}',{id:ids[1]});
  await refresh();
  await expect(button(images).locator('[data-tool-summary="unknown"]')).toBeVisible();
  await expect(state(search,'search')).toHaveAttribute('data-tool-state','confirmed');
  assert.deepEqual(standaloneCalls.slice(start),['/v1/alpha/search','/v1/images/generations','/v1/images/edits','/v1/images/generations']);
  console.log('PASS real standalone tool history, independent states, latest failure, revision reset and no active probing');
}
