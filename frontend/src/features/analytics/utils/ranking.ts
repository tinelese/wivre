import type { AnalyticsDimensionStat, Measure } from '../data/analytics';

export function rankUsage(data: AnalyticsDimensionStat[], metric: Measure, ascending: boolean) {
  const rows = data.map(row => ({
    row,
    value: metric === 'cost' && !row.pricedRecords ? null : row[metric],
  }));
  const total = rows.reduce((sum, item) => sum + (item.value ?? 0), 0);
  rows.sort((a, b) => {
    // Even in ascending order, put unavailable prices after real zero prices.
    if (a.value == null || b.value == null) return Number(a.value == null) - Number(b.value == null);
    return (ascending ? a.value - b.value : b.value - a.value) || a.row.id.localeCompare(b.row.id);
  });
  return {
    total,
    records: data.reduce((sum, row) => sum + row.requestCount, 0),
    priced: data.reduce((sum, row) => sum + row.pricedRecords, 0),
    rows: rows.map(({ row, value }) => ({
      row, value, share: value != null && total > 0 ? value / total * 100 : null,
    })),
  };
}

export type Ranking = ReturnType<typeof rankUsage>;
