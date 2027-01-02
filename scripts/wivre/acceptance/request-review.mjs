import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

const size = width => ({ width, height: width === 1280 ? 800 : 844 });

// Inspect rendered controls as well as the scrollports. A clipped or overlapping
// button can leave document.scrollWidth unchanged. Allow one pixel for rounding.
async function checkLayout(scope, label, regions, controls, management = false) {
  await expect.poll(() => scope.evaluate((root, { regions, controls, management }) => {
    const issues = [];
    const bounds = root.getBoundingClientRect();
    const elements = selector => [...root.querySelectorAll(selector)].filter(el => el.getClientRects().length);
    const name = el => el.dataset.testid || el.dataset.field || el.dataset.filter || el.getAttribute('aria-label') || el.tagName;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const minimum = innerWidth < 768 ? Math.max(48, 3 * rem) : 2.75 * rem;
    for (const node of [document.documentElement, document.querySelector('#content'), root, ...elements(regions)]) {
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 1) {
        issues.push([name(node), 'overflow', node.scrollWidth - node.clientWidth]);
      }
    }
    const boxes = [];
    for (const el of elements(controls)) {
      const box = el.getBoundingClientRect();
      if (box.left < Math.max(0, bounds.left) - 1 || box.right > Math.min(innerWidth, bounds.right) + 1) {
        issues.push([name(el), 'outside', box.left, box.right]);
      }
      if (management && (box.height < minimum - 1 || (innerWidth >= 1280 && Math.abs(box.height - minimum) > 1))) {
        issues.push([name(el), 'height', box.height, minimum]);
      }
      for (const [other, rect] of boxes) {
        if (Math.min(box.right, rect.right) - Math.max(box.left, rect.left) > 1 &&
            Math.min(box.bottom, rect.bottom) - Math.max(box.top, rect.top) > 1) {
          issues.push([name(el), 'overlaps', name(other)]);
        }
      }
      boxes.push([el, box]);
    }
    if (!boxes.length) issues.push('missing controls');
    return issues;
  }, { regions, controls, management }), { message: label }).toEqual([]);
}

const listRegions = '.request-log-controls, .request-log-actions, .request-log-results, .request-log-pager';
const listControls = '.request-log-controls :is(input,button), .request-log-pager button, .request-log-page-count';

export async function reviewRequestList(page, shot) {
  const table = page.getByTestId('request-table');
  const rows = table.locator('tbody tr[data-request-row]');
  await expect(rows).toHaveCount(2);
  const preview = table.getByTestId('request-preview');
  const details = table.getByTestId('request-details');
  await expect(preview).toHaveCount(2);
  await expect(details).toHaveCount(2);
  await preview.first().press('ArrowDown');
  await expect(preview.last()).toBeFocused();
  await preview.last().press('ArrowUp');
  await expect(preview.first()).toBeFocused();
  await details.first().press('End');
  await expect(details.last()).toBeFocused();
  await details.last().press('Home');
  await expect(details.first()).toBeFocused();
  await page.getByTestId('auto-refresh-trigger').click();
  await page.getByTestId('auto-refresh-option-5000').click();
  const refresh = page.getByTestId('manual-refresh-button');
  await expect(refresh).toContainText('5s');
  for (const width of [1280, 820, 320, 390]) {
    await page.setViewportSize(size(width));
    await expect(page.locator('nav.wivre-glass')).toHaveCount(width < 768 ? 1 : 0);
    await checkLayout(page.locator('main.wivre-requests'), 'request list ' + width, listRegions, listControls);
    for (const id of ['request-search', 'request-filters', 'request-columns', 'manual-refresh-button', 'auto-refresh-trigger']) {
      await expect(page.getByTestId(id)).toBeInViewport({ ratio: 0.95 });
    }
    if (width >= 1024) {
      const headers = table.locator('thead th');
      await expect(headers.first()).toBeVisible();
      // Capture the header and both rows in one frame during a sidebar resize.
      const [heading, ...records] = await table.locator('tr').evaluateAll(list => list.map(row =>
        [...row.cells].map(cell => {
          const { x, width } = cell.getBoundingClientRect();
          return [cell.dataset.field, Math.round(x), Math.round(width)];
        })));
      assert.deepEqual(heading.map(col => col[0]).sort(), ['channel', 'cost', 'createdAt', 'details', 'duration', 'id', 'modelID', 'tokens']);
      for (const record of records) assert.deepEqual(record, heading);
    } else if (width < 768) {
      await expect(table.locator('thead')).toBeHidden();
      await expect(rows.first().locator('[data-field=tokens] .request-log-mobile-label')).toBeVisible();
      const choices = page.getByTestId('request-status-filters').locator('button');
      assert.ok(await choices.evaluateAll(list => list.length >= 4 && list.every(b => b.getBoundingClientRect().height >= 47.9)));
    }
    for (const row of await rows.all()) await checkLayout(row, 'request row ' + width, 'td', 'td');
    await shot('request-review-list-' + width);
  }
  await refresh.click();
  await expect(refresh).not.toContainText('5s');
  console.log('PASS request columns, single responsive table, keyboard traversal and active refresh controls');
}

