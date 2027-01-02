import assert from 'node:assert/strict';
import { createServer as serve } from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect } from '../../frontend/node_modules/@playwright/test/index.mjs';

const binary = resolve(process.argv[2] || 'wivre');
const output = resolve(process.argv[3] || 'wivre-screen-results');
mkdirSync(output, { recursive: true, mode: 0o700 });
const dir = mkdtempSync(join(tmpdir(), 'wivre-ui-'));
const listen = createServer();
listen.listen(0, '127.0.0.1');
await once(listen, 'listening');
const port = listen.address().port;
listen.close();
const base = 'http://127.0.0.1:' + port + '/studio';
const credentials = { email: 'demo@example.org', password: randomBytes(16).toString('hex') };
const errors = [],
  checks = [];
const reading = process.argv.includes('--reading');
const observations = [];
const auditor = reading ? await import('./acceptance/readability.mjs') : null;
const auditMode = process.argv.includes('--audit');
const accessibility = [];
// Backdrop blur and gradients can prevent selector-only contrast checks.
// Sample the rendered background with text paint suppressed but layout intact.
// This covers the named element only, not all text on the page.
async function sampleTextContrast(selector) {
  const element = page.locator('css=' + selector).first();
  const info = await element.evaluate((el) => {
    const style = getComputedStyle(el);
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = style.color;
    ctx.fillRect(0, 0, 1, 1);
    const rgba = [...ctx.getImageData(0, 0, 1, 1).data];
    return {
      color: rgba,
      size: parseFloat(style.fontSize),
      weight: parseInt(style.fontWeight, 10),
      hasText: el.textContent.trim().length > 0,
      plain: el.childElementCount === 0,
      opacity: parseFloat(style.opacity),
    };
  });
  if (!info.hasText || !info.plain || info.opacity !== 1) return { selector, skipped: true };
  const bytes = await element.screenshot({
    animations: 'disabled',
    style: '*{-webkit-text-fill-color:transparent !important;text-shadow:none !important}',
  });
  const ratio = await page.evaluate(
    async ({ data, color }) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const values = ctx.getImageData(0, 0, image.width, image.height).data;
      const line = (n) => {
        const f = n / 255;
        return f <= 0.04045 ? f / 12.92 : ((f + 0.055) / 1.055) ** 2.4;
      };
      const luminance = (rgb) => 0.2126 * line(rgb[0]) + 0.7152 * line(rgb[1]) + 0.0722 * line(rgb[2]);
      const alpha = color[3] / 255;
      let minimum = 21;
      for (let i = 0; i < values.length; i += 4) {
        const bg = [values[i], values[i + 1], values[i + 2]];
        const text = bg.map((v, k) => alpha * color[k] + (1 - alpha) * v);
        const [a, b] = [luminance(bg), luminance(text)];
        minimum = Math.min(minimum, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
      }
      return minimum;
    },
    { data: Buffer.from(bytes).toString('base64'), color: info.color },
  );
  const minRequired = info.size >= 24 || (info.weight >= 700 && info.size >= 18.67) ? 3 : 4.5;
  return { selector, minRequired, minimum: Number(ratio.toFixed(3)), passed: ratio >= minRequired };
}
async function audit(route) {
  if (!auditMode) return;
  if (!process.env.WIVRE_AXE_SOURCE) throw Error('Set WIVRE_AXE_SOURCE to the local axe.min.js file.');
  await page.addScriptTag({ path: resolve(process.env.WIVRE_AXE_SOURCE) });
  const result = await page.evaluate(async () => {
    const report = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      resultTypes: ['violations'],
    });
    return {
      version: report.testEngine.version,
      width: innerWidth,
      passedRules: report.passes.length,
      manualReview: report.incomplete.length,
      incompleteRules: report.incomplete.map((v) => ({
        id: v.id,
        help: v.help,
        selectors: v.nodes.slice(0, 5).map((n) => n.target),
      })),
      violations: report.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.map((n) => ({ selector: n.target, reason: n.failureSummary?.slice(0, 280) })),
      })),
    };
  });
  const sample = result.incompleteRules.find((i) => i.id === 'color-contrast')?.selectors[0];
  if (sample?.length === 1) {
    result.sampledContrast = await sampleTextContrast(sample[0]);
    if (result.sampledContrast.passed !== true) errors.push({ route, contrast: result.sampledContrast });
  }
  accessibility.push({ route, ...result });
  writeFileSync(join(output, 'accessibility.json'), JSON.stringify(accessibility, null, 2));
  console.log(
    'audit',
    route,
    result.width,
    result.violations.map((v) => v.id + ' ' + v.nodes.length).join(', ') || 'clear',
  );
}
const publicOnly = process.argv.includes('--public');
const flows = process.argv.includes('--flows');
const extras = publicOnly || flows || process.argv.includes('--features') || process.argv.includes('--extended');
let browser, page, token, projectID, testKey;
const mockKey = 'sk-qa-' + randomBytes(16).toString('hex');
const standaloneCalls = [];
const probeFixture = { chats: [], catalog: 0, meter: [], requests: 0, editorRequests: 0 };
const queuedProbes = new Set();
// The ten probe requests arrive together. Only five streams produce content
// at a time, so counting open connections would overstate provider capacity.
async function streamQueuedProbe(res) {
  queuedProbes.add(res);
  res.once('close', () => queuedProbes.delete(res));
  res.setTimeout(5000, () => res.destroy());
  if (queuedProbes.size < 10) return;
  const responses = [...queuedProbes];
  queuedProbes.clear();
  for (const batch of [responses.slice(0, 5), responses.slice(5)]) {
    for (const stream of batch) {
      stream.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      stream.write('data: {"choices":[{"index":0,"delta":{"content":"Hel"}}]}\n\n');
    }
    await delay(120);
    for (const stream of batch) {
      stream.end('data: {"choices":[{"index":0,"delta":{"content":"lo"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
    }
    await delay(75);
  }
}
let calls = 0;
const upstream = serve(async (req, res) => {
  probeFixture.requests++;
  const chunks = [];
  for await (const part of req) chunks.push(part);
  if (Buffer.concat(chunks).includes('probe-editor-roundtrip')) probeFixture.editorRequests++;
  if (process.argv.includes('--showcase') && req.headers.authorization === 'Bearer ' + mockKey &&
      ['/v1/alpha/search', '/v1/images/generations', '/v1/images/edits'].includes(req.url)) {
    standaloneCalls.push(req.url);
    const reject = Buffer.concat(chunks).includes('fixture-unavailable');
    const result = req.url.endsWith('/search')
      ? { output: 'Local search result', results: [] }
      : { created: Math.floor(Date.now() / 1000), data: [{ b64_json: readFileSync(
        new URL('../../frontend/public/wivre-mark.png', import.meta.url)
      ).toString('base64') }] };
    res.writeHead(reject ? 400 : 200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(reject ? { error: { type: 'invalid_request_error', message: 'Fixture unavailable' } } : result));
    return;
  }
  if (process.argv.includes('--showcase') && req.method === 'GET') {
    const charged = probeFixture.meter;
    const n = charged.length;
    const sendMeter = body => {
      res.writeHead(200, { 'Content-Type':'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.url === '/api/status' && !req.headers.authorization) {
      sendMeter({success:true, data:{quota_per_unit:250000}});
      return;
    }
    if (req.headers.authorization === 'Bearer ' + mockKey) {
      if (req.url === '/api/log/token') {
        sendMeter({success:true,data:charged.map((model_name, index) => ({
          request_id:'charge-' + (index + 1), type:2, quota:17, model_name, other:'private-usage-never-expose',
        }))});
        return;
      }
      if (req.url === '/v1/usage') {
        sendMeter({mode:'unrestricted', unit:'USD', remaining:188888, usage:{total:{
          requests:n, input_tokens:48*n, output_tokens:12*n, cache_creation_tokens:0, cache_read_tokens:0,
          total_tokens:60*n, actual_cost: Number((n * 0.00019).toFixed(5)), cost:88888,
        }}});
        return;
      }
    }
  }
  if (process.argv.includes('--showcase') && req.method === 'GET' && req.url === '/v1/models' && req.headers.authorization === 'Bearer ' + mockKey) {
    probeFixture.catalog++;
    const pricing = { prompt:'0.00000125', completion:'0.0000035', input_cache_reads:'0.0000001' };
    res.writeHead(200, { 'Content-Type':'application/json' });
    res.end(JSON.stringify({object:'list',data:[
      {id:'probe-fixed',pricing},{id:'probe-open',pricing:{prompt:'0.01'}},{id:'probe-limited'}, {id:'not-selected',pricing},
    ]}));
    return;
  }
  if (req.url != '/v1/chat/completions' || req.headers.authorization !== 'Bearer ' + mockKey) {
    res.writeHead(404);
    res.end();
    return;
  }
  const { model, messages } = JSON.parse(Buffer.concat(chunks));
  if (process.argv.includes('--showcase') && model?.startsWith('probe-')) {
    probeFixture.chats.push(model);
    if (model === 'probe-unauthorized') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Fixture authorization failed' } }));
      return;
    }
    if (model === 'probe-queued') return streamQueuedProbe(res);
    probeFixture.meter.push(model);
    res.setHeader('X-Oneapi-Request-Id', 'charge-' + probeFixture.meter.length);
    if (model === 'probe-fixed') res.setHeader('X-Concurrency-Limit', '6');
    res.setHeader('X-RateLimit-Limit-Requests', '100');
    if (model === 'probe-limited') {
      res.writeHead(429, {'Content-Type':'application/json'});
      res.end(JSON.stringify({error:{message:'Fixture request limit'}}));
      return;
    }
    if (model === 'probe-open') await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (messages?.some((m) => m.content === 'fixture-unavailable')) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        error: { message: 'Demo request rejected by fixture', type: 'invalid_request_error', code: 'fixture_rejected' },
      }),
    );
    return;
  }
  calls++;
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      id: 'chatcmpl-wivre-ui',
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model,
      choices: [{ index: 0, message: { role: 'assistant', content: 'Hello Wivre' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 48, completion_tokens: 12, total_tokens: 60 },
    }),
  );
});
upstream.listen(0, '127.0.0.1');
await once(upstream, 'listening');
const localProvider = 'http://127.0.0.1:' + upstream.address().port + '/v1';
writeFileSync(
  join(dir, 'config.yml'),
  'server:\n  host: 127.0.0.1\n  port: ' +
    port +
    "\n  base_path: /studio\ndb:\n  dsn: 'file:qa.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)'\nlog:\n  level: warn\n  file:\n    enabled: false\n",
);
const setupCode = process.argv.includes('--extended') && !flows ? randomBytes(32).toString('hex') : undefined;
const gateway = spawn(binary, [], {
  cwd: dir,
  env: { PATH: process.env.PATH, HOME: dir, ...(setupCode ? { WIVRE_SETUP_CODE: setupCode } : {}) },
  stdio: 'ignore',
});
gateway.on('error', (error) => {
  console.error('gateway launch failed: ' + (error.code || error.name || 'unknown'));
});
gateway.on('exit', (code, signal) => {
  if (code !== 0 && signal !== 'SIGTERM') {
    console.error('gateway process exited: code=' + String(code) + ' signal=' + String(signal));
  }
});
async function post(path, body) {
  const r = await fetch(base + path, {
    method: 'POST',
    signal: AbortSignal.timeout(25000),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(projectID ? { 'X-Project-ID': projectID } : {}),
    },
    body: JSON.stringify(body),
  });
  const value = await r.json();
  if (!r.ok || value.errors)
    throw Error('POST ' + path + ' ' + String(value.errors?.[0]?.message ?? r.status).slice(0, 155));
  return value.data ?? value;
}
const gql = (query, variables = {}) => post('/admin/graphql', { query, variables });
let prefix = '';
const shot = (name) => page.screenshot({
  path: join(output, prefix + name + '.png'), animations: 'disabled',
  mask: name === 'failure' ? [page.locator('input[type=password], [data-testid=channel-export-code], [data-testid=channel-import-input]')] : [],
});
async function switchLanguage(from, to) {
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto(base + '/settings/appearance');
  await page.locator('[data-testid=mobile-language-switch] button[title="' + from + '"]').click();
  const changed = page.waitForResponse(
    (r) => r.request().postData()?.includes('preferLanguage') && r.request().postData()?.includes('mutation'),
  );
  await page.getByRole('menuitem', { name: to, exact: true }).click();
  assert.ok(!(await (await changed).json()).errors);
  await expect(page.locator('[data-testid=mobile-language-switch] button[title="' + to + '"]')).toBeVisible();
  await page.keyboard.press('Escape');
}
const selectChinese = () => switchLanguage('English', '中文');
async function visit(route) {
  await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 40000 });
  await page.locator('#content').waitFor({ timeout: 20000 });
  await page.waitForTimeout(430);
}
async function check(route, width) {
  await visit(route);
  if (['/projects', '/users', '/project/users'].includes(route)) {
    const cards = page.getByTestId(route === '/projects' ? 'projects-cards' : 'users-cards');
    await expect(cards.locator('article').first()).toBeVisible();
    await expect.poll(() => cards.evaluate(node => Math.max(...[node, ...node.querySelectorAll('article, .wivre-directory-actions')]
      .map(el => el.scrollWidth - el.clientWidth)))).toBeLessThanOrEqual(1);
  }
  if (width >= 1024 && route === '/channels') {
    await expect(page.getByTestId('channel-cards')).toContainText('Studio test');
    await expect(page.getByTestId('channel-view')).toHaveCount(0);
    await expect(page.getByTestId('channel-cards')).toBeVisible();
  }
  if (width < 768 && route === '/channels') {
    const cards = page.getByTestId('channel-cards');
    await expect(cards).toContainText('Studio test', { timeout: 16000 });
    const first = cards.locator('article').first();
    await first.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const hitTargets = await first.evaluate((el) => {
      // All optional fields can make a card taller than its scrollport.
      // Scroll the target into reach before testing the full 48px hit area.
      const panel = el.closest('.wivre-channel-results').getBoundingClientRect();
      return Array.from(el.querySelectorAll('button')).map((button) => {
        const original = button.getBoundingClientRect();
        const center = original.top + original.height / 2;
        if (center - 24 < Math.max(panel.top, 0) || center + 24 > Math.min(panel.bottom, innerHeight)) {
          button.scrollIntoView({ block: 'center', behavior: 'instant' });
        }
        const box = button.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        const inside = [[0,0],[-23,0],[23,0],[0,-23],[0,23]].every(([dx,dy]) =>
          button.contains(document.elementFromPoint(x+dx,y+dy)));
        return { label: button.getAttribute('data-testid') || button.getAttribute('data-slot') || button.getAttribute('aria-label') || button.innerText,
          inside, box:[box.left,box.top,box.width,box.height].map(Math.round) };
      });
    });
    assert.ok(hitTargets.length >= 6, 'expected selection, status, details and three actions');
    const missed = hitTargets.filter(target => !target.inside);
    assert.ok(!missed.length, 'Unreachable row controls ' + missed.map(({label,box}) => label + ' ' + box).join(' / '));
  }
  if (width >= 1024 && route === '/project/requests') {
    await expect(page.getByTestId('request-cards')).toContainText('deepseek-chat');
    await expect(page.getByTestId('request-view')).toHaveCount(0);
  }
  if (width < 768 && route === '/project/requests')
    await expect(page.getByTestId('request-cards')).toContainText('deepseek-chat');
  const state = await page.evaluate(() => {
    const text = document.body.innerText;
    const content = document.querySelector('#content');
    const root = document.documentElement;
    const nav = document.querySelector('nav.wivre-glass');
    const bottom = nav?.getBoundingClientRect().top;
    const pager = content?.querySelector('[aria-label="Go to last page"],[aria-label="Last page"]');
    return {
      path: location.pathname,
      width: root.clientWidth,
      overflow: root.scrollWidth - root.clientWidth,
      contentOverflow: content ? content.scrollWidth - content.clientWidth : null,
      pagerBlocked: !!(pager && bottom && pager.getBoundingClientRect().bottom > bottom),
      nav: !!nav,
      rawKeys: (
        text.match(/\b(?:wivre|sidebar|system|channels|plugins|requests|dashboard|common|projects|users|projectUsers)\.[a-zA-Z]+\.[a-zA-Z.]+/g) ??
        []
      ).slice(0, 5),
      fault:
        !!document.querySelector(
          '[role=alert] h1,[data-testid="status-401"],[data-testid="status-403"],[data-testid="status-404"],[data-testid="status-500"],[data-testid="status-503"]',
        ) ||
        /Something went wrong|Unexpected Application Error|This page does not exist|404 Page Not Found|Cannot read properties/.test(
          text,
        ),
      heading: content
        ?.querySelector('h1,h2,[data-slot="tabs-trigger"][aria-selected="true"]')
        ?.textContent?.slice(0, 50),
    };
  });
  checks.push({ route, locale: prefix ? 'zh' : 'en', ...state });
  await audit(route);
  if (
    state.path !== '/studio' + route.split('?')[0] ||
    state.contentOverflow > 1 ||
    state.overflow > 1 ||
    state.fault ||
    state.pagerBlocked ||
    state.nav !== width < 768 ||
    state.rawKeys.length
  )
    errors.push({ route, ...state });
  if (
    [
      '/',
      '/channels',
      '/analytics',
      '/plugins?tab=market',
      '/project/requests',
      '/project/playground',
      '/project/api-keys',
      '/projects',
      '/users',
      '/project/users',
      '/models',
      '/system?tab=general',
      '/system/operations?tab=storage',
    ].includes(route)
  ) {
    if (route === '/project/api-keys') {
      assert.ok(!await page.locator('body').innerText().then(text => text.includes(testKey)), 'unmasked test key');
    }
    const modelReview = route === '/models' && prefix === 'zh-' && [1440,390].includes(width);
    const model = page.locator('article[aria-label="wivre-route-fixture"]');
    if (modelReview) await expect(model).toBeVisible();
    await shot(width + '-' + (route.split('?')[0].replaceAll('/', '-').slice(1) || 'home'));
    if (modelReview) {
      const expand = model.getByRole('button',{name:/展开模型详情/});
      await expand.press('Enter');
      const details = model.getByTestId('model-details');
      await expect(details).toContainText('默认启用推理');
      await expect(details).toContainText('未提供');
      await expect(details).toContainText('$0');
      await expect(model.getByRole('button',{name:/收起模型详情/})).toHaveAttribute('aria-controls',await details.getAttribute('id'));
      await expect.poll(() => details.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
      await details.scrollIntoViewIfNeeded();
      await shot(width + '-model-details');
    }
  }
}
async function checkRefraction() {
  const nav = page.locator('nav.wivre-glass');
  await expect(nav.locator('svg:has(feDisplacementMap)')).toBeVisible();
  await expect(nav).toHaveAttribute('data-refraction', '');
  const box = await nav.boundingBox();
  assert.ok(box);
  await page.evaluate(() => {
    const stripes = document.createElement('div');
    stripes.id = 'test-stripes';
    stripes.style.cssText =
      'position:fixed;inset:0;z-index:39;pointer-events:none;background:repeating-linear-gradient(70deg,#111 0 55px,#eee 55px 110px)';
    document.querySelector('nav.wivre-glass').before(stripes);
  });
  await page.waitForTimeout(300);
  const capture = async () =>
    Buffer.from(await page.screenshot({ clip: box, animations: 'disabled' })).toString('base64');
  const original = await capture();
  writeFileSync(join(output, 'edge.png'), Buffer.from(original, 'base64'));
  console.log('Glass filter', await nav.evaluate((el) => getComputedStyle(el).backdropFilter));
  await nav.evaluate((el) => el.querySelector('feDisplacementMap').setAttribute('scale', '0'));
  await page.waitForTimeout(300);
  const baseline = await capture();
  writeFileSync(join(output, 'plain.png'), Buffer.from(baseline, 'base64'));
  await nav.evaluate((el) => el.querySelector('feDisplacementMap').setAttribute('scale', '34'));
  await page.evaluate(() => document.getElementById('test-stripes')?.remove());
  const delta = await page.evaluate(
    async ([a, b]) => {
      const decode = async (raw) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + raw;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
      };
      const first = await decode(a),
        second = await decode(b);
      let edge = 0,
        center = 0;
      for (let y = 0; y < first.height; y++)
        for (let x = 0; x < first.width; x++) {
          const k = (y * first.width + x) * 4;
          const diff = Math.max(...[0, 1, 2].map((i) => Math.abs(first.data[k + i] - second.data[k + i])));
          // Ignore the one or two RGB levels of rounding introduced by converting
          // an 8-bit neutral displacement map to fractional sample coordinates.
          if (diff >= 3) {
            if (Math.min(x, y, first.width - 1 - x, first.height - 1 - y) < 15) edge++;
            else center++;
          }
        }
      return { edge, center };
    },
    [original, baseline],
  );
  console.log('Glass pixel difference', delta);
  assert.ok(delta.edge > 25, 'no visible refraction in Chromium');
  assert.ok(delta.center < delta.edge / 4, 'unexpected center displacement');
}
try {
  for (let i = 0; i < 130; i++) {
    if (gateway.exitCode !== null) throw Error('startup failed');
    if (
      await fetch(base + '/admin/system/status')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await delay(160);
  }
  if (!extras || flows)
    await post('/admin/system/initialize', {
      ownerEmail: credentials.email,
      ownerPassword: credentials.password,
      ownerFirstName: 'Ada',
      ownerLastName: 'Chen',
      brandName: 'Wivre',
      preferLanguage: 'en',
    });
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--disable-dev-shm-usage'],
  });
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 1440, height: 940 },
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  const localDist = process.argv.includes('--local-dist');
  const assets = new URL('../../frontend/dist/', import.meta.url);
  const index = localDist
    ? readFileSync(new URL('index.html', assets), 'utf8')
        .replaceAll('="/assets/', '="/studio/assets/')
        .replace('href="/favicon"', 'href="/studio/favicon"')
        .replace('<head>', '<head><meta name="wivre-base-path" content="/studio">')
    : '';
  const routeFixture = (r) => {
    const url = r.request().url();
    if (!url.startsWith(base + '/')) return r.abort();
    if (localDist && r.request().method() === 'GET') {
      if (!url.includes('/studio/admin/') && !url.includes('/studio/oauth/oidc/authorize/') && r.request().resourceType() === 'document' && r.request().frame().parentFrame() === null) {
        return r.fulfill({ contentType: 'text/html; charset=utf-8', body: index });
      }
      const path = new URL(url).pathname.slice('/studio/'.length);
      if (/^assets\/[a-zA-Z0-9_.-]+$/.test(path)) return r.fulfill({ path: new URL(path, assets).pathname });
    }
    return r.continue();
  };
  await context.route('**/*', routeFixture);
  page = await context.newPage();
  page.setDefaultTimeout(26000);
  page.on('pageerror', (e) => errors.push({ fault: 'pageerror', message: e.message.slice(0, 160) }));
  if (extras && !flows) {
    const verifyPublic = async (route, selector) => {
      await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.locator(selector).first().waitFor();
      const state = await page.evaluate(() => ({
        path: location.pathname,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        rawKeys:
          document.body.innerText.match(/\b(?:wivre|auth|initialization|users|apiKeyUsage)\.[a-zA-Z]+\.[a-zA-Z.]+/g) ??
          [],
      }));
      assert.equal(state.path, '/studio' + route);
      assert.ok(state.overflow <= 1, route + ' overflows by ' + state.overflow);
      assert.deepEqual(state.rawKeys, []);
      checks.push({ route, locale: 'en', width: page.viewportSize().width, public: true, ...state });
    };
    await page.setViewportSize({ width: 360, height: 840 });
    await verifyPublic('/initialization', 'input[name=ownerEmail]');
    await expect(page.locator('input[name=brandName]')).toHaveValue('Wivre');
    if (setupCode) {
      const status = await fetch(base + '/admin/system/status').then((r) => r.json());
      assert.equal(status.setupCodeRequired, true);
      assert.ok(!JSON.stringify(status).includes(setupCode));
      const field = page.locator('input[name=setupCode]');
      await expect(field).toHaveAttribute('type', 'password');
    } else {
      await expect(page.locator('input[name=setupCode]')).toHaveCount(0);
    }
    await shot('initialization');
    if (setupCode) await page.locator('input[name=setupCode]').fill(setupCode);
    for (const [name, value] of Object.entries({
      ownerEmail: credentials.email,
      ownerPassword: credentials.password,
      ownerFirstName: 'Ada',
      ownerLastName: 'Chen',
    })) {
      await page.locator('input[name=' + name + ']').fill(value);
    }
    const init = page.waitForResponse((r) => r.url().endsWith('/admin/system/initialize'));
    await page.locator('form button[type=submit]').click();
    assert.ok((await init).ok());
    if (setupCode) {
      const status = await fetch(base + '/admin/system/status').then((r) => r.json());
      assert.equal(status.isInitialized, true);
      assert.equal(status.setupCodeRequired, undefined);
      console.log('PASS owner setup code appears only on a guarded, uninitialized deployment');
    }
    await page.getByTestId('sign-in-email').waitFor();
    await page.goto(base + '/initialization');
    await page.getByTestId('sign-in-email').waitFor();
    assert.equal(new URL(page.url()).pathname, '/studio/sign-in');
    await page.locator('a[href$="/forgot-password"]').click();
    await expect(page.getByTestId('account-help')).toBeVisible();
    await page.getByTestId('account-help').getByRole('link').click();
    await page.getByTestId('sign-in-email').waitFor();
    const anonymousQueries = [];
    const trackAnonymous = (request) => {
      if (request.url().endsWith('/admin/graphql')) anonymousQueries.push(request.method());
    };
    page.on('request', trackAnonymous);
    await page.goto(base + '/');
    await page.getByTestId('sign-in-email').waitFor();
    await page.waitForLoadState('networkidle');
    page.off('request', trackAnonymous);
    assert.deepEqual(anonymousQueries, [], 'Anonymous visitors must not request project or account data');
    assert.equal(await page.locator('[data-sonner-toast][data-type="error"]').count(), 0);
    console.log('PASS first-run form, completed setup redirect and recovery round trip');
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 820 : 940 });
      await verifyPublic('/sign-in', '[data-testid=sign-in-email]');
      await expect(page.getByTestId('browser-login-guide')).toHaveCount(0);
      await expect(page.locator('#auth-card-wrapper')).toContainText(new URL(base).host + '/studio');
      await expect(page.locator('.wivre-flow-river')).toHaveCSS('animation-name', 'none');
      await shot('entry-' + width);
      await verifyPublic('/sign-up', 'a[href$="/sign-in"]');
      await verifyPublic('/forgot-password', '[data-testid=account-help]');
      await verifyPublic('/api-key-usage', '[data-testid=api-key-usage-key-input]');
      await expect(page.getByTestId('api-key-usage-submit')).toBeDisabled();
      for (const code of [401, 403, 404, 500, 503]) {
        await verifyPublic('/' + code, '[data-testid=status-' + code + ']');
        if (code === 404) {
          await page.getByRole('searchbox').fill('playground');
          await expect(page.locator('a[href$="/project/playground"]')).toBeVisible();
        }
      }
      const reason = width === 320 ? '?error=access_denied' : '';
      await page.goto(base + '/oauth/oidc/idp-callback' + reason, { waitUntil: 'domcontentloaded' });
      await page.waitForURL((url) => url.pathname === '/studio/sign-in');
      await expect(page.getByTestId('sign-in-email')).toBeVisible({ timeout: 16000 });
      console.log('PASS public screens and OIDC callback recovery', width);
    }
    await page.setViewportSize({ width: 1440, height: 940 });
  }
  await page.goto(base + '/sign-in');
  await page.getByTestId('sign-in-email').waitFor();
  await shot('signin');
  if (extras) {
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(page.getByTestId('sign-in-password')).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(page.getByTestId('sign-in-password')).toHaveAttribute('type', 'password');
  }
  await audit('/sign-in');
  if (reading) {
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: width === 1440 ? 940 : 844 });
      await page.emulateMedia({ colorScheme: width === 1440 ? 'dark' : 'light', reducedMotion: 'reduce' });
      await page.reload();
      await page.getByTestId('sign-in-email').waitFor();
      await page.waitForTimeout(500);
      await auditor.reviewPage(page, '/sign-in', width, observations, output);
    }
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  }
  if (auditMode) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.waitForTimeout(500);
    await audit('/sign-in');
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  }
  await page.evaluate(() => {
    localStorage.setItem('unrelated_access_token', 'legacy-fixture');
    sessionStorage.setItem('wivre:/other:access_token', 'other-fixture');
  });
  await page.reload();
  if (extras) {
    const formEmail = page.getByTestId('sign-in-email');
    const formPassword = page.getByTestId('sign-in-password');
    for (const field of [formEmail, formPassword]) assert.equal(await field.getAttribute('aria-describedby'), null);
    await page.getByTestId('sign-in-submit').click();
    for (const field of [formEmail, formPassword]) {
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      await expect(field).toHaveAttribute('aria-describedby', /-message$/);
      assert.ok(
        await field.evaluate((input) =>
          input
            .getAttribute('aria-describedby')
            .split(' ')
            .every((id) => document.getElementById(id)?.innerText.trim()),
        ),
      );
    }
    console.log('PASS login validation announces only rendered messages');
  }
  if (publicOnly) {
    await page.getByTestId('sign-in-email').fill(credentials.email);
    await page.getByTestId('sign-in-password').fill('short');
    const rejected = page.waitForResponse(r => r.url().endsWith('/admin/auth/signin'));
    await page.getByTestId('sign-in-submit').click();
    assert.equal((await rejected).status(), 401);
    await expect(page.getByTestId('sign-in-error')).toBeVisible();
    await expect(page.getByTestId('sign-in-email')).toHaveValue(credentials.email);
    console.log('PASS existing password reaches the server and a rejected login leaves a usable form');
  }
  await page.getByTestId('sign-in-email').fill(credentials.email);
  await page.getByTestId('sign-in-password').fill(credentials.password);
  const signin = page.waitForResponse((r) => r.url().endsWith('/admin/auth/signin'));
  await page.getByTestId('sign-in-submit').click();
  const data = await (await signin).json();
  token = data.token ?? data.data?.token;
  assert.ok(token);
  await page.locator('#content').waitFor();
  await page.getByTestId('mode-team').click();
  await page.getByTestId('mode-team').waitFor({ state: 'hidden' });
  if (process.argv.includes('--workspace') || (auditMode && !process.argv.includes('--separate-workspace'))) {
    const { exerciseWorkspace } = await import('./acceptance/workspace.mjs');
    const desktopLabel = process.argv.includes('--desktop-label');
    if (desktopLabel) {
      // This gateway was just initialized with an empty temporary home.
      // Use its real project name field, not a text overlay in the browser.
      const projects = (await gql('{ projects(first:2){edges{node{id}}} }')).projects.edges;
      assert.equal(projects.length, 1);
      const change = await gql('mutation($id:ID!){updateProject(id:$id,input:{name:"Wivre Desktop"}){name}}',
        {id:projects[0].node.id});
      assert.equal(change.updateProject.name,'Wivre Desktop');
    }
    await exerciseWorkspace(browser, base, token, output, routeFixture, desktopLabel);
  }
  if (process.argv.includes('--workspace') || process.argv.includes('--touch')) {
    const { exerciseTouch } = await import('./acceptance/touch.mjs');
    await exerciseTouch(browser, base, token, output, routeFixture);
  }
  await page.reload();
  await page.locator('#content').waitFor();
  assert.ok(
    await page.evaluate(
      () =>
        !!sessionStorage.getItem('wivre:/studio:access_token') &&
        sessionStorage.getItem('wivre:/other:access_token') === 'other-fixture' &&
        localStorage.getItem('unrelated_access_token') === 'legacy-fixture',
    ),
  );
  const other = await context.newPage();
  await other.goto(base + '/');
  await other.getByTestId('sign-in-email').waitFor();
  await other.close();
  console.log('PASS isolated login and reload');
  if (extras && !flows) {
    await visit('/help-center');
    await expect(page.getByTestId('wivre-help').locator('article')).toHaveCount(6);
    await expect(page.getByTestId('wivre-help').locator('a[href*="operations"]')).toHaveAttribute(
      'href',
      /operations\?tab=storage/,
    );
    await shot('help');
    for (const [legacy, target] of [
      ['/chats', '/project/playground'],
      ['/permission', '/roles'],
      ['/permission-demo', '/roles'],
      ['/settings', '/settings/profile'],
    ]) {
      await page.goto(base + legacy, { waitUntil: 'domcontentloaded' });
      await page.waitForURL((u) => u.pathname === '/studio' + target);
      await page.locator('#content').waitFor();
    }
    console.log('PASS help topics, storage shortcut and compatibility redirects');
    await visit('/');
  }
  if (process.argv.includes('--workspace') && process.argv.includes('--desktop-label')) {
    const { localizedControls } = await import('./acceptance/localized-controls.mjs');
    await localizedControls({ page, output, base, visit, gql, selectChinese, localProvider, mockKey });
  }
  if (process.argv.includes('--showcase')) {
    const { captureShowcase } = await import('./acceptance/showcase.mjs');
    await captureShowcase({ page, base, output, visit, gql, mockKey, localProvider, switchLanguage, standaloneCalls, probeFixture });
    assert.deepEqual(errors, []);
  } else if (publicOnly || process.argv.includes('--workspace') || process.argv.includes('--touch')) {
    assert.deepEqual(errors, []);
    console.log('PASS', checks.length, 'public checks');
  } else if (process.argv.includes('--optics')) {
    await page.setViewportSize({ width: 390, height: 844 });
    await visit('/settings/appearance');
    await checkRefraction();
  } else {
    await expect(page.getByTestId('team-overview')).toBeVisible();
    await page.getByRole('button', { name: 'Connect a client' }).click();
    const target = page.getByTestId('client-presets');
    await expect(target).toContainText(base + '/v1');
    await shot('client');
    if (extras) {
      await target.getByRole('tab', { name: 'Codex' }).click();
      await expect(target.locator('code')).toContainText('base_url = "' + base + '/v1"');
      await expect(target.locator('code')).toContainText('env_key = "WIVRE_API_KEY"');
      await expect(target.locator('code')).toContainText('wire_api = "responses"');
      await shot('client-codex');
      await target.getByRole('tab', { name: 'Claude Code' }).click();
      await expect(target.locator('code')).toContainText("export ANTHROPIC_BASE_URL='" + base + "'");
      await expect(target.locator('code')).toContainText('ANTHROPIC_AUTH_TOKEN=');
      assert.ok(!(await target.innerText()).includes(token));
      await shot('client-claude');
      console.log('PASS Codex and Claude Code subpath previews');
    }
    await page.keyboard.press('Escape');
    await visit('/plugins?tab=market');
    const entries = page.getByTestId('plugin-market-entry');
    await expect(entries).toHaveCount(4, { timeout: 12000 });
    const provider = entries.filter({ hasText: 'wivre.deepseek' });
    await provider.getByRole('combobox').selectOption('2.0.0');
    const install = page.waitForResponse((r) => r.request().postData()?.includes('mutation InstallPluginFromMarket'));
    await provider.getByRole('button', { name: 'Install', exact: true }).click();
    const receipt = await (await install).json();
    if (receipt.errors) throw Error(receipt.errors[0].message.slice(0, 150));
    const plugin = receipt.data.installPluginFromMarket.plugin;
    assert.equal(plugin.version, '2.0.0');
    const enabled = await gql(
      'mutation Enable($id:ID!){enablePlugin(id:$id,grantedPermissions:[],grantedNetwork:[]){enabled}}',
      { id: plugin.id },
    );
    assert.ok(enabled.enablePlugin.enabled);
    console.log('PASS bundled market selection, digest and enable');
    if (extras) {
      const catalog = (await gql('{pluginMarket{id registryID version sha256}}')).pluginMarket;
      for (const [pluginID, permissions] of [
        ['wivre.diagnostics', []],
        ['wivre.quota', ['read_channels']],
        ['wivre.alerts', ['webhook']],
      ]) {
        const entry = catalog.find((e) => e.id === pluginID);
        assert.ok(entry);
        const {
          installPluginFromMarket: { plugin: receipt },
        } = await gql(
          'mutation($id:String!,$registry:String!,$version:String!,$sha:String!){installPluginFromMarket(registryID:$registry,pluginID:$id,version:$version,expectedSHA256:$sha){plugin{id version enabled}}}',
          { id: entry.id, registry: entry.registryID, version: entry.version, sha: entry.sha256 },
        );
        assert.equal(receipt.enabled, false);
        const { enablePlugin: result } = await gql(
          'mutation($id:ID!,$p:[String!]!){enablePlugin(id:$id,grantedPermissions:$p,grantedNetwork:[]){enabled}}',
          { id: receipt.id, p: permissions },
        );
        assert.equal(result.enabled, true);
      }
      console.log('PASS all four marketplace packages installed with scoped grants');
      await visit('/plugins?tab=market');
      await page.getByTestId('market-state-installed').click();
      await expect(entries).toHaveCount(4);
      const pluginTerm = page.getByTestId('plugin-search');
      await pluginTerm.fill('wivre.deepseek');
      await expect(entries).toHaveCount(1);
      await provider.getByTestId('market-inspect').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.locator('.wivre-plugin-tools [role=tab]').first().click();
      await expect(pluginTerm).toHaveValue('');
      await page.locator('.wivre-plugin-tools [role=tab]').last().click();
      await expect(pluginTerm).toHaveValue('wivre.deepseek');
      await expect(page.getByTestId('market-state-installed')).toHaveAttribute('aria-pressed','true');
      await pluginTerm.clear();
      await provider.locator('summary').click();
      await expect(provider.locator('code')).toHaveText(/^[a-f0-9]{64}$/);
      await provider.getByRole('button', { name: 'Change version' }).click();
      const changeVersion = page.getByRole('alertdialog');
      await expect(changeVersion).toContainText('2.0.0');
      await expect(changeVersion).toContainText('SHA-256');
      await changeVersion.getByRole('button', { name: 'Cancel' }).click();
      await expect(changeVersion).not.toBeVisible();
      await visit('/plugins');
      await page.getByTestId('plugin-state-active').click();
      await expect(page.getByTestId('plugin-row').filter({ hasText: 'wivre.deepseek' })).toContainText('2.0.0');
      await page.getByTestId('plugin-state-disabled').click();
      await expect(page.getByTestId('plugin-row').filter({ hasText: 'wivre.deepseek' })).toHaveCount(0);
      console.log('PASS catalog selection, checksum, cancel version change and installed filters');
    }
    await visit('/channels');
    if (extras) {
      const initial = page.viewportSize();
      const first = page.getByTestId('first-channel');
      for (const width of [1440, 320]) {
        await page.setViewportSize({ width, height: width > 600 ? 940 : 844 });
        await expect(first).toBeVisible();
        await expect(first.getByRole('button')).toBeEnabled();
        await expect(first.getByRole('link')).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await expect.poll(() => first.evaluate(element => {
          const list = element.closest('.wivre-channel-results');
          const outer = list.getBoundingClientRect();
          const inner = element.getBoundingClientRect();
          const centerX = outer.x + list.clientLeft + list.clientWidth / 2;
          const centerY = outer.y + list.clientTop + list.clientHeight / 2;
          const options = [...element.querySelectorAll('button, a')];
          return Math.abs(inner.x + inner.width / 2 - centerX) <= 2 &&
            list.scrollHeight <= list.clientHeight + 2 && Math.abs(inner.y + inner.height / 2 - centerY) <= 2 &&
            getComputedStyle(element.querySelector('h2')).textAlign === 'center' &&
            list.scrollWidth <= list.clientWidth + 1 && options.every(button => {
              const area = button.getBoundingClientRect();
              return area.height >= 40 && area.x >= outer.x && area.right <= outer.right + 1 &&
                area.y >= outer.y && area.bottom <= outer.bottom + 1 && area.bottom <= window.innerHeight;
            });
        })).toBe(true);
        await shot('channel-first-' + width);
        if (width === 320) {
          await expect(page.getByRole('button', { name: 'Add Channel', exact: true })).toHaveCount(1);
          await page.getByTestId('channel-setup-import').click();
          const dialog = page.getByTestId('channel-import');
          await expect(dialog.getByTestId('channel-import-input')).toBeVisible();
          await expect(dialog.getByTestId('channel-import-input')).toHaveValue('');
          await expect(dialog.getByTestId('channel-import-file')).toBeEnabled();
          await expect(dialog.getByTestId('channel-import-preview')).toBeDisabled();
          await expect(dialog.getByTestId('channel-import-preview')).toBeInViewport({ ratio: 0.95 });
          await expect.poll(() => dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
          await page.getByTestId('channel-import-cancel').click();
          await expect(dialog).toBeHidden();
        }
      }
      const archivedTitle = 'Archived setup fixture';
      const { createChannel: archivedSetup } = await gql(
        'mutation($input:CreateChannelInput!){createChannel(input:$input){id status}}',
        { input: { name: archivedTitle, type: 'openai', baseURL: localProvider,
          credentials: { apiKeys: [mockKey] }, supportedModels: ['first-archived'], defaultTestModel: 'first-archived' } },
      );
      try {
        const { updateChannelStatus } = await gql(
          'mutation($id:ID!){updateChannelStatus(id:$id,status:archived){status}}', { id: archivedSetup.id });
        assert.equal(updateChannelStatus.status, 'archived');
        await visit('/channels');
        await expect(page.getByTestId('archived-channels')).toBeVisible();
        await expect(first).toHaveCount(0);
        await page.getByTestId('view-archived-channels').click();
        await expect(page.getByTestId('channel-cards').getByRole('article', { name: archivedTitle })).toBeVisible();
        await expect(page.getByTestId('channel-setup-import')).toHaveCount(0);
        await expect(page.getByTestId('add-channel-button')).toBeVisible();
        const { node } = await gql('query($id:ID!){node(id:$id){... on Channel{status}}}', { id: archivedSetup.id });
        assert.equal(node.status, 'archived');
      } finally {
        await gql('mutation($ids:[ID!]!){bulkDeleteChannels(ids:$ids)}', { ids: [archivedSetup.id] });
      }
      await page.setViewportSize(initial);
      await visit('/channels');
      await expect(first).toBeVisible();
      console.log('PASS both first-run choices fit and archive-only lists open without restoring a channel');
      await first.getByRole('button').click();
    } else {
      await page.getByTestId('add-channel-button').click();
    }
    const editor = page.getByTestId('channel-editor');
    const selector = page.getByTestId('choose-provider');
    const providerDirectory = editor.getByTestId('channel-provider-directory');
    await expect(providerDirectory).toBeVisible();
    await expect(selector).toHaveCount(0);
    await expect(editor.getByTestId('channel-name-input')).toBeHidden();
    await expect(editor.getByTestId('channel-submit-button')).toHaveCount(0);
    if (extras) {
      const dimensions = page.viewportSize();
      await page.setViewportSize({ width: 390, height: 844 });
      const chooseProvider = selector;
      const providerSearch = page.getByTestId('provider-search');
      await expect(providerDirectory.locator('[role=option][aria-selected=true]')).toHaveCount(0);
      await expect(providerDirectory.locator('[data-provider-group=direct] [role=option]')).toHaveCount(8);
      await expect(providerDirectory.locator('[data-preset="wivre.deepseek/chat"]')).toBeVisible();
      await shot('channel-brands-390');
      await providerSearch.fill('MiMo');
      await page.getByTestId('provider-xiaomi').click();
      await expect(page.locator('input[name=baseURL]')).toHaveValue(/xiaomimimo/);
      await chooseProvider.click();
      await expect(page.getByTestId('provider-xiaomi')).toHaveAttribute('aria-selected', 'true');
      await providerSearch.fill('DeepSeek');
      await expect(page.getByTestId('provider-deepseek')).toBeVisible();
      await expect(page.getByTestId('provider-openai')).toHaveCount(0);
      await providerSearch.clear();
      await page.getByTestId('provider-openai').click();
      await expect(chooseProvider).toHaveAttribute('aria-expanded', 'false');
      await shot('channel-default-390');
      const formatPicker = page.getByTestId('api-format-select');
      const baseField = page.getByTestId('channel-base-url-input');
      for (const [brand, label, variant, host] of [
        ['gemini','Gemini OAuth','antigravity','accounts.google.com'],
        ['xai','Grok OAuth','xai_subscription','auth.x.ai'],
        ['anthropic','Claude Code OAuth','claudecode','claude.ai'],
        ['openai','Codex OAuth','codex','auth.openai.com'],
      ]) {
        await chooseProvider.click();
        await page.getByTestId('provider-' + brand).click();
        await formatPicker.click();
        await expect(page.getByRole('option',{name:/Codex compatible|Claude Code compatible/})).toHaveCount(0);
        await page.keyboard.press('Escape');
        const url = 'https://example.invalid/' + variant;
        await baseField.fill(url);
        const login = page.getByTestId('access-' + variant);
        await expect(login).toHaveText(label);
        await login.click();
        await expect(login).toHaveAttribute('aria-pressed','true');
        await expect(formatPicker).toHaveCount(0);
        await expect(page.getByTestId('oauth-login')).toBeVisible();
        await shot('channel-oauth-' + brand);
        // Verify the four real start handlers without leaving the test app,
        // submitting an account, or saving a consent URL in the artifacts.
        await page.getByTestId('oauth-start').click();
        await expect.poll(() => page.getByTestId('oauth-authorize').evaluateAll(nodes => {
          const href = nodes[0]?.href;
          if (!href) return null;
          const target = new URL(href);
          return {host:target.host, scheme:target.protocol, flow:target.searchParams.get('response_type')};
        })).toEqual({host, scheme:'https:', flow:'code'});
        await page.getByTestId('access-' + brand).click();
        await expect(page.getByTestId('access-' + brand)).toHaveAttribute('aria-pressed','true');
        await expect(page.getByTestId('oauth-login')).toHaveCount(0);
        await expect(formatPicker).toBeVisible();
        await expect(baseField).toHaveValue(url);
      }
      console.log('PASS four OAuth starts, API formats and restored custom addresses');
      await page.getByTestId('access-codex').click();
      const transport = page.getByTestId('codex-transport');
      for (const option of ['available','prefer','http']) {
        await transport.click();
        const item = page.locator('[data-transport="' + option + '"]');
        const label = await item.innerText();
        await item.click();
        await expect(transport).toHaveText(label.trim());
        if (option === 'prefer') {
          const details = editor.locator('details:has([data-testid=codex-responses-websocket-url])');
          await details.locator('summary').click();
          await expect(details.locator('code')).toBeVisible();
          await shot('channel-transport-390');
          await details.locator('summary').click();
        }
      }
      await page.getByTestId('access-openai').click();
      await page.setViewportSize(dimensions);
    }
    if (extras) await selector.click();
    await page.locator('[data-preset="wivre.deepseek/chat"]').click();
    await expect(page.locator('input[name=baseURL]')).toHaveValue('https://api.deepseek.com/v1');
    await expect(page.getByTestId('channel-name-input')).toHaveValue('DeepSeek');
    await expect(selector).toHaveCount(1);
    await expect(selector).toContainText('DeepSeek');
    await page.getByTestId('channel-api-key-input').fill('fixture-one\nfixture-two');
    await expect(selector).toBeDisabled();
    const policy = page.getByTestId('channel-api-key-strategy-select');
    const uses = page.getByTestId('channel-api-key-round-robin-input');
    await expect(policy).toHaveText('Session affinity');
    await expect(uses).toHaveCount(0);
    for (const kind of ['random','round_robin','round_robin_success','priority','fixed','sticky']) {
      await policy.click();
      const item = page.locator('[data-strategy="' + kind + '"]');
      const label = await item.innerText();
      await item.click();
      await expect(policy).toHaveText(label.trim());
      if (kind.startsWith('round_robin')) {
        await expect(uses).toBeEditable();
        if (kind === 'round_robin') await uses.fill('3');
        await expect(uses).toHaveValue('3');
      } else await expect(uses).toHaveCount(0);
    }
    await page.getByTestId('channel-api-key-input').fill('');
    await shot('channel-form');
    if (extras) {
      const original = page.viewportSize();
      for (const [width, height] of [[320, 640], [390, 844], [820, 1180], [1180, 820], [844, 390]]) {
        await page.setViewportSize({ width, height });
        await expect(page.getByTestId('channel-submit-button')).toBeInViewport({ ratio: 0.96 });
        const tab = key => editor.getByTestId('channel-editor-' + key);
        await expect(tab('connect')).toHaveAttribute('aria-selected', 'true');
        await expect(editor.getByRole('tablist').getByRole('tab')).toHaveCount(5);
        await expect(editor.locator('#channel-panel-connection')).toBeVisible();
        await expect(editor.locator('#channel-panel-models')).toBeVisible();
        await expect(editor.locator('#channel-panel-runtime')).toBeHidden();
        await expect(page.getByTestId('channel-focus-models')).toHaveCount(0);
        await selector.click();
        const menu = editor.locator('.wivre-providers');
        await expect(menu).toBeVisible();
        await expect(editor.getByTestId('channel-name-input')).toBeVisible();
        await expect(menu.locator('[data-preset="wivre.deepseek/chat"]')).toHaveAttribute('aria-selected', 'true');
        await expect(menu.getByTestId('provider-deepseek')).toHaveAttribute('aria-selected', 'false');
        await expect.poll(() => menu.evaluate(el => {
          const dialog = el.closest('[data-testid=channel-editor]').getBoundingClientRect();
          const bounds = el.getBoundingClientRect();
          const list = el.querySelector('.wivre-provider-list');
          return bounds.left >= dialog.left - 1 && bounds.right <= dialog.right + 1 &&
            bounds.top >= dialog.top - 1 && bounds.bottom <= dialog.bottom + 1 &&
            el.clientWidth <= 608 && el.clientHeight <= 544 && list.scrollWidth <= list.clientWidth + 1;
        })).toBe(true);
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        await expect(selector).toBeFocused();
        await tab('connect').press('ArrowRight');
        await expect(tab('routing')).toBeFocused();
        await expect(tab('routing')).toHaveAttribute('aria-selected', 'true');
        await expect(editor.locator('[data-slot=dialog-title]')).toBeInViewport({ ratio: 0.98 });
        await expect(editor.locator('[data-slot=dialog-close]').first()).toBeInViewport({ ratio: 0.96 });
        await expect(editor.locator('#channel-panel-routing')).toBeVisible();
        await expect(editor.getByTestId('editor-affinity')).toBeVisible();
        await expect(editor.getByTestId('editor-limits')).toBeVisible();
        await tab('models').click();
        await expect(editor.getByTestId('editor-aliases')).toBeVisible();
        await expect(editor.getByTestId('editor-transforms')).toBeVisible();
        await tab('transport').click();
        for (const key of ['runtime', 'reliability']) {
          const panel = editor.locator('#channel-panel-' + key);
          await expect(panel.locator('[data-editor-section]:visible')).toHaveCount(2);
        }
        await tab('transport').press('End');
        await expect(tab('checks')).toBeFocused();
        await expect(editor.getByTestId('editor-save-first')).toBeVisible();
        await tab('checks').press('Home');
        await expect(tab('connect')).toBeFocused();
        await expect(tab('connect')).toHaveAttribute('aria-selected', 'true');
        const name = page.getByTestId('channel-name-input');
        await expect(name).toHaveValue('DeepSeek');
        await name.scrollIntoViewIfNeeded();
        await expect(name).toBeInViewport({ ratio: 0.98 });
        await expect.poll(() => editor.evaluate((dialog) => {
          const form = dialog.querySelector('.wivre-editor-fields');
          return Math.max(dialog.scrollWidth - dialog.clientWidth, form.scrollWidth - form.clientWidth);
        }), { message: 'Channel editor must fit at ' + width }).toBeLessThanOrEqual(1);
        if (width === 320 || width === 390 || width === 820) await shot('channel-editor-' + width);
      }
      await page.setViewportSize(original);
      console.log('PASS provider search, form anchors and preserved channel settings across phone and tablet sizes');
    }
    await page.locator('input[name=baseURL]').fill(localProvider);
    await page.getByTestId('channel-name-input').fill('Studio test');
    await page.getByTestId('channel-api-key-input').fill(mockKey);
    const channelResponse = page.waitForResponse((r) => r.request().postData()?.includes('mutation CreateChannel('), {
      timeout: 14000,
    });
    await page.getByTestId('channel-submit-button').click();
    const response = await (await channelResponse).json();
    if (response.errors) throw Error(response.errors[0].message.slice(0, 160));
    const channel = response.data.createChannel;
    assert.equal(channel.baseURL, localProvider);
    if (channel.status !== 'enabled')
      await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}', { id: channel.id });
    console.log('PASS provider preset, credential lock, channel submission');
    if (extras) {
      await (await import('./acceptance/channel-list.mjs')).exerciseChannelList(page, base, output, gql);
      await (await import('./acceptance/channel-import.mjs')).exerciseChannelImport(page, base, output, gql);
      const original = (await gql('query($id:ID!){node(id:$id){...on Channel{supportedModels}}}',{id:channel.id})).node.supportedModels;
      const changeModels = supportedModels => gql('mutation($id:ID!,$input:UpdateChannelInput!){updateChannel(id:$id,input:$input){id}}',
        {id:channel.id, input:{supportedModels}});
      await changeModels([...new Set([...original,'deepseek-flash','gpt-6.3-astra','unpriced-fixture'])]);
      const quotes = (await gql('query($id:ID!){automaticChannelPrices(channelId:$id){modelID source price{items{itemCode}}}}',{id:channel.id})).automaticChannelPrices;
      assert.equal(quotes.find(row=>row.modelID==='unpriced-fixture').price,null);
      assert.equal(quotes.find(row=>row.modelID==='gpt-6.3-astra').source,'catalog');
      assert.ok(['peak','offPeak'].includes(quotes.find(row=>row.modelID==='deepseek-flash').source));
      const prev = page.viewportSize();
      await page.setViewportSize({width:1320,height:900});
      await visit('/channels');
      await page.getByTestId('row-actions').first().click();
      await page.getByRole('menuitem',{name:'Model Price',exact:true}).click();
      const dialog = page.getByTestId('channel-price-dialog');
      await expect(dialog.getByTestId('price-links').locator('li[data-source=catalog]')).toContainText(['gpt-6.3-astra']);
      await expect(dialog.getByTestId('price-links').locator('li[data-source=peak],li[data-source=offPeak]')).toContainText(['deepseek-flash']);
      await expect(dialog.getByTestId('price-links').locator('li[data-source=unmatched]')).toContainText(['unpriced-fixture']);
      await shot('price-automatic');
      await dialog.getByTestId('price-custom').click();
      for (const width of [1320,820,390]) {
        await page.setViewportSize({width,height:860});
        const input = dialog.getByTestId('price-provider').locator('input');
        await input.click();
        const popup = dialog.locator('[data-slot=popover-content]:visible').last();
        await expect(popup).toBeVisible();
        await page.waitForTimeout(400);
        await shot('price-picker-'+width);
        const geometry=await popup.evaluate(el=>{
          const box=el.getBoundingClientRect(), modal=el.closest('[data-testid=channel-price-dialog]').getBoundingClientRect();
          const input=el.closest('[data-testid=channel-price-dialog]').querySelector('[data-testid=price-provider] input').getBoundingClientRect();
          const bounds=rect=>[rect.left,rect.top,rect.right,rect.bottom].map(Math.round);
          return {
            box:bounds(box), dialog:bounds(modal), input:bounds(input),
            list:bounds(el.querySelector('[cmdk-list]').getBoundingClientRect()),
            fits:box.left>=Math.max(0,modal.left)+4 && box.top>=Math.max(0,modal.top)+3 &&
              box.right<=Math.min(innerWidth,modal.right)-4 && box.bottom<=Math.min(innerHeight,modal.bottom)-3
          };
        });
        if (!geometry.fits) throw Error('price provider list clipped at '+width+' '+JSON.stringify(geometry));
        await page.keyboard.press('Escape');
        await expect(popup).toHaveCount(0);
        await expect(dialog).toBeVisible();
      }
      const footer = dialog.getByTestId('price-footer');
      const footerHeight = await footer.evaluate(el => el.getBoundingClientRect().height);
      assert.ok(footerHeight <= 64, 'pricing actions should occupy one phone row');
      await dialog.getByTestId('price-file-actions').click();
      await expect(page.getByRole('menuitem',{name:'Import Prices'})).toBeVisible();
      await expect(page.getByRole('menuitem',{name:'Export Prices'})).toBeDisabled();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await page.setViewportSize(prev);
      await changeModels(original);
      console.log('PASS automatic USD references, unpriced models and price dropdown containment');
    }
    projectID = (await gql('{projects(first:1){edges{node{id}}}}')).projects.edges[0].node.id;
    const key = (
      await gql('mutation($input:CreateAPIKeyInput!){createAPIKey(input:$input){key}}', {
        input: { name: 'Studio fixture', projectID },
      })
    ).createAPIKey.key;
    testKey = key;
    await delay(1200);
    const upstreamResult = await fetch(base + '/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        'X-Wivre-Thread-Id': 'studio-thread-01',
        'X-Wivre-Trace-Id': 'studio-trace-01',
      },
      body: JSON.stringify({ model: 'deepseek-chat', messages: [{ role: 'user', content: 'Hello' }] }),
      signal: AbortSignal.timeout(14000),
    });
    assert.equal(upstreamResult.status, 200);
    assert.equal((await upstreamResult.json()).choices[0].message.content, 'Hello Wivre');
    assert.equal(calls, 1);
    console.log('PASS local API call for populated dashboard');
    if (extras) {
      await visit('/plugins/wivre.diagnostics/pages/log');
      const diagnostics = page.frameLocator('[data-testid=plugin-frame]');
      const completed = diagnostics.locator('#events li').filter({ hasText: 'deepseek-chat' }).first();
      await expect(completed.locator('strong')).toHaveText('Request completed', { timeout: 14000 });
      await expect(completed.locator('time')).toHaveAttribute('datetime', /.+/);
      await shot('diagnostics');
      await visit('/settings/display');
      await page.getByTestId('area-toolbar').click();
      const pluginTools = page.getByTestId('toolbar-showPlugins');
      await expect(pluginTools).not.toBeChecked();
      await expect(page.getByTestId('toolbar-showQuota')).not.toBeChecked();
      await pluginTools.click();
      await visit('/');
      await page.getByRole('button', { name: 'Quota overview' }).click();
      const quota = page.frameLocator('[data-testid=plugin-frame]');
      await expect(quota.locator('#rows')).toContainText('Studio test', { timeout: 14000 });
      await shot('quota');
      await page.keyboard.press('Escape');
      console.log('PASS diagnostic event delivery and quota UI bridge');
    }
    const read =
      'query {storagePolicy{optimizationMode requestBodyZstd storeRequestBody storeResponseBody} storageFootprint{databaseBytes available}}';
    const before = await gql(read);
    assert.ok(before.storageFootprint.available && before.storageFootprint.databaseBytes > 0);
    for (const mode of ['speed', 'space', 'balanced']) {
      await gql('mutation {updateStoragePolicy(input:{optimizationMode:"' + mode + '"})}');
      const current = (await gql(read)).storagePolicy;
      assert.deepEqual(current, { ...before.storagePolicy, optimizationMode: mode, requestBodyZstd: true });
    }
    console.log('PASS storage policy and footprint');
    const core = [
      '/',
      '/channels',
      '/models',
      '/project/api-keys',
      '/project/requests',
      '/analytics',
      '/project/playground',
      '/plugins?tab=market',
      '/system/operations?tab=storage',
    ];
    const directory = ['/projects', '/users', '/project/users'];
    const more = [
      '/api-keys',
      '/projects',
      '/prompt-protection-rules',
      '/data-storages',
      '/users',
      '/roles',
      '/plugins',
      '/project/prompts',
      '/project/traces',
      '/project/threads',
      '/project/usage-stats',
      '/project/users',
      '/project/roles',
      '/settings/profile',
      '/settings/appearance',
      '/settings/display',
      '/settings/notifications',
      '/help-center',
      '/dashboard/channel-success-rates',
    ];
    for (const [section, tabs] of Object.entries({
      '': ['general', 'security', 'brand', 'about'],
      '/requests': ['retry', 'forwarding', 'proxy', 'quota'],
      '/integrations': ['webhook', 'claude-code', 'codex'],
      '/operations': ['diagnostics', 'backup'],
    })) {
      for (const tab of tabs) more.push('/system' + section + '?tab=' + tab);
    }
    if (extras) {
      await visit('/system/requests?tab=quota');
      await expect(page.locator('.wivre-quota-providers [role=switch]')).toHaveCount(0);
      await expect(page.getByTestId('provider-quota-empty')).toBeVisible();
      await shot('channel-quota');
      console.log('PASS generic loopback API keys do not offer account quota queries');
      await visit('/system/operations?tab=storage');
      const mode = page.locator('#storage-optimization-mode');
      await mode.click();
      await page.getByTestId('mode-space').click();
      const saved = page.waitForResponse((r) => r.request().postData()?.includes('updateStoragePolicy('));
      await page.getByTestId('storage-policy-save').click();
      assert.ok(!(await (await saved).json()).errors);
      const persisted = (await gql(read)).storagePolicy;
      assert.deepEqual(persisted, { ...before.storagePolicy, optimizationMode: 'space', requestBodyZstd: true });
      await page.reload();
      await expect(mode).toHaveAttribute('data-mode','space');
      console.log('PASS storage settings form, reload and retention');
      await visit('/analytics');
      await page.getByTestId('analysis-model').click();
      await page.getByTestId('analysis-periods').click();
      const recordWindow = page.getByTestId('analysis-period-records').locator('select');
      const tokenWindow = page.getByTestId('analysis-period-tokens').locator('select');
      await expect(recordWindow).toHaveValue('allTime');
      await recordWindow.press('Home');
      await expect(recordWindow).toHaveValue('day');
      await recordWindow.press('ArrowDown');
      await expect(recordWindow).toHaveValue('week');
      await expect(tokenWindow).toHaveValue('allTime');
      await page.getByTestId('analysis-periods').click();
      await expect(recordWindow).toHaveCount(0);
      await page.getByTestId('analysis-periods').click();
      await expect(recordWindow).toHaveValue('week');
      console.log('PASS dashboard period selection with arrow keys, independent windows and remount');
      const probe = async (content) =>
        fetch(base + '/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'deepseek-chat', messages: [{ role: 'user', content }] }),
          signal: AbortSignal.timeout(18000),
        });
      const rejection = await probe('fixture-unavailable');
      assert.equal(rejection.status, 400);
      await rejection.text();
      await page.setViewportSize({ width: 390, height: 844 });
      await visit('/channels');
      await page.getByTestId('channel-more').click();
      await expect(page.getByRole('menuitem')).toHaveCount(6);
      await expect(page.getByTestId('channel-export-open')).toBeInViewport({ ratio: 0.95 });
      await shot('mobile-channel-menu');
      await page.getByTestId('channel-export-open').click();
      await expect(page.getByTestId('channel-export-all')).not.toBeChecked();
      await expect(page.getByTestId('channel-export-submit')).toBeDisabled();
      await page.getByTestId('channel-export-close').click();
      await expect(page.getByTestId('channel-export')).toBeHidden();
      const channelFilters = page.getByTestId('channel-status-filters');
      const filterBy = (value) => channelFilters.locator('[data-filter=' + value + ']');
      const channelCards = page.getByTestId('channel-cards');
      await expect(filterBy('enabled').locator('small')).toHaveText('1');
      await filterBy('disabled').click();
      await expect(filterBy('disabled')).toHaveAttribute('aria-pressed', 'true');
      await expect(channelCards.locator('article')).toHaveCount(0);
      await (await import('./acceptance/channel-routing.mjs')).verifyChannelRouting({ page, gql, shot });
      await page.getByTestId('channel-filters').click();
      await expect(page.getByTestId('channel-filters')).toHaveAttribute('aria-expanded', 'true');
      await page.getByTestId('channel-filters').click();
      await filterBy('all').click();
      await expect(channelCards.locator('article')).toHaveCount(1);
      const trigger = channelCards.getByTestId('channel-details-toggle');
      await trigger.click();
      await expect(trigger).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByTestId('channel-details')).toBeVisible();
      await expect(page.getByTestId('channel-details')).toContainText('deepseek-chat');
      await trigger.click();
      await expect(page.getByTestId('channel-view')).toHaveCount(0);
      await expect(page.getByTestId('channel-cards')).toBeVisible();
      const review = await import('./acceptance/request-review.mjs');
      await review.reviewChannelCommands({ page, base, channelID: channel.id, gql });
      await visit('/project/requests');
      const requestFilters = page.getByTestId('request-status-filters');
      await requestFilters.locator('[data-filter=failed]').click();
      await expect(requestFilters.locator('[data-filter=failed]')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('request-cards').getByRole('button', { name: /Failed/ })).toHaveCount(1);
      await expect(page.getByTestId('request-cards').getByRole('button', { name: /Completed/ })).toHaveCount(0);
      await requestFilters.locator('[data-filter=all]').click();
      await expect(page.getByTestId('request-cards').getByRole('button', { name: /Completed/ })).toHaveCount(1);
      await expect(page.getByTestId('request-view')).toHaveCount(0);
      await review.reviewRequestList(page, shot);
      await page
        .getByTestId('request-cards')
        .getByRole('button', { name: /Completed/ })
        .first()
        .click();
      await expect(page.getByTestId('request-quick-preview')).toBeVisible();
      await review.reviewCompletedRequest({ page, shot, gql, privateValues: [key, mockKey, token] });
      const requestId = new URL(page.url()).pathname.split('/').at(-1);
      assert.ok(requestId);
      await page.getByTestId('request-heading').getByRole('button', { name: 'Back', exact: true }).click();
      await page.waitForURL(/\/project\/requests(?:\?|$)/);
      await expect(page.getByTestId('request-cards').locator('button:focus')).toHaveAttribute('data-record', decodeURIComponent(requestId));
      await page.setViewportSize({ width: 1440, height: 940 });
      await page.getByTestId('request-cards').locator('button[data-record]').first().click();
      const previewPanel = page.getByTestId('request-quick-preview');
      await expect(previewPanel).toBeVisible();
      const firstId = await previewPanel.getAttribute('data-request-id');
      assert.ok(firstId);
      await expect(previewPanel).toHaveAttribute('data-body-id', firstId);
      const full = page.getByTestId('open-full-request');
      await full.press('Shift+ArrowDown');
      await expect(previewPanel).toHaveAttribute('data-request-id', firstId);
      await full.press('ArrowDown');
      await expect(previewPanel).not.toHaveAttribute('data-request-id', firstId);
      const secondId = await previewPanel.getAttribute('data-request-id');
      assert.ok(secondId);
      await expect(previewPanel).toHaveAttribute('data-body-id', secondId);
      await full.press('ArrowUp');
      await expect(previewPanel).toHaveAttribute('data-request-id', firstId);
      await expect(previewPanel).toHaveAttribute('data-body-id', firstId);
      await page.keyboard.press('Escape');
      await expect(previewPanel).toBeHidden();
      await expect(page.getByTestId('request-cards').locator('button[data-record]').first()).toBeInViewport({ ratio: 0.95 });
      await page.setViewportSize({ width: 390, height: 844 });
      await visit('/requests/' + requestId);
      await expect(page.locator('#content')).toContainText('deepseek-chat', { timeout: 16000 });
      await review.reviewToolConversation({ page, visit, base, shot, privateValues: [key, mockKey, token] });
      console.log('PASS channel menu, expansion, single responsive list, global and project request drilldown');
      const chain = await gql(`{
        traces(first: 10) { edges { node { id traceID thread { id threadID } } } }
      }`);
      const trace = chain.traces.edges.find(({node}) => node.traceID === 'studio-trace-01')?.node;
      assert.equal(trace?.thread?.threadID, 'studio-thread-01');
      for (const [kind,id,external] of [
        ['threads',trace.thread.id,trace.thread.threadID], ['traces',trace.id,trace.traceID],
      ]) {
        await visit('/project/'+kind);
        const cards = page.getByTestId(kind + '-cards');
        await expect(cards).toContainText(external);
        const status = page.getByTestId(kind + '-status');
        await status.locator('[data-filter=archived]').click();
        await expect(cards.locator('article')).toHaveCount(0);
        await status.locator('[data-filter=default]').click();
        await expect(cards).toContainText(external);
        await page.getByTestId(kind + '-search').fill(external);
        await page.waitForTimeout(400);
        await expect(cards).toContainText(external);
        const message = cards.getByRole('button', { name: 'Show first message' }).first();
        if (await message.count()) {
          await expect(cards.locator('.wivre-activity-message p')).toHaveCount(0);
          await message.click();
          await expect(cards.locator('.wivre-activity-message p').first()).toBeVisible();
          await cards.getByRole('button', { name: 'Hide first message' }).first().click();
        }
        await page.getByTestId(kind + '-filters').click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.getByTestId('date-range-trigger').click();
        await expect(page.getByTestId('compact-range')).toBeVisible();
        await page.getByTestId('date-from').fill('2026-12-05');
        await page.getByTestId('date-to').fill('2026-12-02');
        await expect(page.getByTestId('date-apply')).toBeDisabled();
        await page.getByTestId('date-to').fill('2026-12-12');
        await expect(page.getByTestId('date-apply')).toBeEnabled();
        await expect.poll(() => page.getByTestId('compact-range').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('compact-range')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.getByTestId(kind + '-table-switch')).toHaveCount(0);
        await expect(cards).toContainText(external);
        await cards.locator('article').filter({ hasText: external }).getByRole('button', {name:/details/i}).first().click();
        await page.waitForURL(url => decodeURIComponent(url.pathname).endsWith('/project/' + kind + '/' + id));

        await expect(page.locator('#content')).toContainText(external, { timeout: 16000 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      }
      console.log('PASS mobile thread and trace deep links');
      await visit('/project/requests');
      await page
        .getByTestId('request-cards')
        .getByRole('button', { name: /Failed/ })
        .first()
        .click();
      await expect(page.getByTestId('request-quick-preview')).toBeVisible();
      await expect(page.getByTestId('request-inspector-failure')).toContainText('HTTP 400');
      const failedId = await page.getByTestId('request-quick-preview').getAttribute('data-request-id');
      assert.ok(failedId);
      await page.getByTestId('open-full-request').click();
      await page.waitForURL(/\/project\/requests\/[^/?]+/);
      const attemptsTab = page.getByRole('tab', { name: /Executions/ });
      await expect(attemptsTab).toHaveAttribute('aria-selected', 'true');
      await attemptsTab.click();
      const execution = page.getByRole('tabpanel', { name: /Executions/ });
      await expect(execution).toContainText('Studio test', { timeout: 16000 });
      await expect(execution).toContainText('400', { timeout: 16000 });
      const detail = await execution.innerText();
      assert.ok(!detail.includes(mockKey) && !detail.includes(key), 'private test values present in execution summary');
      await review.reviewFailedRequest({ page, shot, gql, requestId: failedId, privateValues: [key, mockKey, token] });
      const channelLink = execution.getByRole('link', { name: 'Studio test' }).first();
      await expect(channelLink).toHaveAttribute('href', /channels.*channel=/);
      await channelLink.click();
      await expect(page.getByTestId('channel-cards')).toContainText('Studio test');
      await page.getByRole('link', { name: 'View all channels' }).click();
      await expect(page.getByRole('link', { name: 'View all channels' })).toHaveCount(0);
      console.log('PASS failed mobile request, execution channel and upstream status');
      await visit('/channels');
      const toggle = page.getByTestId('channel-status-switch').first();
      await expect(toggle).toHaveAttribute('aria-checked', 'true');
      for (const title of ['Disable', 'Enable']) {
        await toggle.click();
        await page.getByRole('alertdialog').getByRole('button', { name: title, exact: true }).click();
        await expect(toggle).toHaveAttribute('aria-checked', title === 'Disable' ? 'false' : 'true', {
          timeout: 16000,
        });
        await expect(filterBy('disabled').locator('small')).toHaveText(title === 'Disable' ? '1' : '0');
        await expect(filterBy('enabled').locator('small')).toHaveText(title === 'Enable' ? '1' : '0');
      }
      console.log('PASS channel status counts, advanced controls and failed-only request filters');
      await delay(1250);
      const recovered = await probe('The fixture is ready');
      assert.equal(recovered.status, 200);
      assert.equal((await recovered.json()).choices[0].message.content, 'Hello Wivre');
      console.log('PASS mobile confirmation, disable, re-enable and recovered inference');
      const info = (await gql(`{ dashboardOverview {
        totalRequests completedRequests failedRequests
        requestVolume { requestsToday } requestStats { requestsToday }
      } }`)).dashboardOverview;
      assert.equal(info.totalRequests, 3);
      assert.equal(info.completedRequests, 2);
      assert.equal(info.failedRequests, 1);
      // The fixture can straddle midnight, so compare the UI to the server's local day.
      assert.ok(info.requestVolume.requestsToday >= info.requestStats.requestsToday);
      await visit('/');
      await expect(page.getByTestId('dashboard-today')).toHaveText(String(info.requestVolume.requestsToday), { timeout: 16000 });
      await expect(page.getByTestId('dashboard-total')).toHaveText('3');
      await expect(page.getByTestId('dashboard-success')).toHaveText('66.7%');
      await expect(page.getByTestId('dashboard-failed')).toHaveText('1');
      await expect(page.getByTestId('home-failed-link')).toHaveAttribute('href', /project\/requests.*failed/);
      await expect(page.getByTestId('home-usage')).toHaveAttribute('href', /\/analytics$/);
      await expect(page.locator('[data-testid^=home-report-]')).toHaveCount(0);
      await expect(page.getByTestId('home-tokens')).toHaveCount(0);
      // Document the actual three-request fixture. Do not populate a chart with
      // synthetic DOM state or add provider keys to documentation captures.
      const manualCapture = async (name) => {
        const viewport = page.viewportSize();
        const dark = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
        try {
          await page.setViewportSize({ width: 1392, height: name === 'overview' ? 780 : 1160 });
          await page.evaluate(() => document.fonts.ready);
          const end = name === 'overview' ? page.locator('.wivre-team-endpoint') : page.getByTestId('analysis-series');
          await expect(end).toBeVisible();
          // Wait for the mobile sidebar to finish its responsive transition before measuring.
          await delay(480);
          await page.mouse.move(2, 2);
          for (const colorScheme of ['dark', 'light']) {
            await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
            await page.evaluate(() => document.fonts.ready);
            await delay(350);
            const bottom = await end.evaluate(el => Math.ceil(el.getBoundingClientRect().bottom));
            const height = name === 'overview' ? Math.max(770, bottom + 42) : bottom + 13;
            await page.setViewportSize({ width: 1392, height });
            await delay(280);
            const box = await end.boundingBox();
            assert.ok(box && box.y >= 0 && box.y + box.height <= height + 1,
              `manual ${name} height=${height} end=${JSON.stringify(box)}`);

            if (name === 'overview') {
              const fills = page.locator('.wivre-volume .wivre-flow path:not([fill=none])');
              assert.equal(await fills.first().evaluate(el => getComputedStyle(el).display === 'none'), colorScheme === 'light');
            }
            await shot('manual-' + name + '-en-' + colorScheme);
          }
        } finally {
          await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' });
          await page.setViewportSize(viewport);
        }
      };
      await expect(page.getByTestId('recent-preview')).toHaveCount(3);
      await manualCapture('overview');
      await page.getByTestId('recent-failures').click();
      const failedPreview = page.getByTestId('recent-preview');
      await expect(failedPreview).toHaveCount(1);
      await failedPreview.click();
      await expect(page.getByTestId('request-quick-preview')).toContainText('Failed');
      await page.keyboard.press('Escape');
      await expect(failedPreview).toBeFocused();
      await expect(page.getByTestId('recent-failures')).toHaveAttribute('aria-pressed','true');
      await page.getByTestId('recent-more').click();
      await expect(page.getByTestId('request-status-filters').locator('[data-filter=failed]')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('request-cards').getByRole('button', { name: /Failed/ })).toHaveCount(1);
      console.log('PASS on-demand dashboard sections and failed-only project link');
      const dimensions = [];
      const performanceQueries = new Set();
      const optionQueries = new Set();
      const usageRequests = [];
      const lastFilter = name => usageRequests.findLast(call => call.operationName === 'GetAnalytics' + name)?.variables.filter;
      const observeBreakdown = (request) => {
        if (!request.url().endsWith('/admin/graphql') || request.method() !== 'POST') return;
        const { operationName, variables } = request.postDataJSON();
        if (/^(GetFastest(?:Models|Channels)|(?:Model|Channel)PerformanceStats)$/.test(operationName)) {
          performanceQueries.add(operationName);
        }
        if (/^Analytics(?:Projects|Users|KeyOptions|ChannelOptions)$/.test(operationName)) optionQueries.add(operationName);
        if (/^GetAnalytics/.test(operationName)) usageRequests.push({ operationName, variables });
        if (operationName === 'GetAnalyticsDimensionStats') dimensions.push(variables.dimension);
      };
      page.on('request', observeBreakdown);
      await visit('/analytics');
      const series = page.getByTestId('analysis-series');
      const usageRange = id => page.getByTestId('analysis-range-' + id);
      const resetUsage = page.getByTestId('analysis-reset');
      const dateTrigger = page.getByTestId('date-range-trigger');
      const metricButton = id => page.getByTestId('inspect-' + id);
      const checkRange = async (id, lookback) => {
        await expect(usageRange(id)).toHaveAttribute('aria-pressed', 'true');
        await expect(series).toHaveAttribute('aria-busy', 'false');
        await expect(page.getByTestId('usage-record-count')).toBeVisible();
        const startTime = await page.evaluate(days => {
          const start = new Date();
          start.setDate(start.getDate() - days);
          start.setHours(0, 0, 0, 0);
          return start.toISOString();
        }, lookback);
        assert.deepEqual(lastFilter('Overview'), { startTime });
        assert.deepEqual(lastFilter('DailyStats'), { startTime });
      };
      await expect(page.getByTestId('analysis-usage')).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByTestId('usage-record-count')).toHaveText('2', { timeout: 16000 });
      await checkRange('last30Days', 29);
      const defaultFilter = lastFilter('Overview');
      assert.ok(!usageRequests.some(call => call.operationName === 'GetAnalyticsMetadata'), 'calendar fetched before opening');
      await expect(resetUsage).toHaveCount(0);
      await expect(page.getByText('Usage records', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Only logged usage is counted.', { exact: false })).toBeVisible();
      await expect(page.getByTestId('analytics-request-count')).toHaveText('3');
      await expect(page.getByText('2 completed · 1 failed · 66.7% success')).toBeVisible();
      const statusToggle = page.getByTestId('analysis-request-status');
      const statusDetails = page.getByTestId('analysis-request-details');
      await expect(statusToggle).toHaveAttribute('aria-expanded', 'false');
      await expect(page.getByTestId('analysis-request-other')).toHaveText('0 other');
      await page.getByTestId('analytics-request-count').click();
      await expect(statusToggle).toHaveAttribute('aria-expanded', 'true');
      await expect(statusDetails).toBeVisible();
      await expect(statusDetails.locator('[data-outcome=failed] dd span')).toHaveText('33.3%');
      await expect(statusDetails).toContainText('only completed and failed requests');
      await statusToggle.press('Space');
      await expect(statusDetails).toBeHidden();
      await expect(statusToggle).toBeFocused();
      await expect(series).toHaveAttribute('data-metric', 'totalTokens');
      const analysis = (await gql(`query CurrentUsage($filter: AnalyticsFilter) { analyticsOverview(filter: $filter) {
        requestVolume { total completed failed } totalRequests totalTokens pricedRecords timezone
      } }`, { filter: defaultFilter })).analyticsOverview;
      assert.deepEqual(analysis.requestVolume, { total: 3, completed: 2, failed: 1 });
      assert.equal(analysis.totalRequests, 2);
      assert.equal(analysis.totalTokens, 120);
      assert.ok(analysis.pricedRecords >= 0 && analysis.pricedRecords <= 2);
      const units = page.getByTestId('analytics-units');
      await expect(units).toContainText(analysis.timezone);
      await expect(units).toContainText('USD');
      await manualCapture('usage');
      await expect(page.getByText(analysis.pricedRecords + ' of 2 usage records priced')).toBeVisible();
      const cost = page.getByTestId('analytics-priced-cost');
      if (analysis.pricedRecords === 0) await expect(cost).toHaveText('No price available');
      else if (analysis.pricedRecords === 1) await expect(cost).toContainText('(partial)');
      else await expect(cost).not.toHaveText('No price available');
      console.log('PASS scoped requests and usage, explicit currency, server timezone and cost coverage', analysis.pricedRecords);

      for (const [id, lookback] of [['today', 0], ['last7Days', 6]]) {
        await usageRange(id).click();
        await checkRange(id, lookback);
      }
      // Some presets coincide on the first of a month. A cache hit for
      // that exact window is a valid selection.
      for (const label of ['This Month', 'This Year']) {
        await dateTrigger.click();
        await page.getByRole('button', { name: label, exact: true }).click();
        await expect(dateTrigger).toContainText(label);
        await expect(series).toHaveAttribute('aria-busy', 'false');
        await expect(page.getByTestId('usage-record-count')).toBeVisible();
        const startTime = await page.evaluate(year => {
          const now = new Date();
          return new Date(now.getFullYear(), year ? 0 : now.getMonth(), 1).toISOString();
        }, label === 'This Year');
        for (const operation of ['GetAnalyticsOverview', 'GetAnalyticsDailyStats']) {
          assert.ok(usageRequests.some(call => call.operationName === operation &&
            call.variables.filter?.startTime === startTime && !('endTime' in call.variables.filter)), label + ' ' + operation);
        }
      }
      const metadata = (await gql('{ analyticsMetadata { earliestTime earliestActivityTime } }')).analyticsMetadata;
      assert.ok(Date.parse(metadata.earliestActivityTime) <= Date.parse(metadata.earliestTime));
      await dateTrigger.click();
      const firstUse = page.getByRole('button', { name: 'Since First Use', exact: true });
      await expect(firstUse).toBeEnabled();
      assert.ok(usageRequests.some(call => call.operationName === 'GetAnalyticsMetadata'));
      const since = page.waitForResponse(response => {
        const request = response.request();
        if (!response.url().endsWith('/admin/graphql') || request.method() !== 'POST') return false;
        const { operationName, variables } = request.postDataJSON();
        return operationName === 'GetAnalyticsOverview' &&
          Date.parse(variables.filter?.startTime) === Date.parse(metadata.earliestActivityTime);
      });
      await firstUse.click();
      await expect(page.getByTestId('analysis-calendar-ranges')).not.toBeVisible();
      const filtered = (await (await since).json()).data.analyticsOverview;
      assert.equal(filtered.requestVolume.total, 3);
      assert.equal(filtered.totalRequests, 2);
      await expect(series).toHaveAttribute('aria-busy', 'false');
      assert.deepEqual(lastFilter('Overview'), { startTime: metadata.earliestActivityTime });
      assert.deepEqual(lastFilter('DailyStats'), lastFilter('Overview'));
      await resetUsage.click();
      await expect(resetUsage).toHaveCount(0);
      await expect(usageRange('last30Days')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('analytics-request-count')).toHaveText('3');
      console.log('PASS rolling days, earliest activity range, usage and request counts, reset');
      await expect(series).toBeVisible();
      assert.deepEqual(dimensions, [], 'Trend view must not poll inactive dimension reports');
      await expect(page.getByTestId('analysis-trend')).toHaveAttribute('aria-selected', 'true');
      await expect(series).toHaveAttribute('data-metric','totalTokens');
      assert.equal(optionQueries.size, 0, 'inactive filter lists were prefetched');
      await page.getByTestId('analysis-compare').click();
      await expect(series).toHaveAttribute('data-metric','all');
      await expect(page.getByTestId('analysis-total-requestCount')).toHaveText('2');
      await expect(page.getByTestId('analysis-total-totalTokens')).toHaveText('120');
      await expect(page.getByTestId('analysis-total-cost')).toHaveText(await cost.innerText());
      await page.getByTestId('analysis-compare').click();
      await expect(series).toHaveAttribute('data-metric','totalTokens');
      await page.getByTestId('analysis-periods').click();
      await expect(page.getByTestId('home-tokens').locator('section')).toHaveCount(4);
      await page.getByTestId('analysis-model').click();
      const ranking = page.getByTestId('analysis-ranking');
      const checkRanking = async (metric, direction = 'descending') => {
        await expect(page.getByTestId('analysis-model')).toHaveAttribute('aria-selected', 'true');
        await expect(ranking).toHaveAttribute('data-metric', metric);
        await expect(page.getByTestId('analysis-sort-' + metric).locator('..')).toHaveAttribute('aria-sort', direction);
        await expect(ranking.locator('th[aria-sort]:not([aria-sort=none])')).toHaveCount(1);
        await expect(metricButton(metric)).toHaveAttribute('aria-pressed', 'true');
        await expect(series).toHaveCount(0);
        await expect(page.getByTestId('analysis-compare')).toHaveCount(0);
      };
      await expect(ranking).toContainText('120', { timeout: 16000 });
      assert.deepEqual(lastFilter('DimensionStats'), defaultFilter);
      assert.deepEqual(dimensions, ['model'], 'viewing model spend must not load the channel report first');
      await page.getByTestId('analysis-sort-cost').click();
      await checkRanking('cost');
      await page.getByTestId('inspect-dimension').first().click();
      await expect(page.getByTestId('analysis-table')).toBeFocused();
      await expect(page.getByTestId('show-all-dimensions')).toBeVisible();
      await expect(page.getByTestId('analysis-detail')).toHaveCount(1);
      await page.getByTestId('show-all-dimensions').click();
      await expect(page.getByTestId('show-all-dimensions')).toHaveCount(0);
      await expect(page.getByTestId('inspect-dimension').first()).toBeFocused();
      await expect(ranking).toContainText('120');
      assert.deepEqual(dimensions, ['model'], 'sorting and opening a row may not refetch the same data');
      for (const id of ['channel', 'apiKey', 'user']) {
        await page.getByTestId('analysis-' + id).click();
        await expect.poll(() => dimensions.at(-1)).toBe(id);
        await expect(ranking).toContainText('120', { timeout: 16000 });
        assert.deepEqual(lastFilter('DimensionStats'), defaultFilter);
        if (id === 'user') continue;
        await page.getByTestId('analysis-periods').click();
        for (const metric of ['records','tokens']) {
          await expect(page.getByTestId('analysis-period-' + metric).locator('select')).toBeVisible();
        }
        if (id === 'channel') {
          await page.getByTestId('analysis-success').click();
          await expect(page.locator('a[href$="/dashboard/channel-success-rates"]')).toBeVisible();
        }
      }
      assert.equal(performanceQueries.size, 0, 'mounted performance report before it was selected');
      await page.getByTestId('analysis-performance').click();
      const performancePanel = page.getByTestId('analysis-performance-panel');
      await expect(performancePanel).toBeVisible();
      await expect.poll(() => performanceQueries.size).toBe(4);
      await expect(page.getByTestId('analysis-table')).toHaveCount(0);
      await expect(dateTrigger).toHaveCount(0);
      await expect(metricButton('cost')).toHaveCount(0);
      const speedPeriods = performancePanel.locator('select.usage-window');
      await expect(speedPeriods).toHaveCount(2);
      await speedPeriods.first().selectOption('week');
      await expect(speedPeriods.last()).toHaveValue('month');
      await page.getByTestId('analysis-usage').click();
      await expect(page.getByTestId('analysis-user')).toHaveAttribute('aria-selected', 'true');
      await expect(performancePanel).toHaveCount(0);
      await page.getByTestId('analysis-model').click();
      await checkRanking('cost');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      const beforeInspect = usageRequests.length;
      await page.getByTestId('analysis-sort-cost').click();
      await checkRanking('cost', 'ascending');
      await cost.click();
      await checkRanking('cost');
      for (const [metric, key] of [['totalTokens', 'Enter'], ['requestCount', 'Space']]) {
        await metricButton(metric).press(key);
        await checkRanking(metric);
        await expect(metricButton(metric)).toBeFocused();
      }
      assert.equal(usageRequests.length, beforeInspect, 'metric selection reloaded an existing report');
      await page.getByTestId('analysis-trend').click();
      await expect(series).toHaveAttribute('data-metric', 'requestCount');
      await cost.click();
      await expect(series).toHaveAttribute('data-metric', 'cost');
      if (analysis.pricedRecords === 0) await expect(page.getByTestId('analysis-no-price')).toBeVisible();
      await metricButton('totalTokens').locator('.measure-note').click();
      await expect(series).toHaveAttribute('data-metric', 'totalTokens');
      await metricButton('requestCount').click({position:{x:9,y:10}});
      await expect(series).toHaveAttribute('data-metric', 'requestCount');
      await metricButton('cost').press('Space');
      await expect(metricButton('cost')).toHaveAttribute('aria-pressed','true');
      await expect(metricButton('cost')).toBeFocused();
      await metricButton('totalTokens').press('Enter');
      await expect(series).toHaveAttribute('data-metric', 'totalTokens');
      await expect(metricButton('totalTokens')).toBeFocused();
      console.log('PASS usage metric values, notes, corner, keyboard focus and in-place ranking');

      const extraFilters = page.getByTestId('analysis-filters');
      await extraFilters.click();
      await expect(page.getByTestId('analysis-filter-channel')).toBeVisible();
      assert.equal(optionQueries.size, 0, 'opening the filter bar fetched every directory');
      await page.getByTestId('analysis-filter-channel').click();
      await page.locator('[cmdk-item]').filter({ hasText: 'Studio test' }).click();
      await page.keyboard.press('Escape');
      const channelFilter = { ...defaultFilter, channelIDs: [channel.id] };
      await expect.poll(() => lastFilter('Overview')).toEqual(channelFilter);
      await expect.poll(() => lastFilter('DailyStats')).toEqual(channelFilter);
      assert.deepEqual([...optionQueries], ['AnalyticsChannelOptions']);
      const keyOptions = page.waitForRequest(request => request.url().endsWith('/admin/graphql') &&
        request.method() === 'POST' && request.postDataJSON().operationName === 'AnalyticsKeyOptions');
      await page.getByTestId('analysis-filter-apiKey').click();
      assert.equal((await keyOptions).headers()['x-project-id'], projectID);
      await page.locator('[cmdk-item]').filter({ hasText: 'Studio fixture' }).click();
      await page.keyboard.press('Escape');
      await expect.poll(() => lastFilter('Overview').apiKeyIDs?.length).toBe(1);
      const combinedFilter = lastFilter('Overview');
      assert.deepEqual(combinedFilter.channelIDs, [channel.id]);
      await expect.poll(() => lastFilter('DailyStats')).toEqual(combinedFilter);
      await expect(page.getByTestId('usage-record-count')).toHaveText('2');
      await page.getByTestId('analysis-model').click();
      await checkRanking('totalTokens');
      assert.deepEqual(lastFilter('DimensionStats'), combinedFilter);
      await resetUsage.click();
      await expect(resetUsage).toHaveCount(0);
      await extraFilters.click();
      await expect(extraFilters).toHaveAttribute('aria-expanded', 'false');
      await page.getByTestId('analysis-trend').click();
      console.log('PASS on-demand filters, project key scope and shared ranking conditions');

      // Exercise the real date inputs and responses before using any UI-only fixtures.
      await page.getByTestId('analysis-compare').click();
      await dateTrigger.click();
      await page.getByTestId('date-from').fill('');
      await page.getByTestId('date-to').fill('2024-03-01');
      await page.getByTestId('date-apply').click();
      await expect(dateTrigger).toContainText('2024-02-01 00:00:00');
      await expect(dateTrigger).toContainText('2024-03-01 23:59:59');
      await expect(page.getByTestId('analysis-series-empty')).toBeVisible();
      await expect(page.getByTestId('usage-record-count')).toHaveText('0');
      await expect(cost).toHaveText('—');
      const historical = await page.evaluate(() => ({
        startTime: new Date(2024, 1, 1).toISOString(),
        endTime: new Date(2024, 2, 1, 23, 59, 59, 999).toISOString(),
      }));
      assert.deepEqual(lastFilter('Overview'), historical);
      assert.deepEqual(lastFilter('DailyStats'), historical);
      await page.getByTestId('analysis-compare').click();
      await expect(series).toHaveAttribute('data-metric', 'totalTokens');
      await page.getByTestId('analysis-model').click();
      await expect(page.getByTestId('analysis-ranking-empty')).toBeVisible();
      assert.deepEqual(lastFilter('DimensionStats'), historical);
      await resetUsage.click();
      await checkRanking('totalTokens');
      await expect(page.getByTestId('analytics-token-count')).toHaveText('120');
      await expect(page.getByTestId('analysis-ranking-total')).toHaveText('120');
      await expect(page.getByTestId('analysis-members-panel')).toHaveCount(0);
      await page.getByTestId('analysis-members').click();
      await expect(page.getByRole('dialog').getByTestId('analysis-members-panel')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('analysis-members-panel')).toHaveCount(0);
      await expect(page.getByTestId('analysis-members')).toBeFocused();
      await checkRanking('totalTokens');
      console.log('PASS shared historical cutoff, empty states, reset in place and independent member dialog');

      // Separate historical window for client-only cases absent from the loopback
      // provider. Never use these responses for the manual or gateway assertions.
      const fixtureRange = await page.evaluate(() => ({
        startTime: new Date(2022, 0, 1).toISOString(),
        endTime: new Date(2022, 2, 1, 23, 59, 59, 999).toISOString(),
      }));
      const usageSample = (id, requestCount, totalTokens, pricedRecords, cost) => ({
        id, name: id, requestCount, totalTokens, pricedRecords, cost, inputTokens: totalTokens,
        cachedInputTokens: 0, outputTokens: 0, tokensPerSecond: null, ttftMs: null,
      });
      const usageSamples = [usageSample('free', 1, 10, 1, 0), usageSample('unknown', 1, 20, 0, 0), usageSample('partial', 2, 30, 1, 1.25)];
      let failDaily = true;
      const historicalReport = route => {
        const { operationName, variables } = route.request().postDataJSON();
        if (variables?.filter?.startTime !== fixtureRange.startTime) return route.fallback();
        if (operationName === 'GetAnalyticsOverview') return route.fulfill({ json: { data: { analyticsOverview: {
          requestVolume: { total: 6, completed: 3, failed: 1 }, totalRequests: 4, totalTokens: 60,
          totalInputTokens: 60, totalCachedInputTokens: 0, totalUncachedInputTokens: 60, totalOutputTokens: 0,
          totalCost: 1.25, pricedRecords: 2, timezone: 'UTC',
        } } } });
        if (operationName === 'GetAnalyticsDimensionStats') {
          if (variables.dimension === 'user') return route.fulfill({ status: 403, json: {} });
          const rows = variables.dimension === 'model' ? usageSamples : usageSamples.slice(0, 2);
          return route.fulfill({ json: { data: { analyticsDimensionStats: rows } } });
        }
        if (operationName === 'GetAnalyticsDailyStats') {
          if (failDaily) return route.fulfill({ status: 422, json: { errors: [{ message: 'Fixture failed' }] } });
          const days = Array.from({ length: 60 }, (_, index) => {
            const row = index === 0 ? usageSamples[0] : index === 30 ? usageSamples[1] :
              index === 59 ? usageSamples[2] : usageSample('empty', 0, 0, 0, 0);
            return { ...row, date: new Date(Date.UTC(2022, 0, index + 1)).toISOString().slice(0, 10), uncachedInputTokens: row.inputTokens };
          });
          return route.fulfill({ json: { data: { analyticsDailyStats: days } } });
        }
        return route.fallback();
      };
      await page.route(base + '/admin/graphql', historicalReport);
      try {
        await dateTrigger.click();
        await page.getByTestId('date-from').fill('2022-01-01');
        await page.getByTestId('date-to').fill('2022-03-01');
        await page.getByTestId('date-apply').click();
        await expect(page.getByTestId('analysis-request-other')).toHaveText('2 other');
        await expect(statusToggle).toContainText('75.0% success');
        await expect(cost).toContainText('(partial)');
        await expect(ranking.locator('tbody .usage-rank-line')).toHaveCount(3);
        assert.deepEqual(lastFilter('Overview'), fixtureRange);
        assert.deepEqual(lastFilter('DimensionStats'), fixtureRange);
        await cost.click();
        await checkRanking('cost');
        const names = ranking.locator('[data-dimension-id] span');
        await expect(names).toHaveText(['partial', 'free', 'unknown']);
        await page.getByTestId('analysis-sort-cost').click();
        await checkRanking('cost', 'ascending');
        await expect(names).toHaveText(['free', 'partial', 'unknown']);
        await expect(ranking.locator('td[data-current=true]')).toHaveText([/0\.0000/, /\(partial\)/, 'No price available']);
        await page.getByTestId('analysis-channel').click();
        await expect(page.getByTestId('analysis-dimension-coverage')).toContainText('2 of 4');
        await page.getByTestId('analysis-user').click();
        await expect(page.getByTestId('analysis-forbidden')).toBeVisible();
        await expect(ranking).toHaveCount(0);
        await expect(page.getByTestId('analysis-ranking-empty')).toHaveCount(0);
        await page.getByTestId('analysis-trend').click();
        const failure = page.getByTestId('analysis-load-error');
        await expect(failure).toBeVisible();
        await expect(page.getByTestId('analysis-series-empty')).toHaveCount(0);
        failDaily = false;
        await failure.getByRole('button', { name: 'Retry' }).click();
        await expect(series).toHaveAttribute('data-metric', 'cost');
        await expect(series.locator('svg .recharts-line-dot')).toHaveCount(2);
        await expect(series.locator('svg .recharts-line-dot').first()).toBeVisible();
        assert.deepEqual(lastFilter('DailyStats'), fixtureRange);
        await page.getByTestId('analysis-compare').click();
        await expect(page.getByTestId('analysis-total-totalTokens')).toHaveText('60');
        await expect(page.getByTestId('analysis-total-requestCount')).toHaveText('4');
        await expect(page.getByTestId('analysis-total-cost')).toHaveText(await cost.innerText());
      } finally {
        await page.unroute(base + '/admin/graphql', historicalReport);
      }
      await resetUsage.click();
      await expect(page.getByTestId('analytics-token-count')).toHaveText('120');
      console.log('PASS isolated UI fixtures for pricing gaps, partial ranking coverage, permissions, retry and 60-day totals');
      page.off('request', observeBreakdown);
      console.log('PASS on-demand trend, channel and model shares and mobile metric details');
      await visit('/project/requests');
      await expect(page.getByTestId('page-result-count')).toHaveText('3 shown', { timeout: 16000 });
      await expect(page.getByTestId('page-result-count')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Go to previous page' })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Go to next page' })).toBeDisabled();
      console.log('PASS request volume, usage records and terminal success rate');
      console.log('PASS mobile pagination and analytics count distinct from all gateway requests');
      await visit('/settings/appearance');
      await checkRefraction();
      const preferences = page.locator('.wivre-preference-card');
      await preferences.getByRole('radio', { name: 'Dark', exact: true }).check();
      await expect(page.locator('html')).toHaveClass(/\bdark\b/);
      await preferences.getByRole('radio', { name: 'Light', exact: true }).check();
      await expect(page.locator('html')).toHaveClass(/\blight\b/);
      await preferences.getByRole('radio', { name: 'System', exact: true }).check();
      await expect(preferences.getByRole('radio')).toHaveCount(3);
      await expect(preferences.locator('select')).toHaveCount(0);
      const opacity = page.getByRole('switch', { name: 'Reduce transparency' });
      await opacity.click();
      await expect(page.locator('html')).toHaveClass(/wivre-solid/);
      await expect(page.locator('nav.wivre-glass')).toHaveCSS('backdrop-filter', 'none');
      await page.reload();
      await expect(opacity).toBeChecked();
      await opacity.click();
      await expect(page.locator('html')).not.toHaveClass(/wivre-solid/);
      const motion = page.getByRole('switch', { name: 'Reduce motion' });
      await motion.click();
      await expect(page.locator('html')).toHaveClass(/wivre-still/);
      await motion.click();
      await expect(page.locator('html')).not.toHaveClass(/wivre-still/);
      console.log('PASS transparency fallback and motion preferences');
      await visit('/settings/display');
      await page.getByTestId('area-toolbar').click();
      const nameSwitch = page.getByTestId('toolbar-showName');
      await nameSwitch.click();
      await page.reload();
      await page.getByTestId('area-toolbar').click();
      await expect(nameSwitch).not.toBeChecked();
      await expect(page.locator('.wivre-brand span')).toHaveCount(0);
      await nameSwitch.click();
      await expect(page.locator('.wivre-brand span')).toHaveCount(1);
      await page.getByTestId('area-sidebar').click();
      const choices = page.getByTestId('navigation-choices');
      const firstChoice = choices.locator('input[value="/"]');
      await expect(firstChoice).toBeChecked();
      await firstChoice.click();
      await page.reload();
      await page.getByTestId('area-sidebar').click();
      await expect(firstChoice).not.toBeChecked();
      await firstChoice.click();
      await expect(firstChoice).toBeChecked();
      await shot('navigation-preferences');
      // At phone width the sidebar is unmounted. Read the order from the
      // visible editor here. The desktop flow checks the sidebar links too.
      const homeLabel = await choices.locator('label:has(input[value="/"]) > span').innerText();
      const selectedNames = page.locator('.nav-chosen ol > li > span');
      await expect(selectedNames.last()).toHaveText(homeLabel);
      await page.locator('.nav-chosen > div > button').click();
      await expect(selectedNames.first()).toHaveText(homeLabel);
      let sends = 0;
      const recordChat = (request) => { if (request.url().endsWith('/admin/playground/chat')) sends++; };
      page.on('request', recordChat);
      await visit('/project/playground');
      const draft = page.getByTestId('playground-draft');
      const submit = page.getByTestId('playground-send');
      await expect(draft).toBeInViewport();
      await expect(submit).toBeDisabled();
      await page.getByTestId('playground-example-test').click();
      await expect(submit).toBeEnabled();
      const preview = await draft.inputValue();
      assert.ok(preview.length > 0);
      await page.getByTestId('playground-settings').click();
      const instructions = page.getByTestId('playground-system-prompt');
      await instructions.fill('Playground fixture');
      await page.locator('#maxTokens').fill('0');
      await expect(page.getByTestId('playground-done')).toBeDisabled();
      await page.locator('#maxTokens').fill('4096');
      await page.getByTestId('playground-done').click();
      await page.setViewportSize({ width: 1180, height: 820 });
      await expect(instructions).toHaveValue('Playground fixture');
      await expect(draft).toHaveValue(preview);
      await page.setViewportSize({ width: 360, height: 740 });
      await expect(page.getByTestId('playground-settings')).toBeVisible();
      await expect(draft).toHaveValue(preview);
      await expect(submit).toBeInViewport({ ratio: 0.95 });
      assert.equal(sends, 0, 'Examples must only fill the draft');
      page.off('request', recordChat);
      console.log('PASS phone draft, model settings and rotation without an upstream call');
      await page.setViewportSize({ width: 320, height: 760 });
      const filter = (name, status) => page.getByTestId(name + '-status').locator('[data-filter="' + status + '"]');
      await visit('/users');
      await expect(page.getByTestId('users-cards')).toContainText(credentials.email);
      await page.getByTestId('users-search').fill('Chen demo@');
      await page.waitForTimeout(400);
      await expect(page.getByTestId('users-cards')).toContainText(credentials.email);
      await filter('users', 'deactivated').click();
      await expect(page.getByTestId('users-empty')).toBeVisible();
      await page.getByTestId('users-empty').getByRole('button').click();
      await expect(page.getByTestId('users-search')).toHaveValue('');
      await page.getByTestId('join-project').first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByTestId('users-cards')).toContainText(credentials.email);
      await visit('/projects');
      await expect(page.getByTestId('project-members').first()).toBeVisible();
      await filter('projects', 'archived').click();
      await expect(page.getByTestId('projects-empty')).toBeVisible();
      await filter('projects', 'active').click();
      await page.getByTestId('projects-search').fill('no-such-wivre-fixture');
      await expect(page.getByTestId('projects-empty')).toBeVisible();
      await page.getByTestId('projects-search').clear();
      await page.getByTestId('project-members').first().click();
      await page.waitForURL(/\/project\/users(?:\?|$)/);
      const members = page.getByTestId('members-table');
      await expect(members.getByTestId('users-cards')).toContainText(credentials.email);
      await members.getByTestId('members-search').fill('Chen');
      await filter('members', 'deactivated').click();
      await expect(page.getByTestId('members-empty')).toBeVisible();
      await filter('members', 'activated').click();
      await expect(members.getByTestId('users-cards')).toContainText(credentials.email);
      await page.setViewportSize({ width: 820, height: 1180 });
      await page.getByTestId('member-permissions').first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      console.log('PASS team directory search, status, membership and access actions');
      // Only the ephemeral database on this loopback gateway is used. No traffic after seeding rules.
      await gql('mutation($input:CreatePromptInput!){createPrompt(input:$input){id}}', {
        input: { name: 'Travel notes', description: 'Sample instruction', role: 'system', content: 'Fixture only.',
          settings: {action:{type:'prepend'}}, status: 'enabled', order: 2 },
      });
      await visit('/project/playground');
      await page.setViewportSize({width:390,height:844});
      await page.getByTestId('playground-settings').click();
      await instructions.fill('My draft');
      await page.getByTestId('browse-prompts').click();
      const library = page.getByTestId('prompt-library');
      await library.getByRole('searchbox').fill('Travel');
      await library.locator('summary').first().click();
      await expect(library).toContainText('Fixture only.');
      await library.getByRole('button', { name: 'Append to instructions' }).click();
      await expect(instructions).toHaveValue('My draft\n\nFixture only.');
      await page.getByTestId('playground-done').click();
      await gql('mutation($input:CreatePromptProtectionRuleInput!){createPromptProtectionRule(input:$input){id}}', {
        input: { name: 'Sample guard', description: 'Sample rule', pattern: 'wivre-fixture-only',
          settings: {action:'reject', scopes:['user']} },
      });
      for (const level of ['system', 'project']) {
        await gql('mutation($input:CreateRoleInput!){createRole(input:$input){id}}', {
          input: { name: level + ' review', level, scopes: ['read_requests'], ...(level === 'project' ? { projectID } : {}) },
        });
      }
      await page.setViewportSize({ width: 320, height: 720 });
      for (const [kind, path, name] of [
        ['prompts', '/project/prompts', 'Travel notes'], ['rules', '/prompt-protection-rules', 'Sample guard'],
      ]) {
        await visit(path);
        const cards = page.getByTestId(kind + '-cards');
        await expect(cards).toContainText(name);
        await expect(cards.getByRole('switch').first()).toHaveAccessibleName(new RegExp(name));
        const enabled = kind === 'prompts';
        await expect(cards.getByRole('switch').first()).toHaveAttribute('aria-checked', String(enabled));
        await filter(kind, enabled ? 'disabled' : 'enabled').click();
        await expect(cards).not.toContainText(name);
        await filter(kind, enabled ? 'enabled' : 'disabled').click();
        await expect(cards).toContainText(name);
        await cards.getByRole('checkbox').first().click();
        const selection = page.locator('.wivre-selection-bar');
        await expect(selection).toBeInViewport();
        await selection.getByRole('button', {name:'Clear selection'}).click();
        await expect(selection).toHaveCount(0);
        await expect(cards).toContainText(name);
      }
      for (const [path, level] of [['/roles','system'], ['/project/roles','project']]) {
        await visit(path);
        const cards = page.getByTestId('roles-cards');
        await expect(cards).toContainText(level + ' review');
        await expect(cards).not.toContainText((level === 'system' ? 'project' : 'system') + ' review');
        await cards.locator('article').filter({hasText:level + ' review'}).getByRole('button', { name: 'Edit Role' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        const scopes = page.getByTestId('scope-picker-' + level);
        const current = scopes.locator('input[value=read_requests]');
        await expect(current).toBeChecked();
        await scopes.getByRole('searchbox').fill('查看请求记录');
        await expect(current).toBeVisible();
        await scopes.getByRole('searchbox').clear();
        await scopes.getByTestId('only-granted').click();
        await expect(scopes.getByRole('checkbox')).toHaveCount(1);
        await current.click();
        await expect(scopes.getByRole('checkbox')).toHaveCount(0);
        await scopes.getByTestId('only-granted').click();
        await current.check();
        await expect(current).toBeChecked();
        await scopes.getByRole('checkbox').last().evaluate(el => el.scrollIntoView({block:'center'}));
        await expect(scopes.getByRole('searchbox')).toBeInViewport({ratio:0.95});
        await expect(scopes.getByTestId('only-granted')).toBeInViewport({ratio:0.95});
        await shot('role-' + level);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
      await visit('/data-storages');
      await expect(filter('storage', 'active')).toHaveAttribute('aria-pressed', 'true');
      await filter('storage', 'archived').click();
      await expect(filter('storage', 'archived')).toHaveAttribute('aria-pressed', 'true');
      await filter('storage', 'all').click();
      await page.getByTestId('storage-type').click();
      await page.getByRole('option', {name:'Database'}).click();
      await expect(page.getByTestId('storage-type')).toContainText('Database');
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      console.log('PASS prompt selection, guard rules, role boundaries and storage filters');
      await gql('mutation {saveProxyPreset(input:{url:"http://127.0.0.1:12345",name:"Local fixture"})}');
      await visit('/system/requests?tab=proxy');
      const proxyList = page.getByTestId('proxy-presets');
      await expect(proxyList).toContainText('Local fixture');
      await proxyList.getByTestId('delete-proxy-preset').click();
      await page.getByRole('alertdialog').getByRole('button', {name:'Cancel'}).click();
      await expect(proxyList).toContainText('Local fixture');
      await proxyList.getByTestId('delete-proxy-preset').click();
      await page.getByRole('alertdialog').getByRole('button', {name:'Delete'}).click();
      await expect(proxyList).toHaveCount(0);
      console.log('PASS single proxy list, cancel and confirm preset removal');
      await visit('/');
      const teamViews = page.getByTestId('team-overview').locator('.wivre-lenses button');
      await expect(teamViews.last()).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('member-usage-link')).toHaveCount(0);
      await teamViews.first().click();
      await expect(teamViews.first()).toHaveAttribute('aria-pressed', 'true');
      await page.getByTestId('member-usage-link').click();
      await page.waitForURL(/\/project\/usage-stats/);
      const usage = page.getByTestId('member-usage');
      await expect(usage.locator('li').first()).toBeVisible();
      await page.getByTestId('usage-rank').locator('[data-filter=cost]').click();
      await expect(usage.locator('[data-active=true]').first()).toBeVisible();
      await expect.poll(() => usage.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      console.log('PASS owner member usage drilldown and cost ranking');
      await gql('mutation { completeSystemModelSettingOnboarding(input: {}) }');
      const fixture = await gql('mutation($input:CreateModelInput!) { createModel(input:$input,editedPrices:[{field:input,missing:true},{field:output,missing:false}]){id missingReferencePrices} }', {
        input: { developer:'deepseek', modelID:'wivre-route-fixture', type:'chat', name:'Routing fixture',
          icon:'DeepSeek', group:'deepseek', modelCard:{limit:{context:128000,output:8192},cost:{input:0,output:0},toolCall:true,vision:true}, settings:{ associations:[] } },
      });
      assert.ok(fixture.createModel.missingReferencePrices.includes('input'));
      assert.ok(!fixture.createModel.missingReferencePrices.includes('output'));
      await page.setViewportSize({ width:390, height:844 });
      await visit('/models');
      const modelsView = page.getByTestId('models-cards');
      const sample = modelsView.locator('article').filter({hasText:'wivre-route-fixture'});
      await expect(sample).toBeVisible();
      await expect(sample).toHaveAccessibleName('wivre-route-fixture');
      for (const control of [sample.getByRole('checkbox'),sample.getByTestId('row-edit-button'),sample.getByTestId('row-actions')]) {
        await expect(control).toHaveAccessibleName(/wivre-route-fixture/);
      }
      const groupToggle = page.getByTestId('model-groups-toggle');
      await groupToggle.click();
      await expect(modelsView.locator('article')).toHaveCount(0);
      await groupToggle.click();
      await expect(sample).toBeVisible();
      await expect(sample.getByTestId('model-facts')).toContainText('— / $0');
      await expect(sample.getByTestId('model-facts')).toContainText('128,000');
      await shot('model-list-390');
      await page.setViewportSize({width:1440,height:900});
      await shot('model-list-desktop');
      await page.setViewportSize({width:390,height:844});
      const toolsButton = page.getByTestId('model-tools');
      await toolsButton.click();
      const toolPanel = page.getByTestId('model-tool-panel');
      await expect(toolPanel.getByRole('button')).toHaveCount(3);
      await toolPanel.getByRole('button', { name: 'Bulk Add' }).click();
      await expect(toolPanel).toBeHidden();
      const batch = page.getByTestId('model-batch');
      await expect(batch).toBeVisible();
      await expect(batch.getByRole('heading')).toBeFocused();
      await expect(batch.getByRole('dialog')).toHaveCount(0);
      await batch.getByTestId('batch-add').click();
      await expect(batch.getByTestId('batch-row')).toHaveCount(2);
      for (const width of [320, 820, 1180, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await expect.poll(() => batch.getByTestId('batch-scroll').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      }
      await batch.getByTestId('batch-remove').last().click();
      await expect(batch.getByTestId('batch-row')).toHaveCount(1);
      await shot('model-batch-390');
      await page.keyboard.press('Escape');
      await expect(batch).toHaveCount(0);
      await page.getByTestId('models-select-all').check();
      await expect(sample).toHaveAttribute('data-selected','true');
      await page.getByTestId('models-select-all').uncheck();
      await expect(sample).toHaveAttribute('data-selected','false');
      const expandModel = sample.locator('button[aria-expanded][aria-label*="wivre-route-fixture"]');
      await expandModel.click();
      await expect(sample.getByTestId('model-details')).toContainText('$/M');
      for (const width of [320, 1180, 390]) {
        await page.setViewportSize({width,height:844});
        await expect.poll(() => modelsView.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await sample.getByTestId('model-details').scrollIntoViewIfNeeded();
        await shot('model-details-' + width);
      }
      await expandModel.click();
      await expect(sample.getByTestId('model-details')).toHaveCount(0);
      console.log('PASS single model list, group folding, selection, reference prices and responsive details');
      await sample.getByRole('button', {name:/^Rules: 0/}).first().click({timeout:12000});
      const routing = page.getByTestId('routing-editor');
      await expect(routing).toBeVisible();
      await routing.getByRole('button', {name:'Add Rule'}).click();
      const priority = routing.getByRole('spinbutton').first();
      await priority.fill('101');
      await page.getByTestId('route-preview').click();
      await expect(routing).toContainText('Correct the rule priority');
      await page.getByTestId('route-rules').click();
      await expect(priority).toHaveValue('101');
      await priority.fill('3');
      await page.getByTestId('route-preview').click();
      await expect(routing.getByRole('searchbox')).toBeVisible();
      await expect(routing).not.toContainText('Correct the rule priority');
      await page.getByTestId('route-rules').click();
      await expect(priority).toHaveValue('3');
      for (const width of [320, 390, 768, 1180]) {
        await page.setViewportSize({width, height: 820});
        await expect.poll(() => routing.evaluate(el => Math.max(...[el,...el.querySelectorAll('.overflow-y-auto')].map(x=>x.scrollWidth-x.clientWidth)))).toBeLessThanOrEqual(1);
        await expect(routing.getByTestId('routing-target')).toHaveText(/\S/);
        await expect(routing.getByTestId('routing-target')).toBeInViewport({ratio:0.95});
        await shot('routing-' + width);
      }
      await page.keyboard.press('Escape');
      await expect(routing).toBeHidden();
      console.log('PASS model routing preview and draft across four widths');
      await review.reviewManagement({ page, visit, shot, testKey, output, language: 'en' });
    }
    const quick = process.argv.includes('--quick');
    if (reading) {
      // Notifications is an old link to Appearance, already checked in the route suite.
      // Cover each distinct settings editor in both locales at both breakpoints.
      const editors = more.filter(path => path !== '/settings/notifications' && /^\/(system\b|settings\/)/.test(path));
      assert.equal(editors.length, 16);
      for (const language of ['en', 'zh']) {
        if (language === 'zh') await selectChinese();
        for (const width of [1440, 320]) {
          await page.setViewportSize({ width, height: width === 1440 ? 940 : 844 });
          await page.emulateMedia({ colorScheme: width === 1440 ? 'dark' : 'light', reducedMotion: 'reduce' });
          for (const path of [...core, ...editors]) {
            await visit(path);
            if (path.startsWith('/settings/')) await expect(page.locator('#preference-title')).toBeVisible();
            if (path.startsWith('/system')) await expect(page.locator('#system-title')).toBeVisible();
            await auditor.reviewPage(page, path, width, observations, output, language);
          }
        }
      }
      auditor.checkReading(observations);
      console.log('PASS 102 views, including every settings editor, at original and double root font sizes');
    }
    for (const width of reading ? [] : auditMode ? [1440, 390] : quick ? [390] : [1440, 390, 768, 320]) {
      await page.setViewportSize({ width, height: width > 768 ? 940 : 844 });
      if (width === 390 || width === 768) await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      else await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      for (const path of auditMode
        ? [...core, ...directory]
        : quick
          ? ['/channels', '/project/requests', '/analytics']
          : width === 1440 || width === 390
            ? [...core, ...more]
            : core) {
        try {
          await check(path, width);
        } catch (e) {
          errors.push({ width, path, failed: e.message.slice(0, 170) });
        }
      }
      console.log('checked', width, checks.length, 'errors', errors.length);
      writeFileSync(join(output, 'checks.json'), JSON.stringify({ checks, errors }, null, 2));
    }
    if (process.argv.includes('--extended')) {
      await selectChinese();
      prefix = 'zh-';
      const { reviewManagement, reviewLocalizedRequests } = await import('./acceptance/request-review.mjs');
      await reviewManagement({ page, visit, shot, testKey, output, language: 'zh' });
      await visit('/plugins?tab=market');
      const search = page.getByPlaceholder('搜索插件');
      await search.fill('故障切换');
      const results = page.getByTestId('plugin-market-entry');
      await expect(results).toHaveCount(1, {timeout:16000});
      await expect(results.first()).toContainText('故障切换提醒');
      await expect(results.first()).toContainText('wivre.alerts');
      await search.fill('Quota overview');
      await expect(results.first()).toContainText('额度概览');
      await search.clear();
      await expect(results).toHaveCount(4);
      console.log('PASS localized and original market search');
      for (const width of [1440, 1280, 1024, 820, 390, 360, 320]) {
        await page.setViewportSize({ width, height: width >= 768 ? 940 : 844 });
        await page.emulateMedia({
          colorScheme: width === 390 || width === 1280 ? 'light' : 'dark',
          reducedMotion: 'reduce',
        });
        for (const route of width === 1440 || width === 390 ? [...core, ...directory] : core) {
          try {
            await check(route, width);
            if (route === '/project/requests' && [1280, 390].includes(width)) {
              await reviewLocalizedRequests(page, width, shot);
            }
          } catch (e) {
            errors.push({ width, route, failed: e.message.slice(0, 170) });
          }
        }
        console.log('checked zh', width, checks.length, 'errors', errors.length);
        writeFileSync(join(output, 'checks.json'), JSON.stringify({ checks, errors }, null, 2));
      }
    }
    if (errors.length) throw Error('route or layout checks failed');
    if (auditMode && accessibility.some((item) => item.violations.length))
      throw Error('see accessibility.json for automated findings');
    console.log('PASS', checks.length, 'browser checks');
  }
} catch (e) {
  const safeMessage = String(e?.message ?? e)
    .replace(/https?:\/\/[^\s)]+/gi, '[url]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+/gi, 'Bearer [redacted]')
    .replace(/\b(?:[A-Fa-f0-9]{32,}|[A-Za-z0-9_-]{40,})\b/g, '[redacted-id]')
    .replace(/(?:password|token|secret|api[_ -]?key)\s*[:=]\s*[^\s,;)]+/gi, '[credential redacted]')
    .slice(0, 700);
  const safePath = page && !page.isClosed() ? new URL(page.url()).pathname : '[no active page]';
  const point = String(e?.stack ?? '').match(/browser-smoke[.]mjs:(\d+):(\d+)/);
  const step = String(e?.stack ?? '').match(/acceptance\/(localized-controls|channel-list|channel-import|showcase|request-review|standalone-tools|active-channel-settings|editor-roundtrip)[.]mjs:(\d+):(\d+)/);
  if (step) console.error('ERROR: ' + step[1] + '.mjs:' + step[2] + ':' + step[3]);
  if (point) console.error('ERROR: browser-smoke.mjs:' + point[1] + ':' + point[2]);
  console.error((e?.name || 'Error') + ': at ' + safePath + ': ' + safeMessage);
  if (page && !page.isClosed()) {
    await shot('failure').catch(() => {});
    console.error('failure path', new URL(page.url()).pathname);
  }
  process.exitCode = 1;
} finally {
  writeFileSync(join(output, 'checks.json'), JSON.stringify({ checks, errors }, null, 2));
  upstream.closeAllConnections();
  upstream.close();
  await browser?.close();
  if (gateway.exitCode === null) {
    gateway.kill('SIGTERM');
    await once(gateway, 'exit');
  }
  rmSync(dir, { recursive: true, force: true });
}
