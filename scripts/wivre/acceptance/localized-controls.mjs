// Localized checks for the gateway extracted from the selected package.
// The browser fixture owns a disposable gateway and a loopback upstream.
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

// Compare every rendered frame while the second-level control changes.
// A final-only check misses scroll jumps followed by a focus restoration.
async function checkDirectory(page, visit) {
  const samples = [];
  const tree = page.locator('.settings-tree');
  const position = () => tree.evaluate(el => [el.scrollTop, el.getBoundingClientRect().y, el.clientHeight]);
  async function open(route) {
    await visit(route);
    await expect(tree).toBeVisible();
    await tree.evaluate(el => { el.scrollTop = 152; });
    await page.waitForTimeout(250);
    assert.ok((await position())[0] > 0, 'expected a scrollable settings directory at ' + route);
  }
  async function exercise(action, control, check) {
    const before = await position();
    await page.evaluate(() => {
      const log = window.__directoryFrames = [];
      const inspect = () => {
        const el = document.querySelector('.settings-tree');
        log.push(el ? [el.scrollTop, el.getBoundingClientRect().y, el.clientHeight] : null);
        if (window.__directoryFrames === log && log.length < 300) requestAnimationFrame(inspect);
      };
      inspect();
    });
    await control.click();
    if (check) await check();
    await page.waitForTimeout(300);
    const frames = await page.evaluate(() => {
      const log = window.__directoryFrames;
      delete window.__directoryFrames;
      return log;
    });
    assert.ok(frames.length >= 2, 'insufficient rendered states at ' + action);
    const positions = [...new Set(frames.map(row => JSON.stringify(row)))];
    assert.deepEqual(positions, [JSON.stringify(before)], 'directory moved during ' + action);
    assert.deepEqual(await position(), before, 'directory moved after ' + action);
    samples.push({ action, before, frames: frames.length });
  }
  await page.setViewportSize({width: 1280, height: 590});
  for (const [path, primary, secondary] of [['/system', 'general', 'brand'], ['/system/integrations', 'claude-code', 'codex']]) {
    await open(path + '?tab=' + primary);
    for (const key of [secondary, primary]) {
      await exercise(key, page.locator('.setting-subpages a[href$="tab=' + key + '"]'), () =>
        expect(page.locator('.wivre-settings-pane')).toHaveAttribute('data-editor', key));
    }
  }
  for (const [path, prefix, keys] of [
    ['/system/operations?tab=storage', 'storage-task-', ['cleanup', 'location', 'record']],
    ['/system/operations?tab=backup', 'backup-task-', ['restore', 'autoBackup', 'backup']],
    ['/settings/display', 'area-', ['toolbar', 'mobile', 'sidebar']],
  ]) {
    await open(path);
    for (const key of keys) {
      const control = page.getByTestId(prefix + key);
      await exercise(prefix + key, control, () => expect(control).toHaveAttribute('aria-pressed', 'true'));
    }
  }
  await open('/settings/appearance');
  const messages = page.locator('#messages [role=switch]');
  const old = await messages.getAttribute('aria-checked');
  for (const state of [old === 'true' ? 'false' : 'true', old]) {
    await exercise('long-messages-' + state, messages, () => expect(messages).toHaveAttribute('aria-checked', state));
  }
  return samples;
}

