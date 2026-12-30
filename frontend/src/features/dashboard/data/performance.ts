export interface PerformanceDataPoint {
  date: string;
  id: string;
  name?: string;
  throughput: number | null;
  ttftMs: number | null;
  requestCount: number;
}

type Measurement = 'throughput' | 'ttftMs';

// A missing streaming measurement carries no weight. Each metric has its
// own denominator, independent of the total number of samples shown.
export function weightedMeasurement(rows: PerformanceDataPoint[], metric: Measurement) {
  let weight = 0;
  let sum = 0;
  for (const row of rows) {
    const n = row[metric];
    if (n == null || row.requestCount <= 0) continue;
    weight += row.requestCount;
    sum += n * row.requestCount;
  }
  return weight ? sum / weight : null;
}

export function performanceSeries(data: PerformanceDataPoint[]) {
  const groups = new Map<string, PerformanceDataPoint[]>();
  const dates = new Map<string, Map<string, PerformanceDataPoint>>();
  for (const point of data) {
    if (!groups.has(point.id)) groups.set(point.id, []);
    groups.get(point.id)!.push(point);
    if (!dates.has(point.date)) dates.set(point.date, new Map());
    dates.get(point.date)!.set(point.id, point);
  }

  // Generated series keys also keep dots, slashes and bracket characters
  // in real model names out of Recharts' data paths and SVG references.
  const series = Array.from(groups, ([id, rows]) => ({
    id, name: rows[0].name || id,
    throughput: weightedMeasurement(rows, 'throughput'),
    ttftMs: weightedMeasurement(rows, 'ttftMs'),
  })).sort((a, b) => a.name.localeCompare(b.name))
    .map((item, index) => ({ ...item, key: 'series' + index }));

  const days: string[] = [];
  const recorded = [...dates.keys()].sort();
  if (recorded.length) {
    const end = Date.parse(recorded[recorded.length - 1]);
    for (let day = Date.parse(recorded[0]); day <= end; day += 86_400_000) {
      days.push(new Date(day).toISOString().slice(0, 10));
    }
  }
  const samples = data.reduce((sum, item) => sum + item.requestCount, 0);
  function chart(metric: Measurement) {
    return days.map(date => {
      const point: Record<string, string | number | null> = { date };
      for (const item of series) point[item.key] = dates.get(date)?.get(item.id)?.[metric] ?? null;
      return point;
    });
  }
  return { series, samples, chart };
}
