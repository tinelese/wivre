import { test, expect } from '@playwright/test';

for (const width of [1280, 768, 390]) {
  test(`Memory policy persists and matches channel controls at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 1100 });
    let saved: Record<string, unknown> = {
      id: 'channel-preview', createdAt: '2026-10-17T00:00:00Z', updatedAt: '2026-10-17T00:00:00Z',
      name: 'Codex fixture', type: 'codex', status: 'enabled', baseURL: 'https://chatgpt.com/backend-api/codex#',
      credentials: { apiKey: JSON.stringify({ access_token: 'synthetic', refresh_token: 'synthetic' }) },
      policies: { webSearch: 'auto' }, supportedModels: ['gpt-6-sol', 'gpt-5.5'], defaultTestModel: 'gpt-6-sol', settings: { codexSearchOnly: false },
    };
    await page.route('**/fixture/channel', (route) => route.fulfill({ json: saved }));
    await page.route('**/admin/graphql', async (route) => {
      const body = route.request().postDataJSON();
      if (body.operationName === 'UpdateChannel') {
        expect(body.variables.input).not.toHaveProperty('credentials');
        saved = { ...saved, ...body.variables.input };
        await route.fulfill({ json: { data: { updateChannel: saved } } });
      } else {
        await route.fulfill({ json: { data: {
          queryChannels: { edges: [{ node: saved, cursor: 'fixture' }], totalCount: 1, pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: 'fixture', endCursor: 'fixture' } },
          allChannelTags: [], channelDisabledAPIKeys: [], proxyPresets: [],
        } } });
      }
    });
    await page.goto('/tests/interactions/codex-channel.html');
    await page.getByTestId('channel-editor-routing').click();
    const memory = page.getByTestId('codex-memory-policy');
    const memoryRow = page.getByTestId('codex-memory-policy-setting');
    const search = page.getByTestId('codex-search-only-toggle');
    const image = page.getByTestId('codex-image-only-toggle');
    await search.click();
    await image.click();
    await memory.scrollIntoViewIfNeeded();
    await expect(memory).toContainText('Normal routing');
    await memory.click();
    await expect(page.getByRole('menuitemradio')).toHaveCount(3);
    await page.getByTestId('codex-memory-policy-only').click();
    await expect(search).toHaveAttribute('aria-checked', 'true');
    await expect(image).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('channel-submit-button').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByTestId('reopen-codex').click();
    await page.getByTestId('channel-editor-routing').click();
    await memory.scrollIntoViewIfNeeded();
    await expect(memory).toContainText('Memory only');
    await memory.click();
    await page.getByTestId('codex-memory-policy-exclude').click();
    await page.getByTestId('channel-submit-button').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByTestId('reopen-codex').click();
    await page.getByTestId('channel-editor-routing').click();
    await memory.scrollIntoViewIfNeeded();
    await expect(memory).toContainText('Exclude memory');
    await page.getByTestId('zh-locale').evaluate((element) => (element as HTMLButtonElement).click());
    await expect(memory).toContainText('不处理记忆');
    await memoryRow.locator('label').hover();
    await page.waitForTimeout(800);
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await page.getByTestId('codex-memory-policy-tip').hover();
    await expect(page.getByRole('tooltip')).toContainText('按 Codex 任务标记');
    await page.mouse.move(0, 0, { steps: 12 });
    expect(await memoryRow.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await memory.click();
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-memory-menu-zh-light.png') });
    await page.getByTestId('codex-memory-policy-only').click();
    await expect(memory).toContainText('仅处理记忆');
    await page.getByTestId('dark-theme').evaluate((element) => (element as HTMLButtonElement).click());
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-memory-zh-dark.png') });
    await search.click();
    await expect(memory).toContainText('仅处理记忆');
  });
}

for (const width of [1280, 768, 390]) {
  test(`Codex authorization aligns and search-only saves at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 1100 });
    let saved = {
      id: 'channel-preview', createdAt: '2026-10-17T00:00:00Z', updatedAt: '2026-10-17T00:00:00Z',
      name: 'Codex fixture', type: 'codex', status: 'enabled', baseURL: 'https://chatgpt.com/backend-api/codex#',
      credentials: { apiKey: JSON.stringify({ access_token: 'synthetic', refresh_token: 'synthetic' }) },
      policies: { webSearch: 'auto' }, supportedModels: ['gpt-6-sol', 'gpt-5.5'], defaultTestModel: 'gpt-6-sol', settings: { codexSearchOnly: false, codexSearchModel: '' },
    };
    const settings: unknown[] = [];
    await page.route('**/fixture/channel', (route) => route.fulfill({ json: saved }));
    await page.route('**/admin/graphql', async (route) => {
      const body = route.request().postDataJSON();
      if (body.operationName === 'UpdateChannel') {
        settings.push({ enabled: body.variables.input.settings.codexSearchOnly, model: body.variables.input.settings.codexSearchModel, image: body.variables.input.settings.codexImageOnly, imageModel: body.variables.input.settings.codexImageModel, speed: body.variables.input.policies.codexSpeed, imagePolicy: body.variables.input.policies.imageGeneration, policy: body.variables.input.policies.webSearch });
        expect(body.variables.input).not.toHaveProperty('credentials');
        saved = { ...saved, ...body.variables.input };
        await route.fulfill({ json: { data: { updateChannel: saved } } });
      } else if (body.operationName === 'FetchModels') {
        await route.fulfill({ json: { data: { fetchModels: { models: [{ id: 'gpt-image-2.6-sunburst' }, { id: 'gpt-image-2.5-flare' }], error: null } } } });
      } else {
        await route.fulfill({ json: { data: {
          queryChannels: { edges: [{ node: saved, cursor: 'fixture' }], totalCount: 1, pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: 'fixture', endCursor: 'fixture' } },
          allChannelTags: [], channelDisabledAPIKeys: [], proxyPresets: [],
        } } });
      }
    });
    await page.goto('/tests/interactions/codex-channel.html');
    const section = page.getByTestId('codex-authorization-section');
    await expect(page.getByTestId('channel-account-status')).toBeVisible();
    await expect(page.getByTestId('access-openai')).toHaveCount(0);
    await expect(page.getByTestId('access-codex')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('access-auth-json').click();
    const input = page.getByTestId('codex-auth-json-input');
    await expect(input).toBeVisible();
    await expect(input).toHaveValue('');
    expect(await section.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await page.getByTestId('access-codex').click();
    await expect(input).toHaveCount(0);
    const transport = page.getByTestId('codex-transport');
    await transport.click();
    await page.getByRole('option', { name: 'WebSocket first, HTTP fallback', exact: true }).click();
    await expect(transport).toHaveText('WebSocket first, HTTP fallback');
    await expect(page.getByTestId('channel-editor').locator('[data-slot=dialog-title]')).toBeInViewport({ ratio: 0.98 });
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-websocket-preference.png') });
    await page.getByTestId('channel-editor-routing').click();
    const toggle = page.getByTestId('codex-search-only-toggle');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    const modelSelect = page.getByTestId('codex-search-model-select');
    await expect(modelSelect).toContainText('Follow request model');
    await modelSelect.click();
    await expect(page.getByRole('option', { name: 'gpt-5.5', exact: true })).toHaveCount(0);
    await page.getByRole('option', { name: 'gpt-6.3-astra', exact: true }).click();
    await expect(modelSelect).toContainText('gpt-6.3-astra');
    const imageToggle = page.getByTestId('codex-image-only-toggle');
    await imageToggle.click();
    await expect(page.getByTestId('channel-focus-models')).toHaveCount(0);
    await page.getByTestId('channel-editor-connect').click();
    await page.getByTestId('channel-fetch-models').click();
    await expect(page.getByTestId('channel-side-panel')).toBeVisible();
    expect((await page.getByTestId('channel-side-panel').boundingBox())!.width).toBeGreaterThan(280);
    await page.getByTestId('close-fetched-models').click();
    await expect(page.getByTestId('channel-editor-connect')).toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('channel-editor-routing').click();
    await expect(page.getByTestId('channel-editor-routing')).toHaveAttribute('aria-selected', 'true');
    const imageModel = page.getByTestId('codex-image-model-select');
    await imageModel.scrollIntoViewIfNeeded();
    await imageModel.click();
    await page.getByRole('option', { name: 'gpt-image-2.6-sunburst', exact: true }).click();
    await expect(imageModel).toContainText('gpt-image-2.6-sunburst');
    for (const tool of ['search', 'image']) {
      const label = page.getByTestId(`codex-${tool}-only-label`);
      const tip = page.getByTestId(`codex-${tool}-only-tip`);
      const tooltip = page.getByRole('tooltip');
      const minimum = width < 768 ? 32 : 24;
      await label.hover();
      await expect(tooltip).toHaveCount(0);
      await tip.hover();
      await expect(tooltip).toBeVisible();
      await expect(tooltip).toHaveText((await tip.getAttribute('aria-label'))!);
      const box = await tip.boundingBox();
      expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(minimum);
      // Moving diagonally to the viewport origin can cross the hoverable
      // explanation or another help button. Return to the adjacent label.
      await label.hover();
      await expect(tooltip).toHaveCount(0);
      await tip.focus();
      await expect(tooltip).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(page.getByTestId(`codex-${tool}-only-toggle`)).toBeFocused();
      await expect(tooltip).toHaveCount(0);
      const row = page.getByTestId(`codex-${tool}-only-setting`);
      expect(await row.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    }
    await expect(page.getByTestId('codex-tool-settings').locator('p')).toHaveCount(0);
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-search-model.png') });
    const policies = page.getByTestId('codex-policy-settings');
    await policies.scrollIntoViewIfNeeded();
    const searchPolicy = page.getByTestId('web-search-policy');
    const compactPolicy = page.getByTestId('remote-compaction-policy');
    const speed = page.getByTestId('codex-speed-policy');
    const imagePolicy = page.getByTestId('image-generation-policy');
    await speed.click();
    await page.getByTestId('codex-speed-policy-fast').click();
    await expect(speed).toContainText('Fast');
    await speed.click();
    await page.getByTestId('codex-speed-policy-ultrafast').click();
    await expect(speed).toContainText('Ultrafast');
    await expect(imagePolicy).toContainText('Native images');
    await expect(searchPolicy).toContainText('Native search');
    await searchPolicy.click();
    await expect(page.getByRole('menuitemradio')).toHaveCount(3);
    await page.keyboard.press('Escape');
    await expect(searchPolicy).toBeFocused();
    await compactPolicy.click();
    await expect(page.getByRole('menuitemradio')).toHaveCount(3);
    await page.keyboard.press('Escape');
    const rows = policies.locator(':scope > div');
    const sizes = await rows.evaluateAll((elements) => elements.map((element) => ({ width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height, overflow: element.scrollWidth > element.clientWidth + 1 })));
    expect(sizes).toHaveLength(6);
    expect(sizes.some((size) => size.overflow)).toBe(false);
    expect(sizes.every((size) => size.height < 100)).toBe(true);
    expect(await policies.evaluate((element) => element.getBoundingClientRect().height)).toBeLessThan(360);
    // Menu buttons share their grid column with the label at narrow
    // widths, and fill their own column at larger sizes.
    for (const button of [searchPolicy, compactPolicy]) {
      const bounds = await button.boundingBox();
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
      expect(bounds!.width).toBeLessThanOrEqual((await policies.boundingBox())!.width);
      expect(await button.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-channel.png') });
    await page.getByTestId('dark-theme').evaluate((element) => (element as HTMLButtonElement).click());
    await expect(page.locator('html')).toHaveClass(/dark/);
    const dialog = page.getByTestId('channel-editor');
    const background = () => dialog.evaluate(el => getComputedStyle(el).backgroundColor);
    const darkBackground = await background();
    expect(darkBackground).not.toBe('rgba(0, 0, 0, 0)');
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-channel-dark.png') });
    await page.getByTestId('codex-image-only-setting').scrollIntoViewIfNeeded();
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-tools-dark.png') });
    await page.getByTestId('channel-submit-button').click();
    await expect.poll(() => settings).toEqual([{ enabled: true, model: 'gpt-6.3-astra', image: true, imageModel: 'gpt-image-2.6-sunburst', speed: 'ultrafast', imagePolicy: 'native', policy: 'native' }]);
    expect(saved.supportedModels).toContain('gpt-image-2.6-sunburst');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByTestId('reopen-codex').click();
    await page.getByTestId('channel-editor-routing').click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await expect(modelSelect).toContainText('gpt-6.3-astra');
    await modelSelect.click();
    await page.getByRole('option', { name: 'Follow request model', exact: true }).click();
    await searchPolicy.scrollIntoViewIfNeeded();
    await searchPolicy.click();
    await page.getByTestId('web-search-policy-other_channels').click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expect(imageToggle).toHaveAttribute('aria-checked', 'true');
    await expect(imageModel).toContainText('gpt-image-2.6-sunburst');
    await expect(speed).toContainText('Ultrafast');
    await page.getByTestId('channel-submit-button').click();
    await expect.poll(() => settings).toEqual([{ enabled: true, model: 'gpt-6.3-astra', image: true, imageModel: 'gpt-image-2.6-sunburst', speed: 'ultrafast', imagePolicy: 'native', policy: 'native' }, { enabled: false, model: '', image: true, imageModel: 'gpt-image-2.6-sunburst', speed: 'ultrafast', imagePolicy: 'native', policy: 'other_channels' }]);
    expect(saved.supportedModels).toContain('gpt-image-2.6-sunburst');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByTestId('reopen-codex').click();
    await page.getByTestId('channel-editor-routing').click();
    await searchPolicy.scrollIntoViewIfNeeded();
    await expect(searchPolicy).toContainText('Other channels');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await page.getByTestId('zh-locale').evaluate((element) => (element as HTMLButtonElement).click());
    await expect(searchPolicy).toContainText('使用其他渠道');
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-channel-zh-dark.png') });
    await toggle.click();
    await page.getByTestId('codex-tool-settings').scrollIntoViewIfNeeded();
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-tools-zh-dark.png') });
    await page.getByTestId('light-theme').evaluate((element) => (element as HTMLButtonElement).click());
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await expect.poll(background).not.toBe(darkBackground);
    expect(await page.getByTestId('codex-image-only-label').evaluate(el =>
      getComputedStyle(el).color !== getComputedStyle(el.closest('[role=dialog]')!).backgroundColor)).toBe(true);
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-tools-zh-light.png') });
    await policies.scrollIntoViewIfNeeded();
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-policies-zh-light.png') });
    await speed.click();
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-speed-zh-light.png') });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('channel-focus-models')).toHaveCount(0);
    await page.getByTestId('channel-editor-connect').click();
    await page.getByTestId('channel-fetch-models').click();
    await expect(page.getByTestId('channel-side-panel')).toBeVisible();
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-fetched-models-zh-light.png') });
    await page.getByTestId('close-fetched-models').click();
    await expect(page.getByTestId('channel-editor-connect')).toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('channel-editor-routing').click();
    await expect(page.getByTestId('channel-editor-routing')).toHaveAttribute('aria-selected', 'true');
    await imagePolicy.click();
    await page.getByTestId('image-generation-policy-other_channels').click();
    await expect(imageToggle).toHaveAttribute('aria-checked', 'false');
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
  });
}

for (const width of [1280, 768, 390]) {
  test(`Quota reserve saves independently of dedicated workloads at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 1100 });
    let saved: Record<string, unknown> = {
      id: 'channel-preview', createdAt: '2026-10-17T00:00:00Z', updatedAt: '2026-10-17T00:00:00Z',
      name: 'Codex fixture', type: 'codex', status: 'enabled', baseURL: 'https://chatgpt.com/backend-api/codex#',
      credentials: { apiKey: JSON.stringify({ access_token: 'synthetic', refresh_token: 'synthetic' }) },
      policies: { codexMemory: 'normal', webSearch: 'auto' }, supportedModels: ['gpt-6.1-sol'], defaultTestModel: 'gpt-6.1-sol', settings: {},
    };
    await page.route('**/fixture/channel', (route) => route.fulfill({ json: saved }));
    await page.route('**/admin/graphql', async (route) => {
      const body = route.request().postDataJSON();
      if (body.operationName === 'UpdateChannel') {
        expect(body.variables.input).not.toHaveProperty('credentials');
        saved = { ...saved, ...body.variables.input };
        await route.fulfill({ json: { data: { updateChannel: saved } } });
      } else {
        await route.fulfill({ json: { data: { queryChannels: { edges: [{ node: saved, cursor: 'fixture' }], totalCount: 1, pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: 'fixture', endCursor: 'fixture' } }, allChannelTags: [], channelDisabledAPIKeys: [], proxyPresets: [] } } });
      }
    });
    await page.goto('/tests/interactions/codex-channel.html');
    await page.getByTestId('channel-editor-routing').click();
    const section = page.getByTestId('channel-quota-reserve');
    const enabled = page.getByTestId('quota-reserve-enabled');
    await enabled.click();
    await page.getByTestId('quota-reserve-fiveHourPercent').fill('90');
    await page.getByTestId('quota-reserve-sevenDayPercent').fill('85');
    await page.getByTestId('quota-reserve-action').click();
    await page.getByRole('option', { name: 'Keep selected tools', exact: true }).click();
    await page.getByTestId('quota-reserve-allowImage').click();
    await section.locator('label[for="quota-reserve-enabled"]').hover();
    await page.waitForTimeout(800);
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await page.getByTestId('quota-reserve-tip').hover();
    await expect(page.getByRole('tooltip')).toBeVisible();
    await page.mouse.move(0, 0, { steps: 12 });
    await page.getByTestId('channel-submit-button').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((saved.settings as Record<string, unknown>).quotaReserve).toEqual({ fiveHourPercent: 90, sevenDayPercent: 85, allowSearch: true, allowImage: false, allowMemory: true });
    expect((saved.policies as Record<string, unknown>).codexMemory).toBe('normal');
    await page.getByTestId('reopen-codex').click();
    await page.getByTestId('channel-editor-routing').click();
    await enabled.scrollIntoViewIfNeeded();
    await expect(enabled).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('quota-reserve-sevenDayPercent')).toHaveValue('85');
    await expect(page.getByTestId('quota-reserve-allowImage')).not.toBeChecked();
    await page.getByTestId('zh-locale').evaluate((element) => (element as HTMLButtonElement).click());
    expect(await section.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await section.scrollIntoViewIfNeeded();
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-quota-reserve-zh-light.png') });
    await page.getByTestId('dark-theme').evaluate((element) => (element as HTMLButtonElement).click());
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('codex-quota-reserve-zh-dark.png') });
    await page.getByTestId('quota-reserve-sevenDayPercent').fill('');
    await page.getByTestId('channel-submit-button').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((saved.settings as Record<string, unknown>).quotaReserve).toMatchObject({ sevenDayPercent: null });
    await page.getByTestId('reopen-codex').click();
    await page.getByTestId('channel-editor-routing').click();
    await enabled.click();
    await page.getByTestId('channel-submit-button').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((saved.settings as Record<string, unknown>).quotaReserve).toBeNull();
  });
}

for (const width of [320, 390, 820, 1320]) {
  test(`One draft, one-click model additions and pinned save at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 900 });
    const channel = {
      id: 'channel-preview', createdAt: '2026-10-17T00:00:00Z', updatedAt: '2026-10-17T00:00:00Z',
      name: 'Codex fixture', type: 'codex', status: 'enabled', baseURL: 'https://relay.example/v1',
      credentials: { apiKeys: ['synthetic-relay-key'] }, supportedModels: ['gpt-6-sol', 'gpt-5.5'],
      defaultTestModel: 'gpt-6-sol', settings: {},
    };
    let submitted: Record<string, unknown> | undefined;
    await page.route('**/admin/graphql', async (route) => {
      const { operationName, variables } = route.request().postDataJSON();
      if (operationName === 'FetchModels') {
        expect(variables.input.apiKey).toBeUndefined();
        expect(variables.input.channelID).toEqual(channel.id);
        return route.fulfill({ json: { data: { fetchModels: {
          models: [{ id: 'gpt-6-sol' }, { id: 'upstream-1' }], fallback: false, error: null,
        } } } });
      }
      if (operationName === 'UpdateChannel') {
        submitted = variables.input;
        return route.fulfill({ json: { data: { updateChannel: { ...channel, ...submitted } } } });
      }
      return route.fulfill({ json: { data: {
        queryChannels: { edges: [{ node: channel, cursor: 'fixture' }], totalCount: 1,
          pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: 'fixture', endCursor: 'fixture' } },
        allChannelTags: [], proxyPresets: [], channelDisabledAPIKeys: [],
      } } });
    });
    await page.goto('/tests/interactions/codex-channel.html?auth=third-party');
    const editor = page.getByTestId('channel-editor');
    const save = editor.getByTestId('channel-submit-button');
    const key = editor.getByTestId('channel-api-key-input');
    await expect(key).toBeEditable();
    await expect(key).toHaveValue('');
    await expect(editor.getByTestId('channel-saved-key')).toHaveCount(0);
    await expect(editor.locator('#channel-panel-connection')).toBeVisible();
    await expect(editor.locator('#channel-panel-models')).toBeVisible();
    await expect(editor.locator('#editor-page-routing')).toBeHidden();
    await expect(editor.getByRole('tab')).toHaveCount(5);
    await expect(save).toBeInViewport({ ratio: .98 });
    await editor.getByTestId('quick-model-gpt-6.3-astra').click();
    await expect(editor.getByTestId('channel-selected-models')).toContainText('gpt-6.3-astra');
    await editor.getByTestId('channel-undo-models').click();
    await expect(editor.getByTestId('channel-selected-models')).not.toContainText('gpt-6.3-astra');
    await editor.getByTestId('channel-fetch-models').click();
    const existing = editor.getByTestId('catalog-model-row').filter({ hasText: 'gpt-6-sol' });
    const added = editor.getByTestId('catalog-model-row').filter({ hasText: 'upstream-1' });
    await expect(existing.getByTestId('catalog-add-model')).toBeDisabled();
    await added.getByTestId('catalog-add-model').click();
    await expect(added.getByTestId('catalog-add-model')).toBeDisabled();
    await expect(save).toBeInViewport({ ratio: .98 });
    await save.click();
    await expect(editor).toBeHidden();
    expect(submitted?.supportedModels).toEqual(['gpt-6-sol', 'gpt-5.5', 'upstream-1']);
    expect(submitted).not.toHaveProperty('credentials');
  });
}