export async function localizedControls({ page, output, base, visit, gql, selectChinese, localProvider, mockKey }) {
  const dest = resolve(output, '../evidence');
  const measurements = [];
  const capture = async name => {
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, name + ' overflow ' + overflow);
    await page.screenshot({ path: join(dest, 'zh-' + name + '.png'), animations: 'disabled' });
  };
  const size = width => page.setViewportSize({ width, height: 900 });
  await selectChinese();
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await size(390);
  await visit('/channels');
  await page.getByTestId('add-channel-button').click();
  for (const [brand, variant, label] of [
    ['openai', 'codex', 'Codex OAuth'],
    ['anthropic', 'claudecode', 'Claude Code OAuth'],
    ['gemini', 'antigravity', 'Gemini OAuth'],
    ['xai', 'xai_subscription', 'Grok OAuth'],
  ]) {
    await page.getByTestId('choose-provider').click();
    await page.getByTestId('provider-' + brand).click();
    const formats = page.getByTestId('api-format-select');
    await formats.click();
    const options = page.getByRole('option');
    await expect(options.first()).toBeVisible();
    await expect(options.filter({ hasText: /(?:Codex|Claude(?: Code)?)\s*(?:兼容|compatible)/i })).toHaveCount(0);
    if (brand === 'openai') await capture('channel-formats');
    await page.keyboard.press('Escape');
    const login = page.getByTestId('access-' + variant);
    await expect(login).toHaveText(label);
    await login.click();
    await expect(page.getByTestId('oauth-start')).toBeVisible();
    await expect(formats).toHaveCount(0);
    await capture('oauth-' + brand);
  }
  // No account is submitted. Use only the in-process test provider below.
  const model = 'gpt-6.3-astra';
  const { createChannel } = await gql('mutation($input:CreateChannelInput!){createChannel(input:$input){id status}}', {
    input: {
      name: '工作室', type: 'openai', baseURL: localProvider, defaultTestModel: model,
      supportedModels: [model, 'deepseek-flash', 'local-draft'],
      credentials: { apiKeys: [mockKey] },
    },
  });
  if (createChannel.status !== 'enabled') {
    await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}', { id: createChannel.id });
  }
  const projectID = (await gql('{projects(first:1){edges{node{id}}}}')).projects.edges[0].node.id;
  const { createAPIKey } = await gql('mutation($input:CreateAPIKeyInput!){createAPIKey(input:$input){key}}', {
    input: { name: '本机演示', projectID },
  });
  await page.waitForTimeout(1200);
  const response = await fetch(base + '/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + createAPIKey.key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Hello' }] }),
    signal: AbortSignal.timeout(14000),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).usage.total_tokens, 60);
  await size(1320);
  await visit('/channels');
  await page.getByTestId('row-actions').first().click();
  await page.getByRole('menuitem', { name: '模型价格', exact: true }).click();
  const dialog = page.getByTestId('channel-price-dialog');
  const items = dialog.getByTestId('price-links');
  await expect(items.locator('li[data-source=catalog]')).toContainText(model);
  await expect(items.locator('li[data-source=unmatched]')).toContainText('local-draft');
  await capture('pricing');
  await dialog.getByTestId('price-custom').click();
  for (const width of [1320, 820, 390, 320]) {
    await size(width);
    for (const kind of ['provider', 'model']) {
      const input = dialog.locator('#price-' + kind + '-picker');
      await input.click();
      const popup = dialog.locator('[data-slot=popover-content]:visible').last();
      await expect(popup.locator('[cmdk-item]').first()).toBeVisible();
      await page.waitForTimeout(300);
      const insets = await popup.evaluate(el => {
        const r = el.getBoundingClientRect();
        const d = el.closest('[data-testid=channel-price-dialog]').getBoundingClientRect();
        const first = el.querySelector('[cmdk-item]').getBoundingClientRect();
        return [
          r.left - Math.max(0, d.left), r.top - Math.max(0, d.top),
          Math.min(innerWidth, d.right) - r.right, Math.min(innerHeight, d.bottom) - r.bottom,
          first.left - r.left, r.right - first.right,
        ].map(Math.round);
      });
      measurements.push({ width, kind, insets });
      assert.ok(insets.every(v => v >= 0) && Math.min(...insets.slice(0, 4)) >= 3,
        'Clipped ' + kind + ' at ' + width + ' with insets ' + JSON.stringify(insets));
      await capture('price-' + kind + '-' + width);
      if (kind === 'provider' && width === 1320) {
        await popup.locator('[cmdk-item]').first().click();
      } else {
        await page.keyboard.press('Escape');
      }
      await expect(popup).toHaveCount(0);
      await expect(dialog).toBeVisible();
    }
  }
  await size(1320);
  await visit('/system/requests?tab=quota');
  await expect(page.locator('.wivre-providers [role=switch]')).toHaveCount(7);
  await page.getByTestId('budget-add').click();
  await page.locator('#budget-limit').fill('50000');
  await capture('quota-editor');
  const budgetMenus = [];
  for (const width of [1320, 320]) {
    await size(width);
    for (const field of ['channel', 'period', 'metric']) {
      await page.locator('#budget-' + field).click();
      const popup = page.locator('[data-slot=select-content]:visible').last();
      await expect(popup.getByRole('option').first()).toBeVisible();
      await page.waitForTimeout(300);
      const insets = await popup.evaluate(el => {
        const box = el.getBoundingClientRect();
        const first = el.querySelector('[role=option]').getBoundingClientRect();
        return [box.left, box.top, innerWidth - box.right, innerHeight - box.bottom,
          first.left - box.left, box.right - first.right].map(Math.round);
      });
      assert.ok(insets.every(n => n >= 0), 'clipped budget ' + field + ' at ' + width + ' ' + JSON.stringify(insets));
      budgetMenus.push({ width, field, insets });
      await page.keyboard.press('Escape');
      await expect(popup).toHaveCount(0);
      await expect(page.getByTestId('budget-editor')).toBeVisible();
    }
  }
  await size(1320);
  await page.getByTestId('budget-save').click();
  await expect(page.getByTestId('budget-editor')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('channel-budgets')).toContainText('50,000');
  await expect(page.getByTestId('channel-budgets')).toContainText('60');
  await capture('quota');
  await visit('/analytics');
  await expect(page.getByTestId('analytics-token-count')).toHaveText('60');
  for (const width of [1320, 390]) {
    await size(width);
    for (const [kind, name] of [['cost', '已知费用'], ['requestCount', '用量记录'], ['totalTokens', '总消耗 Token']]) {
      const button = page.getByTestId('inspect-' + kind);
      await button.getByText(name, { exact: true }).click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('analysis-series').locator('input[value=' + kind + ']')).toBeChecked();
    }
    await page.getByTestId('inspect-totalTokens').evaluate(el =>
      el.closest('section').scrollIntoView({ block: 'center', behavior: 'instant' }));
    await capture('usage-' + width);
  }
  const directory = await checkDirectory(page, visit);
  writeFileSync(join(dest, 'localized-controls.json'), JSON.stringify({
    measurements, budgetMenus, directory, accountChoices: 4, usageTitles: 6, totalTokens: 60,
  }, null, 2));
  console.log('PASS localized account options, both price pickers, channel budget and six title clicks');
}
