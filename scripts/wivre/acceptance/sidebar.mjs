import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

// Inspect the real sidebar and top bar at the same paint opportunities. The
// narrower desktop layout deliberately hides the wordmark at 1023px and below.
export async function reviewSidebar(page, dest) {
  const viewport = page.viewportSize();
  const label = page.locator('.wivre-scope-project > :last-child');
  const project = page.locator('.wivre-scope-project');
  const brand = page.locator('.wivre-brand > span');
  const samples = [];
  await expect(label).toHaveText('Wivre Desktop');
  await expect(brand).toHaveText('Wivre');
  await page.evaluate(() => document.fonts.ready);
  try {
    for (const width of [976, 1024, 1440]) {
      await page.setViewportSize({ width, height: 780 });
      await expect(project).toHaveAttribute('data-compact', String(width < 1100));
      if (width < 1100) await page.locator('[data-slot=sidebar-trigger]').click();
      await expect(label).toHaveCSS('opacity','1');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForTimeout(360);
      for (const collapse of [true, false]) {
        const frames = await label.evaluate(async node => {
          const brand = document.querySelector('.wivre-brand > span');
          const mark = document.querySelector('.wivre-brand > :is(svg,img)');
          const trigger = document.querySelector('[data-slot=sidebar-trigger]');
          const read = el => {
            const box = el.getBoundingClientRect();
            const css = getComputedStyle(el);
            return {
              connected:el.isConnected, text:el.textContent, x:box.x, y:box.y,
              width:box.width, height:box.height, opacity:css.visibility==='hidden' || !box.width ? 0 : Number(css.opacity),
            };
          };
          const results = [];
          const started = performance.now();
          const sample = () => results.push({
            ms:Math.round(performance.now()-started), label:read(node), brand:read(brand), mark:read(mark),
          });
          sample();
          trigger.click();
          do {
            await new Promise(resolve => requestAnimationFrame(resolve));
            sample();
          } while (performance.now()-started < 520);
          return results;
        });
        const state = collapse ? 'collapsed' : 'expanded';
        samples.push({width,state,frames});
        writeFileSync(join(dest,'sidebar.json'),JSON.stringify(samples));
        assert.ok(frames.length>2);
        assert.equal(frames[0].label.opacity,collapse?1:0);
        assert.equal(frames.at(-1).label.opacity,collapse?0:1);
        for (const [i,frame] of frames.entries()) {
          for (const name of ['label','brand','mark']) {
            const element=frame[name], first=frames[0][name];
            assert.ok(element.connected && first.text===element.text, name+' unexpectedly replaced at '+width);
            for (const key of ['x','y','width','height']) {
              assert.ok(Math.abs(element[key]-first[key])<1, name+' moved '+key+' at '+width);
            }
          }
          assert.equal(frame.brand.opacity,width<1024?0:1);
          assert.equal(frame.mark.opacity,1);
          if (i) assert.ok((collapse?-1:1)*(frame.label.opacity-frames[i-1].label.opacity)>=-.005,
            'Project label flashed during '+state+' at '+width);
        }
        await page.screenshot({ path:join(dest,'sidebar-'+width+'-'+state+'.png'), animations:'disabled',
          clip:{x:0,y:0,width:Math.min(510,width),height:195} });
      }
      await page.emulateMedia({ reducedMotion:'reduce' });
      if (width < 1100) await page.locator('[data-slot=sidebar-trigger]').click();
    }
  } finally {
    await page.emulateMedia({ reducedMotion:'reduce' });
    await page.setViewportSize(viewport);
  }
  console.log('PASS Wivre Desktop project label and brand through six sidebar changes');
}
