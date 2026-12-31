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
const cdp = await context.newCDPSession(page);
await cdp.send('DOM.enable');
await cdp.send('CSS.enable');
const fonts = {};
async function verifyGlyphs(selector, key) {
  const {root} = await cdp.send('DOM.getDocument');
  const {nodeId} = await cdp.send('DOM.querySelector', {nodeId:root.nodeId, selector});
  const used = (await cdp.send('CSS.getPlatformFontsForNode', {nodeId})).fonts;
  fonts[key] = used.map(font => font.familyName);
  assert(used.some(font => /CJK/.test(font.familyName) && font.glyphCount > 0), key + ' ' + JSON.stringify(used));
}
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('request', req => { if (!req.url().startsWith('file:')) errors.push(req.url()); });
const shots = [];
const location = name => pathToFileURL(join(root, name)).href;
const pages = readdirSync(root,{recursive:true}).filter(n => n.endsWith('.html')).sort();
const primary = new Set(['index.html', ...locales.flatMap(l => chapters.map(k => 'docs/'+l+'/'+k+'.html'))]);
assert([...primary].every(file => pages.includes(file)));
const checkedAnchors = [];
const headings = new Map();
let checked = 0;
try {
  for (const [theme,width] of [['light',1350],['dark',360]]) {
    await page.emulateMedia({ colorScheme:theme });
    await page.setViewportSize({width,height:860});
    for (const file of pages) {
      await page.goto(location(file));
      await page.evaluate(() => document.fonts.ready.then(() => true));
      if (file === 'index.html') {
        for (const lang of ['zh-CN','ja','ko','zh-TW']) await verifyGlyphs('.languages [lang="'+lang+'"]', lang);
      }
      if (/^docs\/(zh|ja|ko|zh-TW)\/quota\.html$/.test(file)) await verifyGlyphs('article h1', file);
      if (theme === 'light') {
        const {ids,targets} = await page.evaluate(() => ({
          ids: Array.from(document.querySelectorAll('[id]'), n => n.id),
          targets: Array.from(document.links).filter(a => a.protocol === 'file:').map(a => a.href),
        }));
        headings.set(location(file),new Set(ids));
        for (const target of targets) {
          const link = new URL(target);
          if (link.pathname.endsWith('.md')) errors.push(file+' opens a raw Markdown document '+target);
          if (link.hash && link.pathname.endsWith('.html')) {
            const fragment = decodeURIComponent(link.hash.slice(1));
            link.hash = '';
            checkedAnchors.push([file,link.href,fragment]);
          }
        }
      }
      const state = await page.evaluate(() => ({
        title: document.querySelector('article h1')?.textContent,
        images: Array.from(document.images).every(i => i.naturalWidth > 0),
        overflow: document.documentElement.scrollWidth - innerWidth,
        wrapped: Array.from(document.querySelectorAll('nav b')).some(el => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getClientRects().length > 1;
        }),
        codeOverflow: Array.from(document.querySelectorAll('pre')).some(el => el.scrollWidth > el.clientWidth + 1),
        css: getComputedStyle(document.querySelector('.shell')).display,
        languages: document.querySelectorAll('.languages a').length,
        scripts: document.scripts.length,
      }));
      if (!state.title || !state.images || state.overflow !== 0 || state.scripts || state.wrapped || state.codeOverflow ||
          state.languages !== 8 || state.css !== (width > 900 ? 'grid':'block')) {
        errors.push(file+' '+theme+' '+JSON.stringify(state));
      }
      if (primary.has(file)) checked++;
      if (['index.html', 'docs/en/index.html','docs/zh/gateway.html','docs/en/publishing.html','docs/ja/extensions.html','docs/fr/deploy.html','docs/ru/sdk.html','plugins/examples/README.html'].includes(file)) {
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
  const missing = checkedAnchors.filter(([,target,fragment]) => !headings.get(target)?.has(fragment));
  errors.push(...missing.map(([file,url,id]) => file+' → '+url+'#'+id));
  assert.deepEqual(errors,[],'Reader errors '+JSON.stringify(errors.slice(0,18)));
  const summary = {commit:process.env.GITHUB_SHA, pages:pages.length,
    primaryViewports:checked, allViewports:pages.length*2, localAnchors:checkedAnchors.length,
    locales, chapters, shots, fonts};
  writeFileSync(join(tmp,'evidence/guide.json'),JSON.stringify(summary,null,2)+'\n');
  console.log(summary);
} finally {
  await browser.close();
}
