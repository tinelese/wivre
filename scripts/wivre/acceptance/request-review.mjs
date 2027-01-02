import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

const size = width => ({ width, height: width >= 1440 ? 940 : width >= 1024 ? 800 : 844 });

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
const defaultColumns = ['id', 'modelID', 'channel', 'tokens', 'cost', 'duration', 'createdAt'];

async function reviewColumnPreferences(page, shot) {
  const table = page.getByTestId('request-table');
  const columns = () => table.locator('thead th').evaluateAll(cells => cells.map(cell => cell.dataset.field));
  const width = () => table.locator('th[data-field=modelID]').evaluate(cell => cell.getBoundingClientRect().width);
  const open = page.getByTestId('request-columns');
  const panel = page.getByTestId('request-layout-panel');
  await page.setViewportSize(size(1280));
  await expect(table.locator('thead')).toBeVisible();
  await expect(table).toHaveAttribute('data-density', 'standard');
  await open.click();
  await panel.getByTestId('request-density-compact').click();
  const cost = panel.getByTestId('request-column-toggle-cost');
  await cost.click();
  await expect(cost).toHaveAttribute('aria-checked', 'false');
  await panel.getByTestId('request-column-up-channel').click();
  const modelWidth = panel.getByTestId('request-column-width-modelID');
  await modelWidth.fill('260');
  await modelWidth.press('Enter');
  await expect(modelWidth).toHaveValue('260');
  await shot('request-review-column-editor-1280');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  const checkCustom = async () => {
    await expect(table).toHaveAttribute('data-density', 'compact');
    await expect.poll(columns).toEqual(['id', 'channel', 'modelID', 'tokens', 'duration', 'createdAt']);
    await expect.poll(width).toBe(260);
    await expect(table.getByTestId('request-preview')).toHaveCount(2);
    await expect(table.locator('tbody td[data-field=cost]')).toHaveCount(0);
  };
  await checkCustom();
  await page.reload();
  await checkCustom();
  await shot('request-review-columns-saved-1280');
  const resize = table.getByTestId('request-resize-modelID');
  await resize.press('ArrowRight');
  await expect.poll(width).toBe(268);
  await resize.press('ArrowLeft');
  await expect.poll(width).toBe(260);
  const heading = table.locator('th[data-field=modelID] .request-heading-label');
  const label = heading.locator('button');
  const move = (await label.count()) ? label : heading;
  await move.press('Shift+ArrowLeft');
  await expect.poll(columns).toEqual(['id', 'modelID', 'channel', 'tokens', 'duration', 'createdAt']);
  await move.press('Shift+ArrowRight');
  await checkCustom();
  const grip = await resize.boundingBox();
  assert.ok(grip);
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + 24, grip.y + grip.height / 2, { steps: 3 });
  await page.mouse.up();
  await expect.poll(width).toBe(284);
  await resize.dblclick();
  await page.setViewportSize(size(390));
  await open.click();
  await expect(modelWidth).toHaveValue('');
  await panel.getByTestId('request-layout-wide').click();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(table).toHaveAttribute('data-wide', 'true');
  await expect(table.locator('thead')).toBeVisible();
  await expect.poll(() => page.getByTestId('request-cards').evaluate(node => {
    node.scrollLeft = node.scrollWidth;
    return node.scrollLeft > 0 && [node.parentElement, document.querySelector('#content'), document.documentElement]
      .every(container => container.scrollWidth <= container.clientWidth + 1);
  }), { message: 'Only the wide request table should scroll horizontally' }).toBe(true);
  await shot('request-review-wide-390');
  await open.click();
  await panel.getByTestId('request-layout-reset').click();
  await expect(table).toHaveAttribute('data-density', 'standard');
  await page.reload();
  await expect.poll(columns).toEqual(defaultColumns);
  await expect(table).toHaveAttribute('data-density', 'standard');
  await expect(table).toHaveAttribute('data-wide', 'false');
  await expect(table.getByTestId('request-preview')).toHaveCount(2);
  await expect(table.locator('thead')).toBeHidden();
  console.log('PASS request order, visibility, exact widths and density across reload, resize and reset');
}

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
      assert.deepEqual(heading.map(col => col[0]), defaultColumns);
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
  await reviewColumnPreferences(page, shot);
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
const drawerControls = '[data-slot=sheet-header] > *, [data-slot=sheet-close], [data-testid=request-inspector-summary], .wivre-peek-actions button, .wivre-conversation-controls :is(button,input)';
const detailRegions = '.wivre-record-header, .wivre-record-overview, .wivre-record-inspector, .wivre-record-tabs, .wivre-payload-body, .wivre-detail-toolbar';
const detailControls = '.wivre-record-header > *, .wivre-record-tabs button, .wivre-detail-toolbar button, .wivre-conversation-controls :is(button,input)';

