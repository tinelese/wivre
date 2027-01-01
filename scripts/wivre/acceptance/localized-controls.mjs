// Localized checks for the gateway extracted from the selected package.
// The browser fixture owns a disposable gateway and a loopback upstream.
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

// Compare every rendered frame while the second-level control changes.
// A final-only check misses scroll jumps followed by a focus restoration.
async function checkDirectory(page, visit, capture) {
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
  // Reuse the same layout for links and local tasks. Compare computed styles
  // on the actual built pages, including overrides from global utilities.
  let selection;
  for (const [route, key] of [
    ['/system/operations?tab=storage', 'storage'],
    ['/system/operations?tab=backup', 'backup'],
    ['/system/integrations?tab=claude-code', 'clients'],
  ]) {
    await open(route);
    const active = page.locator('.wivre-settings-pane .setting-subpages :is([aria-pressed=true],[aria-current=page])');
    await expect(active).toHaveCount(1);
    const style = await active.evaluate(el => {
      const css = getComputedStyle(el);
      return [el.offsetHeight, css.fontSize, css.borderRadius, css.borderBottomWidth, css.borderBottomColor];
    });
    assert.ok(style[0] >= 44 && style[2] === '0px' && style[3] === '2px');
    selection ??= style;
    assert.deepEqual(style, selection, 'inconsistent setting switcher at ' + key);
    if (key === 'backup') {
      const panel = page.locator('#backup-backup');
      await expect(panel).toBeVisible();
      await expect(panel).toHaveCSS('border-top-width', '0px');
    }
    if (key !== 'clients') await capture('settings-' + key);
  }
  let disclosure;
  for (const [route, key, count] of [
    ['/system/integrations?tab=claude-code', 'clients', 2],
    ['/system/integrations?tab=webhook', 'events', 1],
    ['/system/requests?tab=retry', 'retry', 2],
  ]) {
    await open(route);
    const headings = page.locator('.wivre-edit-body details > summary');
    for (let i = 0; i < count; ++i) {
      const title = headings.nth(i);
      await expect(title).toBeVisible();
      const style = await title.evaluate(el => {
        const css = getComputedStyle(el);
        return [el.offsetHeight, css.fontSize, css.fontWeight, css.padding, css.listStyleType,
          getComputedStyle(el, '::after').borderBottomWidth];
      });
      disclosure ??= style;
      assert.ok(style[0] >= 44 && style[4] === 'none' && parseFloat(style[5]) > 0);
      assert.deepEqual(style, disclosure, 'inconsistent expansion row at ' + key);
      const group = title.locator('..');
      await exercise(key + '-' + i, title, () => expect(group).toHaveJSProperty('open', true));
      await title.press('Enter');
      await expect(group).toHaveJSProperty('open', false);
    }
    if (key !== 'retry') {
      await headings.first().evaluate(el => el.scrollIntoView({block:'center',behavior:'instant'}));
      await capture('settings-' + key);
    }
  }
  await open('/system/requests?tab=forwarding');
  const forwarding = page.locator('.wivre-forwarding');
  await expect(forwarding.locator(':scope > .wivre-rule:first-child')).toBeVisible();
  await expect(forwarding.locator('[role=switch][aria-describedby$="forwarding-policy"]')).toHaveCount(3);
  await expect(forwarding.locator('#forwarding-policy:last-child')).toBeVisible();
  await capture('settings-forwarding');
  await open('/settings/appearance');
  const messages = page.locator('#messages [role=switch]');
  const old = await messages.getAttribute('aria-checked');
  for (const state of [old === 'true' ? 'false' : 'true', old]) {
    await exercise('long-messages-' + state, messages, () => expect(messages).toHaveAttribute('aria-checked', state));
  }
  return samples;
}

