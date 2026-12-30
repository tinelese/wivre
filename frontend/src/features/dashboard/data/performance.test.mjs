import assert from 'node:assert/strict';
import test from 'node:test';
import { performanceSeries, weightedMeasurement } from './performance.ts';

const sample = { id: 'vendor/gpt.v2[0]', date: '2026-01-31', requestCount: 2, throughput: 10, ttftMs: null };

test('missing values never enter the weighted denominator for the other metric', () => {
  const data = [sample, { ...sample, requestCount: 1, throughput: 40, ttftMs: 120 }];
  assert.equal(weightedMeasurement(data, 'throughput'), 20);
  assert.equal(weightedMeasurement(data, 'ttftMs'), 120);
  assert.equal(weightedMeasurement([sample], 'ttftMs'), null);
  assert.equal(weightedMeasurement([{ ...sample, requestCount: 0 }], 'throughput'), null);
  assert.equal(weightedMeasurement([{ ...sample, throughput: 0 }], 'throughput'), 0);
});

test('missing days and missing TTFT leave gaps, and a measured zero survives', () => {
  const data = [sample, { ...sample, date: '2026-02-02', throughput: 0, ttftMs: 150 }];
  const { series, samples, chart } = performanceSeries(data);
  assert.equal(samples, 4);
  assert.equal(series[0].name, sample.id);
  assert.equal(series[0].key, 'series0');
  assert.deepEqual(chart('throughput'), [
    { date: '2026-01-31', series0: 10 },
    { date: '2026-02-01', series0: null },
    { date: '2026-02-02', series0: 0 },
  ]);
  assert.deepEqual(chart('ttftMs').map(day => day.series0), [null, null, 150]);
});

test('model names and channel identifiers cannot overlap chart data paths', () => {
  const { series, chart } = performanceSeries([
    { ...sample, id: 'date' }, { ...sample, id: 'series0', throughput: 70 },
  ]);
  assert.deepEqual(series.map(item => item.id), ['date', 'series0']);
  assert.deepEqual(chart('throughput'), [{ date: sample.date, series0: 10, series1: 70 }]);
  assert.deepEqual(performanceSeries([]).chart('throughput'), []);
});