// Compare the actual browser download to the stored GraphQL field. Never
// attach the JSON file, a header value or a credential to the evidence.
async function download(page, button, filename, privateValues) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  try {
    assert.equal(file.suggestedFilename(), filename);
    const text = await readFile(await file.path(), 'utf8');
    assert.ok(privateValues.every(value => !text.includes(value)), 'private value in ' + filename);
    return JSON.parse(text);
  } finally {
    await file.delete();
  }
}

const drawerRegions = '[data-slot=sheet-header], .wivre-peek-actions, .wivre-conversation-controls, .wivre-conversation-scroll';
const drawerControls = '[data-slot=sheet-header] > *, [data-slot=sheet-close], .wivre-peek-actions button, .wivre-conversation-controls :is(button,input)';
const detailRegions = '.wivre-record-header, .wivre-record-overview, .wivre-record-inspector, .wivre-record-tabs, .wivre-payload-body, .wivre-detail-toolbar';
const detailControls = '.wivre-record-header > *, .wivre-record-tabs button, [data-testid=request-disclosure], .wivre-detail-toolbar button, .wivre-conversation-controls :is(button,input)';

async function reviewCaptionInset(page, drawer, shot) {
  // Exercise the desktop host's inset contract in the packaged browser.
  const previous = await page.evaluate(() => {
    const style = document.documentElement.style;
    const old = style.getPropertyValue('--wivre-right');
    style.setProperty('--wivre-right', '138px');
    return old;
  });
  try {
    const close = drawer.locator('[data-slot=sheet-close]');
    await expect(close).toHaveCount(1);
    await expect.poll(() => drawer.evaluate(root => {
      const controls = root.querySelectorAll('[data-slot=sheet-close], [data-slot=sheet-header] button');
      return [...controls].every(el => el.getBoundingClientRect().top >= 56) && root.getBoundingClientRect().bottom <= innerHeight + 1;
    }), { message: 'Preview actions must clear the native caption buttons' }).toBe(true);
    await shot('request-review-caption-inset-1280');
  } finally {
    await page.evaluate(old => document.documentElement.style.setProperty('--wivre-right', old), previous);
  }
}