// Opening the directory and inspecting gateway adapters must stay local.
async function checkProviderDirectory({ page, capture }) {
  const editor = page.getByTestId('channel-editor');
  const directory = editor.getByTestId('channel-provider-directory');
  const search = editor.getByTestId('provider-search');
  const switcher = editor.getByTestId('choose-provider');
  const address = editor.getByTestId('channel-base-url-input');
  await expect(directory).toBeVisible();
  await expect(editor.getByTestId('channel-name-input')).toBeHidden();
  await expect(editor.getByTestId('channel-submit-button')).toHaveCount(0);
  await expect(directory.getByTestId('provider-codex')).toBeVisible();
  await expect(directory.getByTestId('provider-github_copilot')).toBeVisible();
  const layouts = [];
  for (const [width, height] of [[320,640], [390,844], [844,390], [1320,900]]) {
    await page.setViewportSize({width, height});
    await expect(search).toBeInViewport({ratio:.96});
    const metrics = await directory.evaluate(el => {
      const options = [...el.querySelectorAll('[data-provider-group=direct] [role=option]')];
      const frame = el.querySelector('.wivre-provider-list');
      const row = options.filter(button => button.offsetTop === options[0].offsetTop);
      return {
        columns: row.length,
        minHeight: Math.min(...options.map(button => button.clientHeight)),
        overflow: frame.scrollWidth - frame.clientWidth,
      };
    });
    assert.ok(metrics.overflow <= 1 && metrics.minHeight >= 42, 'provider options must fit at ' + width);
    assert.equal(metrics.columns, width >= 820 ? 4 : 2, 'provider columns at ' + width);
    if (width === 1320 || width === 390) await capture('editor-directory-' + width);
    layouts.push({width, ...metrics});
  }
  await search.focus();
  await search.press('ArrowDown');
  await expect(directory.getByTestId('provider-openai')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(directory.getByTestId('provider-anthropic')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(search).toBeFocused();
  await search.fill('openrouter.ai');
  await search.press('Enter');
  await expect(directory).toHaveCount(0);
  await expect(address).toHaveValue('https://openrouter.ai/api/v1');
  await expect(editor.getByTestId('quick-model-anthropic/claude-opus-5.5')).toBeVisible();
  await switcher.click();
  await search.fill('硅基流动');
  await search.press('Enter');
  await expect(address).toHaveValue('https://api.siliconflow.cn/v1');
  await switcher.click();
  await search.fill('unlisted.example.invalid');
  await search.press('Enter');
  await expect(editor.locator('.wivre-provider-empty')).toBeVisible();
  await expect(address).toHaveValue('https://api.siliconflow.cn/v1');
  await search.fill('New API');
  await expect(editor.getByTestId('provider-custom')).toBeVisible();
  await search.fill('Sub2API');
  await search.press('Enter');
  await expect(address).toHaveValue('');
  await expect(editor.getByTestId('channel-fetch-models')).toBeDisabled();
  const gateway = 'https://gateway.example.invalid/v1';
  await address.fill(gateway);
  const format = editor.getByTestId('api-format-select');
  for (const label of ['Anthropic (Messages)', 'Gemini (Contents)', 'OpenAI (Responses WebSocket)', 'OpenAI (Responses)']) {
    await format.click();
    await page.getByRole('option', { name: label, exact: true }).click();
    await expect(format).toHaveText(label);
    await expect(address).toHaveValue(gateway);
    await expect(editor.getByTestId('oauth-start')).toHaveCount(0);
  }
  const input = editor.getByTestId('channel-model-input');
  await input.evaluate(el => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', 'team/gpt-6.3-astra\r\nteam/deepseek-flash\nteam/gpt-6.3-astra');
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
  });
  await expect(input).toHaveValue('team/gpt-6.3-astra, team/deepseek-flash');
  await input.press('Enter');
  await expect(editor.getByTestId('channel-selected-models').locator('.wivre-editor-model')).toHaveCount(2);
  await capture('editor-gateway');
  await editor.getByTestId('channel-undo-models').click();
  await expect(editor.getByTestId('channel-selected-models')).toHaveCount(0);
  const key = editor.getByTestId('channel-api-key-input');
  await key.fill('fixture-draft');
  const warning = page.getByRole('alertdialog');
  const changeAccount = async () => {
    await switcher.click();
    await search.fill('codex oauth');
    await search.press('Enter');
    await expect(warning).toBeVisible();
  };
  await changeAccount();
  await warning.getByRole('button', {name:'取消', exact:true}).click();
  await expect(key).toHaveValue('fixture-draft');
  await expect(address).toHaveValue(gateway);
  await changeAccount();
  await warning.getByRole('button', {name:'确认', exact:true}).click();
  await expect(editor.getByTestId('access-codex')).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByTestId('oauth-start')).toBeVisible();
  console.log('PASS grouped provider directory, keyboard and domain search, gateway formats and multiline model input');
  return { layouts, customGateway: true, multiLineIDs: true, draftProtection: true };
}

// Compare visible controls, including the actual submit target. Names and
// key-management actions vary by operation, but the task order must not.
async function editorLayout(page, mode) {
  const dialog = page.getByTestId('channel-editor');
  await expect(dialog).toHaveAttribute('data-mode', mode);
  await expect(dialog.getByTestId('channel-api-key-input')).toHaveValue('');
  await expect(dialog.getByTestId('channel-saved-key')).toHaveCount(0);
  await expect(dialog.getByTestId('channel-editor-connect')).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByRole('tablist').getByRole('tab')).toHaveCount(5);
  await expect(dialog.getByTestId('channel-submit-button')).toBeInViewport({ratio:.97});
  await expect(dialog.locator('[data-editor-section]:visible')).toHaveCount(4);
  const [connection, models] = await Promise.all(
    ['connection', 'models'].map(section => dialog.locator('#channel-panel-' + section).boundingBox())
  );
  assert.ok(connection && models && Math.abs(connection.y - models.y) <= 2 &&
    connection.x + connection.width <= models.x + 1, mode + ' should put models beside connection');
  return dialog.locator('[data-editor-section]:visible').evaluateAll(items => items.map(node => node.dataset.editorSection));
}

