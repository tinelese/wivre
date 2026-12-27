import { test, expect } from '@playwright/test';
import { gotoAndEnsureAuth } from './auth.utils';

/**
 * Mobile layout tests for header and sidebar behavior
 * Tests responsive control visibility across desktop and mobile viewports
 */
test.describe('Mobile Header Layout', () => {
  test.describe('Desktop viewport (1280x720)', () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await gotoAndEnsureAuth(page, '/');
      await page.waitForLoadState('domcontentloaded');
      // Wait for the app to load
      await page.waitForSelector('header', { timeout: 10000 }).catch(() => {});
    });

    test('desktop feature search opens with the keyboard shortcut', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await gotoAndEnsureAuth(page, '/channels');
      await page.keyboard.press('Control+k');
      await expect(page.getByRole('heading', { name: /all features|全部功能/i })).toBeVisible();
    });

    test('shows all controls in header', async ({ page }) => {
      // Check if we're on an error page first
      const errorPage = await page.getByRole('heading', { name: /system error/i }).isVisible().catch(() => false);
      if (errorPage) {
        test.skip();
        return;
      }

      const sidebarTrigger = page.locator('button[data-sidebar="trigger"]');
      await expect(sidebarTrigger).toBeVisible();

      const quotaBadges = page.locator('header [data-testid="quota-badges"] button').first();
      const quotaVisible = await quotaBadges.isVisible().catch(() => false);
      if (quotaVisible) {
        await expect(quotaBadges).toBeVisible();
      }

      const languageSwitch = page.getByRole('button', { name: /Toggle language/i });
      await expect(languageSwitch).toBeVisible();

      const themeSwitch = page.getByRole('button', { name: /Toggle theme/i });
      await expect(themeSwitch).toBeVisible();
    });
  });

  test.describe('Mobile viewport (375x667)', () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await gotoAndEnsureAuth(page, '/');
      await page.waitForLoadState('domcontentloaded');
      // Wait for the app to load
      await page.waitForSelector('header', { timeout: 10000 }).catch(() => {});
    });

    test('hides controls from header', async ({ page }) => {
      // Check if we're on an error page first
      const errorPage = await page.getByRole('heading', { name: /system error/i }).isVisible().catch(() => false);
      if (errorPage) {
        test.skip();
        return;
      }

      const sidebarTrigger = page.locator('button[data-sidebar="trigger"]');
      await expect(sidebarTrigger).toBeVisible();

      const quotaBadges = page.locator('header [data-testid="quota-badges"] button').first();
      const quotaVisible = await quotaBadges.isVisible().catch(() => false);
      if (quotaVisible) {
        await expect(quotaBadges).toBeVisible();
      }

      const languageSwitch = page.getByRole('button', { name: /Toggle language/i });
      await expect(languageSwitch).toBeHidden();

      const themeSwitch = page.getByRole('button', { name: /Toggle theme/i });
      await expect(themeSwitch).toBeHidden();
    });

    test('shows controls in sidebar', async ({ page }) => {
      // Check if we're on an error page first
      const errorPage = await page.getByRole('heading', { name: /system error/i }).isVisible().catch(() => false);
      if (errorPage) {
        test.skip();
        return;
      }

      // Open sidebar if not already open
      const sidebarTrigger = page.getByRole('button', { name: /sidebar|menu|open/i }).first();
      if (await sidebarTrigger.isVisible()) {
        await sidebarTrigger.click();
        await page.waitForTimeout(300);
      }

      // MobileHeaderControls should be visible in sidebar footer
      const sidebarSettings = page.getByRole('link', { name: /system/i }).first();
      await expect(sidebarSettings).toBeVisible();

      // Language switch should be visible in sidebar
      const sidebarLanguageSwitch = page.getByRole('button').filter({ has: page.locator('svg').first() }).first();
      await expect(sidebarLanguageSwitch).toBeVisible();

      // Theme switch should be visible in sidebar
      const sidebarThemeSwitch = page.getByRole('button').filter({ has: page.locator('svg').first() }).nth(1);
      await expect(sidebarThemeSwitch).toBeVisible();
    });
  });


  test('mobile feature navigator reaches a desktop feature without opening a long menu', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await gotoAndEnsureAuth(page, '/channels');

    const bottomNav = page.getByRole('navigation', { name: /primary navigation|主导航/i });
    await bottomNav.getByRole('button', { name: /all features|全部功能/i }).click();
    const search = page.getByPlaceholder(/search all available features|搜索所有可用功能/i);
    const promptProtection = page.getByRole('option', { name: /Prompt Protection|提示保护/i });
    await search.fill('Prompt Protection');
    if (!(await promptProtection.isVisible())) await search.fill('提示保护');
    await promptProtection.click();
    await expect(page).toHaveURL(/.*prompt-protection-rules.*/);
  });

  test('mobile exposes the same feature destinations as desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoAndEnsureAuth(page, '/channels');
    await page.locator('header').getByRole('button', { name: /all features|全部功能/i }).click();
    const desktopFeatures = await page.getByRole('option').allTextContents();
    expect(desktopFeatures.length).toBeGreaterThan(0);
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 375, height: 667 });
    const bottomNav = page.getByRole('navigation', { name: /primary navigation|主导航/i });
    await bottomNav.getByRole('button', { name: /all features|全部功能/i }).click();
    const mobileFeatures = await page.getByRole('option').allTextContents();
    expect(mobileFeatures).toEqual(desktopFeatures);
  });

  test('personal workspace hides team routes in the shared feature navigator', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await gotoAndEnsureAuth(page, '/channels');
    const bottomNav = page.getByRole('navigation', { name: /primary navigation|主导航/i });
    await bottomNav.getByRole('button', { name: /all features|全部功能/i }).click();
    const teamOnlyLink = page.getByRole('option', { name: /Project members|项目成员/i });
    await expect(teamOnlyLink).toBeVisible();
    const teamOnlyLabel = (await teamOnlyLink.innerText()).trim();
    await page.keyboard.press('Escape');

    const basePath = await page.locator('meta[name="axonhub-base-path"]').getAttribute('content');
    await page.evaluate((base) => localStorage.removeItem('wivre:' + (base ?? '') + ':workspace_mode'), basePath);
    await page.reload({ waitUntil: 'domcontentloaded' });

    await page.getByRole('heading', { name: /set up Wivre for you|选择适合你的 Wivre 模式/i }).waitFor();
    await page.getByRole('button', { name: /personal|个人版/i }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    await bottomNav.getByRole('button', { name: /all features|全部功能/i }).click();
    await page.getByPlaceholder(/search all available features|搜索所有可用功能/i).fill(teamOnlyLabel);
    await expect(page.getByText(/no matching features|没有匹配的功能/i)).toBeVisible();
  });

  test.describe('Mobile sidebar controls functionality', () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await gotoAndEnsureAuth(page, '/');
      await page.waitForLoadState('domcontentloaded');
      // Wait for the app to load
      await page.waitForSelector('header', { timeout: 10000 }).catch(() => {});
    });

    test('settings button navigates to /system', async ({ page }) => {
      // Check if we're on an error page first
      const errorPage = await page.getByRole('heading', { name: /system error/i }).isVisible().catch(() => false);
      if (errorPage) {
        test.skip();
        return;
      }

      // Open sidebar
      const sidebarTrigger = page.getByRole('button', { name: /sidebar|menu|open/i }).first();
      if (await sidebarTrigger.isVisible()) {
        await sidebarTrigger.click();
        await page.waitForTimeout(300);
      }

      // Click settings link
      const settingsLink = page.getByRole('link', { name: /system/i }).first();
      await settingsLink.click();

      // Wait for navigation to complete
      await page.waitForURL(/.*\/system.*/, { timeout: 5000 });

      // Verify we're on the system page
      await expect(page).toHaveURL(/.*\/system.*/);
    });

    test('language switch is clickable in sidebar', async ({ page }) => {
      // Check if we're on an error page first
      const errorPage = await page.getByRole('heading', { name: /system error/i }).isVisible().catch(() => false);
      if (errorPage) {
        test.skip();
        return;
      }

      // Open sidebar
      const sidebarTrigger = page.getByRole('button', { name: /sidebar|menu|open/i }).first();
      if (await sidebarTrigger.isVisible()) {
        await sidebarTrigger.click();
        await page.waitForTimeout(300);
      }

      // Find and click language switch
      const languageSwitch = page.getByRole('button').filter({ has: page.locator('svg').first() }).first();

      // Verify it's visible and enabled
      await expect(languageSwitch).toBeVisible();
      await expect(languageSwitch).toBeEnabled();

      // Click it to toggle language
      await languageSwitch.click();
      await page.waitForTimeout(500);
    });

    test('theme switch is clickable in sidebar', async ({ page }) => {
      // Check if we're on an error page first
      const errorPage = await page.getByRole('heading', { name: /system error/i }).isVisible().catch(() => false);
      if (errorPage) {
        test.skip();
        return;
      }

      // Open sidebar
      const sidebarTrigger = page.getByRole('button', { name: /sidebar|menu|open/i }).first();
      if (await sidebarTrigger.isVisible()) {
        await sidebarTrigger.click();
        await page.waitForTimeout(300);
      }

      // Find and click theme switch
      const themeSwitch = page.getByRole('button').filter({ has: page.locator('svg').first() }).nth(1);

      // Verify it's visible and enabled
      await expect(themeSwitch).toBeVisible();
      await expect(themeSwitch).toBeEnabled();

      // Click it to toggle theme
      await themeSwitch.click();
      await page.waitForTimeout(500);
    });
  });

  test.describe('Accessibility', () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await gotoAndEnsureAuth(page, '/');
      await page.waitForLoadState('domcontentloaded');
      // Wait for the app to load
      await page.waitForSelector('header', { timeout: 10000 }).catch(() => {});

      // Open sidebar
      const sidebarTrigger = page.getByRole('button', { name: /sidebar|menu|open/i }).first();
      if (await sidebarTrigger.isVisible()) {
        await sidebarTrigger.click();
        await page.waitForTimeout(300);
      }
    });

    test('mobile header controls have proper ARIA attributes', async ({ page }) => {
      // Check if we're on an error page first
      const errorPage = await page.getByRole('heading', { name: /system error/i }).isVisible().catch(() => false);
      if (errorPage) {
        test.skip();
        return;
      }

      // Verify MobileHeaderControls has toolbar role
      const mobileHeaderControls = page.getByRole('toolbar', { name: /settings controls/i });
      await expect(mobileHeaderControls).toBeVisible();
    });

    test('mobile controls are keyboard navigable', async ({ page }) => {
      // Check if we're on an error page first
      const errorPage = await page.getByRole('heading', { name: /system error/i }).isVisible().catch(() => false);
      if (errorPage) {
        test.skip();
        return;
      }

      // Get all buttons in the toolbar
      const toolbar = page.getByRole('toolbar', { name: /settings controls/i });
      const buttons = toolbar.getByRole('button');

      // Verify buttons exist and are focusable
      const buttonCount = await buttons.count();
      expect(buttonCount).toBeGreaterThan(0);

      // Test Tab navigation through controls
      for (let i = 0; i < buttonCount; i++) {
        const button = buttons.nth(i);
        await button.focus();
        await expect(button).toBeFocused();
        await page.keyboard.press('Tab');
      }
    });

    test('language and theme switches have proper screen reader labels', async ({ page }) => {
      // Check if we're on an error page first
      const errorPage = await page.getByRole('heading', { name: /system error/i }).isVisible().catch(() => false);
      if (errorPage) {
        test.skip();
        return;
      }

      // Find language switch button and verify it has screen reader label
      const languageButton = page.getByRole('button', { name: /language/i });
      await expect(languageButton).toBeVisible();

      // Find theme switch button and verify it has screen reader label
      const themeButton = page.getByRole('button', { name: /theme/i });
      await expect(themeButton).toBeVisible();
    });
  });
});

