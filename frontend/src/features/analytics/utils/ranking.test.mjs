import assert from 'node:assert/strict';
import test from 'node:test';
import { rankUsage } from './ranking.ts';

const rows = [
  { id: 'free', totalTokens: 35, requestCount: 2, pricedRecords: 2, cost: 0 },
  { id: 'unknown', totalTokens: 60, requestCount: 1, pricedRecords: 0, cost: 0 },
  { id: 'partial', totalTokens: 5, requestCount: 3, pricedRecords: 1, cost: 0.25 },
];

test('zero prices are measured and unpriced records remain last in either direction', () => {
  const descending = rankUsage(rows, 'cost', false);
  assert.deepEqual(descending.rows.map(item => [item.row.id, item.share]), [
    ['partial', 100], ['free', 0], ['unknown', null],
  ]);
  assert.equal(descending.total, 0.25);
  assert.equal(descending.records, 6);
  assert.equal(descending.priced, 3);
  assert.deepEqual(rankUsage(rows, 'cost', true).rows.map(item => item.row.id), ['free', 'partial', 'unknown']);
  assert.deepEqual(rows.map(item => item.id), ['free', 'unknown', 'partial']);
});

test('each column independently ranks all returned rows before rendering a smaller page', () => {
  assert.equal(rankUsage(rows, 'totalTokens', false).rows[0].share, 60);
  assert.equal(rankUsage(rows, 'requestCount', false).rows[0].share, 50);
  const items = Array.from({ length: 50 }, (_, i) => ({ ...rows[0], id: String(i), totalTokens: 1 }));
  const { rows: ranked, total } = rankUsage(items, 'totalTokens', false);
  assert.equal(total, 50);
  assert.equal(ranked[0].share, 2);
});

test('no priced amount means no share, even if a free quote exists', () => {
  const result = rankUsage(rows.slice(0, 2), 'cost', false);
  assert.deepEqual(result.rows.map(item => [item.value, item.share]), [[0, null], [null, null]]);
  assert.equal(result.priced, 2);
  assert.deepEqual(rankUsage([], 'cost', false), { total: 0, priced: 0, records: 0, rows: [] });
});
