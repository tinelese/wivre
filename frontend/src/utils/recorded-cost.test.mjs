import assert from 'node:assert/strict';
import test from 'node:test';
import { displayCost, knownCost } from './recorded-cost.ts';

const format = (cost) => '$' + cost.toFixed(4);
const t = (key, params) => (params ? key + ' ' + params.amount : key);

test('empty intervals and unpriced usage do not invent a zero quote', () => {
  assert.equal(displayCost(0, 0, 0, format, t), '—');
  assert.equal(displayCost(0, 0, 2, format, t), 'usageCost.noPrice');
  assert.equal(knownCost(0, 0), null);
  assert.equal(knownCost(3, 0), null);
});

test('an explicit zero is a measured price and may be charted', () => {
  assert.equal(knownCost(0, 1), 0);
  assert.equal(displayCost(0, 1, 1, format, t), '$0.0000');
});

test('partially priced usage identifies its subtotal, including a free subset', () => {
  assert.equal(displayCost(0.0125, 2, 5, format, t), 'usageCost.partial $0.0125');
  assert.equal(displayCost(0, 1, 2, format, t), 'usageCost.partial $0.0000');
  assert.equal(displayCost(0.0125, 5, 5, format, t), '$0.0125');
});