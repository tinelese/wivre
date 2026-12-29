// Observe the actual packaged UI in an isolated Chromium page. No field
// values, generated keys or screenshots are included in the JSON summary.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

async function paintedText(page) {
  // Read the font and paint color before suppressing the glyphs for the
  // background screenshot. A transition can otherwise report transparent ink.
  const capture = await page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = new Range();
    const rows = [];
    // Keep references inside this throwaway test page, never in the report.
    const positions = [];
    window.__wivreReadingPositions = positions;
    const counts = { text: 0, plain: 0, opaque: 0, painted: 0, inView: 0 };
    for (let node; (node = walker.nextNode());) {
      const el = node.parentElement;
      if (!node.nodeValue.trim() || !el || el.closest('svg,script,style,noscript,[hidden],[inert],[disabled],[aria-disabled=true]')) continue;
      counts.text++;
      const css = getComputedStyle(el);
      if (css.visibility !== 'visible' || css.textShadow !== 'none' || parseFloat(css.fontSize) < 8) continue;
      counts.plain++;
      let solid = true;
      for (let p = el; p; p = p.parentElement) {
        const style = getComputedStyle(p);
        if (style.opacity !== '1' || style.mixBlendMode !== 'normal') { solid = false; break; }
      }
      if (!solid) continue;
      counts.opaque++;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = css.webkitTextFillColor || css.color;
      ctx.fillRect(0, 0, 1, 1);
      const rgba = [...ctx.getImageData(0, 0, 1, 1).data];
      if (!rgba[3]) continue;
      counts.painted++;
      const size = parseFloat(css.fontSize);
      const threshold = size >= 24 || (size >= 18.67 && parseFloat(css.fontWeight) >= 700) ? 3 : 4.5;
      range.selectNodeContents(node);
      for (const [line, r] of Array.from(range.getClientRects()).entries()) {
        if (r.height < 4 || r.width < 2) continue;
        const y = Math.floor(r.top + r.height / 2);
        if (y < 0 || y >= innerHeight) continue;
        counts.inView++;
        const xs = [0.2, 0.5, 0.8].map(f => Math.floor(r.left + r.width * f))
          .filter(x => x >= 0 && x < innerWidth && el.contains(document.elementFromPoint(x, y)));
        if (xs.length) {
          positions.push({ node, line, x: r.x, y: r.y, width: r.width, height: r.height });
          rows.push({ tag: el.localName, slot: el.closest('[data-slot]')?.dataset.slot,
            x: Math.round(r.x), y, xs, size, threshold, rgba });
        }
      }
    }
    return { rows, counts, width: innerWidth, height: innerHeight };
  });
  const bytes = await page.screenshot({
    animations: 'disabled', scale: 'css',
    style: '*{-webkit-text-fill-color:transparent!important;text-shadow:none!important}',
  });
  // Async cards may move the text between measuring the glyphs and painting
  // their backgrounds. Discard the entire mismatched pair, never a low ratio.
  const stable = await page.evaluate(() => {
    const positions = window.__wivreReadingPositions;
    delete window.__wivreReadingPositions;
    const range = new Range();
    return positions.every(({ node, line, x, y, width, height }) => {
      if (!node.isConnected) return false;
      range.selectNodeContents(node);
      const next = range.getClientRects()[line];
      return next && next.x === x && next.y === y && next.width === width && next.height === height;
    });
  });
  if (!stable) return null;
  return page.evaluate(async ({ capture, data }) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    if (image.width !== capture.width || image.height !== capture.height) throw Error('Viewport geometry changed');
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const linear = (byte) => {
      const v = byte / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (rgb) => 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
    let points = 0, minimum = 21, below = 0;
    const review = [];
    for (const { rgba, xs, ...item } of capture.rows) {
      let worst = 21;
      for (const x of xs) {
        const i = (item.y * image.width + x) * 4;
        const bg = [pixels[i], pixels[i + 1], pixels[i + 2]];
        const fg = bg.map((v, k) => v + (rgba[k] - v) * rgba[3] / 255);
        const a = luminance(bg), b = luminance(fg);
        worst = Math.min(worst, (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05));
        points++;
      }
      minimum = Math.min(minimum, worst);
      if (worst < item.threshold) {
        below++;
        if (review.length < 12) review.push({ ...item, ratio: +worst.toFixed(2) });
      }
    }
    return { samples: capture.rows.length, points, minimum: +minimum.toFixed(3), below, review, counts: capture.counts };
  }, { capture, data: bytes.toString('base64') });
}

