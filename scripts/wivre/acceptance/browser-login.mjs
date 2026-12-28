import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium, expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

const [base, out] = process.argv.slice(2);
assert.equal(new URL(base).hostname, '127.0.0.1');
mkdirSync(out, { recursive: true, mode: 0o700 });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' });
let stage = 'before sign-in';
try {
  const context = await browser.newContext({ locale: 'zh-CN', colorScheme: 'dark', reducedMotion: 'reduce', viewport: { width: 1280, height: 860 } });
  await context.route('**/*', r => r.request().url().startsWith(base + '/') ? r.continue() : r.abort());
  const page = await context.newPage();
  // Only report the operation name. The login URL and bodies can contain secrets.
  const denied = [];
  function checkBeforeLogin(response) {
    if (response.status() !== 401) return;
    const query = response.request().postData() || '';
    denied.push(/\b(?:query|mutation)\s+(\w+)/.exec(query)?.[1] ?? 'HTTP');
  }
  page.on('response', checkBeforeLogin);
  await page.goto(base + '/');
  await expect(page.getByTestId('browser-login-guide')).toContainText('登录浏览器', { timeout: 30000 });
  await expect(page.getByTestId('sign-in-email')).toBeVisible();
  await page.waitForLoadState('networkidle');
  page.off('response', checkBeforeLogin);
  if (denied.length) console.error('Anonymous page requested protected operations', denied.join(', '));
  assert.deepEqual(denied, []);
  assert.equal(await page.locator('[data-sonner-toast][data-type="error"]').count(), 0);
  await page.screenshot({ path: join(out, 'desktop-browser-guide.png') });
  const lines = createInterface({ input: process.stdin });
  console.log('ready');
  const { value: target } = await lines[Symbol.asyncIterator]().next();
  lines.close();
  stage = 'one-use login';
  assert.ok(target.startsWith(base + '/admin/desktop-login?code='));
  await page.goto(target);
  await page.getByTestId('mode-personal').click();
  await page.getByTestId('device-continue').click();
  await expect(page.getByTestId('personal-overview')).toBeVisible({ timeout: 30000 });
  assert.equal(page.url(), base + '/');
  await page.reload();
  await expect(page.getByTestId('personal-overview')).toBeVisible({ timeout: 30000 });
  await page.screenshot({ path: join(out, 'desktop-browser-home.png') });
  stage = 'independent new tab';
  const fresh = await context.newPage();
  await fresh.goto(base + '/');
  await expect(fresh.getByTestId('browser-login-guide')).toBeVisible({ timeout: 30000 });
  await context.close();
} catch {
  // Never include page URLs, credentials or browser storage in errors.
  console.error('Desktop browser check failed during ' + stage);
  process.exitCode = 1;
} finally {
  await browser.close();
}
