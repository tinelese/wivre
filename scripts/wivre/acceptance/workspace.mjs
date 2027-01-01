import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';
import { exerciseMotion } from './motion.mjs';

// The separate Go lifecycle test verifies the single-use exchange. Here the
// browser receives the same session keys in a fresh, isolated profile. This
// fixture is an English account on a Chinese OS, including the upgrade case.
export async function exerciseWorkspace(browser, base, token, output, routeFixture, desktopLabel = false) {
  const dest = resolve(output, '../evidence');
  mkdirSync(dest, { recursive: true, mode: 0o700 });
  const report = [];
  const context = await browser.newContext({
    locale: 'zh-CN', colorScheme: 'dark', reducedMotion: 'reduce', viewport: { width: 1440, height: 900 },
  });
  await context.route('**/*', routeFixture);
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const updateChecks = [];
  let feed = 'empty';
  await page.route('**/admin/graphql', async route => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    const { operationName, variables } = request.postDataJSON();
    if (operationName !== 'CheckForUpdate') return route.fallback();
    updateChecks.push(variables?.includeBeta);
    if (feed === 'offline') return route.fulfill({ json: { errors: [{ message: 'GitHub unavailable' }] } });
    const latestVersion = feed === 'empty' ? '' : 'v1.0.0-beta210';
    return route.fulfill({ json: { data: { checkForUpdate: {
      currentVersion: 'v1.0.0-beta30', latestVersion, hasUpdate: feed === 'new',
      // No remote server can redirect a link outside Wivre.
      releaseUrl: 'https://example.invalid/untrusted',
    } } } });
  });
  const faults = [];
  const diagnostics = [];
  const recordFault = message => {
    const match = message.match(/(?:NotFoundError|removeChild|insertBefore|ReferenceError|TypeError|Minified React error #\d+|Cannot read properties of [a-z]+|maximum update depth exceeded)/i);
    if (match) diagnostics.push(match[0]);
  };
  page.on('console', m => { if (m.type() === 'error') recordFault(m.text()); });
  page.on('pageerror', e => faults.push(e.name));
  const shot = async name => {
    await page.waitForTimeout(320);
    await page.screenshot({ path: join(dest, 'workspace-' + name + '.png'), animations: 'disabled' });
  };
  async function checkWindowsTitleBar() {
    const viewport = page.viewportSize();
    await page.evaluate(() => document.documentElement.style.setProperty('--wivre-right','138px'));
    try {
      for (const width of [600,700,768,820,976,1024,1180,1320,1440,1920]) {
        await page.setViewportSize({width, height:760});
        await page.waitForTimeout(150);
        const result = await page.locator('.wivre-native-drag-zone').evaluate(zone => {
          const box=zone.getBoundingClientRect();
          const header=zone.closest('header');
          const overlaps=[...header.querySelectorAll('a,button,input')].some(node => {
            const r=node.getBoundingClientRect();
            return r.width>0 && (r.left<box.right && r.right>box.left || r.right>innerWidth-138+1);
          });
          return {left:box.left,right:box.right,top:box.top,bottom:box.bottom,overlaps};
        });
        assert.ok(result.left<=width*.33 && result.right>=width*.5+12 && result.top<=29 && result.bottom>=29,
          'Windows title grip misses one-third or centre at '+width+': '+JSON.stringify(result));
        assert.equal(result.overlaps,false,'Windows controls overlap the drag grip or caption at '+width);
      }
    } finally {
      await page.evaluate(() => document.documentElement.style.removeProperty('--wivre-right'));
      await page.setViewportSize(viewport);
    }
  }
  const root = page.locator('.wivre-directory');
  const grid = root.locator('[data-route]');
  const readRoutes = () => grid.evaluateAll(els => els.map(el => el.dataset.route).sort());
  const record = async (name, runAxe = false) => {
    await shot(name);
    const metrics = await page.evaluate(() => {
      const header = document.querySelector('header.wivre-native-titlebar');
      const dialog = document.querySelector('[role=dialog]');
      const list = dialog?.querySelector('[cmdk-list]');
      return {
        width: innerWidth,
        headerHeight: header?.offsetHeight,
        dragZone: (() => {
          const zone=header?.querySelector('.wivre-native-drag-zone');
          if (!zone) return null;
          const z=zone.getBoundingClientRect();
          const overlap=[...header.querySelectorAll('button,a,input,[role=button]')].some(el=>{
            const r=el.getBoundingClientRect();
            return r.width>0&&z.width>0&&r.left<z.right&&r.right>z.left;
          });
          return {width:z.width,height:z.height,overlap};
        })(),
        overflow: Math.max(...[document.documentElement, header, dialog, list].filter(Boolean).map(el => el.scrollWidth - el.clientWidth)),
        contentOverflow: Math.max(0, document.querySelector('#content')?.scrollWidth - document.querySelector('#content')?.clientWidth),
        listHeight: list?.clientHeight,
        rawKeys: document.body.innerText.match(/\b(?:workspaceMode|sidebar|command|settings\.nav)\.[a-zA-Z.]+/g) ?? [],
        dialogs: document.querySelectorAll('[role=dialog]').length,
        featureControls: document.querySelectorAll('[data-testid=feature-navigator]').length,
        featureLabelVisible: [...document.querySelectorAll('[data-testid=feature-navigator]')].some(button => {
          const label = button.querySelector('span');
          return !!label && label.getClientRects().length > 0;
        }),
      };
    });
    if (runAxe) {
      await page.addScriptTag({ path: resolve(process.env.WIVRE_AXE_SOURCE) });
      const results = await page.evaluate(async () => {
        const check = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
          resultTypes: ['violations'],
        });
        return check.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }));
      });
      metrics.violations = results;
    }
    report.push({ name, ...metrics });
    writeFileSync(join(dest, 'workspace.json'), JSON.stringify(report, null, 2));
    assert.ok(metrics.overflow <= 1, name + ' horizontal overflow ' + metrics.overflow);
    assert.ok(metrics.contentOverflow <= 1, name + ' content overflow ' + metrics.contentOverflow);
    assert.ok(metrics.headerHeight <= 58, name + ' header height');
    if (name.startsWith('layout-') || name === 'explicit-en') {
      assert.ok(metrics.dragZone?.width >= (metrics.width >= 768 ? 136 : 16) && metrics.dragZone.height >= 54, name + ' desktop drag area');
      assert.equal(metrics.dragZone.overlap, false, name + ' desktop drag area covers controls');
    }
    assert.deepEqual(metrics.rawKeys, [], name + ' raw i18n keys');
    assert.ok(metrics.dialogs <= 1, name + ' stacked dialogs');
    assert.equal(metrics.featureControls, 1, name + ' should expose one direct All Features entry');
    if (name === 'layout-1440') assert.equal(metrics.featureLabelVisible, true, 'desktop feature entry label on expanded sidebar');
    if (metrics.listHeight !== undefined) assert.ok(metrics.listHeight >= 112, name + ' empty tool list');
  };
  try {
    await page.goto(base + '/sign-in', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('sign-in-email').waitFor();
    await page.evaluate(value => {
      sessionStorage.setItem('wivre:/studio:access_token', value);
      sessionStorage.setItem('wivre:/studio:device_session', '1');
    }, token);
    await page.goto(base + '/');
    await expect(page.getByTestId('mode-personal')).toContainText('个人版');
    await expect(page.getByTestId('mode-team')).toContainText('团队版');
    await record('first-zh', true);
    await page.getByTestId('mode-personal').click();
    await expect(page.getByTestId('device-continue')).toHaveText('用本机身份继续');
    await record('identity-zh', true);
    await page.getByTestId('device-continue').click();
    await page.getByTestId('device-continue').waitFor({ state: 'hidden' });
    await page.reload();
    await page.locator('#content').waitFor();
    await expect(page.getByTestId('mode-personal')).toHaveCount(0);
    const switchMode = async (target = page.url()) => {
      await page.goto(base + '/settings/display');
      const control = page.getByTestId('workspace-mode');
      const old = await control.getAttribute('data-current-mode');
      await control.click();
      await expect(control).toHaveAttribute('data-current-mode', old === 'team' ? 'personal' : 'team');
      await page.goto(target);
    };
    await expect(page.locator('header [data-testid=workspace-mode]')).toHaveCount(0);
    const personalHome = page.getByTestId('personal-overview');
    const teamHome = page.getByTestId('team-overview');
    await expect(personalHome).toBeVisible();
    await expect(personalHome.getByTestId('home-key')).toHaveAttribute('href', /api-keys#new-key$/);
    await expect(page.getByTestId('team-actions')).toHaveCount(0);
    await expect(page.getByTestId('team-project-usage')).toHaveCount(0);
    await record('personal-zh', true);
    const loadingBar = page.locator('.wivre-magma');
    await expect(loadingBar).toHaveCSS('animation-name', 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(loadingBar).toHaveCSS('animation-name', 'magma-progress');
    const startPosition = await loadingBar.evaluate(el => getComputedStyle(el).backgroundPositionX);
    await expect.poll(() => loadingBar.evaluate(el => getComputedStyle(el).backgroundPositionX)).not.toBe(startPosition);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(loadingBar).toHaveCSS('animation-name', 'none');
    await personalHome.click({button:'right',position:{x:2,y:2}});
    await expect(page.getByTestId('workspace-menu').getByText('刷新')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('workspace-menu')).toHaveCount(0);
    const inline = page.getByTestId('inline-presets');
    await expect(inline).toBeVisible();
    await expect(personalHome.getByRole('button', { name: '接入客户端' })).toHaveCount(0);
    await expect(inline.getByRole('tab')).toHaveCount(6);
    {
      await inline.getByRole('tab', { name: 'cURL' }).click();
      await expect(inline.locator('code')).toContainText('/studio/v1/models');
      await inline.getByRole('tab', { name: 'OpenAI SDK' }).click();
      await expect(inline.locator('code')).toContainText('WIVRE_API_KEY');
    }
    await switchMode();
    await expect(teamHome).toBeVisible();
    await expect(personalHome).toHaveCount(0);
    await expect(page.getByTestId('team-project-usage')).toBeVisible();
    await expect(page.getByTestId('team-actions').locator('a[href$="/project/users"]')).toBeVisible();
    await expect(teamHome.getByTestId('home-member')).toHaveAttribute('href', /users#new-member$/);
    await expect(page.getByTestId('team-actions').locator('button[aria-pressed=true]')).toHaveCount(1);
    await record('team-zh', true);
    await checkWindowsTitleBar();
    if (desktopLabel) {
      const { reviewSidebar } = await import('./sidebar.mjs');
      await reviewSidebar(page, dest);
    }
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const projectLabel = page.locator('.wivre-scope-project > :last-child');
    await expect(projectLabel).toBeVisible();
    await expect(projectLabel).toHaveCSS('opacity', '1');
    for (const collapse of [true, false]) {
      const frames = await projectLabel.evaluate(async label => {
        const before = performance.now(), samples = [];
        const read = () => {
          const box = label.getBoundingClientRect(), style = getComputedStyle(label);
          samples.push({width:box.width, top:box.top, text:label.textContent, visible:label.isConnected,
            opacity:style.visibility==='hidden' ? 0 : Number(style.opacity)});
        };
        read();
        document.querySelector('[data-slot=sidebar-trigger]').click();
        do {
          await new Promise(resolve => requestAnimationFrame(resolve));
          read();
        } while (performance.now()-before < 500);
        return samples;
      });
      assert.ok(frames[0].text && frames.length > 1);
      assert.equal(frames.at(-1).opacity, collapse ? 0 : 1);
      for (const [i,sample] of frames.entries()) {
        assert.ok(sample.visible && sample.text===frames[0].text, 'project label remounted');
        assert.ok(Math.abs(sample.width-frames[0].width)<1 && Math.abs(sample.top-frames[0].top)<1, 'project label moved');
        if (i) assert.ok((collapse ? -1 : 1)*(sample.opacity-frames[i-1].opacity)>=-.005, 'project label flashed');
      }
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    console.log('PASS project label position, width and monotonic opacity through sidebar transitions');
    await teamHome.locator('.wivre-lenses button').last().click();
    await expect(page.getByTestId('team-actions')).toBeHidden();
    await expect(page.getByTestId('dashboard-today')).toBeVisible();
    await teamHome.locator('.wivre-lenses button').first().click();
    await expect(page.getByTestId('team-actions')).toBeVisible();
    await page.goto(base + '/projects');
    const teamRoutes = page.getByTestId('task-navigation');
    await expect(teamRoutes.getByRole('link')).toHaveCount(3);
    await teamRoutes.locator('a[href$="/project/users"]').click();
    await expect(teamRoutes.locator('a[aria-current=page]')).toHaveAttribute('href', /project\/users$/);
    await page.goBack();
    await page.waitForURL(base + '/projects');
    await expect(page.locator('#content').locator('h1')).toBeVisible();
    await switchMode(base + '/');
    await page.waitForURL(base + '/');
    await expect(personalHome).toBeVisible();
    await expect(page.getByTestId('team-actions')).toHaveCount(0);
    await switchMode();
    await expect(teamHome).toBeVisible();
    await page.goto(base + '/system');
    await page.locator('[data-testid=system-categories] a[href$="/system/integrations?tab=webhook"]').click();
    await page.waitForURL(base + '/system/integrations?tab=webhook');
    await page.locator('[data-value=claude-code]').click();
    await page.waitForURL(base + '/system/integrations?tab=claude-code');
    await page.locator('.setting-subpages a[href$="tab=codex"]').click();
    await page.waitForURL(base + '/system/integrations?tab=codex');
    await expect(page.getByTestId('system-categories').locator('a[aria-current=page]')).toHaveCount(1);
    await page.goBack();
    await page.waitForURL(base + '/system/integrations?tab=claude-code');
    await expect(page.locator('[data-value=claude-code]')).toHaveAttribute('aria-current', 'page');
    await page.goBack();
    await page.waitForURL(base + '/system/integrations?tab=webhook');
    await expect(page.locator('[data-value=webhook]')).toHaveAttribute('aria-current', 'page');
    await page.goBack();
    await page.waitForURL(base + '/system');
    await expect(page.getByTestId('system-categories').locator('a[aria-current=page]')).toHaveCount(1);
    await expect(page.getByTestId('regional-preview')).toBeVisible();
    await expect(page.getByTestId('system-categories').getByRole('link')).toHaveCount(15);
    await shot('settings-index');
    await page.getByTestId('settings-find').fill('压缩');
    const settingsMatches = page.getByTestId('settings-results').getByRole('link');
    await expect(settingsMatches).toHaveCount(1);
    await settingsMatches.click();
    await page.waitForURL(base + '/system/operations?tab=storage');
    await expect(page.locator('[data-value=storage]')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('storage-summary')).toBeVisible();
    await shot('storage');
    const previousSize = page.viewportSize();
    await page.setViewportSize({width:1280,height:590});
    const tree = page.locator('.settings-tree');
    await expect(tree).toBeVisible();
    await tree.evaluate(el => { el.scrollTop = 160; });
    const treePosition = () => tree.evaluate(el => [el.scrollTop, el.clientHeight, el.getBoundingClientRect().y]);
    const beforeTask = await treePosition();
    assert.ok(beforeTask[0] > 0, 'settings menu must be independently scrollable');
    for (const key of ['cleanup', 'location', 'record']) {
      const task = page.getByTestId('storage-task-' + key);
      await task.click();
      await expect(task).toHaveAttribute('aria-pressed', 'true');
      await page.waitForTimeout(220);
      assert.deepEqual(await treePosition(), beforeTask, 'first-level settings shifted on ' + key);
    }
    console.log('PASS record, cleanup and location preserve first-level menu scroll and geometry');
    await page.setViewportSize(previousSize);
    await page.emulateMedia({ forcedColors:'active' });
    try {
      const recordButton = page.getByTestId('storage-task-record');
      const cleanButton = page.getByTestId('storage-task-cleanup');
      const placeButton = page.getByTestId('storage-task-location');
      const taskRegion = page.locator('#storage-task-content');
      const taskSelected = async (element, name) => {
        await expect(element).toHaveAttribute('aria-pressed', 'true');
        await expect(element).toHaveAttribute('aria-controls', 'storage-task-content');
        await expect(taskRegion).toHaveAccessibleName(name);
        // Read all three buttons in one rendered frame, including the one
        // that just lost selection. Their colors must not fade through each other.
        const buttons = await element.evaluate(async el => {
          await new Promise(resolve => requestAnimationFrame(resolve));
          return Array.from(el.parentElement.querySelectorAll('button'),button => {
            const css = getComputedStyle(button);
            return {target:button===el,pressed:button.getAttribute('aria-pressed'),paper:css.backgroundColor,
              ink:css.color,duration:css.transitionDuration};
          });
        });
        const selected = buttons.find(v => v.target);
        assert.equal(buttons.length,3);
        assert.equal(buttons.filter(v => v.pressed==='true').length,1);
        assert.ok(buttons.every(v => v.paper !== v.ink && (v.target || v.paper !== selected.paper) && v.duration==='0s'),
          'Unexpected task ink, background or transition in system colors ' + JSON.stringify(buttons));
      };
      await taskSelected(recordButton, '记录');
      const chunks = page.locator('#storage-policy-store-chunks');
      await expect(chunks).toBeEnabled();
      await expect(chunks).toHaveAccessibleDescription(/.+/);
      const switchState = async () => {
        const state = await chunks.evaluate(el => {
          const thumb = el.querySelector('[data-slot=switch-thumb]');
          return {checked:el.getAttribute('aria-checked'),
            left:thumb.getBoundingClientRect().x-el.getBoundingClientRect().x,
            track:getComputedStyle(el).backgroundColor, knob:getComputedStyle(thumb).backgroundColor};
        });
        assert.notEqual(state.track,state.knob,'Switch thumb blends into its track ' + JSON.stringify(state));
        return state;
      };
      const originalSwitch = await switchState();
      await chunks.press('Space');
      await expect(chunks).not.toHaveAttribute('aria-checked',originalSwitch.checked);
      const changedSwitch = await switchState();
      assert.ok(Math.abs(changedSwitch.left-originalSwitch.left)>4,'Thumb did not move');
      assert.equal(changedSwitch.track,originalSwitch.knob,'Track did not invert');
      assert.equal(changedSwitch.knob,originalSwitch.track,'Thumb did not invert');
      await chunks.press('Space');
      await expect(chunks).toHaveAttribute('aria-checked',originalSwitch.checked);
      assert.deepEqual(await switchState(),originalSwitch);
      await expect(page.getByTestId('storage-policy-save')).toBeHidden();
      await recordButton.focus();
      await page.keyboard.press('Tab');
      await expect(cleanButton).toBeFocused();
      await expect(cleanButton).toHaveCSS('outline-style', 'dashed');
      await record('storage-contrast',true);
      await page.keyboard.press('Space');
      await taskSelected(cleanButton, '清理');
      await expect(page.locator('#storage-retention')).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(placeButton).toBeFocused();
      await page.keyboard.press('Enter');
      await taskSelected(placeButton, '位置');
      await expect(page.locator('#storage-destination')).toBeVisible();
      await recordButton.press('Enter');
      await taskSelected(recordButton, '记录');
      console.log('PASS system colors, switch states, keyboard focus, storage tasks and descriptions');
    } catch (error) {
      await shot('storage-contrast-failed');
      throw error;
    } finally {
      await page.emulateMedia({forcedColors:'none'});
    }
    // Reload to repeat the first-visit, lazy location check on a phone.
    await page.setViewportSize({ width: 360, height: 780 });
    await page.reload();
    await expect(page.getByTestId('storage-summary')).toBeVisible();
    await expect(page.getByTestId('settings-find')).toBeHidden();
    await shot('storage-phone');
    const disk = page.getByTestId('storage-summary');
    await expect(disk.locator('dl')).toBeVisible();
    await expect(disk.locator('dl dd')).toHaveCount(6);
    await expect(disk.locator('summary')).toHaveCount(0);
    await expect(page.locator('#default-data-storage')).toHaveCount(0);
    await page.getByTestId('storage-task-location').click();
    for (const task of ['destination','video']) await expect(page.locator('#storage-' + task)).toBeVisible();
    await page.getByTestId('storage-task-record').click();
    const mode = page.locator('#storage-optimization-mode');
    const original = await mode.getAttribute('data-mode');
    await mode.click();
    await page.getByTestId(original==='speed'?'mode-balanced':'mode-speed').click();
    await expect(page.getByTestId('storage-policy-save')).toBeEnabled();
    await page.getByTestId('storage-task-cleanup').click();
    await expect(page.locator('#storage-retention')).toBeVisible();
    await page.locator('#storage-retention').scrollIntoViewIfNeeded();
    await shot('storage-cleanup-phone');
    await page.locator('#storage-policy .wivre-settings-save button').first().click();
    await page.getByTestId('storage-task-record').click();
    await expect(mode).toHaveAttribute('data-mode',original);
    await expect(page.getByTestId('storage-policy-save')).toBeHidden();
    await page.getByTestId('storage-task-cleanup').click();
    await page.locator('#storage-policy button[data-testid=cleanup-start]').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('checkbox',{checked:true})).toHaveCount(0);
    await dialog.locator('#manual-cleanup-request_payloads').click();
    await expect(dialog.getByRole('spinbutton')).not.toHaveValue('0');
    await dialog.getByTestId('cleanup-review').click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm.getByTestId('cleanup-summary')).toHaveCount(1);
    await expect(confirm.locator('#manual-cleanup-confirmation')).toHaveValue('');
    await expect(confirm.getByTestId('cleanup-submit')).toBeDisabled();
    await shot('cleanup-confirm');
    await page.keyboard.press('Escape');
    await expect(confirm).toHaveCount(0);
    await page.getByTestId('storage-task-record').click();
    await page.goto(base + '/system/requests?tab=retry');
    await expect(page.locator('#retry-enabled')).toBeVisible();
    await expect(page.locator('summary.wivre-policy-heading')).toHaveCount(2);
    await shot('retry-desktop');
    const delay = page.locator('#retry-delay');
    if (await delay.count()) {
      await delay.fill('');
      await expect(delay).toHaveValue('');
      assert.equal(await delay.evaluate(input=>input.validity.valueMissing),true);
      await page.locator('.wivre-settings-save button[type=button]').click();
      await expect(delay).not.toHaveValue('');
    }
    const retryEnabled = page.locator('#retry-enabled');
    const retryBefore = (await retryEnabled.getAttribute('aria-checked')) === 'true';
    await retryEnabled.click();
    await expect(retryEnabled).toHaveAttribute('aria-checked', String(!retryBefore));
    await page.locator('.wivre-settings-save button[type=button]').click();
    await expect(retryEnabled).toHaveAttribute('aria-checked', String(retryBefore));
    await page.setViewportSize({width: 390, height: 844});
    await shot('retry-phone');
    await page.setViewportSize({width: 1440, height: 900});
    await page.goto(base + '/system');
    await expect(page.getByTestId('system-categories').getByRole('link')).toHaveCount(15);
    const directory = page.getByTestId('system-categories');
    await expect(directory.locator('section')).toHaveCount(4);
    const allSettingsRoutes = await directory.locator('a[href*="/system"]').evaluateAll(links=>links.map(a=>a.href));
    allSettingsRoutes.push(base+'/system?tab=brand',base+'/system/integrations?tab=codex');
    assert.equal(new Set(allSettingsRoutes).size,14);
    for (const key of ['profile','appearance','display','notifications']) {
      await page.goto(base+'/settings/'+key);
      await expect(page.locator('#preference-title')).toBeVisible();
      await expect(page.locator('.wivre-preference-heading > :not(h1)')).toHaveCount(0);
      await record('preferences-'+key,true);
      await expect(page.locator('.wivre-swatches,.wivre-font-setting')).toHaveCount(0);
      if (key === 'appearance') await exerciseMotion(page, base);
      if (key === 'profile') {
        const profile = page.locator('.wivre-profile');
        const first = profile.locator('input[autocomplete=given-name]');
        const last = profile.locator('input[autocomplete=family-name]');
        await expect(first).toBeVisible();
        await expect(last).toBeVisible();
        const saved = await first.inputValue();
        await first.fill('Draft');
        await profile.locator('.wivre-settings-save button[type=button]').click();
        await expect(first).toHaveValue(saved);
        await expect(profile.locator('.wivre-settings-save')).toHaveCount(0);
        await page.getByTestId('avatar-upload').setInputFiles(resolve('frontend/public/wivre-mark.png'));
        await expect(profile.locator('img')).toBeVisible();
        await profile.locator('.wivre-settings-save button[type=button]').click();
        await expect(profile.locator('.wivre-settings-save')).toHaveCount(0);
        await expect(profile.locator('img')).toHaveCount(0);
        await page.setViewportSize({width:320,height:760});
        await record('profile-phone',true);
        await page.setViewportSize({width:1440,height:900});
      }
    }
    for (const route of allSettingsRoutes) {
      const parsed = new URL(route);
      const key = parsed.searchParams.get('tab') ?? parsed.pathname.split('/').at(-1) ?? 'general';
      await page.goto(route);
      await expect(page.locator('#system-title')).toBeVisible();
      await expect(page.locator('.wivre-settings-pane > header > :not(h1,nav)')).toHaveCount(0);
      await record('settings-' + key + '-desktop', true);
      await page.setViewportSize({width: 390, height: 844});
      await record('settings-' + key + '-phone', true);
      if (key === 'about') {
        const manual = page.getByTestId('check-update');
        const filter = page.locator('#include-beta-releases');
        const output = page.getByTestId('update-result');
        const links = page.locator('.wivre-setting-links a');
        const repository = 'https://github.com/tinelese/wivre';
        const stable = /没有正式版|No stable release/;
        const track = await page.locator('meta[name="wivre-release-track"]').count() > 0;
        await expect(manual).toBeEnabled();
        await expect(filter).toBeChecked({checked:track});
        await expect(links).toHaveCount(4);
        const hrefs = await links.evaluateAll(list=>list.map(a => a.href));
        assert.equal(hrefs[0],repository);
        assert.equal(hrefs[1],repository+'/releases');
        assert.match(hrefs[2],/^https:\/\/github\.com\/tinelese\/wivre\/blob\/main\/docs\/(?:en|zh)\/index\.md$/);
        assert.equal(hrefs[3],repository+'/issues/new/choose');
        await expect(links.first()).toHaveAttribute('target','_blank');
        const passive = updateChecks.length;
        assert.ok(passive>0 && updateChecks.every(v=>v===track),'unexpected passive check track');
        // Change the release track without firing an HTTP request.
        if(track) await filter.click();
        await expect(filter).not.toBeChecked();
        await page.waitForTimeout(230);
        assert.equal(updateChecks.length,passive);
        await manual.click();
        await expect(output).toContainText(stable);
        // Simulate the native shell and keep all external navigation offline.
        await page.evaluate(()=>{window.__WIVRE_VIEW__=true});
        await filter.click();
        await expect(filter).toBeChecked();
        await expect(output).toBeEmpty();
        await manual.click();
        await expect(output).toContainText(/没有公开发布|No public releases/);
        await shot('updates-empty');
        feed='offline';
        await manual.click();
        await expect(output).toContainText(/未能获取发布版本|Release information is unavailable/);
        feed='new';
        await manual.click();
        const news = output.locator('a');
        await expect(news).toHaveAttribute('href',repository+'/releases/tag/v1.0.0-beta210');
        await expect(news).toHaveAttribute('target','_self');
        const activeTab=page.url();
        const opened=[];
        const accept = route=>{opened.push(route.request().url());return route.fulfill({ status:204 })};
        await page.route('https://github.com/**',accept);
        await shot('updates-new');
        for (const a of [news,...await links.all()]) {
          await expect(a).toHaveAttribute('target','_self');
          const wanted=await a.getAttribute('href');
          await Promise.all([page.waitForRequest(wanted),a.click()]);
          await expect.poll(()=>opened.at(-1)).toBe(wanted);
          assert.equal(page.url(),activeTab);
        }
        await page.unroute('https://github.com/**',accept);
        assert.deepEqual(updateChecks.slice(passive),[false,true,true,true]);
        writeFileSync(join(dest,'release-navigation.json'),JSON.stringify({passive,track,checks:updateChecks.slice(passive),opened}));
        feed='empty';
        await page.evaluate(()=>{delete window.__WIVRE_VIEW__});
        if (!track) await filter.click();
        await page.locator('.wivre-about summary').click();
        await expect(page.locator('.wivre-about-list')).toBeVisible();
        await page.locator('.wivre-about summary').click();
      }
      if (key === 'quota') {
        // This instance has no provider account. Exercise draft protection
        // with the routing policy, which is still configurable before login.
        await expect(page.getByTestId('provider-quota-empty')).toBeVisible();
        await expect(page.locator('#provider-quota-collection-enabled')).toHaveCount(0);
        const mode = page.locator('#quota-routing-default-mode');
        const initial = await mode.innerText();
        await mode.click();
        const other = page.getByRole('option').filter({ hasNotText: initial }).first();
        const changed = await other.innerText();
        await other.click();
        await page.getByTestId('settings-directory').click();
        await page.locator('[data-value=retry]').click();
        const prompt = page.getByRole('alertdialog');
        await expect(prompt).toBeVisible();
        await prompt.getByRole('button').first().click();
        await expect(prompt).toBeHidden();
        if (await page.getByTestId('settings-find').isVisible()) await page.getByTestId('settings-directory').click();
        await expect(mode).toHaveText(changed);
        await page.locator('.wivre-settings-save:visible button[type=button]').click();
        await expect(mode).toHaveText(initial);
      }
      if (key === 'brand') {
        const name = page.locator('#brand-name');
        await expect(name).toBeVisible();
        const originalName = await name.inputValue();
        await name.fill('Studio 15');
        await expect(page.getByTestId('identity-preview').locator('strong')).toHaveText('Studio 15');
        await page.locator('.wivre-identity .wivre-settings-save button').first().click();
        await expect(name).toHaveValue(originalName);
      }
      if (key === 'security') {
        const control = page.locator('#show-request-log-ip-ban-icon');
        await expect(control).toBeEnabled();
        const before = await control.getAttribute('aria-checked');
        await control.click();
        await page.locator('.wivre-access .wivre-settings-save button').first().click();
        await expect(control).toHaveAttribute('aria-checked', before);
        await expect(page.locator('.wivre-access .wivre-settings-save')).toHaveCount(0);
      }
      if (key === 'backup') {
        for (const task of ['autoBackup', 'restore', 'backup']) {
          await page.getByTestId('backup-task-' + task).click();
          await expect(page.locator('#backup-' + task)).toBeVisible();
          await expect(page.locator('.wivre-backup [data-slot=card]:visible')).toHaveCount(1);
          if (task === 'restore') {
            const policies = page.locator('[id$="-conflict-strategy"]');
            await expect(policies).toHaveCount(4);
            for (const policy of await policies.all()) await expect(policy).toHaveAccessibleName(/.+/);
          }
          await record('backup-task-' + task + '-phone', true);
          await page.setViewportSize({width:1440,height:900});
          await record('backup-task-' + task + '-desktop', true);
          await page.setViewportSize({width:390,height:844});
        }
      }
      if (key === 'storage') {
        const quick = page.getByTestId('mobile-settings-quick');
        await expect(quick.getByTestId('settings-directory')).toHaveAttribute('aria-expanded','false');
        for (const width of [320,360,390,768]) {
          await page.setViewportSize({width,height:844});
          await expect(quick).toBeVisible();
          assert.ok(await quick.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.clientHeight <= 120));
        }
        await page.setViewportSize({width:390,height:844});
        await quick.getByTestId('settings-directory').click();
        await expect(page.locator('[data-value=retry]')).toBeVisible();
        await page.locator('[data-value=retry]').click();
        await page.waitForURL(base + '/system/requests?tab=retry');
        await expect(page.locator('[data-value=retry]')).toHaveAttribute('aria-current', 'page');
      }
      await page.setViewportSize({width: 1440, height: 900});
    }
    await page.goto(base + '/system');
    await page.setViewportSize({width: 390, height: 844});
    await page.getByTestId('settings-directory').click();
    await page.getByTestId('settings-find').fill('Claude Code');
    await expect(settingsMatches).toHaveCount(1);
    await page.getByTestId('settings-find').press('Escape');
    await expect(page.getByTestId('settings-results')).toHaveCount(0);
    await page.getByTestId('settings-find').fill('Codex');
    await page.getByTestId('settings-find').press('Enter');
    await page.waitForURL(base + '/system/integrations?tab=codex');
    await expect(page.getByTestId('system-categories').locator('a[aria-current=page]')).toHaveCount(1);
    await expect(page.getByTestId('settings-directory')).toHaveAttribute('aria-expanded', 'false');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base + '/');
    await expect(teamHome).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await record('team-mobile', true);
    await switchMode();
    await expect(personalHome).toBeVisible();
    await record('personal-mobile', true);
    await page.emulateMedia({ colorScheme: 'light' });
    await record('personal-day', true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.keyboard.press('Control+k');
    await expect(root).toHaveCount(1);
    await expect(root.locator('[data-route="/channels"]')).toBeVisible();
    const personal = await readRoutes();
    const admin = ['/roles', '/users', '/projects', '/project/users', '/project/roles'];
    assert.ok(admin.every(path => !personal.includes(path)), 'personal mode retained a team shortcut');
    for (const path of ['/channels', '/models', '/project/api-keys', '/project/requests', '/project/playground', '/plugins', '/settings/profile']) {
      assert.ok(personal.includes(path), 'missing feature ' + path);
    }
    await expect(root.getByTestId('edit-favorites')).toHaveCount(0);
    await record('tools-personal-zh', true);
    const frequent = root.getByTestId('favorite-routes');
    const learnedHome = frequent.locator('[data-frequent-route="/"]');
    await expect(learnedHome).toBeVisible();
    assert.ok(await frequent.locator('[data-frequent-route]').count() <= 4);
    await learnedHome.hover();
    const removeHome = learnedHome.getByRole('button', {name: '从常用移除 概览'});
    await expect(removeHome).toHaveCSS('opacity','1');
    await removeHome.click();
    await expect(learnedHome).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.reload();
    await expect(personalHome).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(root.locator('[data-route="/channels"]')).toBeVisible();
    await expect(learnedHome).toHaveCount(0);
    console.log('PASS learned routes, hover dismissal across reload, motion and reduced motion');
    await root.locator('input').fill('channels');
    await root.locator('[data-route="/channels"]').click();
    await page.waitForURL(base + '/channels');
    await expect(root).toHaveCount(0);
    await expect(page.locator('#content')).toContainText('管理 AI 模型渠道', {timeout:12000});
    await switchMode();
    await expect(page.getByTestId('channel-filters')).toBeAttached();
    let desktop;
    for (const [width, height] of [[1440,900], [1024,768], [820,600], [390,844], [320,568]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(450);
      await record('layout-' + width);
      if (width >= 768) await page.keyboard.press('Control+k');
      else await page.locator('nav.wivre-glass button[aria-haspopup=dialog]').click();
      await expect(root.locator('[data-route="/users"]')).toBeVisible();
      await record('tools-team-' + width, true);
      if (width === 390 || width === 1440) {
        await root.getByRole('button', {name:'项目与权限'}).click();
        assert.deepEqual(await readRoutes(), [...admin].sort());
        await root.locator('input').fill('channels');
        await expect(root.locator('[data-route="/channels"]')).toBeVisible();
        await root.locator('input').fill('');
        await root.getByRole('button', {name:'全部',exact:true}).click();
        await expect(root.locator('[data-route="/channels"]')).toBeVisible();
      }
      const paths = await readRoutes();
      assert.ok(admin.every(path => paths.includes(path)), 'missing team links');
      assert.equal(paths.length, new Set(paths).size, 'duplicate links');
      desktop ??= paths;
      assert.deepEqual(paths, desktop, 'feature set changes with viewport');
      await page.keyboard.press('Escape');
      await expect(root).toHaveCount(0);
    }
    await page.setViewportSize({width: 1440, height: 900});
    await page.setViewportSize({width:390,height:844});
    await page.locator('nav.wivre-glass button[aria-haspopup=dialog]').click();
    await page.getByTestId('settings-hub').click();
    await expect(page.getByTestId('settings-find')).toBeVisible();
    await expect(page.getByTestId('system-categories').getByRole('link')).toHaveCount(15);
    await record('settings-hub-mobile', true);
    // A locator click would first scroll the row automatically. Use a real
    // touch gesture here to verify that someone can reach the last group.
    {
      const touch = await context.newCDPSession(page);
      const directory = page.locator('.wivre-settings');
      const backup = directory.locator('[data-value=backup]');
      const swipe = async (from, to) => {
        const drag = (type, y) => touch.send('Input.dispatchTouchEvent', {type,
          touchPoints: y ? [{x: 188, y, id: 1, radiusX: 5, radiusY: 5}] : []});
        await drag('touchStart', from);
        for (let n=1; n<=12; n++) {
          await drag('touchMove', Math.round(from + (to - from)*n/12));
          await page.waitForTimeout(24);
        }
        await drag('touchEnd', 0);
      };
      await expect(backup).not.toBeInViewport();
      await swipe(675, 170);
      await expect(backup).toBeInViewport({ratio: 0.95});
      await expect(page.getByTestId('settings-find')).toBeInViewport();
      await swipe(175, 685);
      await expect(directory.locator('[data-value=profile]')).toBeInViewport({ratio: 0.95});
      await touch.detach();
    }
    await page.locator('[data-value=profile]').click();
    await expect(page.getByTestId('settings-find')).toBeHidden();
    await expect(page.getByTestId('settings-directory')).toBeVisible();
    await page.goto(base + '/settings/display');
    {
      const options = page.locator('.dock-choice');
      const pinned = page.locator('.mobile-pin');
      const slotIds = () => pinned.evaluateAll(nodes => nodes.map(node => node.dataset.destination));
      const original = ['/', '/projects', '/project/requests'];
      await expect(options).toHaveCount(desktop.length);
      assert.deepEqual(await options.evaluateAll(nodes => nodes.map(node => node.dataset.choice).sort()), desktop);
      assert.deepEqual(await slotIds(), original);
      await record('dock-mobile', true);
      const models = page.locator('[data-choice="/models"]');
      const picker = page.getByTestId('dock-replace');
      await page.getByTestId('navigation-choices').getByRole('searchbox').fill('模型路由');
      await models.click();
      await expect(picker.locator('[data-replace]')).toHaveCount(3);
      await record('dock-replace', true);
      await page.keyboard.press('Escape');
      await expect(picker).toBeHidden();
      await expect(models).toBeFocused();
      assert.deepEqual(await slotIds(), original, 'Cancelling a replacement changed the dock');
      await models.click();
      await picker.locator('[data-replace="/projects"]').click();
      await expect(picker).toBeHidden();
      await expect(models).toBeFocused();
      const changed = ['/', '/models', '/project/requests'];
      assert.deepEqual(await slotIds(), changed);
      await page.reload();
      await expect(page.locator('.nav-chosen li')).toHaveCount(3);
      assert.deepEqual(await slotIds(), changed, 'Mobile dock replacement did not persist');
      await record('dock-replaced', true);
      // Simulate a persisted profile with four links, as could happen after a
      // hidden plugin was re-enabled on an older client. Show only live slots.
      await page.evaluate(ids => {
        const key = Object.keys(localStorage).find(k => k.includes(':navigation-v2:') && k.endsWith(':true:mobile'));
        if (!key) throw new Error('No saved dock');
        localStorage.setItem(key, JSON.stringify([...ids, '/projects']));
      }, changed);
      await page.reload();
      await expect(page.locator('.nav-chosen li')).toHaveCount(3);
      assert.deepEqual(await slotIds(), changed);
      await models.click();
      await expect(pinned).toHaveCount(2);
      await page.locator('[data-choice="/projects"]').click();
      await expect(pinned).toHaveCount(3);
      await page.locator('.nav-chosen > div > button').click();
      assert.deepEqual(await slotIds(), original);
      console.log('PASS mobile replacement, cancellation, focus, ordering, persistence and restored permissions');
    }
    await page.setViewportSize({width:1440,height:900});
    await page.goto(base + '/settings/appearance');
    await page.locator('[data-testid=mobile-language-switch] button[title=中文]').click();
    await page.getByRole('menuitem', {name:'English'}).click();
    await expect(page.locator('[data-testid=mobile-language-switch] button[title=English]')).toBeVisible();
    await page.reload();
    await page.goto(base + '/settings/display');
    await expect(page.getByTestId('workspace-mode')).toHaveAccessibleName(/Team/);
    await record('explicit-en');
    const shortcuts = page.getByTestId('navigation-choices');
    const checked = shortcuts.locator('input:checked');
    const remaining = shortcuts.locator('input[type=checkbox]:not(:checked)');
    await expect(checked).toHaveCount(6);
    await expect(remaining.first()).toBeEnabled();
    assert.ok(await shortcuts.locator('input[type=checkbox]').count() >= 35);
    const storage = shortcuts.locator('input[value="/system/operations?tab=storage"]');
    await storage.check();
    await expect(page.locator('.wivre-shortcuts nav a')).toHaveCount(7);
    await storage.uncheck();
    await expect(page.locator('.wivre-shortcuts nav a')).toHaveCount(6);
    const first = checked.first();
    await first.click();
    await expect(remaining.first()).toBeEnabled();
    await expect(page.locator('.wivre-shortcuts nav a')).toHaveCount(5);
    await remaining.first().click();
    await expect(checked).toHaveCount(6);
    const options = await shortcuts.locator('input[type=checkbox]').evaluateAll(list=>list.map(el=>el.value));
    assert.deepEqual([...options].sort(), desktop, 'sidebar choices differ from all features');
    await page.getByTestId('area-toolbar').click();
    assert.deepEqual(await shortcuts.locator('input[type=checkbox]').evaluateAll(list=>list.map(el=>el.value)),options);
    const add = await remaining.evaluateAll(list=>list.slice(0,7).map(el=>el.value));
    for (const path of add) await shortcuts.locator('input[value="'+path+'"]').check();
    await checkWindowsTitleBar();
    await page.getByTestId('header-pins').locator('button').click();
    const pins = await page.locator('.header-pins a,.header-overflow a').evaluateAll(list=>list.map(a=>a.dataset.destination).sort());
    assert.deepEqual(pins, await checked.evaluateAll(inputs=>inputs.map(el=>el.value).sort()));
    await page.keyboard.press('Escape');
    for (const path of add) await shortcuts.locator('input[value="'+path+'"]').uncheck();
    await storage.check();
    await page.reload();
    await expect(page.getByTestId('header-pins').locator('[data-destination="/system/operations?tab=storage"]')).toBeVisible();
    await page.getByTestId('header-pins').locator('[data-destination="/system/operations?tab=storage"]').click();
    await page.waitForURL(base+'/system/operations?tab=storage');
    await expect(page.locator('[data-editor=storage]')).toBeVisible();
    console.log('PASS Windows title drag at centre and one-third with caption clearance at ten widths before and after adding pins');
    console.log('PASS independent sidebar and header choices, persisted storage deep link');
    assert.deepEqual(faults, [], 'workspace browser exceptions');
    assert.deepEqual(report.flatMap(item => item.violations ?? []), [], 'workspace accessibility');
    console.log('PASS fresh Chinese device, owner guidance, mode persistence, keyboard and touch parity');
  } catch (error) {
    await shot('failure');
    const safe = { step: report.at(-1)?.name, diagnostics, faults, reason: error.name,
      stack: error.stack?.match(/workspace\.mjs:\d+:\d+/g), path: new URL(page.url()).pathname };
    writeFileSync(join(dest, 'workspace-failure.json'), JSON.stringify(safe, null, 2));
    console.error('ERROR: workspace', JSON.stringify(safe));
    throw error;
  } finally {
    await context.close();
  }
}
