import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

// A fresh gateway and local upstream are created by browser-smoke. Localize
// the example records through the same mutations an administrator uses.
// Keep the product's own UI languages and never modify its rendered content.
const studios = [
  ['en', 'Design Studio', 'Editorial', 'Language', 'Research', 'Studio'],
  ['ja', 'デザイン工房', '編集', '翻訳', 'リサーチ', '制作'],
  ['ko', '디자인 스튜디오', '편집', '번역', '리서치', '제작'],
  ['es', 'Estudio creativo', 'Edición', 'Traducción', 'Investigación', 'Diseño'],
  ['fr', 'Atelier de création', 'Rédaction', 'Traduction', 'Recherche', 'Création'],
  ['ru', 'Дизайн-студия', 'Редакция', 'Переводы', 'Исследования', 'Дизайн'],
  ['zh', '设计工作室', '内容编辑', '翻译', '调研', '设计'],
  ['zh-TW', '設計工作室', '內容編輯', '翻譯', '研究', '設計'],
];

export async function captureShowcase({ page, base, output, visit, gql, mockKey, localProvider, selectChinese, standaloneCalls }) {
  const dest = resolve(output, '../evidence');
  mkdirSync(dest, { recursive: true });
  const projectID = (await gql('{projects(first:1){edges{node{id}}}}')).projects.edges[0].node.id;
  const channels = [];
  for (const [index, [type, models]] of [
    ['anthropic', ['claude-sonnet-4-5', 'claude-haiku-4-5']],
    ['gemini', ['gemini-2.5-flash', 'gemini-2.5-pro']],
    ['openai', ['gpt-6.3-astra', 'gpt-6.2-sol']],
    ['deepseek', ['deepseek-chat', 'deepseek-flash']],
  ].entries()) {
    const { createChannel: ch } = await gql('mutation($input:CreateChannelInput!){createChannel(input:$input){id status orderingWeight}}', {
      input: { name: 'Studio ' + (index + 1), type, baseURL: localProvider, credentials: { apiKeys: [mockKey] },
        policies: {routingTier: ['fallback', 'standard', 'standard', 'preferred'][index]},
        orderingWeight: [40, 60, 80, 100][index], supportedModels: models, defaultTestModel: models[0] },
    });
    assert.equal(ch.orderingWeight, [40,60,80,100][index]);
    channels.push(ch.id);
    if (ch.status !== 'enabled')
      await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}', { id: ch.id });
  }
  const { createAPIKey: { key } } = await gql('mutation($input:CreateAPIKeyInput!){createAPIKey(input:$input){key}}', {
    input: { projectID, name: 'Studio' },
  });
  await page.waitForTimeout(1200);
  for (const [text, expected] of [['Hello', 200], ['fixture-unavailable', 400], ['Hello again', 200]]) {
    const resp = await fetch(base + '/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(18000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: text === 'Hello' ? 'gpt-6.3-astra' : 'deepseek-chat', messages: [{ role: 'user', content: text }] }),
    });
    assert.equal(resp.status, expected);
    const reply = await resp.json();
    if (expected === 200) assert.equal(reply.usage.total_tokens, 60);
  }

  const report = [];
  for (const [lang, project, ...labels] of studios) {
    if (lang === 'zh') await selectChinese();
    const ui = lang.startsWith('zh') ? 'zh' : 'en';
    await gql('mutation($id:ID!,$name:String!){updateProject(id:$id,input:{name:$name}){name}}', {id:projectID, name:project});
    for (const [i,id] of channels.entries()) {
      const name = ['Claude', 'Gemini', 'OpenAI', 'DeepSeek'][i] + ' · ' + labels[i];
      const saved = await gql('mutation($id:ID!,$name:String!,$tags:[String!]!){updateChannel(id:$id,input:{name:$name,tags:$tags}){id orderingWeight}}',
        {id, name, tags:[project,labels[i]]});
      assert.equal(saved.updateChannel.orderingWeight, [40,60,80,100][i]);
    }
    await page.evaluate(() => localStorage.setItem('wivre:/studio:channels-table-column-visibility',
      JSON.stringify({tags:false,proxy:false,createdAt:false,provider:false,tools:true,remark:false,health:true,orderingWeight:true,supportedModels:true,endpointProtocols:true})));
    for (const [view, path, height] of [['overview', '/', 772], ['channels', '/channels', 770], ['usage', '/analytics', 860]]) {
      await page.setViewportSize({ width: 1440, height });
      await visit(path);
      await expect(page.locator('html')).toHaveAttribute('lang', new RegExp('^'+ui));
      await expect(page.locator('body')).toContainText(project);
      if (view === 'overview') {
        await expect(page.getByTestId('dashboard-total')).toHaveText('3');
        await expect(page.getByTestId('dashboard-failed')).toHaveText('1');
        await expect(page.getByTestId('recent-preview')).toHaveCount(3);
      } else if (view === 'channels') {
        await expect(page.getByTestId('channel-cards').locator('article')).toHaveCount(4);
        await expect(page.getByTestId('channel-cards')).toContainText('DeepSeek · ' + labels[3]);
        await page.getByTestId('channel-details-toggle').first().click();
        await expect(page.getByTestId('channel-details')).toHaveAttribute('aria-busy','false');
        await expect(page.getByTestId('channel-weight').first()).toHaveText('100');
      } else {
        await expect(page.getByTestId('analytics-request-count')).toHaveText('3');
        await expect(page.getByTestId('usage-record-count')).toHaveText('2');
        await expect(page.getByTestId('analytics-token-count')).toHaveText('120');
        await expect(page.getByTestId('analysis-series')).toHaveAttribute('aria-busy','false');
        await page.getByTestId('analysis-model').click();
        await expect(page.getByTestId('analysis-ranking-total')).toHaveText('120');
        await expect(page.getByTestId('analysis-ranking')).toContainText('gpt-6.3-astra');
        await expect(page.getByTestId('analysis-ranking')).toContainText('deepseek-chat');
      }
      for (const colorScheme of ['dark','light']) {
        await page.emulateMedia({ colorScheme, reducedMotion:'reduce' });
        await page.evaluate(() => document.fonts.ready);
        await page.mouse.move(1,1);
        await page.waitForTimeout(520);
        const text = await page.locator('body').innerText();
        assert.ok(!text.includes(mockKey) && !text.includes(key), 'credentials must not appear on a public page');
        assert.ok(!/\b(?:analytics|channels|wivre|system)\.[a-zA-Z]+\./.test(text), 'missing UI translation');
        await expect(page.locator('[data-sonner-toast][data-type=error]')).toHaveCount(0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        const name = ['showcase',lang,view,colorScheme].join('-') + '.png';
        await page.screenshot({ path: join(dest, name), animations:'disabled' });
        report.push({name,project,ui,view,theme:colorScheme,width:1440,height});
      }
    }
    console.log('PASS showcase',lang);
  }
  assert.equal(report.length,48);
  writeFileSync(join(dest,'showcase.json'), JSON.stringify({requests:3,successful:2,tokens:120,report},null,2));
  // Run additional channel experiments only after the documented three-request example.
  const { verifyStandaloneTools } = await import('./standalone-tools.mjs');
  await verifyStandaloneTools({ page, base, dest, visit, gql, key, mockKey, localProvider, standaloneCalls });
}