// Edit an existing, enabled channel. The same account is used by an authenticated
// loopback inference immediately after saving. Only non-sensitive facts are recorded.
async function editChannel({ page, capture, visit, gql, channelID, mockKey, layout }) {
  await page.setViewportSize({width:1320, height:900});
  await visit('/channels');
  await page.getByRole('button', { name: '编辑 · 工作室', exact: true }).first().click();
  const editor = page.getByTestId('channel-editor');
  const control = key => editor.getByTestId('channel-' + key);
  const name = control('name-input');
  await expect(editor).toBeVisible();
  await expect(name).toHaveValue('工作室');
  assert.deepEqual(await editorLayout(page, 'edit'), layout);
  const credential = control('api-key-input');
  await expect(credential).toBeEditable();
  await expect(control('key-mask')).toHaveCount(1);
  await expect(control('key-mask')).not.toHaveText(mockKey);
  await expect(control('replace-keys')).toHaveAttribute('aria-pressed', 'false');
  await expect(control('remove-key')).toBeDisabled();
  await control('replace-keys').click();
  await expect(control('replace-keys')).toHaveAttribute('aria-pressed', 'true');
  await control('replace-keys').click();
  await expect(control('key-row')).toHaveAttribute('data-removed', 'false');
  await expect(credential).toHaveValue('');
  await expect(control('saved-key')).toHaveCount(0);
  await control('toggle-key').click();
  assert.equal(await control('saved-key').textContent() === mockKey, true, 'show action should reveal the saved fixture value');
  await expect(credential).toHaveValue('');
  await control('toggle-key').click();
  await expect(control('saved-key')).toHaveCount(0);
  await expect(credential).toHaveValue('');
  await control('manage-keys').click();
  await expect(editor.locator('#channel-key-panel')).toBeVisible();
  await page.getByTestId('close-channel-keys').click();
  await expect(control('manage-keys')).toBeFocused();
  await control('metadata-toggle').click();
  await expect(editor.locator('#channel-metadata')).toBeVisible();
  await control('metadata-toggle').click();
  await name.fill('设计工作室');
  const pages = ['connection', 'models', 'routing', 'runtime', 'reliability'];
  const sizes = [];
  const tab = key => control('editor-' + key);
  const jump = async key => {
    const name = ['connection', 'models'].includes(key) ? 'connect' : key === 'routing' ? 'routing' : 'transport';
    if (await tab(name).getAttribute('aria-selected') !== 'true') await tab(name).click();
    await expect(tab(name)).toHaveAttribute('aria-selected', 'true');
    await expect(control('focus-models')).toHaveCount(0);
    const group = editor.locator('#channel-panel-' + key);
    await expect(group.locator('[data-editor-section]:visible')).toHaveCount(key === 'routing' ? 1 : 2);
    await expect(editor.locator('[data-editor-section]:visible')).toHaveCount(key === 'routing' ? 2 : 4);
    const title = group.locator('h3').first();
    if (key !== 'routing') {
      await title.evaluate((el, key) => {
        const fields = el.closest('.wivre-editor-fields');
        fields.scrollTop = key === 'connection' ? 0 : fields.scrollTop + el.getBoundingClientRect().top - fields.getBoundingClientRect().top - 12;
      }, key);
    }
    await expect(title).toBeInViewport({ratio:.96});
    await expect(editor.locator('[data-slot=dialog-title]')).toBeInViewport({ratio:.96});
    await expect(editor.locator('[data-slot=dialog-close]').first()).toBeInViewport({ratio:.96});
  };
  for (const [width,height] of [[1320,900],[390,844],[320,640],[844,390]]) {
    await page.setViewportSize({width,height});
    for (const key of pages) {
      await jump(key);
      if (key === 'routing') await expect(control('key-strategy')).toHaveCount(0);
      if (key === 'connection') {
        const picker = editor.getByTestId('choose-provider');
        const providerName = picker.locator('strong');
        const [buttonBox, editorBox, titleBox] = await Promise.all([
          picker.boundingBox(), editor.boundingBox(), editor.locator('[data-slot=dialog-title]').boundingBox(),
        ]);
        assert.ok(buttonBox && editorBox && titleBox && buttonBox.x - editorBox.x < 52 &&
          buttonBox.y - editorBox.y < 52 && buttonBox.x < titleBox.x, 'provider must be at upper left');
        await picker.click();
        const menu = editor.locator('.wivre-providers');
        const search = editor.getByTestId('provider-search');
        await expect(menu).toBeInViewport({ratio:.96});
        await expect(search).toBeFocused();
        await expect(control('name-input')).toBeVisible();
        await expect(control('name-input')).toHaveValue('设计工作室');
        await expect(control('saved-key')).toHaveCount(0);
        if (width === 1320 || width === 390) await capture('editor-providers-' + width);
        await search.fill('DeepSeek');
        await expect(menu.getByTestId('provider-deepseek')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        await expect(picker).toBeFocused();
        await expect(control('name-input')).toHaveValue('设计工作室');
        assert.ok(await providerName.evaluate(el => el.scrollWidth <= el.clientWidth+1), 'provider clipped at ' + width);
        const [left, right] = await Promise.all([control('name-input').boundingBox(), editor.getByTestId('api-format-select').boundingBox()]);
        assert.ok(left && right && Math.abs(left.height - right.height) <= 1 && left.height >= 44, 'inconsistent fields at ' + width);
      }
      await expect(control('submit-button')).toBeInViewport({ratio: .96});
      const name = 'editor-' + key + (width === 1320 ? '' : '-' + width);
      if (width === 1320 || width === 390 || (width === 320 && ['connection','models'].includes(key))) await capture(name);
      const over = await editor.evaluate(el => {
        const fields = el.querySelector('.wivre-editor-fields');
        return Math.round(Math.max(el.scrollWidth-el.clientWidth, fields.scrollWidth-fields.clientWidth));
      });
      assert.ok(over <= 1, name + ' has horizontal overflow ' + over);
      sizes.push({width,height,page:key,overflow:over});
      if (key === 'models' && [1320,320].includes(width)) {
        await control('manage-models').click();
        await expect(editor.locator('#channel-model-panel')).toBeVisible();
        await capture('editor-model-list-' + width);
        await page.getByTestId('close-channel-models').click();
        await expect(control('manage-models')).toBeFocused();
      }
    }
  }
  await page.setViewportSize({width:1320,height:900});
  await jump('models');
  await control('model-input').fill('review-demo');
  await control('add-model').click();
  await expect(control('selected-models')).toContainText('review-demo');
  await jump('routing');
  await control('routing-weight').fill('65');
  await jump('reliability');
  const retries = editor.locator('#channel-retry-count');
  await retries.fill('-1');
  await jump('connection');
  await expect(name).toHaveValue('设计工作室');
  await control('submit-button').click();
  await expect(tab('transport')).toHaveAttribute('aria-selected','true');
  await expect(retries).toBeFocused();
  await expect(retries).toHaveAttribute('aria-invalid','true');
  await expect(retries).toBeInViewport({ratio: .98});
  await expect(editor.locator('[data-slot=dialog-title]')).toBeInViewport({ratio:.98});
  await capture('editor-validation');
  await retries.fill('2');
  await jump('connection');
  const saved = page.waitForResponse(res => res.request().postData()?.includes('mutation UpdateChannel('),{timeout:14000});
  await control('submit-button').click();
  const update = await saved;
  const input = update.request().postDataJSON().variables.input;
  assert.ok(!Object.hasOwn(input, 'credentials'), 'editing an unrelated field must omit credentials');
  const answer = await update.json();
  assert.ok(!answer.errors && answer.data?.updateChannel?.id === channelID, 'expected a successful channel update');
  await expect(editor).not.toBeVisible();
  const {node} = await gql('query($id:ID!){node(id:$id){... on Channel{name supportedModels orderingWeight settings{maxSingleChannelRetries}}}}', {id:channelID});
  assert.equal(node.orderingWeight,65);
  assert.equal(node.name, '设计工作室');
  assert.ok(node.supportedModels.includes('review-demo'));
  assert.equal(node.settings.maxSingleChannelRetries, 2);
  // Save a real append, then remove only the newly added key. Never log
  // values from a credential response or capture a revealed credential.
  const readKeys = async () => {
    const {node} = await gql('query($id:ID!){node(id:$id){... on Channel{credentials{apiKeys}}}}', {id:channelID});
    return node.credentials.apiKeys;
  };
  const openExisting = async () => {
    await visit('/channels');
    await page.getByRole('button', { name: '编辑 · 设计工作室', exact: true }).first().click();
    await expect(editor).toBeVisible();
    await expect(credential).toHaveValue('');
  };
  await openExisting();
  await jump('routing');
  await expect(control('routing-weight')).toHaveValue('65');
  await jump('connection');
  await credential.fill('fixture-append-28\nfixture-append-28');
  await control('submit-button').click();
  await expect(editor).not.toBeVisible();
  let keys = await readKeys();
  assert.ok(keys.length === 2 && keys[0] === mockKey && keys[1] === 'fixture-append-28', 'append retained original and deduplicated');
  await openExisting();
  await expect(control('key-mask')).toHaveCount(2);
  const removeLast = async () => {
    await control('remove-key').last().click();
    await page.getByRole('alertdialog').getByRole('button', { name:'确认', exact:true }).click();
    await expect(control('key-row').last()).toHaveAttribute('data-removed', 'true');
  };
  await removeLast();
  await control('undo-key').click();
  await expect(control('key-row').last()).toHaveAttribute('data-removed', 'false');
  await control('replace-keys').click();
  await credential.fill('fixture-replace-cancel');
  await control('submit-button').click();
  const warning = page.getByRole('alertdialog');
  await expect(warning).toBeVisible();
  await warning.getByRole('button', {name: '取消', exact:true}).click();
  await expect(editor).toBeVisible();
  assert.ok((await readKeys()).length === 2, 'cancel did not change the saved credentials');
  await credential.fill('');
  await control('replace-keys').click();
  await removeLast();
  await control('submit-button').click();
  await expect(editor).not.toBeVisible();
  keys = await readKeys();
  assert.ok(keys.length === 1 && keys[0] === mockKey, 'targeted removal retained the first key');
  console.log('PASS editing five channel sections at four sizes, masked keys, validation focus, draft changes, retry and model persistence');
  return {sizes, pinnedFrame: true, omittedCredentials: true, validationFocus: true, keyManager: true, modelManager: true, saved: true};
}

// Exercise the stored preference, not just the local React state. This channel
// uses a dedicated model and stays on the disposable loopback address.
async function checkImageHistory({ page, visit, gql, localProvider, mockKey, capture }) {
  await page.setViewportSize({width: 1320, height: 900});
  await visit('/channels');
  await page.getByTestId('add-channel-button').click();
  await page.getByTestId('provider-openai').click();
  await page.getByTestId('api-format-select').click();
  await page.getByRole('option').filter({ hasText: /Responses WebSocket/ }).click();
  const editor = page.getByTestId('channel-editor');
  const images = editor.getByTestId('native-image-history');
  const control = key => editor.getByTestId('channel-' + key);
  await expect(images).not.toBeChecked();
  await control('name-input').fill('图片历史');
  const endpoint = localProvider.replace(/^http/, 'ws');
  await control('base-url-input').fill(endpoint);
  await images.click();
  await control('model-input').fill('image-history-local');
  await control('add-model').click();
  await expect(control('selected-models')).toContainText('image-history-local');
  await control('api-key-input').fill(mockKey);
  const created = page.waitForResponse(res => res.request().postData()?.includes('mutation CreateChannel('), {timeout: 14000});
  await control('submit-button').click();
  const result = await (await created).json();
  const id = result.data?.createChannel?.id;
  assert.ok(id && !result.errors, 'WebSocket channel should be created');
  await expect(editor).not.toBeVisible();
  const read = async () => (await gql('query($id:ID!){node(id:$id){... on Channel{type baseURL settings{preferResponsesWebSocket}}}}', { id })).node;
  const saved = await read();
  assert.equal(saved.type, 'openai_responses');
  assert.equal(saved.baseURL, endpoint);
  assert.equal(saved.settings.preferResponsesWebSocket, true);
  await visit('/channels');
  await page.getByRole('button', {name: '编辑 · 图片历史', exact: true}).first().click();
  await expect(images).toBeChecked();
  await expect(control('api-key-input')).toHaveValue('');
  await capture('editor-history');
  await images.click();
  await control('submit-button').click();
  await expect(editor).not.toBeVisible();
  assert.equal((await read()).settings.preferResponsesWebSocket, false);
  console.log('PASS native Responses WebSocket, image history off by default, create, reload, edit, persisted off');
  return {defaultOff: true, savedOn: true, reopened: true, savedOff: true};
}

export async function localizedControls({ page, output, base, visit, gql, selectChinese, localProvider, mockKey }) {
  const dest = resolve(output, '../evidence');
  const measurements = [];
  const plots = {};
  async function chart(name, container) {
    await expect(container).toBeVisible();
    await container.evaluate(el => el.scrollIntoView({block:'center', behavior:'instant'}));
    const ready = await container.locator('svg .recharts-line-dot,svg .recharts-line-curve,svg .recharts-bar-rectangle path')
      .first().waitFor({ state: 'attached', timeout: 7000 }).then(() => true, () => false);
    plots[name] = await container.evaluate(el => ({
      width: el.clientWidth,
      surface: el.querySelector('svg.recharts-surface')?.getBoundingClientRect().width ?? 0,
      nodes: [el, ...el.querySelectorAll('div,svg')].slice(0, 8).map(node => {
        const {width, height} = node.getBoundingClientRect();
        const css = getComputedStyle(node);
        return [node.tagName,node.getAttribute('class'),Math.round(width),Math.round(height),css.visibility,css.opacity];
      }),
      marks: Array.from(el.querySelectorAll('svg .recharts-line-dot,svg .recharts-line-curve,svg .recharts-bar-rectangle path'))
        .filter(node => node.getBoundingClientRect().width > 0 && node.checkVisibility({opacityProperty:true,visibilityProperty:true})).length,
    }));
    writeFileSync(join(dest, 'chart-layout.json'), JSON.stringify(plots, null, 2));
    await capture('plot-' + name);
    assert.ok(plots[name].width > 160 && Math.abs(plots[name].width - plots[name].surface) <= 1,
      'chart surface does not fill ' + name);
    assert.ok(ready && plots[name].marks > 0, 'no chart marks visible at ' + name);
  }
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
  const setup = page.getByTestId('first-channel');
  await expect(page.getByTestId('channel-setup-import')).toBeVisible();
  await setup.getByRole('button').click();
  const providerDirectory = await checkProviderDirectory({page, capture});
  await size(390);
  let layout;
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
    if (brand === 'openai') {
      await size(1320);
      layout = await editorLayout(page, 'create');
      await capture('editor-create');
      await size(390);
      const images = page.getByTestId('native-image-history');
      await expect(images).toHaveCount(0);
      await formats.click();
      await options.filter({ hasText: /Responses WebSocket/ }).click();
      await expect(images).not.toBeChecked();
      await expect(page.locator('#native-image-history-help')).toContainText('previous_response_id');
      await images.click();
      await expect(images).toBeChecked();
      await formats.click();
      await options.filter({ hasText: /Chat Completions/ }).click();
      await expect(images).toHaveCount(0);
    }
    const login = page.getByTestId('access-' + variant);
    await expect(login).toHaveText(label);
    await login.click();
    await expect(page.getByTestId('oauth-start')).toBeVisible();
    await expect(formats).toHaveCount(0);
    await capture('oauth-' + brand);
  }
  // Save a gateway through the real editor. No subscription or remote
  // service receives credentials. Only the loopback fixture handles traffic.
  await size(1320);
  const model = 'gpt-6.3-astra';
  const ids = [model, 'deepseek-flash', 'local-draft'];
  await page.getByTestId('choose-provider').click();
  await page.getByTestId('provider-custom').click();
  await expect(page.getByTestId('channel-base-url-input')).toHaveValue('');
  await page.getByTestId('channel-name-input').fill('工作室');
  await page.getByTestId('channel-base-url-input').fill(localProvider);
  await page.getByTestId('channel-model-input').fill([...ids, model].join('，'));
  await page.getByTestId('channel-add-model').click();
  await expect(page.getByTestId('default-test-model-select')).toHaveText(model);
  await page.getByTestId('channel-api-key-input').fill(mockKey);
  const created = page.waitForResponse(res => res.request().postData()?.includes('mutation CreateChannel('), { timeout: 14000 });
  await page.getByTestId('channel-submit-button').click();
  const result = await (await created).json();
  const createChannel = result.data?.createChannel;
  assert.ok(createChannel?.id && !result.errors, 'expected a custom gateway to be created');
  await expect(page.getByTestId('channel-editor')).toBeHidden();
  const gateway = (await gql('query($id:ID!){node(id:$id){... on Channel{type baseURL supportedModels defaultTestModel}}}', { id: createChannel.id })).node;
  assert.equal(gateway.type, 'openai');
  assert.equal(gateway.baseURL, localProvider);
  assert.equal(gateway.defaultTestModel, model);
  assert.deepEqual([...gateway.supportedModels].sort(), [...ids].sort());
  if (createChannel.status !== 'enabled') {
    await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}', { id: createChannel.id });
  }
  await size(1320);
  await visit('/channels');
  await page.getByTestId('row-actions').first().click();
  await page.getByRole('menuitem', { name: '复制', exact: true }).click();
  await expect(page.getByTestId('channel-name-input')).toHaveValue('工作室 (1)');
  assert.deepEqual(await editorLayout(page, 'duplicate'), layout);
  await capture('editor-duplicate');
  const channelEditor = await editChannel({page, capture, visit, gql, channelID: createChannel.id, mockKey, layout});
  channelEditor.sharedLayout = layout;
  channelEditor.providerDirectory = providerDirectory;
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
  for (const unknown of ['local-draft', 'review-demo']) {
    await expect(items.locator('li[data-source=unmatched]').filter({hasText: unknown})).toHaveCount(1);
  }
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
  await expect(page.locator('.wivre-quota-providers [role=switch]')).toHaveCount(0);
  await expect(page.getByTestId('provider-quota-empty')).toBeVisible();
  await capture('quota');
  await visit('/');
  await expect(page.getByTestId('dashboard-total')).toHaveText('1');
  await expect(page.getByTestId('recent-metrics').first()).toContainText('60 Token');
  await expect(page.getByTestId('recent-metrics').first()).not.toContainText('首字');
  await expect(page.locator('[data-testid^=home-report-]')).toHaveCount(0);
  const lenses = page.locator('.wivre-lenses button');
  await expect(lenses.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('team-actions')).toHaveCount(0);
  for (const width of [1320, 390, 320]) {
    await size(width);
    const row = page.getByTestId('recent-preview').first();
    await expect(row).toBeInViewport({ ratio: .99 });
    const dock = page.locator('nav.wivre-glass');
    if (width < 768) {
      const [bounds, bar] = await Promise.all([row.boundingBox(), dock.boundingBox()]);
      assert.ok(bounds && bar && bounds.y + bounds.height <= bar.y, 'recent request covered at ' + width);
    }
    assert.ok(await row.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await capture('home-active-' + width);
  }
  await size(1320);
  await lenses.first().click();
  await expect(page.getByTestId('team-actions')).toBeVisible();
  await lenses.last().click();
  await expect(page.getByTestId('team-actions')).toHaveCount(0);
  for (const mode of ['personal', 'team']) {
    await visit('/settings/display');
    const switcher = page.getByTestId('workspace-mode');
    await switcher.click();
    await expect(switcher).toHaveAttribute('data-current-mode', mode);
    await visit('/');
    await expect(page.getByTestId(mode + '-overview')).toBeVisible();
    await expect(page.getByTestId('recent-metrics').first()).toContainText('60 Token');
    if (mode === 'personal') {
      for (const width of [1320, 390]) {
        await size(width);
        await expect(page.getByTestId('recent-preview').first()).toBeInViewport({ratio: .9});
        await capture('home-personal-' + width);
      }
      await size(1320);
    }
  }
  const usageLayouts = [];
  const usageWidths = [1320, 390, 320];
  async function checkUsageLayout(width, view) {
    const geometry = await page.locator('.wivre-usage').evaluate(root => {
      const rect = el => el.getBoundingClientRect();
      const round = n => Math.round(n * 10) / 10;
      const groups = [...root.querySelectorAll('.usage-reports-nav,.usage-views,.usage-ranges,.wivre-analysis-numbers')];
      const clipped = [];
      const collisions = [];
      const content = root.closest('#content');
      const controls = root.querySelectorAll(
        '.usage-views,.usage-reports-nav,.usage-ranges,.usage-measure,.usage-status-toggle,.usage-measure > *,' +
        '.usage-ranks table,.usage-ranks td,.usage-ranks th,.usage-ranks th button,.usage-time-actions button,[role=tab]'
      );
      for (const el of [content, root, ...controls]) {
        const box = rect(el);
        if (!box.width || !box.height) continue;
        if (el.scrollWidth > el.clientWidth + 1 || box.left < -1 || box.right > innerWidth + 1) {
          clipped.push([el.dataset.testid || el.className, el.scrollWidth, el.clientWidth, round(box.left), round(box.right)]);
        }
      }
      for (const group of groups) {
        const buttons = [...group.querySelectorAll('button')].map(rect);
        buttons.forEach((box, i) => {
          if (box.height < 43 || box.width < 1) collisions.push([group.className, i, 'size']);
          for (const other of buttons.slice(i + 1)) {
            if (Math.min(box.right, other.right) - Math.max(box.left, other.left) > 1 &&
                Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 1) {
              collisions.push([group.className, i, 'overlap']);
            }
          }
        });
      }
      const measures = [...root.querySelectorAll('.usage-measure')];
      const rows = measures.map(button => ['.measure-title','strong','.measure-note'].map(selector =>
        round(rect(button.querySelector(selector)).top - rect(button).top)));
      const headers = [...root.querySelectorAll('.usage-ranks thead th[aria-sort]')].map(rect);
      const cells = [...root.querySelectorAll('.usage-rank-line:first-child td[data-current]')].map(rect);
      const offsets = headers.map((box, i) => cells[i] ?
        round(Math.max(Math.abs(box.left - cells[i].left), Math.abs(box.right - cells[i].right))) : null);
      return { clipped, collisions, rows, offsets };
    });
    usageLayouts.push({ width, view, ...geometry });
    assert.deepEqual(geometry.clipped, [], 'clipped gateway usage ' + view + ' at ' + width);
    assert.deepEqual(geometry.collisions, [], 'overlapping gateway controls at ' + width);
    if (view === 'performance') return;
    assert.equal(geometry.rows.length, 3);
    const [first] = geometry.rows;
    assert.ok(geometry.rows.every(row => row.every((y, i) => Math.abs(first[i] - y) <= 1)),
      'metric rows out of alignment at ' + width + ' ' + JSON.stringify(geometry.rows));
    if (view === 'model') {
      assert.equal(geometry.offsets.length, 3);
      assert.ok(geometry.offsets.every(delta => delta != null && delta <= 1),
        'ranking headers do not line up with their values at ' + width + ' ' + JSON.stringify(geometry.offsets));
    }
  }
  await visit('/analytics');
  await expect(page.getByTestId('analytics-token-count')).toHaveText('60');
  await expect(page.getByTestId('task-navigation')).toHaveCount(0);
  await expect(page.getByTestId('usage-project-link')).toHaveAttribute('href', /\/project\/usage-stats$/);
  await expect(page.getByTestId('usage-requests-link')).toHaveAttribute('href', /\/project\/requests$/);
  await expect(page.getByTestId('analysis-range-last30Days')).toHaveAttribute('aria-pressed', 'true');
  for (const width of usageWidths) {
    await size(width);
    const status = page.getByTestId('analysis-request-status');
    await status.press('Enter');
    await expect(status).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('analysis-request-details')).toContainText('成功率仅按成功和失败的请求计算');
    await status.press('Space');
    await expect(status).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('analysis-trend')).toHaveAttribute('aria-selected', 'true');
    for (const [kind, name] of [['cost', '已知费用'], ['requestCount', '用量记录'], ['totalTokens', '总消耗 Token']]) {
      const button = page.getByTestId('inspect-' + kind);
      await button.getByText(name, { exact: true }).click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('analysis-series')).toHaveAttribute('data-metric', kind);
    }
    // Focus the next control in the same frame as a selection. A deferred
    // chart focus must not steal that key press, even if rendering is slow.
    const next = page.getByTestId('inspect-totalTokens');
    await page.getByTestId('inspect-cost').evaluate(async cost => {
      cost.focus({ preventScroll: true });
      cost.click();
      await Promise.resolve();
      document.querySelector('[data-testid=inspect-totalTokens]').focus({ preventScroll: true });
      await new Promise(requestAnimationFrame);
    });
    await expect(page.getByTestId('analysis-series')).toHaveAttribute('data-metric', 'cost');
    await expect(next).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('analysis-series')).toHaveAttribute('data-metric', 'totalTokens');
    await expect(next).toBeFocused();
    await next.evaluate(el =>
      el.closest('section').scrollIntoView({ block: 'center', behavior: 'instant' }));
    await capture('usage-' + width);
    await checkUsageLayout(width, 'trend');
    await expect(page.locator('.usage-ranges button')).toHaveCount(3);
    await page.getByTestId('date-range-trigger').click();
    const dateMenu = page.getByTestId('analysis-calendar-ranges');
    await expect(dateMenu.getByRole('button')).toHaveCount(3);
    await expect(dateMenu.getByRole('button').last()).toBeInViewport({ratio: .97});
    assert.ok(await dateMenu.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await capture('usage-dates-' + width);
    await page.keyboard.press('Escape');
    await expect(dateMenu).not.toBeVisible();
    await chart('trend-' + width, page.locator('.wivre-trend'));
    await page.getByTestId('analysis-model').click();
    const rank = page.getByTestId('analysis-ranking');
    await expect(rank).toContainText('60');
    await page.getByTestId('analysis-periods').click();
    await chart('period-' + width,page.getByTestId('analysis-period-records').locator('.usage-period-chart'));
    await page.getByTestId('analysis-periods').click();
    await page.getByTestId('analysis-sort-cost').click();
    await expect(page.getByTestId('inspect-cost')).toHaveAttribute('aria-pressed', 'true');
    await next.press('Space');
    await expect(next).toBeFocused();
    await expect(rank).toHaveAttribute('data-metric', 'totalTokens');
    await expect(page.getByTestId('analysis-sort-totalTokens').locator('..')).toHaveAttribute('aria-sort', 'descending');
    await expect(page.getByTestId('analysis-model')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('analysis-series')).toHaveCount(0);
    await page.getByTestId('inspect-dimension').first().click();
    await expect(page.getByTestId('analysis-detail')).toBeVisible();
    await capture('usage-model-' + width);
    await checkUsageLayout(width, 'model');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('inspect-dimension').first()).toBeFocused();
    await page.getByTestId('analysis-performance').click();
    await expect(page.getByTestId('analysis-performance-panel')).toBeVisible();
    await expect(page.getByTestId('analysis-model')).toHaveCount(0);
    await page.getByTestId('analysis-performance').scrollIntoViewIfNeeded();
    await capture('usage-performance-' + width);
    await chart('performance-' + width, page.locator('.usage-performance-chart .usage-period-chart').first());
    await checkUsageLayout(width, 'performance');
    await page.getByTestId('analysis-usage').click();
    await expect(page.getByTestId('analysis-model')).toHaveAttribute('aria-selected', 'true');
    await expect(rank).toHaveAttribute('data-metric', 'totalTokens');
    await page.getByTestId('analysis-trend').click();
  }
  const directory = await checkDirectory(page, visit, capture);
  channelEditor.imageHistory = await checkImageHistory({page, visit, gql, localProvider, mockKey, capture});
  writeFileSync(join(dest, 'localized-controls.json'), JSON.stringify({
    measurements, directory, channelEditor, accountChoices: 4, usageTitles: usageWidths.length * 3, rapidFocusWidths: usageWidths, usageLayouts, totalTokens: 60,
  }, null, 2));
  console.log('PASS localized account options, both price pickers, provider query eligibility and usage layout with same-frame keyboard focus');
}