export async function reviewCompletedRequest({ page, shot, gql, privateValues }) {
  const drawer = page.getByTestId('request-quick-preview');
  const id = await drawer.getAttribute('data-request-id');
  assert.ok(id);
  await expect(drawer).toHaveAttribute('data-body-id', id);
  const { node } = await gql('query($id:ID!){node(id:$id){...on Request{requestBody responseBody}}}', { id });
  assert.equal(node.requestBody.messages.at(-1).content, 'Hello');
  assert.equal(node.responseBody.choices[0].message.content, 'Hello Wivre');
  const prefix = 'request-' + id.split('/').at(-1);
  const conversation = drawer.getByTestId('request-conversation');
  const messages = conversation.locator('[data-message-index]');
  for (const width of [1280, 820, 320, 390]) {
    await page.setViewportSize(size(width));
    await expect(messages.first()).toContainText('Hello');
    await checkLayout(drawer, 'preview ' + width, drawerRegions, drawerControls);
    await expect(drawer.getByTestId('download-request-body')).toBeInViewport({ ratio: 0.95 });
    await expect.poll(() => drawer.locator('.wivre-peek-actions [role=tab]').evaluateAll(tabs =>
      tabs.every(tab => {
        const text = document.createRange();
        text.selectNodeContents(tab);
        return text.getClientRects().length === 1;
      })), { message: 'Do not split request or response labels' }).toBe(true);
    await shot('request-review-preview-' + width);
    if (width === 1280) await reviewCaptionInset(page, drawer, shot);
  }
  const search = conversation.getByRole('searchbox');
  await search.fill('missing-from-this-conversation');
  await expect(messages).toHaveCount(0);
  await search.press('ArrowUp');
  await expect(drawer).toHaveAttribute('data-request-id', id);
  assert.deepEqual(await download(page, drawer.getByTestId('download-request-body'), prefix + '-body.json', privateValues), node.requestBody);
  await search.clear();
  await expect(messages.first()).toContainText('Hello');
  await conversation.getByRole('button', { name: 'Raw JSON', exact: true }).click();
  await expect(drawer.locator('.wivre-peek-scroll')).toContainText('deepseek-chat');
  await drawer.getByRole('tab', { name: 'Response', exact: true }).click();
  await expect(drawer.locator('.wivre-response-flow')).toContainText('Hello Wivre');
  await checkLayout(drawer, 'response preview', drawerRegions, drawerControls);
  assert.deepEqual(await download(page, drawer.getByTestId('download-response-body'), prefix + '-response-body.json', privateValues), node.responseBody);
  await drawer.getByTestId('open-full-request').click();
  await page.waitForURL(url => decodeURIComponent(url.pathname).endsWith('/project/requests/' + id));

  const detail = page.locator('.wivre-detail-page');
  await expect(detail.getByTestId('request-heading')).toBeVisible();
  await expect(detail.getByTestId('request-overview')).toContainText('deepseek-chat');
  await expect(detail.getByRole('tab', { name: 'Request', exact: true })).toHaveAttribute('aria-selected', 'true');
  const reveal = detail.getByTestId('request-disclosure');
  const headers = detail.getByText('Request Headers', { exact: true });
  const file = suffix => detail.locator('[data-testid=request-download][data-filename="' + prefix + suffix + '"]');
  await expect(reveal).toHaveAttribute('aria-expanded', 'false');
  await expect(headers).toHaveCount(0);
  await shot('mobile-request-details');
  for (const width of [390, 320, 820, 1280]) {
    await page.setViewportSize(size(width));
    await page.locator('#content').evaluate(node => { node.scrollTop = 0; });
    await expect.poll(() => page.evaluate(() => {
      const top = document.querySelector('.wivre-native-titlebar').getBoundingClientRect().bottom;
      const title = document.querySelector('[data-testid=request-heading] h1').getBoundingClientRect();
      return title.top >= top && title.right <= innerWidth;
    }), { message: 'Request heading must clear the toolbar' }).toBe(true);
    await checkLayout(detail, 'request detail ' + width, detailRegions, detailControls);
    if (width < 768) {
      const toggle = detail.getByTestId('usage-breakdown');
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await toggle.click();
      await expect(detail.locator('.wivre-detail-usage dl')).toBeVisible();
      await toggle.click();
      await expect(detail.locator('.wivre-detail-usage dl')).toHaveCount(0);
    }
    await shot('request-review-detail-' + width);
    await reveal.click();
    await expect(headers).toBeVisible();
    await expect(detail.getByTestId('request-conversation').locator('[data-message-index]').first()).toContainText('Hello');
    await checkLayout(detail, 'request payload ' + width, detailRegions, detailControls);
    await checkLayout(detail.locator('.wivre-payload-body'), 'copy and download controls ' + width, '.wivre-detail-actions', 'button');
    await expect(file('-body.json')).toBeEnabled();
    await expect(file('-request-headers.json')).toBeEnabled();
    if (width === 1280) {
      assert.deepEqual(await download(page, file('-body.json'), prefix + '-body.json', privateValues), node.requestBody);
      const exported = await download(page, file('-request-headers.json'), prefix + '-request-headers.json', privateValues);
      assert.ok(Object.keys(exported).some(name => name.toLowerCase() === 'content-type'), 'missing protocol header');
    }
    await reveal.click();
    await expect(headers).toHaveCount(0);
    await expect(detail.getByTestId('request-conversation')).toHaveCount(0);
  }
  await detail.getByRole('tab', { name: 'Response', exact: true }).click();
  await expect(reveal).toHaveAttribute('aria-expanded', 'false');
  await reveal.click();
  await expect(detail.locator('.wivre-response-flow')).toContainText('Hello Wivre');
  assert.deepEqual(await download(page, file('-response-body.json'), prefix + '-response-body.json', privateValues), node.responseBody);
  await reveal.click();
  await page.setViewportSize(size(390));
  console.log('PASS request privacy, toolbar clearance and contained actions at phone and tablet sizes');
  console.log('PASS filtered conversation, complete browser JSON downloads, request and response body readback');
}

