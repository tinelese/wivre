import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

const profiles = JSON.parse(readFileSync(new URL('../../../frontend/tests/wivre-devices.json', import.meta.url), 'utf8'));

function geometry() {
  const root = document.documentElement;
  const dock = document.querySelector('nav.wivre-glass');
  const header = document.querySelector('header.wivre-native-titlebar');
  const sidebar = document.querySelector('[data-slot=sidebar][data-state]');
  const content = document.querySelector('#content');
  const overflow = [root, document.body, content, header, dock,
    ...document.querySelectorAll('.wivre-home-title,.wivre-list-bar,.wivre-quick-row,.wivre-channel-actions,.wivre-search-tools,.wivre-channel-cards,.wivre-status-choices,.wivre-phone-tools,.wivre-desk,.wivre-start,.wivre-start-client [role=tablist],.wivre-team-directory,.wivre-team-feed,.wivre-lenses')].
    filter(Boolean).map(el => el.scrollWidth - el.clientWidth);
  const controls = [...document.querySelectorAll('nav.wivre-glass :is(a,button),.wivre-shortcuts nav a,.wivre-channel-actions button,.wivre-status-choices button,[data-testid=feature-navigator],[data-testid=workspace-mode],.wivre-home-action')];
  const small = controls.filter(el => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && (r.width < 47.9 || r.height < 47.9);
  }).map(el => {
    const { width, height } = el.getBoundingClientRect();
    return { name: el.dataset.testid || el.innerText.slice(0, 28), width, height, scale: getComputedStyle(el).scale };
  });
  const panel = document.querySelector('.wivre-phone-tools');
  return {
    width: root.clientWidth, scale: devicePixelRatio, touch: navigator.maxTouchPoints > 0,
    dock: dock?.querySelectorAll('a,button').length ?? 0, rail: sidebar?.dataset.state,
    overflow: Math.max(...overflow), small,
    occlusion: dock ? Math.round(content.getBoundingClientRect().bottom - panel.getBoundingClientRect().top) : 0,
    tools: document.querySelectorAll('[data-testid=feature-navigator]').length,
    untranslated: document.body.innerText.match(/\b(?:channels|requests|home|wivre|common|sidebar|workspaceMode)\.[a-zA-Z]+\.[a-zA-Z.]+/g) ?? [],
  };
}