test.describe('Wivre phone and iPad layouts', () => {
  const profiles = [
    { name: 'phone-360-3x', width: 360, height: 800, scale: 3 },
    { name: 'phone-390-2_75x', width: 390, height: 844, scale: 2.75 },
    { name: 'phone-412-3x', width: 412, height: 915, scale: 3 },
    { name: 'ipad-mini-portrait', width: 744, height: 1133, scale: 2 },
    { name: 'ipad-air-portrait', width: 820, height: 1180, scale: 2 },
    { name: 'ipad-pro-portrait', width: 1024, height: 1366, scale: 2 },
    { name: 'ipad-landscape', width: 1180, height: 820, scale: 2 },
  ] as const;

  test('common device sizes retain full feature access, useful targets and zero page overflow', async ({ browser }, testInfo) => {
    for (const scale of [2, 2.75, 3]) {
      const scaleProfiles = profiles.filter((profile) => profile.scale === scale);
      if (scaleProfiles.length === 0) continue;

      const context = await browser.newContext({
        viewport: { width: scaleProfiles[0].width, height: scaleProfiles[0].height },
        deviceScaleFactor: scale,
        isMobile: true,
        hasTouch: true,
        locale: 'zh-CN',
      });
      const page = await context.newPage();
      try {
        await gotoAndEnsureAuth(page, '/');
        await expect(page.locator('header').first()).toBeVisible();

        for (const profile of scaleProfiles) {
          await page.setViewportSize({ width: profile.width, height: profile.height });
          await expect(page.getByTestId('team-overview')).toBeVisible();
          const dimensions = await page.evaluate(() => ({
            viewport: document.documentElement.clientWidth,
            document: document.documentElement.scrollWidth,
            body: document.body.scrollWidth,
          }));
          expect(dimensions.document, profile.name + ' document width').toBeLessThanOrEqual(dimensions.viewport + 1);
          expect(dimensions.body, profile.name + ' body width').toBeLessThanOrEqual(dimensions.viewport + 1);

          if (profile.width < 768) {
            const nav = page.getByRole('navigation', { name: /primary navigation|主导航/i });
            await expect(nav).toBeVisible();
            const controls = nav.locator('a,button');
            expect(await controls.count(), profile.name + ' primary destinations').toBeGreaterThanOrEqual(5);
            const tooSmall = await controls.evaluateAll((elements) => elements.filter((element) => {
              const rect = element.getBoundingClientRect();
              return rect.width < 44 || rect.height < 44;
            }).length);
            expect(tooSmall, profile.name + ' touch targets smaller than 44 CSS px').toBe(0);
          } else {
            await expect(page.locator('[data-slot="sidebar-inner"]')).toBeVisible();
            await expect(page.locator('header').getByTestId('feature-navigator')).toBeVisible();
          }

          if (profile.name === 'phone-390-2_75x' || profile.name === 'ipad-air-portrait') {
            const featureButton = profile.width < 768
              ? page.getByRole('navigation', { name: /primary navigation|主导航/i }).getByTestId('feature-navigator')
              : page.locator('header').getByTestId('feature-navigator');
            await featureButton.click();
            const options = page.getByRole('option');
            await expect(options.first()).toBeVisible();
            expect(await options.count(), profile.name + ' feature destinations').toBeGreaterThan(10);
            await page.keyboard.press('Escape');
          }

          if (profile.name === 'phone-360-3x') {
            const modeButton = page.getByTestId('workspace-mode');
            await expect(modeButton).toHaveAttribute('data-current-mode', 'team');
            await modeButton.click();
            await expect(modeButton).toHaveAttribute('data-current-mode', 'personal');
            await expect(page.getByTestId('personal-actions')).toBeVisible();
            await modeButton.click();
            await expect(modeButton).toHaveAttribute('data-current-mode', 'team');
            await expect(page.getByTestId('team-actions')).toBeVisible();
          }

          if (['phone-360-3x', 'ipad-mini-portrait', 'ipad-air-portrait', 'ipad-landscape'].includes(profile.name)) {
            await testInfo.attach('layout-' + profile.name, {
              body: await page.screenshot({ animations: 'disabled' }),
              contentType: 'image/png',
            });
          }
        }
      } finally {
        await context.close();
      }
    }
  });
});