export async function reviewFailedRequest(page) {
  const notice = page.getByTestId('request-failure');
  await expect(notice).toContainText('HTTP 400');
  await notice.getByRole('button').click();
  const attempt = page.getByTestId('request-execution');
  await expect(attempt).toContainText('HTTP 400');
  const selected = await attempt.getAttribute('data-execution-id');
  const failedOnly = page.getByTestId('request-failed-executions');
  await failedOnly.click();
  await expect(failedOnly).toHaveAttribute('aria-pressed', 'true');
  await expect(attempt).toHaveAttribute('data-execution-id', selected);
  const reveal = attempt.getByTestId('request-disclosure');
  await expect(reveal).toHaveAttribute('aria-expanded', 'false');
  const upstream = attempt.getByRole('tab', { name: 'Upstream request', exact: true });
  await expect(upstream).toHaveCount(0);
  await reveal.click();
  await upstream.click();
  await expect(attempt.getByTestId('request-conversation')).toContainText('fixture-unavailable');
  await reveal.click();
  await expect(upstream).toHaveCount(0);
  console.log('PASS HTTP failure location, failed attempt filter and upstream body disclosure');
}

async function reviewPersonalSidebar(page, visit) {
  await page.setViewportSize(size(1280));
  await visit('/settings/display');
  const mode = page.getByTestId('workspace-mode');
  await expect(mode).toHaveAttribute('data-current-mode', 'team');
  await mode.click();
  await expect(mode).toHaveAttribute('data-current-mode', 'personal');
  const links = page.locator('.wivre-shortcuts nav [data-destination]');
  await expect(links.first()).toHaveAttribute('data-destination', '/');
  await page.getByTestId('area-sidebar').click();
  await page.locator('.nav-chosen li').first().getByRole('button', { name: /^Move down / }).click();
  await expect(links.nth(1)).toHaveAttribute('data-destination', '/');
  await page.reload();
  await expect(links.nth(1)).toHaveAttribute('data-destination', '/');
  await page.locator('.nav-chosen > div > button').click();
  await expect(links.first()).toHaveAttribute('data-destination', '/');
  console.log('PASS personal overview first by default, custom sidebar order on reload and reset');
}

const managementPages = [
  ['/channels', 'channel-actions', 'channel-cards', 'channel-filters'],
  ['/models', 'model-actions', 'models-cards'],
  ['/project/api-keys', 'api-key-actions', 'apikeys-cards', 'key-filters'],
];

// Exercise the host's presentation events on a local synthetic dashboard.
// A global outline-button rule previously painted white behind white text.
async function reviewSharingColors(page, visit) {
  await visit('/');
  await expect(page.getByTestId('personal-overview')).toBeVisible();
  const link = page.getByTestId('device-lan');
  await expect(link).toHaveCount(0);
  await page.mouse.move(1, 1);
  for (const [state, fill, ink, width] of [
    ['off', 'rgb(0, 0, 0)', 'rgb(255, 255, 255)', 390],
    ['on', 'rgb(189, 40, 31)', 'rgb(255, 255, 255)', 1280],
    ['failed', 'rgb(255, 219, 152)', 'rgb(79, 43, 0)', 320],
    ['interrupted', 'rgb(255, 219, 152)', 'rgb(79, 43, 0)', 1280],
  ]) {
    await page.setViewportSize(size(width));
    await page.evaluate(value => {
      Object.assign(window, {
        __WIVRE_VIEW__: true, __WIVRE_LOCALE__: 'en', __WIVRE_LAN__: value === 'on', __WIVRE_LAN_STATE__: value,
      });
      window.dispatchEvent(new Event('wivre:lan'));
    }, state);
    await expect(link).toHaveAttribute('data-lan', state);
    await expect(link).toBeInViewport({ ratio: 0.99 });
    await expect(link).toHaveCSS('background-color', fill);
    await expect(link.locator('span')).toHaveCSS('color', ink);
  }
  await page.evaluate(() => {
    for (const prop of ['__WIVRE_LAN__', '__WIVRE_LAN_STATE__', '__WIVRE_VIEW__', '__WIVRE_LOCALE__']) delete window[prop];
    window.dispatchEvent(new Event('wivre:lan'));
  });
  await expect(link).toHaveCount(0);
  console.log('PASS local LAN action colors and readable status on phone and desktop');
}