async function tabStops(page) {
  const blocked = [];
  let stops = 0, skipFirst = false;
  for (let step = 1; step <= 12; step++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(170);
    const sample = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const r = el.getBoundingClientRect();
      // A focused panel can be taller than the viewport. Hit-test its visible part.
      const left = Math.max(0, r.left), top = Math.max(0, r.top);
      const w = Math.min(innerWidth, r.right) - left, h = Math.min(innerHeight, r.bottom) - top;
      const visible = w > 0 && h > 0 && [0.2, 0.5, 0.8].some((x) => [0.25, 0.5, 0.75].some((y) =>
        el.contains(document.elementFromPoint(left + w*x, top + h*y))));
      return { visible, skip: el.matches("a.wivre-skip-link"), tag: el.localName, slot: el.closest('[data-slot]')?.dataset.slot,
        rect: [r.x, r.y, r.width, r.height].map(Math.round) };
    });
    if (!sample) break;
    stops++;
    if (step === 1) skipFirst = sample.skip;
    if (!sample.visible) blocked.push({ step, ...sample });
  }
  return { stops, blocked, skipFirst };
}

export async function reviewPage(page, route, width, reports, output, language = 'en') {
  await page.evaluate(() => document.fonts.ready);
  const base = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  let contrast;
  for (let attempt = 0; attempt < 5; attempt++) {
    contrast = await paintedText(page);
    if (contrast?.samples > 0) break;
    await page.waitForTimeout(350);
  }
  assert.ok(contrast?.samples > 0, 'No stable text and background measurement for ' + route);
  const sizes = [];
  for (const zoom of [1, 2]) {
    const scale = await page.addStyleTag({ content: 'html{font-size:' + base * zoom + 'px!important}' });
    await page.waitForTimeout(650);
    const layout = await page.evaluate(() => {
      const doc = document.documentElement;
      const content = document.querySelector('#content');
      const nav = document.querySelector('nav.wivre-glass');
      const covered = [];
      const controls = [...(nav?.querySelectorAll('a,button') ?? [])];
      for (const [index, el] of controls.entries()) {
        const r = el.getBoundingClientRect();
        const x = r.left + r.width/2, y = r.top + r.height/2;
        if (!el.contains(document.elementFromPoint(x,y))) covered.push(index);
      }
      const spill = [];
      if (content && content.scrollWidth > content.clientWidth + 1) {
        const right = content.getBoundingClientRect().right;
        for (const el of content.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (r.right <= right + 1 || r.width < 1) continue;
          let nested = false;
          for (let p = el.parentElement; p && p !== content; p = p.parentElement) {
            if (getComputedStyle(p).overflowX !== 'visible') { nested = true; break; }
          }
          if (nested) continue;
          const part = (node) => node.localName + '.' + [...node.classList].slice(0,6).join('.');
          spill.push({ right: Math.round(r.right), tag: part(el), parent: part(el.parentElement),
            grandparent: part(el.parentElement.parentElement) });
        }
        spill.sort((a, b) => b.right - a.right);
      }
      return { width: innerWidth, rootSize: parseFloat(getComputedStyle(doc).fontSize), spill: spill.slice(0, 6),
        overflow: doc.scrollWidth - doc.clientWidth,
        contentOverflow: content ? content.scrollWidth - content.clientWidth : 0,
        mobileNav: controls.length, covered };
    });
    assert.equal(layout.rootSize, base * zoom);
    assert.equal(layout.width, width);
    sizes.push({ zoom, ...layout });
    await scale.evaluate((el) => el.remove());
  }
  await page.waitForTimeout(200);
  const keyboard = await tabStops(page);
  if (route === '/') {
    const skip = page.locator('a.wivre-skip-link');
    await skip.focus();
    await skip.press('Enter');
    await page.waitForTimeout(250);
    keyboard.skipTarget = await page.evaluate(() => document.activeElement?.id === 'content');
  }
  reports.push({ route, language, width, contrast, sizes, keyboard });
  writeFileSync(join(output, 'reading.json'), JSON.stringify(reports, null, 2) + '\n');
}

export function checkReading(reports) {
  // Two sign-in sizes, nine core routes and sixteen more settings editors.
  const expected = 2 + 2 * 2 * (9 + 16);
  assert.equal(reports.length, expected);
  assert.equal(new Set(reports.map((r) => [r.language, r.route, r.width].join(' '))).size, expected);
  for (const report of reports) {
    if (report.route === '/') {
      assert.ok(report.keyboard.skipFirst, 'Skip link must be first');
      assert.ok(report.keyboard.skipTarget, 'Skip link must focus the content');
    }
    assert.ok(report.contrast.samples > 0, 'No rendered text for ' + report.route);
    assert.equal(report.contrast.below, 0, 'Text contrast ' + report.route);
    assert.equal(report.keyboard.blocked.length, 0, 'Keyboard focus ' + report.route);
    assert.ok(report.keyboard.stops > 0, 'No keyboard stops for ' + report.route);
    for (const layout of report.sizes) {
      assert.ok(layout.overflow <= 1, 'Document overflow ' + report.route);
      assert.ok(layout.contentOverflow <= 1, 'Content overflow ' + report.route);
      assert.equal(layout.covered.length, 0, 'Obstructed navigation ' + report.route);
    }
  }
}
