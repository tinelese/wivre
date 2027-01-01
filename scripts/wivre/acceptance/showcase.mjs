import assert from 'node:assert/strict';
import { verifyEditorRoundtrip } from './editor-roundtrip.mjs';
import { verifyEditorProxy } from './editor-proxy.mjs';
import { verifyActiveSettings, verifyMarketSources } from './active-channel-settings.mjs';
import { probeTools, verifyStandaloneTools } from './standalone-tools.mjs';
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

const assignments = {
  en: ['Release notes', 'App strings', 'Illustrations', 'Taglines'],
  zh: ['发布说明', '界面文案', '产品插画', '广告短句'],
  ja: ['リリースノート', '画面の文言', 'イラスト', 'キャッチコピー'],
  ko: ['출시 노트', '화면 문구', '삽화', '광고 문구'],
  es: ['Novedades', 'Interfaz', 'Ilustraciones', 'Lemas'],
  'zh-TW': ['版本說明', '介面文案', '產品插畫', '廣告標語'],
  fr: ['Notes de version', 'Interface', 'Illustrations', 'Slogans'],
  ru: ['Обновления', 'Интерфейс', 'Иллюстрации', 'Слоганы'],
};

export async function captureShowcase({ page, base, output, visit, gql, mockKey, localProvider, switchLanguage, standaloneCalls, probeFixture }) {
  const dest = resolve(output, '../evidence');
  mkdirSync(dest, { recursive: true });
  const projectID = (await gql('{projects(first:1){edges{node{id}}}}')).projects.edges[0].node.id;
  const channels = [];
  for (const [index, [type, models]] of [
    ['anthropic', ['claude-sonnet-4-5', 'claude-haiku-4-5']],
    ['gemini', ['gemini-2.5-flash', 'gemini-2.5-pro']],
    ['openai', ['gpt-6.3-astra', 'gpt-image-1-mini']],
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
  const names = { en:'English', zh:'中文', ko:'한국어', ja:'日本語', es:'Español', ru:'Русский', fr:'Français' };
  let current = 'en';
  // Capture all accounting pages first. Independent, real tool calls
  // for the channel examples must never inflate the documented 3 requests.
  for (const tools of [false, true]) {
    for (const [lang, project, ...labels] of studios) {
      const ui = lang.startsWith('zh') ? 'zh' : lang;
      if (ui !== current) {
        await switchLanguage(names[current], names[ui]);
        current = ui;
      }
      await gql('mutation($id:ID!,$name:String!){updateProject(id:$id,input:{name:$name}){name}}', {id:projectID, name:project});
      for (const [i,id] of channels.entries()) {
        const name = ['Claude', 'Gemini', 'OpenAI', 'DeepSeek'][i] + ' · ' + labels[i];
        const saved = await gql('mutation($id:ID!,$name:String!,$tags:[String!]!,$remark:String!){updateChannel(id:$id,input:{name:$name,tags:$tags,remark:$remark}){id orderingWeight}}',
          {id, name, tags:[project,labels[i]], remark:assignments[lang][i]});
        assert.equal(saved.updateChannel.orderingWeight, [40,60,80,100][i]);
      }
      await page.evaluate(() => localStorage.setItem('wivre:/studio:channels-table-column-visibility',
        JSON.stringify({tags:false,proxy:false,createdAt:false,provider:false,tools:true,remark:true,health:true,orderingWeight:true,supportedModels:true,endpointProtocols:true})));
      const views = tools ? [['channels', '/channels', 904]] : [['overview', '/', 772], ['usage', '/analytics', 916]];
      for (const [view, path, height] of views) {
        await page.setViewportSize({ width: 1440, height });
        await visit(path);
        await expect(page.locator('html')).toHaveAttribute('lang', new RegExp('^'+ui));
        await expect(page.locator('body')).toContainText(project);
        if (view === 'overview') {
          await expect(page.getByTestId('dashboard-total')).toHaveText('3');
          await expect(page.getByTestId('dashboard-failed')).toHaveText('1');
          await expect(page.getByTestId('dashboard-success')).toHaveText(
            (2 / 3).toLocaleString(ui, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }),
          );
          await expect(page.getByTestId('recent-preview')).toHaveCount(3);
        } else if (view === 'channels') {
          await expect(page.getByTestId('channel-cards').locator('article')).toHaveCount(4);
          await expect(page.getByTestId('channel-cards')).toContainText('DeepSeek · ' + labels[3]);
          const imageRow = page.getByTestId('channel-cards').getByRole('article', { name: 'OpenAI · ' + labels[2], exact: true });
          await probeTools(page, imageRow.getByTestId('channel-row-tools'), 'gpt-image-1-mini');
          await expect(imageRow.locator('[data-tool-state="confirmed"]')).toHaveCount(4);
          await expect(page.getByTestId('channel-cards').locator('[data-tool-summary="unknown"]')).toHaveCount(3);
          await imageRow.getByTestId('channel-details-toggle').click();
          await expect(page.getByTestId('channel-details')).toHaveAttribute('aria-busy','false');
          await expect(page.getByTestId('channel-details')).toContainText('OpenAI · ' + labels[2]);
          await page.evaluate(() => document.fonts.ready);
          const clipped = await page.locator('.channel-name-line > :first-child').evaluateAll((items) =>
            items.filter((item) => item.scrollHeight > item.clientHeight + 1 || item.scrollWidth > item.clientWidth + 1)
              .map((item) => item.textContent));
          assert.deepEqual(clipped, [], 'every example should distinguish accounts with the same provider');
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
      if (tools) {
        await visit('/system');
        const about = page.getByTestId('system-categories').locator('a[data-value="about"]');
        await expect(about).toBeVisible();
        const term = (await about.innerText()).trim();
        assert.ok(term && !term.startsWith('wivre.'));
        await page.getByTestId('settings-find').fill(term);
        await expect(page.getByTestId('settings-results').locator('a[data-value="about"]')).toHaveText(term);
        await page.getByTestId('settings-find').clear();
      }
      console.log('PASS showcase',lang, tools ? 'channels' : 'accounting');
    }
  }
  assert.equal(report.length,48);
  assert.equal(standaloneCalls.length, studios.length * 4);
  writeFileSync(join(dest,'showcase.json'), JSON.stringify({
    requests:3,successful:2,tokens:120,
    separateChannelExamples: {search:studios.length, alphaSearch:studios.length, imageGeneration:studios.length, imageEdit:studios.length}, report,
  },null,2));
  // Run additional channel experiments only after the documented three-request example.
  if (current !== 'en') await switchLanguage(names[current], names.en);
  await verifyActiveSettings({page, visit, gql, localProvider, mockKey, dest, fixture:probeFixture});
  await verifyEditorRoundtrip({ page, visit, gql, dest, mockKey, localProvider, fixture: probeFixture });
  await verifyEditorProxy({ page, visit, gql, dest, mockKey });
  await verifyMarketSources({page, visit, dest});
  await page.setViewportSize({width:1440, height:920});
  await verifyStandaloneTools({ page, base, dest, visit, gql, key, mockKey, localProvider, standaloneCalls });
}
