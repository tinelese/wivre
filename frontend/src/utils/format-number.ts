export function formatNumber(value: number | null | undefined, options?: { digits?: number }) {
  if (value == null || Number.isNaN(value)) {
    return '0';
  }

  const digits = options?.digits ?? 1;
  const absolute = Math.abs(value);

  const formatWithSuffix = (divisor: number, suffix: string) => {
    const raw = (value / divisor).toFixed(digits);
    const trimmed = raw.replace(/\.0+$|(?<=\.\d*[1-9])0+$/g, '').replace(/\.$/, '');
    return `${trimmed}${suffix}`;
  };

  if (absolute >= 1_000_000_000) {
    return formatWithSuffix(1_000_000_000, 'B');
  }

  if (absolute >= 1_000_000) {
    return formatWithSuffix(1_000_000, 'M');
  }

  if (absolute >= 1_000) {
    return formatWithSuffix(1_000, 'K');
  }

  const num = parseFloat(value.toFixed(digits));
  return num.toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0
  });
}

// A rate from the dashboard API is already scaled to 0–100. Keep the
// unformatted value for bar widths and sort keys.
export function formatRate(points: number, locale: string) {
  return (points / 100).toLocaleString(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export function formatDecimal(value: number, locale: string, digits = 1) {
  return value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
