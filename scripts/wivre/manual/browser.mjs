import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = process.env.RUNNER_TEMP;
const root = join(tmp, 'book');
const { chromium } = createRequire(join(tmp, 'manual-tools/package.json'))('playwright-core');
const { locales, chapters, readmes, englishMirror, showcase } = JSON.parse(readFileSync(join(tmp, 'chapters.json')));
const languageNames = ['English','简体中文','日本語','한국어','Español','繁體中文','Français','Русский'];
const languageCode = locale => locale === 'zh' ? 'zh-CN' : locale;
const readmePage = locale => readmes[locale].replace(/\.md$/, '.html');
const homes = new Map(locales.map(locale => [readmePage(locale), locale]));
const translatedHomes = new Set(homes.keys());
homes.set(englishMirror.replace(/\.md$/, '.html'), 'en');
homes.set('index.html', 'en');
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
const primary = new Set(['docs/index.html', ...homes.keys(), ...locales.flatMap(l => chapters.map(k => 'docs/'+l+'/'+k+'.html'))]);
assert([...primary].every(file => pages.includes(file)));
const checkedAnchors = [];
const headings = new Map();
let checked = 0;
let readmeSwitches = 0;
let fullSizeLinks = 0;
async function checkReadme(file, locale, theme) {
  const home = page.locator('article.readme');
  assert.equal(await page.locator('html').getAttribute('lang'), languageCode(locale), file);
  const picker = home.locator('p.languages[align="center"] a');
  assert.deepEqual(await picker.allTextContents(), languageNames, file);
  assert.deepEqual(await picker.evaluateAll(links => links.map(a => a.getAttribute('href'))), locales.map(readmePage), file);
  assert.equal(await home.locator('.languages [aria-current="true"]').getAttribute('href'), readmePage(locale), file);
  for (const block of ['languages','actions','deploy']) {
    const aligned = await home.locator('p.'+block).evaluate(p => getComputedStyle(p).textAlign);
    assert.equal(aligned, 'center', file + ' ' + block);
  }
  assert.equal(await page.locator('a.brand').getAttribute('href'), readmePage(locale), file);
  assert.equal(await page.locator('a.directory-link').getAttribute('href'), 'docs/index.html', file);
  assert.equal(await home.locator('h2').count(), 8, file);
  assert.equal(await home.locator('blockquote p').count(), 3, file);
  assert.equal(await home.locator('pre code').count(), 3, file);
  assert.deepEqual(await home.locator('table').evaluateAll(tables => tables.map(t => t.tBodies[0].rows.length)),
    [4, 3, 4], file + ' platforms, client addresses and references');
  assert.equal(await home.locator('a[href="docs/'+locale+'/index.html"]').count(), 1, file);
  assert.equal(await home.locator('a[href^="https://www.star-history.com/"]').count(), 1, file);
  assert.equal(await home.locator('a[href="https://render.com/deploy?repo=https://github.com/tinelese/wivre"] img').count(), 1, file);
  assert.equal(await home.locator('a[href="deploy/compose.yaml"] img').count(), 1, file);
  assert.equal(await home.locator('a[href="render.yaml"]').count(), 1, file);
  assert.equal(await home.locator('a[href="deploy/helm/README.html"]').count(), 1, file);
  const current = await home.locator('p[align="center"] > picture img').evaluateAll(images => images.map(image => image.currentSrc));
  assert.deepEqual(current, showcase.map(topic => location('docs/assets/showcase-'+locale+'-'+topic+'-'+theme+'.png')), file);
  const originals = await home.locator('a[href^="docs/assets/showcase-"]').evaluateAll(links => links.map(a => a.href));
  assert.deepEqual(originals, showcase.flatMap(topic => ['light','dark'].map(
    mode => location('docs/assets/showcase-'+locale+'-'+topic+'-'+mode+'.png'))), file + ' original screenshots');
  fullSizeLinks += originals.length;
  if (['zh','ja','ko','zh-TW'].includes(locale)) await verifyGlyphs('article h2', file);
}

async function followReadmeLinks(width) {
  for (const [file, locale] of homes) {
    for (const target of locales) {
      if (readmePage(target) === file) continue;
      await page.goto(location(file));
      await page.locator('article .languages a[lang="'+languageCode(target)+'"]').click();
      await page.waitForURL(location(readmePage(target)));
      assert.equal(await page.locator('html').getAttribute('lang'), languageCode(target), file);
      assert.equal(await page.locator('article.readme h1').textContent(), 'Wivre', file);
      readmeSwitches++;
    }
    // Check the independent guide link and the localized return route on both layouts.
    await page.goto(location(file));
    await page.locator('article a[href="docs/'+locale+'/index.html"]').click();
    await page.waitForURL(location('docs/'+locale+'/index.html'));
    assert.equal(await page.locator('a.brand').evaluate(a => a.href), location(readmePage(locale)), file);
    if (width < 900) await page.locator('details.small summary').click();
    await page.locator('a.project:visible').click();
    await page.waitForURL(location(readmePage(locale)));
  }
  await page.locator('a.directory-link').click();
  await page.waitForURL(location('docs/index.html'));
  assert.deepEqual(await page.locator('.languages a').evaluateAll(links => links.map(a => a.href)),
    locales.map(locale => location(readmePage(locale))), 'guide directory');
}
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
      if (homes.has(file)) await checkReadme(file, homes.get(file), theme);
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
      if (translatedHomes.has(file) ||
          ['index.html', 'docs/index.html','docs/en/index.html','docs/zh/gateway.html','docs/en/publishing.html','docs/ja/extensions.html','docs/fr/deploy.html','docs/ru/sdk.html','plugins/examples/README.html'].includes(file)) {
        const shot = file.replaceAll('/','-').replace('.html','')+'-'+theme+'.png';
        await page.screenshot({path:join(tmp,'evidence',shot), fullPage:translatedHomes.has(file)});
        shots.push(shot);
      }
    }
    await followReadmeLinks(width);
    await page.goto(location('docs/en/quota.html'));
    for (const lang of locales) {
      await page.locator('.languages a[href$="/'+lang+'/quota.html"],.languages a[href="quota.html"]').filter({
        hasText: new RegExp('^'+languageNames[locales.indexOf(lang)]+'$')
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
    locales, chapters, readmes, readmeSwitches, fullSizeLinks, shots, fonts};
  writeFileSync(join(tmp,'evidence/guide.json'),JSON.stringify(summary,null,2)+'\n');
  console.log(summary);
} finally {
  await browser.close();
}