async function expectInlinePayload(scope) {
  await expect(scope.getByTestId('request-disclosure')).toHaveCount(0);
  await expect(scope).not.toContainText(/Headers and content may contain sensitive information|请求头或正文可能包含敏感信息/);
  await expect(scope.getByRole('button', { name: /^(?:Show content|Hide content|显示内容|隐藏内容)$/ })).toHaveCount(0);
}

async function compareUpstream(attempt, marker, sideBySide) {
  const toggle = attempt.getByTestId('request-compare-upstream');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const comparison = attempt.getByTestId('request-upstream-comparison');
  const panes = comparison.locator('.wivre-inspector-json');
  await expect(panes).toHaveCount(2);
  for (const pane of await panes.all()) {
    await pane.getByTestId('request-json-search').fill(marker);
    await expect(pane.locator('.wivre-json-line[data-selected=true]')).toContainText(marker);
  }
  await expect.poll(() => panes.evaluateAll((nodes, horizontal) => {
    const [client, upstream] = nodes.map(node => node.getBoundingClientRect());
    if (!client.width || !client.height || !upstream.width || !upstream.height) return false;
    return horizontal ? client.right <= upstream.left + 1 : client.bottom <= upstream.top + 1;
  }, sideBySide), { message: 'Client and upstream JSON panes should not overlap' }).toBe(true);
  await toggle.click();
  await expect(comparison).toBeHidden();
}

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

