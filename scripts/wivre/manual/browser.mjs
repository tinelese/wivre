import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = process.env.RUNNER_TEMP;
const root = join(tmp, 'book');
const { chromium } = createRequire(join(tmp, 'manual-tools/package.json'))('playwright-core');
const { locales, chapters } = JSON.parse(readFileSync(join(tmp, 'chapters.json')));
const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
const context = await browser.newContext({offline: true});
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('request', req => { if (!req.url().startsWith('file:')) errors.push(req.url()); });
const shots = [];
const location = name => pathToFileURL(join(root, name)).href;
let checked = 0;
try {
  for (const [theme,width] of [['light',1350],['dark',360]]) {
    await page.emulateMedia({ colorScheme:theme });
    await page.setViewportSize({width,height:860});
    for (const file of ['index.html',...locales.flatMap(l => chapters.map(k => 'docs/'+l+'/'+k+'.html'))]) {
      await page.goto(location(file));
      const state = await page.evaluate(() => ({
        title: document.querySelector('article h1')?.textContent,
        images: Array.from(document.images).every(i => i.naturalWidth > 0),
        overflow: document.documentElement.scrollWidth - innerWidth,
        css: getComputedStyle(document.querySelector('.shell')).display,
        languages: document.querySelectorAll('.languages a').length,
        scripts: document.scripts.length,
      }));
      assert(state.title && state.images && state.overflow === 0 && !state.scripts &&
        state.languages === 8 && state.css === (width > 900 ? 'grid':'block'), file+': '+JSON.stringify(state));
      checked++;
      if (['index.html', 'docs/en/index.html','docs/zh/gateway.html','docs/en/publishing.html','docs/ja/extensions.html'].includes(file)) {
        const shot = file.replaceAll('/','-').replace('.html','')+'-'+theme+'.png';
        await page.screenshot({path:join(tmp,'evidence',shot)});
        shots.push(shot);
      }
    }
    await page.goto(location('docs/en/quota.html'));
    for (const lang of locales) {
      await page.locator('.languages a[href$="/'+lang+'/quota.html"],.languages a[href="quota.html"]').filter({
        hasText: new RegExp('^'+['English','简体中文','日本語','한국어','Español','繁體中文','Français','Русский'][locales.indexOf(lang)]+'$')
      }).click();
      await page.waitForURL(location('docs/'+lang+'/quota.html'));
      assert.equal(await page.locator('article pre').count(),2);
    }
    if (width < 900) await page.locator('details.small summary').click();
    await page.locator('nav:visible a[href="publishing.html"]').click();
    await page.waitForURL(location('docs/ru/publishing.html'));
    assert((await page.locator('article').innerText()).includes('example.provider-1.1.0.axplugin'));
  }
  assert.deepEqual(errors,[]);
  const summary = {commit:process.env.GITHUB_SHA, pages:readdirSync(root,{recursive:true}).filter(n=>n.endsWith('.html')).length,
    primaryViewports:checked, locales, chapters, shots};
  writeFileSync(join(tmp,'evidence/guide.json'),JSON.stringify(summary,null,2)+'\n');
  console.log(summary);
} finally {
  await browser.close();
}