test('a stale catalog cannot overwrite the draft after credential or destination changes', async ({ page }) => {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/admin/graphql', async (route) => {
    const { operationName } = route.request().postDataJSON();
    if (operationName === 'FetchModels') {
      await wait;
      return route.fulfill({ json: { data: { fetchModels: { models: [{ id: 'stale' }], fallback: false } } } });
    }
    return route.fulfill({ json: { data: { allChannelTags: [], proxyPresets: [] } } });
  });
  await page.goto('/tests/interactions/codex-channel.html?auth=third-party');
  const editor = page.getByTestId('channel-editor');
  const fetchButton = editor.getByTestId('channel-fetch-models');
  const key = editor.getByTestId('channel-api-key-input');
  const request = page.waitForRequest((r) => r.url().endsWith('/admin/graphql') && r.postDataJSON()?.operationName === 'FetchModels');
  await fetchButton.click();
  await request;
  await key.fill('fixture-new-key');
  release();
  await expect(fetchButton).toBeEnabled();
  await expect(editor.getByTestId('channel-side-panel')).toBeHidden();
  await editor.getByTestId('channel-base-url-input').fill('https://other.example/v1');
  await expect(fetchButton).toBeDisabled();
  await expect(key).toHaveValue('');
  await editor.getByTestId('channel-submit-button').click();
  await expect(key).toHaveAttribute('aria-invalid', 'true');
  await key.fill('fixture-key-for-other-service');
  await expect(fetchButton).toBeEnabled();
});