async function reviewInspector(page, drawer, shot) {
  const summary = drawer.getByTestId('request-inspector-summary');
  await expect(summary).toContainText('Studio test');
  await summary.click();
  const info = page.locator('.wivre-inspector-details');
  await expect(info).toContainText('deepseek-chat');
  await expect(info).toContainText('Studio fixture');
  await shot('request-review-summary-1280');
  await page.keyboard.press('Escape');
  await expect(info).toBeHidden();
  const width = () => drawer.evaluate(el => el.getBoundingClientRect().width);
  const before = await width();
  const separator = drawer.getByTestId('request-inspector-resize');
  await separator.press('ArrowLeft');
  await expect.poll(width).toBeGreaterThan(before);
  await separator.press('Enter');
  await expect.poll(width).toBe(before);
  const expand = drawer.getByTestId('request-inspector-expand');
  await expand.click();
  await expect.poll(width).toBe(page.viewportSize().width);
  await expand.click();
  await expect.poll(width).toBe(before);
  const split = drawer.getByTestId('request-inspector-split');
  await split.click();
  await expect(drawer).toHaveAttribute('data-split', 'true');
  const request = drawer.getByTestId('request-conversation');
  const response = drawer.locator('.wivre-response-flow');
  await expect(request).toContainText('Hello');
  await expect(response).toContainText('Hello Wivre');
  const left = await request.boundingBox();
  const right = await response.boundingBox();
  assert.ok(left && right && left.x + left.width <= right.x + 1, 'Request and response must sit side by side');
  await checkLayout(drawer, 'split preview', drawerRegions, drawerControls);
  await shot('request-review-split-1280');
  await split.click();
  await expect(drawer).toHaveAttribute('data-split', 'false');
  await expect.poll(width).toBe(before);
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
    if (width === 1280) {
      await reviewCaptionInset(page, drawer, shot);
      await reviewInspector(page, drawer, shot);
    }
  }
  const search = conversation.getByRole('searchbox');
  await drawer.getByTestId('open-full-request').press('Control+f');
  await expect(search).toBeFocused();
  await search.fill('missing-from-this-conversation');
  await expect(messages).toHaveCount(0);
  await search.press('ArrowUp');
  await expect(drawer).toHaveAttribute('data-request-id', id);
  assert.deepEqual(await download(page, drawer.getByTestId('download-request-body'), prefix + '-body.json', privateValues), node.requestBody);
  await search.clear();
  await expect(messages.first()).toContainText('Hello');
  await conversation.getByRole('button', { name: 'Raw JSON', exact: true }).click();
  await expect(drawer.locator('.wivre-peek-scroll')).toContainText('deepseek-chat');
  await drawer.getByRole('button', { name: 'Collapse all', exact: true }).click();
  const jsonSearch = drawer.getByTestId('request-json-search');
  await expect(drawer.locator('.wivre-json-scroll')).not.toContainText('Hello');
  await drawer.getByTestId('open-full-request').press('Control+f');
  await expect(jsonSearch).toBeFocused();
  await jsonSearch.fill('Hello');
  await expect(drawer.locator('.wivre-json-line[data-selected=true]')).toContainText('Hello');
  await jsonSearch.clear();
  await expect(drawer.locator('.wivre-json-scroll')).not.toContainText('Hello');
  await drawer.getByRole('tab', { name: 'Response', exact: true }).click();
  await expect(drawer.locator('.wivre-response-flow')).toContainText('Hello Wivre');
  await checkLayout(drawer, 'response preview', drawerRegions, drawerControls);
  assert.deepEqual(await download(page, drawer.getByTestId('download-response-body'), prefix + '-response-body.json', privateValues), node.responseBody);
  await drawer.getByTestId('open-full-request').click();
  await page.waitForURL(url => decodeURIComponent(url.pathname).endsWith('/project/requests/' + id));

  const detail = page.locator('.wivre-detail-page');
  await expect(detail.getByTestId('request-heading')).toBeVisible();
  await expect(detail.getByTestId('request-overview')).toContainText('deepseek-chat');
  await expect(detail.getByTestId('request-routing')).toContainText('Studio test');
  await expect(detail.getByTestId('request-routing')).toContainText('deepseek-chat');
  await expect(detail.getByTestId('request-timing').locator('strong').first()).toHaveText(/^\d+(?:\.\d+)? (?:ms|s)$/);
  await expect(detail.getByRole('tab', { name: 'Request', exact: true })).toHaveAttribute('aria-selected', 'true');
  const headers = detail.getByText('Request Headers', { exact: true });
  const file = suffix => detail.locator('[data-testid=request-download][data-filename="' + prefix + suffix + '"]');
  await expect(detail.getByTestId('request-conversation')).toContainText('Hello');
  await expectInlinePayload(detail);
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
      if (width === 390) {
        const charges = detail.locator('.wivre-detail-usage').getByRole('button', { name: 'Download', exact: true });
        const usage = await download(page, charges, prefix + '-usage.json', privateValues);
        assert.deepEqual(usage.map(row => [row.requestID, row.promptTokens, row.completionTokens, row.totalTokens]), [[id, 48, 12, 60]]);
      }
      await toggle.click();
      await expect(detail.locator('.wivre-detail-usage dl')).toHaveCount(0);
    }
    await shot('request-review-detail-' + width);
    await expect(headers).toBeVisible();
    await expect(detail.getByTestId('request-conversation').locator('[data-message-index]').first()).toContainText('Hello');
    await checkLayout(detail.locator('.wivre-detail-payload'), 'copy and download controls ' + width, '.wivre-detail-actions', '.wivre-detail-actions button');
    await expect(file('-body.json')).toBeEnabled();
    await expect(file('-request-headers.json')).toBeEnabled();
    if (width === 1280) {
      const metadata = detail.getByTestId('request-metadata');
      await metadata.click();
      const fields = detail.getByTestId('request-metadata-content');
      for (const value of ['Studio fixture', 'studio-trace-01', 'studio-thread-01']) await expect(fields).toContainText(value);
      await metadata.click();
      await expect(fields).toBeHidden();
      const headerToggle = detail.getByTestId('request-headers-toggle');
      await headerToggle.click();
      const displayed = detail.getByTestId('request-headers-content');
      await expect(displayed).toContainText(/content-type/i);
      const headerText = await displayed.innerText();
      assert.ok(privateValues.every(value => !headerText.includes(value)), 'private value in displayed request headers');
      assert.deepEqual(await download(page, file('-body.json'), prefix + '-body.json', privateValues), node.requestBody);
      const exported = await download(page, file('-request-headers.json'), prefix + '-request-headers.json', privateValues);
      assert.ok(Object.keys(exported).some(name => name.toLowerCase() === 'content-type'), 'missing protocol header');
      await headerToggle.click();
      await expect(displayed).toBeHidden();
    }
  }
  await detail.getByRole('tab', { name: 'Response', exact: true }).click();
  await expect(detail.locator('.wivre-response-flow')).toContainText('Hello Wivre');
  await expectInlinePayload(detail);
  const reading = detail.getByTestId('request-reading-mode');
  await reading.click();
  await expect(detail.getByTestId('request-overview')).toBeHidden();
  await expect(detail.locator('.wivre-response-flow')).toContainText('Hello Wivre');
  assert.deepEqual(await download(page, file('-response-body.json'), prefix + '-response-body.json', privateValues), node.responseBody);
  await reading.click();
  await expect(detail.getByTestId('request-overview')).toBeVisible();
  await detail.getByTestId('request-route-history').click();
  await expect(detail.getByRole('tab', { name: 'Executions', exact: true })).toHaveAttribute('aria-selected', 'true');
  const successful = detail.getByTestId('request-execution');
  await expect(successful.locator('.wivre-response-flow')).toContainText('Hello Wivre');
  await expectInlinePayload(successful);
  await compareUpstream(successful, 'Hello Wivre', true);
  await page.setViewportSize(size(390));
  console.log('PASS request and response open directly, toolbar clearance and contained actions at phone and tablet sizes');
  console.log('PASS filtered conversation, complete browser JSON downloads, request and response body readback');
}