export async function exerciseTouch(browser, base, token, output, routeFixture) {
  const dest = resolve(output, '../evidence');
  mkdirSync(dest, { recursive: true, mode: 0o700 });
  const report = [];
  const issues = [];
  let destinations;
  for (const scale of new Set(profiles.map(profile => profile.scale))) {
    const sizes = profiles.filter(profile => profile.scale === scale);
    const context = await browser.newContext({
      deviceScaleFactor: scale, viewport: { width: sizes[0].width, height: sizes[0].height },
      hasTouch: true, isMobile: true, locale: 'zh-CN', colorScheme: scale === 3 ? 'light' : 'dark', reducedMotion: 'reduce',
    });
    await context.route('**/*', routeFixture);
    const page = await context.newPage();
    page.setDefaultTimeout(16000);
    page.on('pageerror', e => issues.push('exception: ' + e.name));
    const capture = name => page.screenshot({ path: join(dest, 'touch-' + name + '.png'), scale: 'css', animations: 'disabled' });
    let stage = 'login';
    try {
      await page.goto(base + '/sign-in', { waitUntil: 'domcontentloaded' });
      await page.getByTestId('sign-in-email').waitFor();
      await page.evaluate(value => {
        sessionStorage.setItem('wivre:/studio:access_token', value);
        sessionStorage.setItem('wivre:/studio:device_session', '1');
        localStorage.setItem('wivre:/studio:workspace_mode', 'team');
      }, token);
      for (const route of ['/', '/channels', '/project/requests']) {
        stage = route;
        await page.goto(base + route, { waitUntil: 'domcontentloaded' });
        const ready = route === '/' ? 'team-overview' : route === '/channels' ? 'channel-status-filters' : 'request-status-filters';
        await page.getByTestId(ready).waitFor();
        for (const { name, width, height } of sizes) {
          stage = name + ' ' + route;
          await page.setViewportSize({ width, height });
          await page.waitForFunction(mobile => !!document.querySelector('nav.wivre-glass') === mobile, width < 768);
          await page.waitForTimeout(260);
          const record = { name, route, ...await page.evaluate(geometry) };
          report.push(record);
          writeFileSync(join(dest, 'touch.json'), JSON.stringify(report, null, 2));
          const valid = record.touch && record.width === width && Math.abs(record.scale - scale) < 0.01 &&
            record.overflow <= 1 && !record.small.length && record.occlusion <= 1 && record.tools === 1 &&
            !record.untranslated.length && (width < 768 ? record.dock === 4 :
            record.rail === (width < 1100 ? 'collapsed' : 'expanded'));
          if (!valid) issues.push(record);
          if (!valid || route === '/channels' || ['phone-390-2_75x','ipad-air-portrait','ipad-landscape'].includes(name)) {
            await capture(name + '-' + (route.split('/').pop() || 'home'));
          }
          if (route === '/' && ['phone-360-3x','ipad-mini-portrait','ipad-portrait','ipad-air-portrait','ipad-landscape','phone-wide'].includes(name)) {
            await page.getByTestId('feature-navigator').tap();
            const directory = page.locator('.wivre-directory');
            await directory.locator('[data-route="/channels"]').waitFor();
            const urls = await directory.locator('[data-route]').evaluateAll(nodes => nodes.map(node => node.dataset.route).sort());
            destinations ??= urls;
            assert.ok(urls.length > 10 && urls.includes('/project/users'), stage + ' team routes');
            assert.deepEqual(urls, destinations, stage + ' lost feature');
            if (name === 'phone-360-3x') {
              const close = directory.locator('[data-slot=dialog-close]');
              const target = await close.boundingBox();
              assert.ok(target && target.width >= 44 && target.height >= 44, stage + ' close target');
              await expect(close).toHaveCSS('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)');
              await close.tap();
            } else {
              await page.keyboard.press('Escape');
            }
            await directory.waitFor({ state: 'hidden' });
            await page.goto(base + '/settings/display');
            await page.getByTestId('workspace-mode').tap();
            const modeTarget = await page.getByTestId('workspace-mode').boundingBox();
            assert.ok(modeTarget && modeTarget.width >= 47.9 && modeTarget.height >= 47.9, stage + ' mode hit area after tap');
            await page.goto(base + '/');
            await page.getByTestId('personal-actions').waitFor();
            await expect(page.getByTestId('team-actions')).toHaveCount(0);
            await page.goto(base + '/settings/display');
            await page.getByTestId('workspace-mode').tap();
            await page.goto(base + '/');
            const access = page.locator('.wivre-lenses button').first();
            await access.waitFor();
            if (await access.getAttribute('aria-pressed') === 'false') await access.tap();
            await page.getByTestId('team-actions').waitFor();
          }
          if (route === '/channels' && ['phone-390-2_75x','ipad-air-portrait'].includes(name)) {
            const filters = page.getByTestId(ready);
            await filters.locator('[data-filter=errors]').tap();
            await expect(filters.locator('[data-filter=errors]')).toHaveAttribute('aria-pressed','true');
            await filters.locator('[data-filter=all]').tap();
            await page.getByTestId('channel-filters').tap();
            await expect(page.locator('.wivre-list-filters')).toBeVisible();
            await capture(name + '-filters');
            await page.getByTestId('channel-filters').tap();
            await expect(page.getByTestId('channel-view')).toHaveCount(0);
            await page.getByTestId('channel-cards').waitFor();
          }
        }
      }
    } catch (err) {
      await capture('failed-' + scale).catch(() => {});
      console.error('Touch check failed', stage, err.name);
      throw err;
    } finally {
      await context.close();
    }
  }
  assert.equal(report.length, profiles.length * 3);
  assert.deepEqual(issues, [], 'Touch layout, navigation or controls');
  console.log('PASS', report.length, 'phone and tablet checks across', profiles.length, 'touch profiles');
}
