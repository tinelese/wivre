import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FilterOption, SegmentedFilter } from '@/components/ui/segmented-filter';
import { Skeleton } from '@/components/ui/skeleton';
import { formatNumber } from '@/utils/format-number';
import { displayCost, knownCost } from '@/utils/recorded-cost';
import type { AnalyticsDailyStat } from '../data/analytics';
import { formatCurrencySimple } from '../utils/format-currency';

const measures = ['totalTokens', 'requestCount', 'cost'] as const;

export function CombinedTrendChart({ data, isLoading, currencyCode, metric, setMetric, ref }: {
  ref?: Ref<HTMLElement>;
  metric: string;
  setMetric: (metric: string) => void;
  data: AnalyticsDailyStat[];
  isLoading: boolean;
  currencyCode: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('zh') ? 'zh-CN' : 'en-US';
  const fmt = (val: number) => val.toLocaleString(locale);
  const currency = (val: number) => formatCurrencySimple(val, currencyCode);
  const currencyAxis = new Intl.NumberFormat(locale, {
    notation: 'compact', maximumSignificantDigits: 3,
  });
  const chartData = data.map((stat) => ({
    ...stat,
    // Keep dates in the server's daily buckets. Unpriced days are gaps, never zeroes.
    name: stat.date.slice(5).replace('-', '/'),
    cost: knownCost(stat.cost, stat.pricedRecords),
  }));
  const parts = [
    ['cachedInputTokens', 'cachedInput', 'var(--chart-1)'],
    ['uncachedInputTokens', 'uncachedInput', 'var(--chart-2)'],
    ['outputTokens', 'outputTokens', 'var(--chart-3)'],
  ] as const;

  return (
    <section ref={ref} className='wivre-glass-card min-w-0 space-y-4 rounded-2xl border p-3 sm:p-5' tabIndex={-1} aria-label={t('analytics.chart.trendTitle')} data-testid='analysis-series'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='font-semibold'>{t('analytics.chart.trendTitle')}</h2>
        <SegmentedFilter aria-label={t('analytics.metric')} className='wivre-measures' value={metric} onValueChange={setMetric}>
          <FilterOption value='totalTokens'>Token</FilterOption>
          <FilterOption value='requestCount'>{t('analytics.chart.requestCount')}</FilterOption>
          <FilterOption value='cost'>{t('analytics.chart.cost')} ({currencyCode})</FilterOption>
          <FilterOption value='all'>{t('analytics.compare')}</FilterOption>
        </SegmentedFilter>
      </div>
      {isLoading ? <Skeleton className='h-60' /> : !chartData.length ? (
        <p className='py-12 text-center text-sm text-muted-foreground'>{t('analytics.table.noData')}</p>
      ) : measures.filter((id) => metric === 'all' || metric === id).map((id) => (
        <div className='min-w-0 space-y-3' key={id}>
          {metric === 'all' && <h3 className='border-t pt-3 text-sm font-medium'>{t('analytics.chart.' + id)}</h3>}
          {id === 'totalTokens' && (
            <ul className='flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground'>
              {parts.map(([key, title, color]) => (
                <li key={key} className='inline-flex items-center gap-1.5'>
                  <i aria-hidden className='size-2.5 shrink-0 rounded-sm' style={{ backgroundColor: color }} />
                  {t('analytics.chart.' + title)}
                </li>
              ))}
            </ul>
          )}
          {id === 'cost' && !chartData.some((entry) => entry.cost != null) ? (
            <p className='py-8 text-center text-sm text-muted-foreground'>{t('usageCost.noPrice')}</p>
          ) : (
            <div className='wivre-trend' data-compare={metric === 'all'}>
              <ResponsiveContainer width='100%' height='100%'>
                <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray='3 4' stroke='var(--border)' vertical={false} />
                  <XAxis dataKey='name' stroke='var(--muted-foreground)' fontSize={12} tickLine={false} minTickGap={16} />
                  <YAxis stroke='var(--muted-foreground)' axisLine={false} tickLine={false} fontSize={12}
                    width={id === 'cost' ? 72 : 48} allowDecimals={id === 'cost'}
                    tickFormatter={(value) => id === 'cost' ? currencyAxis.format(value) : formatNumber(value)} />
                  <Tooltip cursor={{ fill: 'var(--muted)' }} filterNull={false} content={({ active, payload }) => {
                    const raw = payload?.[0]?.payload as typeof chartData[number] | undefined;
                    if (!active || !raw) return null;
                    const hit = raw.inputTokens ? (100 * raw.cachedInputTokens / raw.inputTokens).toFixed(1) + '%' : '—';
                    return (
                      <div className='wivre-trend-tooltip'>
                        <strong>{raw.date}</strong>
                        <dl>
                          {id === 'totalTokens' && parts.map(([key, label]) => (
                            <div key={key}><dt>{t('analytics.chart.' + label)}</dt><dd>{fmt(raw[key])}</dd></div>
                          ))}
                          {id === 'totalTokens' && <div><dt>{t('analytics.chart.cacheHitRate')}</dt><dd>{hit}</dd></div>}
                          <div><dt>{t('analytics.chart.totalTokens')}</dt><dd>{fmt(raw.totalTokens)}</dd></div>
                          <div><dt>{t('analytics.chart.requestCount')}</dt><dd>{fmt(raw.requestCount)}</dd></div>
                          <div><dt>{t('analytics.chart.cost')}</dt><dd>{displayCost(raw.cost, raw.pricedRecords, raw.requestCount, currency, t)}</dd></div>
                        </dl>
                      </div>
                    );
                  }} />
                  {id === 'totalTokens' ? parts.map(([key, label, color]) => (
                    <Bar key={key} dataKey={key} name={t('analytics.chart.' + label)} stackId='tokens' fill={color}
                      radius={key === 'outputTokens' ? [4, 4, 0, 0] : 0} maxBarSize={58} isAnimationActive={false} />
                  )) : (
                    <Line type='linear' dataKey={id} name={t('analytics.chart.' + id)} stroke={id === 'cost' ? 'var(--chart-5)' : 'var(--chart-1)'}
                      strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
