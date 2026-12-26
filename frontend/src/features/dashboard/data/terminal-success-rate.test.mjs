import assert from 'node:assert/strict';
import test from 'node:test';
import { terminalSuccessRate } from './terminal-success-rate.ts';

test('no terminal outcomes show no percentage', () => {
  assert.equal(terminalSuccessRate(0, 0), null);
});

test('only completed and failed requests form the denominator', () => {
  assert.equal(terminalSuccessRate(0, 4), 0);
  assert.equal(terminalSuccessRate(5, 0), 100);
  assert.equal(terminalSuccessRate(2, 1).toFixed(1), '66.7');
});