export async function reviewFailedRequest({ page, shot, gql, requestId, privateValues }) {
  const notice = page.getByTestId('request-failure');
  await expect(notice).toContainText('HTTP 400');
  await notice.getByRole('button').click();
  const attempt = page.getByTestId('request-execution');
  await expect(attempt).toContainText('HTTP 400');
  const selected = await attempt.getAttribute('data-execution-id');
  assert.ok(selected);
  const failedOnly = page.getByTestId('request-failed-executions');
  await failedOnly.click();
  await expect(failedOnly).toHaveAttribute('aria-pressed', 'true');
  await expect(attempt).toHaveAttribute('data-execution-id', selected);
  const upstream = attempt.getByRole('tab', { name: 'Upstream request', exact: true });
  await expect(upstream).toBeVisible();
  await expect(attempt.getByRole('tab', { name: 'Upstream response', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expectInlinePayload(attempt);
  await upstream.click();
  await expect(attempt.getByTestId('request-conversation')).toContainText('fixture-unavailable');
  await compareUpstream(attempt, 'fixture-unavailable', false);
  const { node } = await gql(`query($request:ID!, $attempt:ID!) {
    node(id:$request) { ... on Request {
      executions(first:1,where:{id:$attempt}) { edges { node { id requestBody } } }
    } }
  }`, { request: requestId, attempt: selected });
  const record = node.executions.edges[0].node;
  assert.equal(record.id, selected);
  const filename = 'execution-' + selected.split('/').at(-1) + '-body.json';
  const file = attempt.locator('[data-testid=request-download][data-filename="' + filename + '"]');
  assert.deepEqual(await download(page, file, filename, privateValues), record.requestBody);
  await attempt.getByTestId('request-conversation').scrollIntoViewIfNeeded();
  await shot('request-review-execution-390');
  console.log('PASS HTTP failure location, failed attempt filter, direct upstream body access and download');
}

// Exercise Responses history without adding a fourth call to the accounting
// example. Only this UI scenario substitutes a synthetic detail payload.
export async function reviewToolConversation({ page, visit, base, shot, privateValues }) {
  const body = {
    model: 'deepseek-chat',
    input: [
      { role: 'developer', content: [{ type: 'input_text', text: 'Read the inventory first.' }] },
      { role: 'user', content: [] },
      { type: 'custom_tool_call_output', call_id: 'older', output: [{ type: 'input_text', text: 'Prior result' }] },
      { type: 'custom_tool_call', call_id: 'parts', name: 'inventory', input: 'region A' },
      { type: 'custom_tool_call_output', call_id: 'parts', output: [{ type: 'input_text', text: 'Twelve blue parts' }] },
      { role: 'user', content: 'Stock check. '.repeat(144) + 'Warehouse marker A' },
      { role: 'assistant', content: 'Warehouse marker B' },
    ],
  };
  const chunks = [
    { type: 'response.output_text.delta', delta: 'Twelve ' },
    { type: 'response.output_text.delta', delta: 'parts in stock.' },
  ];
  await page.setViewportSize(size(1280));
  await visit('/project/requests');
  const preview = page.getByTestId('request-table').locator('tr[data-status=completed]').getByTestId('request-preview');
  const id = await preview.getAttribute('data-record');
  assert.ok(id);
  const prefix = 'request-' + id.split('/').at(-1);
  const replaceBody = async route => {
    const { operationName, variables } = route.request().postDataJSON();
    if (operationName !== 'GetRequestDetail' || variables.id !== id) return route.fallback();
    const response = await route.fetch();
    const json = await response.json();
    Object.assign(json.data.node, {
      format: 'openai/responses-ws', requestBody: body, stream: true, responseBody: null, responseChunks: chunks,
    });
    return route.fulfill({ response, json });
  };
  const endpoint = base + '/admin/graphql';
  await page.route(endpoint, replaceBody);
  try {
    await preview.click();
    const drawer = page.getByTestId('request-quick-preview');
    const chat = drawer.getByTestId('request-conversation');
    await expect(chat.locator('[data-speaker=developer]')).toContainText('Read the inventory first.');
    await expect(chat.locator('[data-speaker=tool]').first()).toContainText('Prior result');
    await expect(chat.locator('[data-speaker=user]')).toHaveCount(1);
    await chat.locator('[data-testid=request-tool-pair][data-call-id=parts]').click();
    await expect(chat.getByTestId('request-paired-result')).toContainText('Twelve blue parts');
    await chat.getByTestId('request-paired-result').scrollIntoViewIfNeeded();
    await shot('request-review-tools-1280');
    const active = chat.locator('[data-message-index][data-selected=true]');
    await chat.getByTestId('request-conversation-last').click();
    await expect(active).toContainText('Warehouse marker B');
    const search = chat.getByRole('searchbox');
    await search.fill('warehouse marker');
    await expect(active).toContainText('Warehouse marker A');
    await search.press('Enter');
    await expect(active).toContainText('Warehouse marker B');
    await search.press('Shift+Enter');
    await expect(active).toContainText('Warehouse marker A');
    await drawer.getByRole('tab', { name: 'Response', exact: true }).click();
    await expect(chat).toBeHidden();
    await expect(drawer.locator('.wivre-response-flow')).toContainText('Twelve parts in stock.');
    const chunkFile = drawer.getByTestId('download-response-chunks');
    assert.deepEqual(await download(page, chunkFile, prefix + '-response-chunks.json', privateValues), chunks);
    await drawer.getByRole('tab', { name: 'Request', exact: true }).click();
    await expect(search).toHaveValue('warehouse marker');
    await expect(active).toContainText('Warehouse marker A');
    const index = await active.getAttribute('data-message-index');
    await active.getByRole('button', { name: 'View raw JSON', exact: true }).click();
    const rawFile = active.getByRole('button', { name: 'Download', exact: true });
    assert.deepEqual(await download(page, rawFile, prefix + '-message-' + index + '.json', privateValues), body.input.at(-2));
    await page.setViewportSize(size(390));
    await checkLayout(drawer, 'filtered tool conversation', drawerRegions, drawerControls);
    const name = prefix + '-body.json';
    assert.deepEqual(await download(page, drawer.getByTestId('download-request-body'), name, privateValues), body);
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  } finally {
    await page.unroute(endpoint, replaceBody);
    await page.setViewportSize(size(390));
  }
  console.log('PASS isolated Responses history, tool pairing, long-text navigation and complete request, message and stream exports');
}

async function reviewPersonalSidebar(page, visit, language) {
  await page.setViewportSize(size(1280));
  await visit('/settings/display');
  const mode = page.getByTestId('workspace-mode');
  await expect(mode).toHaveAttribute('data-current-mode', 'team');
  await mode.click();
  await expect(mode).toHaveAttribute('data-current-mode', 'personal');
  const links = page.locator('.wivre-shortcuts nav [data-destination]');
  await expect(links.first()).toHaveAttribute('data-destination', '/');
  if (language === 'zh') return;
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

const channelActions = ['channel-details-toggle', 'channel-row-edit', 'channel-row-test', 'row-actions'];

async function checkChannelActions(row, label) {
  for (const id of channelActions) {
    const button = row.getByTestId(id);
    await expect(button).toBeVisible();
    await expect.poll(() => button.evaluate(el => {
      const label = [...el.querySelectorAll('span')].find(span => span.innerText.trim() && span.offsetWidth > 1);
      const bounds = el.getBoundingClientRect();
      if (!label) return false;
      const rect = label.getBoundingClientRect();
      return rect.width > 1 && rect.height > 1 && rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1;
    }), { message: label + ' visible action label ' + id }).toBe(true);
  }
  await checkLayout(row, label + ' row controls', '.channel-controls',
    channelActions.map(id => '[data-testid="' + id + '"]').join(','));
}

export async function reviewChannelCommands({ page, base, channelID, gql }) {
  const row = page.getByTestId('channel-cards').getByRole('article', { name: 'Studio test', exact: true });
  await row.getByTestId('channel-row-edit').click();
  const editor = page.getByTestId('channel-editor');
  await expect(editor.getByTestId('channel-name-input')).toHaveValue('Studio test');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editor).toBeHidden();
  await row.getByTestId('row-actions').click();
  await expect(page.getByRole('menuitem', { name: 'Model Price', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Choose models to test', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  // Hold the default test in flight to inspect the disabled action without
  // adding a request to the fixed dashboard and analytics sample.
  const { node } = await gql('query($id:ID!){node(id:$id){...on Channel{defaultTestModel}}}', { id: channelID });
  const inputs = [];
  let finish;
  const ready = new Promise(resolve => { finish = resolve; });
  const handler = async route => {
    const { operationName, variables } = route.request().postDataJSON();
    if (operationName !== 'TestChannel') return route.fallback();
    inputs.push(variables.input);
    await ready;
    await route.fulfill({ json: { data: { testChannel: { latency: 0.18, success: true, error: null, message: null } } } });
  };
  const endpoint = base + '/admin/graphql';
  const test = row.getByTestId('channel-row-test');
  await page.route(endpoint, handler);
  try {
    await test.click();
    await expect.poll(() => inputs.length).toBe(1);
    await expect(test).toBeDisabled();
    await expect(test).toHaveAttribute('aria-busy', 'true');
    assert.equal(inputs[0].channelID, channelID);
    assert.equal(inputs[0].modelID || null, node.defaultTestModel || null);
  } finally {
    finish();
    await page.unroute(endpoint, handler);
  }
  await expect(test).toBeEnabled();
  await expect(test).toHaveAttribute('aria-busy', 'false');
  assert.equal(inputs.length, 1);
  console.log('PASS channel edit, menu and one default-model test while pending');
}

// Use viewport coordinates with no rounding. Equal CSS heights can still leave
// the actions at different y positions when titles or descriptions wrap.
async function actionTop(button) {
  await expect(button).toBeInViewport({ ratio: 0.99 });
  return button.evaluate(async el => {
    await document.fonts.ready;
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const rect = el.getBoundingClientRect();
    if (rect.right < innerWidth / 2 || rect.top < 0 || rect.bottom > innerHeight) throw Error('Primary action outside the page header');
    return rect.y;
  });
}

// The native host publishes state on a local workspace. Only the label is
// painted on the on/off control. Its accessible name must retain the status.
async function reviewSharingColors(page, width, language, shot, primary, expectedTop) {
  const link = page.getByTestId('device-lan');
  await expect(link).toHaveCount(0);
  const label = language === 'zh' ? '局域网访问' : 'LAN access';
  const rows = [
    ['off', 'rgb(0, 0, 0)', 'rgb(255, 255, 255)', 'Off', '已关闭'],
    ['on', 'rgb(189, 40, 31)', 'rgb(255, 255, 255)', 'On', '已开启'],
    ['starting', 'rgb(72, 72, 80)', 'rgb(255, 255, 255)', 'Starting…', '开启中…'],
    ['failed', 'rgb(255, 219, 152)', 'rgb(79, 43, 0)', 'Failed to start', '开启失败'],
    ['interrupted', 'rgb(255, 219, 152)', 'rgb(79, 43, 0)', 'Interrupted', '已中断'],
  ];
  try {
    for (const [state, fill, ink, en, zh] of rows) {
      await page.evaluate(({ state, language }) => {
        Object.assign(window, {
          __WIVRE_VIEW__: true, __WIVRE_LOCALE__: language,
          __WIVRE_LAN__: state === 'on', __WIVRE_LAN_STATE__: state,
        });
        window.dispatchEvent(new Event('wivre:lan'));
      }, { state, language });
      await expect(link).toHaveAttribute('data-lan', state);
      await expect(link).toBeInViewport({ ratio: 0.99 });
      await expect(link).toHaveCSS('background-color', fill);
      await expect(link).toHaveCSS('color', ink);
      await expect(link).toHaveAccessibleName(label + ' · ' + (language === 'zh' ? zh : en));
      if (state === 'on' || state === 'off') {
        const visible = await link.evaluate(el => {
          const copy = el.cloneNode(true);
          copy.querySelectorAll('.sr-only, [hidden], svg').forEach(node => node.remove());
          return copy.textContent.trim();
        });
        assert.equal(visible, label);
        if (expectedTop !== undefined) {
          assert.equal(await actionTop(primary), expectedTop, 'LAN status moved the primary action at ' + width);
          assert.equal(await actionTop(link), expectedTop, 'LAN action is off the header row at ' + width);
        }
        if (width === 1280 || width === 390) await shot('request-review-lan-' + state + '-' + width);
      }
    }
  } finally {
    await page.evaluate(() => {
      for (const prop of ['__WIVRE_LAN__', '__WIVRE_LAN_STATE__', '__WIVRE_VIEW__', '__WIVRE_LOCALE__']) delete window[prop];
      window.dispatchEvent(new Event('wivre:lan'));
    });
  }
  await expect(link).toHaveCount(0);
}

const desktopWidths = [1440, 1280, 1024, 820, 768];
const managementWidths = [...desktopWidths, 390, 320];

export async function reviewManagement({ page, visit, shot, testKey, output, language }) {
  await reviewPersonalSidebar(page, visit, language);
  await page.mouse.move(1, 1);
  const tops = Object.fromEntries(desktopWidths.map(width => [width, {}]));
  await visit('/');
  const home = page.getByTestId('personal-overview');
  await expect(home).toHaveAttribute('data-active', 'true');
  const connect = page.getByTestId('home-actions').locator('button.wivre-primary');
  for (const width of managementWidths) {
    await page.setViewportSize(size(width));
    await expect(connect).toBeVisible();
    if (tops[width]) tops[width]['/'] = await actionTop(connect);
    await shot('request-review-overview-' + width);
    await reviewSharingColors(page, width, language, shot, connect, tops[width]?.['/']);
  }
  console.log('PASS local LAN action colors, visible label and spoken state in ' + language);
  for (const [route, actionId, cardsId, filterId] of managementPages) {
    await page.setViewportSize(size(1440));
    await visit(route);
    const actions = page.getByTestId(actionId);
    const bar = page.locator('.wivre-management-bar');
    const cards = page.getByTestId(cardsId);
    await expect(cards.locator('article').first()).toBeVisible();
    for (const width of managementWidths) {
      await page.setViewportSize(size(width));
      const area = page.getByTestId(width < 768 ? 'mobile-page-actions' : 'page-header-actions');
      await expect(area.getByTestId(actionId)).toBeVisible();
      await expect(actions.getByRole('button').nth(1)).toBeVisible();
      await expect(bar.getByRole('searchbox')).toBeVisible();
      const label = route + ' at ' + width;
      await checkLayout(actions, label + ' actions', 'button', 'button', true);
      if (route === '/channels') await checkChannelActions(cards.locator('article').first(), label);
      await checkLayout(bar, label + ' toolbar', '.wivre-quick-row, .wivre-search-tools, .wivre-key-types, .wivre-status-choices',
        '.wivre-status-choices button, .wivre-key-types > label, input[type=search], .wivre-search-tools > button, .list-order button', true);
      if (filterId) {
        await checkLayout(page.locator('.wivre-management-pagination'), label + ' pagination', ':scope > div', 'button', true);
      }
      if (tops[width]) tops[width][route] = await actionTop(actions.locator('button.wivre-primary'));
      assert.ok(!(await page.locator('body').innerText()).includes(testKey), 'unmasked test key');
      await shot('request-review-' + actionId + '-' + width);
      if (filterId && [1280, 390, 320].includes(width)) {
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
  await writeFile(join(output, 'header-action-y-' + language + '.json'), JSON.stringify(tops, null, 2));
  for (const [width, positions] of Object.entries(tops)) {
    const values = Object.values(positions);
    assert.equal(values.length, 4);
    assert.ok(values.every(y => y === positions['/']), language + ' primary action y at ' + width + ' ' + JSON.stringify(positions));
  }
  console.log('PASS identical personal header action y coordinates in ' + language, JSON.stringify(tops));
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
  await expect(detail.getByTestId('request-conversation')).toContainText('Hello');
  await expectInlinePayload(detail);
  await checkLayout(detail, 'localized detail ' + width, detailRegions, detailControls);
  await shot('request-review-detail-' + width);
}
