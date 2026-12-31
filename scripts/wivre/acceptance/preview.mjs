// Exercise the offline report, without opening remote downloads.
import assert from 'node:assert/strict'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { chromium, expect } from '../../../frontend/node_modules/@playwright/test/index.mjs'

const folder = new URL('../../../docs/beta26/', import.meta.url)
const pageURL = new URL('index.html', folder)
const evidence = process.argv[2]
await mkdir(evidence, { recursive: true })
const proof = JSON.parse(await readFile(new URL('verification.json', folder), 'utf8'))
const links = new Set(Object.values(proof.candidate.artifacts))
const digests = (await readFile(new URL('SHA256SUMS', folder), 'utf8')).trim().split('\n').map(s => s.split('  '))
const expectedHash = digests.map(([hash]) => hash).sort()
const owners = new Map(digests.map(([hash, name]) => {
  if (name.endsWith('.apk')) return [hash, 'android-' + name.match(/beta26-(.+?)-(?:debug|release-unsigned)\.apk$/)[1]]
  if (name.includes('macos')) return [hash, 'macos']
  if (name.includes('review')) return [hash, 'review']
  if (name.includes('windows') || name.endsWith('.exe')) return [hash, 'windows']
  return [hash, 'linux']
}))
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--disable-dev-shm-usage'],
})
const results = []
try {
  for (const [width, height] of [[1440, 942], [320, 568], [820, 942], [390, 812], [1024, 768], [1366, 720]]) {
    const colorScheme = [1440, 390, 1366].includes(width) ? 'dark' : 'light'
    const page = await browser.newPage({
      locale: 'zh-CN', viewport: { width, height },
      colorScheme, reducedMotion: 'reduce', offline: true, hasTouch: width < 900,
    })
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    page.on('request', req => { if (/^https?:/.test(req.url())) errors.push('Unexpected network request') })
    await page.goto(pageURL.href)
    const snap = name => page.screenshot({ path: join(evidence, 'preview-' + width + '-' + name + '.png') })
    const bounds = async () => {
      const dims = await page.evaluate(() => ({
        width: innerWidth, scroll: document.documentElement.scrollWidth,
        overflow: [...document.querySelectorAll('main > section, .measure article, .switch, .trace-view, dialog[open]')].filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.id || el.className || el.tagName),
      }))
      assert.ok(dims.scroll <= dims.width, JSON.stringify(dims))
      assert.deepEqual(dims.overflow, [])
    }
    await expect(page.locator('body')).toContainText(proof.candidate.source)
    await page.evaluate(() => document.fonts.ready)
    await page.locator('.hero img').evaluate(img => img.decode())
    await snap('start')
    await bounds()
    if (width < 996) {
      const jump = page.locator('select.mobile-index')
      await expect(jump).toBeVisible()
      await jump.selectOption('#traffic')
      await expect(page.locator('#traffic > h2')).toBeInViewport()
      await jump.selectOption('#overview')
      await expect(page.locator('#overview h1')).toBeInViewport()
    } else {
      await expect(page.locator('nav a[href="#traffic"]')).toBeVisible()
      await expect(page.locator('nav a').last()).toBeInViewport({ ratio: 1 })
    }
    const files = page.locator('.files a.file')
    await expect(files).toHaveCount(17)
    assert.deepEqual((await page.locator('.files code').allTextContents()).sort(), expectedHash)
    const destinations = await files.evaluateAll(all => all.map(a => a.href))
    assert.ok(destinations.every(url => links.has(url)))
    const hashes = await page.locator('.files code').allTextContents()
    hashes.forEach((hash, i) => assert.equal(destinations[i], proof.candidate.artifacts[owners.get(hash)]))
    await expect(page.locator('.install.main')).toHaveAttribute('href', proof.candidate.artifacts.windows)
    await expect(page.locator('.install:not(.main)')).toHaveAttribute('href', proof.candidate.artifacts['android-arm64-v8a'])
    const anchors = await page.locator('a').evaluateAll(all => Array.from(new Set(all.map(a => a.href))))
    for (const href of anchors) {
      const url = new URL(href)
      if (url.protocol === 'file:') {
        assert.ok((await stat(fileURLToPath(url))).isFile())
      } else {
        assert.equal(url.protocol, 'https:')
      }
    }
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('nav a')].every(el => document.querySelector(el.hash))))
    await page.locator('.files summary').first().click()
    await expect(page.locator('.files code').first()).toBeVisible()
    await bounds()
    const surface = page.locator('#backdrops')
    await page.locator('#windowSample').selectOption('2')
    await expect(page.locator('#blue')).toHaveAttribute('src', /windows-picker-surface-SteelBlue.png$/)
    await surface.scrollIntoViewIfNeeded()
    await page.locator('#blue').evaluate(img => img.decode())
    await page.locator('#gold').evaluate(img => img.decode())
    await page.locator('#swatchAmount').focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('#swatchAmount')).toHaveValue('51')
    await expect(surface).toHaveCSS('--divider', '51%')
    await surface.evaluate(el => el.scrollIntoView({ block: 'center' }))
    await snap('material')
    const surfaceBounds = await surface.boundingBox()
    await surface.click({ position: { x: surfaceBounds.width / 4, y: 32 } })
    await expect(page.locator('#swatchAmount')).toHaveValue('25')
    await bounds()
    const plates = page.locator('#backgroundCheck')
    const showPlates = page.locator('#trySurface')
    await showPlates.click()
    await expect(plates).toBeVisible()
    await expect(plates.locator('.plates span')).toHaveCount(3)
    await expect(plates.locator('.plates span').first()).toHaveCSS('background-color', 'rgb(70, 130, 180)')
    await expect(plates.locator('.plates span').last()).toHaveCSS('background-color', 'rgb(218, 165, 32)')
    await expect(plates.locator('.plates span').nth(1)).toHaveCSS('background-image', /repeating-linear-gradient/)
    await bounds()
    await snap('plates')
    await page.keyboard.press('Escape')
    await expect(plates).not.toBeVisible()
    await expect(showPlates).toBeFocused()
    await showPlates.click()
    await plates.getByRole('button').click()
    await expect(plates).not.toBeVisible()
    const images = page.locator('.wall a.frame')
    const count = await images.count()
    assert.equal(count, 119)
    if (width === 1440) {
      const clip = page.locator('video')
      await clip.scrollIntoViewIfNeeded()
      await expect(clip).toHaveJSProperty('muted', true)
      await expect.poll(() => clip.evaluate(e => e.readyState)).toBeGreaterThan(0)
      await clip.evaluate(async e => {
        if (!isFinite(e.duration) || !e.duration || !e.videoWidth) throw new Error('Installer recording has no frames')
        e.currentTime = e.duration / 2
      })
      await expect.poll(() => clip.evaluate(e => e.readyState)).toBeGreaterThan(1)
      const names = await images.evaluateAll(all => all.map(a => a.href))
      assert.equal(names.length, new Set(names).size)
      await images.evaluateAll(async all => {
        for (const a of all) {
          const img = a.querySelector('img')
          img.loading = 'eager'
          await img.decode()
          if (!img.alt || !img.naturalWidth || a.href !== img.src) throw new Error('Preview: ' + a.href)
        }
      })
    }
    await page.locator('.hero a.frame').click()
    const dialog = page.locator('#galleryImage')
    await expect(dialog).toBeVisible()
    await expect(page.locator('#caption')).toContainText('1 / ' + count)
    await page.keyboard.press('ArrowLeft')
    await expect(page.locator('#caption')).toContainText(count + ' / ' + count)
    await page.locator('#next').click()
    await expect(page.locator('#caption')).toContainText('1 / ' + count)
    await page.locator('#enlarged').evaluate(img => img.decode())
    await bounds()
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
    await expect(page.locator('.hero a.frame')).toBeFocused()
    await page.locator('#mode').selectOption('all')
    await expect(page.locator('[data-mode]:visible')).toHaveCount(3)
    await bounds()
    const names = await page.locator('[data-mode]').evaluateAll(all => all.map(node => node.dataset.mode))
    for (const name of names) {
      await page.locator('#mode').selectOption(name)
      await expect(page.locator('[data-mode]:visible')).toHaveCount(1)
      await expect(page.locator('[data-mode]:visible')).toHaveAttribute('data-mode', name)
    }
    const cases = await page.locator('#traceCase option').evaluateAll(all => all.map(x => x.value))
    const measures = await page.locator('#measureField option').evaluateAll(all => all.map(x => x.value))
    assert.deepEqual(cases, ['screen', 'client', 'archive', 'small'])
    assert.equal(measures.length, 5)
    for (const name of cases) {
      await page.locator('#traceCase').selectOption(name)
      for (const key of measures) {
        await page.locator('#measureField').selectOption(key)
        for (const id of ['#traceOld', '#traceNew']) {
          const shape = await page.locator(id).getAttribute('d')
          assert.equal(shape.split('L').length, 412)
          assert.ok(!/NaN|Infinity/.test(shape))
        }
        await expect(page.locator('#numberOld')).toHaveText(key.endsWith('US') ? /ms$/ : /B$/)
        await expect(page.locator('#numberNew')).toHaveText(key.endsWith('US') ? /ms$/ : /B$/)
      }
      await bounds()
    }
    await page.locator('#traceCase').selectOption('archive')
    await page.locator('#measureField').selectOption('CompleteUS')
    const range = page.locator('#turnSelect')
    for (const n of [2, 139, 276, 412]) {
      await page.locator('[data-turn="' + n + '"]').click()
      await expect(range).toHaveValue(String(n))
      await expect(page.locator('#turnName')).toContainText('第 ' + n + ' 轮')
    }
    await range.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(range).toHaveValue('411')
    const trace = page.locator('#tracePlot')
    const boundsPlot = await trace.boundingBox()
    await trace.click({ position: { x: boundsPlot.width / 2, y: 30 } })
    assert.ok(Math.abs(Number(await range.inputValue()) - 206.5) < 2.5)
    await range.focus()
    await page.keyboard.press('Home')
    await expect(range).toHaveValue('1')
    await page.locator('[data-turn="276"]').click()
    await page.locator('.trace-view').evaluate(node => node.scrollIntoView({ block: 'center' }))
    await snap('plot')
    await page.locator('.wait-panel summary').click()
    const wait = page.locator('#fixedWait')
    const delays = page.locator('.readings strong')
    const { complete, continued } = proof.synthetic.client.pooled
    const readings = (extraMS) => ['FirstUS', 'CompleteUS'].map(key => {
      const originalMS = complete[key].p50 / 1000
      const continuedMS = continued[key].p50 / 1000
      return ((originalMS + extraMS) / (continuedMS + extraMS)).toFixed(2) + '×'
    })
    await expect(delays).toHaveText(readings(500))
    await page.locator('.wait-panel').evaluate(el => el.scrollIntoView({ block: 'center' }))
    await snap('estimate')
    await wait.focus()
    await page.keyboard.press('Home')
    await expect(wait).toHaveValue('0')
    await expect(delays).toHaveText(readings(0))
    await page.keyboard.press('End')
    await expect(wait).toHaveValue('5000')
    await expect(delays).toHaveText(readings(5000))
    await bounds()
    assert.deepEqual(errors, [])
    results.push({ width, height, colorScheme, images: count, files: destinations.length, comparisons: cases.length, measures: measures.length })
    await page.close()
  }
  await writeFile(join(evidence, 'report-coverage.json'), JSON.stringify(results))
} finally {
  await browser.close()
}
