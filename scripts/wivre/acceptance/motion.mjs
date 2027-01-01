import assert from 'node:assert/strict';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

async function pointerClose(page, panel, slot) {
  const close = panel.locator('[data-slot=' + slot + ']');
  await expect(close).toHaveAccessibleName(/.+/);
  await close.hover();
  await page.mouse.down();
  try {
    // Inspect the pressed button before the click unmounts the layer.
    await expect(close).toBeFocused();
    await expect(close).toHaveCSS('outline-style', 'none');
    await expect(close).toHaveCSS('box-shadow', 'none');
  } finally {
    await page.mouse.up();
  }
  await expect(panel).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveCSS('pointer-events', 'none');
}

async function expectStill(element) {
  const longest = await element.evaluate(node => {
    const css = getComputedStyle(node);
    return Math.max(...[css.animationDuration, css.animationDelay, css.transitionDuration, css.transitionDelay]
      .flatMap(values => values.split(',').map(value => parseFloat(value) * (value.endsWith('ms') ? 1 : 1000))));
  });
  assert.ok(longest < 1, 'Reduced motion left a duration or delay of ' + longest + ' ms');
}

// Called from the appearance screen in the desktop workspace fixture.
export async function exerciseMotion(page, base) {
  const viewport = page.viewportSize();
  const dialog = page.locator('.wivre-directory');
  const editor = page.locator('.wivre-edit-body');
  const reduce = page.getByTestId('appearance-reduce');
  const launch = page.getByTestId('feature-navigator');
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(reduce).not.toBeChecked();
    await expectStill(editor);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await reduce.click();
    await expect(page.locator('html')).toHaveClass(/wivre-still/);
    await expectStill(editor);
    await launch.click();
    await expectStill(dialog);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await reduce.click();
    await expect(page.locator('html')).not.toHaveClass(/wivre-still/);

    await launch.click();
    await expect(dialog).toHaveCSS('animation-name', 'dialog-panel-in');
    await pointerClose(page, dialog, 'dialog-close');
    await page.keyboard.press('Control+k');
    await dialog.locator('input').focus();
    await page.keyboard.press('Shift+Tab');
    const close = dialog.locator('[data-slot=dialog-close]');
    await expect(close).toBeFocused();
    await expect(close).toHaveCSS('outline-style', 'solid');
    await expect(close).toHaveCSS('outline-width', '2px');
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);

    // Observe the browser's transition event, even when a frame is slow
    // enough for the full transition to finish before Playwright can poll.
    await page.evaluate(() => {
      const content = document.querySelector('#content');
      content.addEventListener('transitionrun', event => {
        if (event.propertyName === 'opacity' && event.target.matches('.wivre-edit-body')) {
          const css = getComputedStyle(event.target);
          content.dataset.editorTransition = [css.transform, css.translate, css.scale].join(' ');
        }
      });
    });
    await page.locator('.settings-tree [data-value=profile]').click();
    await expect(page.locator('.wivre-profile')).toBeVisible();
    await expect(page.locator('#content')).toHaveAttribute('data-editor-transition', 'none none none');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + '/project/playground');
    await expect(page.locator('.wivre-workbench')).toHaveCSS('transition-property', 'opacity');
    await page.getByTestId('playground-settings').click();
    await pointerClose(page, page.locator('[data-slot=sheet-content]'), 'sheet-close');
    console.log('PASS stationary settings transitions, desktop and phone dismissal, keyboard focus and reduced motion');
  } finally {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize(viewport);
  }
}
