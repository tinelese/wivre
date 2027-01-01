import assert from 'node:assert/strict';
import test from 'node:test';
import { editRouting, mergeRouting } from './system-routing.ts';

const policy = {
  loadBalancerStrategy: 'adaptive',
  traceStickyMode: 'PREFER_PREVIOUS_CHANNEL',
  enabled: false,
  maxChannelRetries: 4,
  maxSingleChannelRetries: 3,
  retryDelayMs: 700,
  streamFirstEventTimeoutSeconds: 11,
  nonStreamResponseTimeoutSeconds: 56,
  emptyResponseDetection: true,
  upstreamErrorPolicy: { mode: 'custom', customMessage: 'Please try again later.' },
  autoDisableChannel: {
    enabled: true,
    rules: [{ statusCodes: [429], times: 2, action: 'temporary_disable', disableDurationMinutes: 45 }],
  },
};

test('reverting a selection removes only its own edit and resetting both leaves nothing to save', () => {
  const first = editRouting(policy, undefined, { loadBalancerStrategy: 'round-robin' });
  const both = editRouting(policy, first, { traceStickyMode: 'DISABLED' });
  assert.deepEqual(both.changes, { loadBalancerStrategy: 'round-robin', traceStickyMode: 'DISABLED' });
  assert.deepEqual(editRouting(policy, both, { traceStickyMode: policy.traceStickyMode }), first);
  assert.equal(editRouting(policy, first, { loadBalancerStrategy: policy.loadBalancerStrategy }), undefined);
  assert.equal(policy.loadBalancerStrategy, 'adaptive');
});

test('a strategy change retains current retry limits, failure rules and a concurrent reuse change', () => {
  const draft = editRouting(policy, undefined, { loadBalancerStrategy: 'failover' });
  const latest = {
    ...policy,
    maxChannelRetries: 8,
    streamFirstEventTimeoutSeconds: 0,
    traceStickyMode: 'DISABLED',
    autoDisableChannel: {
      enabled: false,
      rules: [{ times: 3, action: 'disable_until_cron', disableUntilCron: '0 8 * * *', disableUntilTimezone: 'Asia/Shanghai' }],
    },
  };
  assert.deepEqual(mergeRouting(latest, draft), { ...latest, loadBalancerStrategy: 'failover' });
  assert.equal(latest.loadBalancerStrategy, 'adaptive');
});

test('a later edit to the other field starts from its refreshed value', () => {
  const first = editRouting(policy, undefined, { traceStickyMode: 'DISABLED' });
  const refreshed = { ...policy, loadBalancerStrategy: 'round-robin' };
  const both = editRouting(refreshed, first, { loadBalancerStrategy: 'adaptive' });
  assert.deepEqual(mergeRouting(refreshed, both), { ...policy, traceStickyMode: 'DISABLED' });
});

test('a competing strategy blocks the write, while an already applied change needs no write', () => {
  const draft = editRouting(policy, undefined, { loadBalancerStrategy: 'round-robin' });
  assert.equal(mergeRouting({ ...policy, loadBalancerStrategy: 'circuit-breaker' }, draft), 'conflict');
  assert.equal(mergeRouting({ ...policy, loadBalancerStrategy: 'round-robin' }, draft), 'unchanged');
});