export async function reviewManagement({ page, visit, shot, testKey }) {
  await reviewPersonalSidebar(page, visit);
  await reviewSharingColors(page, visit);
  for (const [route, actionId, cardsId, filterId] of managementPages) {
    await page.setViewportSize(size(1280));
    await visit(route);
    const actions = page.getByTestId(actionId);
    const bar = page.locator('.wivre-management-bar');
    const cards = page.getByTestId(cardsId);
    await expect(cards.locator('article').first()).toBeVisible();
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize(size(width));
      const area = page.getByTestId(width < 768 ? 'mobile-page-actions' : 'page-header-actions');
      await expect(area.getByTestId(actionId)).toBeVisible();
      await expect(actions.getByRole('button').nth(1)).toBeVisible();
      await expect(bar.getByRole('searchbox')).toBeVisible();
      const label = route + ' at ' + width;
      await checkLayout(actions, label + ' actions', 'button', 'button', true);
      await checkLayout(bar, label + ' toolbar', '.wivre-quick-row, .wivre-search-tools, .wivre-key-types, .wivre-status-choices',
        '.wivre-status-choices button, .wivre-key-types > label, input[type=search], .wivre-search-tools > button, .list-order button', true);
      if (filterId) {
        await checkLayout(page.locator('.wivre-management-pagination'), label + ' pagination', ':scope > div', 'button', true);
      }
      assert.ok(!(await page.locator('body').innerText()).includes(testKey), 'unmasked test key');
      await shot('request-review-' + actionId + '-' + width);
      if (filterId) {
        const trigger = page.getByTestId(filterId);
        await trigger.click();
        const panel = bar.locator('.wivre-list-filters');
        await expect(panel).toBeVisible();
        await expect(trigger).toHaveAttribute('aria-controls', await panel.getAttribute('id'));
        await checkLayout(panel, label + ' filters', '.list-order', '.list-order button', true);
        await panel.locator('.list-order button').last().press('Escape');
        await expect(trigger).toHaveAttribute('aria-expanded', 'false');
        await expect(trigger).toBeFocused();
      }
    }
    if (route === '/project/api-keys') {
      const choices = bar.getByRole('radio');
      await expect(choices.first()).toBeChecked();
      await choices.first().press('ArrowRight');
      await expect(choices.nth(1)).toBeChecked();
      await choices.nth(1).press('ArrowLeft');
      await expect(choices.first()).toBeChecked();
    }
  }
  await page.setViewportSize(size(1280));
  await visit('/settings/display');
  await page.getByTestId('workspace-mode').click();
  await expect(page.getByTestId('workspace-mode')).toHaveAttribute('data-current-mode', 'team');
  console.log('PASS shared channel, model and API key control sizes, filter focus and type navigation');
}

// The extended sweep has populated the third request and selected Chinese.
export async function reviewLocalizedRequests(page, width, shot) {
  const table = page.getByTestId('request-table');
  await expect(table.locator('tr[data-request-row]')).toHaveCount(3);
  await checkLayout(page.locator('main.wivre-requests'), 'localized request list ' + width, listRegions, listControls);
  await shot('request-review-list-' + width);
  const completed = table.locator('tr[data-status=completed]').last();
  await completed.getByTestId('request-preview').click();
  const drawer = page.getByTestId('request-quick-preview');
  await expect(drawer.locator('[data-message-index]').first()).toContainText('Hello');
  await checkLayout(drawer, 'localized preview ' + width, drawerRegions, drawerControls);
  await shot('request-review-preview-' + width);
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await completed.getByTestId('request-details').click();
  const detail = page.locator('.wivre-detail-page');
  await expect(detail.getByTestId('request-overview')).toContainText('deepseek-chat');
  await checkLayout(detail, 'localized detail ' + width, detailRegions, detailControls);
  await shot('request-review-detail-' + width);
}
