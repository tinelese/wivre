import assert from 'node:assert/strict';
import { expect } from '../../../frontend/node_modules/@playwright/test/index.mjs';

// Called from browser-smoke on its disposable gateway, with Disabled selected.
export async function verifyChannelRouting({ page, gql, shot }) {
  const initialURL = page.url();
  const size = page.viewportSize();
  const filter = page.getByTestId('channel-status-filters').locator('[data-filter="disabled"]');
  const dialog = page.getByTestId('channel-routing-dialog');
  const strategy = dialog.locator('#load-balancer-strategy');
  const reuse = dialog.locator('#trace-sticky-mode');
  const save = dialog.getByTestId('channel-routing-save');
  const read = async () => (await gql(`{ retryPolicy {
    enabled maxChannelRetries maxSingleChannelRetries retryDelayMs streamFirstEventTimeoutSeconds
    nonStreamResponseTimeoutSeconds loadBalancerStrategy traceStickyMode emptyResponseDetection
    upstreamErrorPolicy { mode customMessage }
    autoDisableChannel { enabled rules {
      statusCodes keywordPatterns times action disableDurationMinutes disableUntilCron disableUntilTimezone
    } }
  } }`)).retryPolicy;
  const replace = input => gql('mutation($input: UpdateRetryPolicyInput!) { updateRetryPolicy(input: $input) }', { input });
  const original = await read();
  const next = original.loadBalancerStrategy === 'round-robin' ? 'adaptive' : 'round-robin';
  const label = next === 'round-robin' ? 'Round robin' : 'Adaptive';
  const writes = [];
  let failOnce = false;
  const inspect = route => {
    const { operationName, variables } = route.request().postDataJSON();
    if (operationName === 'UpdateRetryPolicy') {
      writes.push(variables.input);
      if (failOnce) {
        failOnce = false;
        return route.fulfill({ json: { errors: [{ message: 'Fixture save failed' }] } });
      }
    }
    return route.fallback();
  };
  const open = async trigger => {
    await page.getByTestId(trigger).click();
    await page.getByTestId('channel-routing-button').click();
    await expect(strategy).toBeEnabled();
    await expect(reuse).toBeEnabled();
    await expect(save).toBeDisabled();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    assert.equal(page.url(), initialURL);
  };
  const choose = async (field, option) => {
    await field.click();
    await page.getByRole('option').filter({ hasText: option }).click();
    await expect(field).toHaveText(option);
    await expect(save).toBeEnabled();
  };
  const checkList = async trigger => {
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId(trigger)).toBeFocused();
    await expect(filter).toHaveAttribute('aria-pressed', 'true');
    assert.equal(page.url(), initialURL);
  };

  await page.route('**/admin/graphql', inspect);
  try {
    await open('channel-more');
    const originalLabel = await strategy.innerText();
    await choose(strategy, label);
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(strategy).toHaveText(label);
      await expect.poll(() => dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await shot?.('channel-routing-' + width);
    }
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await checkList('channel-tools');
    assert.equal(writes.length, 0);
    assert.deepEqual(await read(), original);

    await open('channel-tools');
    await expect(strategy).toHaveText(originalLabel);
    await choose(strategy, label);
    const concurrent = {
      ...original,
      retryDelayMs: original.retryDelayMs === 700 ? 800 : 700,
      traceStickyMode: original.traceStickyMode === 'DISABLED' ? 'PREFER_PREVIOUS_CHANNEL' : 'DISABLED',
    };
    await replace(concurrent);
    const expected = { ...concurrent, loadBalancerStrategy: next };
    failOnce = true;
    await save.click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(strategy).toHaveText(label);
    assert.deepEqual(writes, [expected]);
    assert.deepEqual(await read(), concurrent);
    await save.click();
    await checkList('channel-tools');
    assert.deepEqual(writes, [expected, expected]);
    assert.deepEqual(await read(), expected);

    await page.setViewportSize(size);
    await open('channel-more');
    await expect(strategy).toHaveText(label);
    await expect(reuse).toHaveText(expected.traceStickyMode === 'DISABLED' ? 'Choose each time' : 'Prefer reuse');
    await choose(strategy, 'Failover');
    await replace({ ...expected, loadBalancerStrategy: 'circuit-breaker' });
    await save.click();
    await dialog.getByRole('alert').getByRole('button').click();
    await expect(strategy).toHaveText('Model circuit breaker');
    await expect(save).toBeDisabled();
    await page.keyboard.press('Escape');
    await checkList('channel-more');
    assert.equal(writes.length, 2);
  } finally {
    await page.unroute('**/admin/graphql', inspect);
    await page.setViewportSize(size);
    await replace(original);
  }
  assert.deepEqual(await read(), original);
  console.log('PASS in-place system routing, resize, cancel, concurrent edits, failed save, retry, readback and restore');
}
