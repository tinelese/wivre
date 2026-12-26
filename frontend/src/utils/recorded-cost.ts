import type { TFunction } from 'i18next';

// A zero quote is a real observation. Missing prices must leave gaps in
// charts, even when SQL's backwards-compatible sum returns zero.
export function knownCost(value: number, pricedRecords: number): number | null {
  return pricedRecords > 0 ? value : null;
}

export function displayCost(
  value: number | null,
  pricedRecords: number,
  records: number,
  format: (amount: number) => string,
  t: TFunction
): string {
  if (!records) return '—';
  if (!pricedRecords || value == null) return t('usageCost.noPrice');
  const amount = format(value);
  return pricedRecords < records ? t('usageCost.partial', { amount }) : amount;
}
