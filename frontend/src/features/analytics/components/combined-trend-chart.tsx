import { useTranslation } from 'react-i18next';
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartNoAxesCombined } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { formatNumber, formatRate } from '@/utils/format-number';
import { displayCost, knownCost } from '@/utils/recorded-cost';
import type { AnalyticsDailyStat, Measure } from '../data/analytics';
import { amountFormatter } from '../utils/format-currency';

const measures = ['totalTokens', 'requestCount', 'cost'] as const;

export function CombinedTrendChart({ data, isLoading, currencyCode, metric, compare }: {
  metric: Measure | 'all';
  compare: () => void;
  data: AnalyticsDailyStat[];
  isLoading: boolean;
  currencyCode?: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'zh' ? 'zh-CN' : i18n.language === 'en' ? 'en-US' : i18n.language;
  const fmt = (val: number) => val.toLocaleString(locale);
  const currency = amountFormatter(t, locale, currencyCode);
  const currencyAxis = new Intl.NumberFormat(locale, {
    notation: 'compact', maximumSignificantDigits: 3,
  });
  const sums = data.reduce((total, stat) => ({
    requestCount: total.requestCount + stat.requestCount,
    totalTokens: total.totalTokens + stat.totalTokens,
    cost: total.cost + stat.cost,
    priced: total.priced + stat.pricedRecords,
  }), { requestCount: 0, totalTokens: 0, cost: 0, priced: 0 });
  const chartData = data.map((stat) => ({
    ...stat,
    // Keep dates in the server's daily buckets. Unpriced days are gaps, never zeroes.
    name: data.length > 366 ? stat.date : stat.date.slice(5).replace('-', '/'),
    cost: knownCost(stat.cost, stat.pricedRecords),
  }));
  const isolatedPrice = chartData.some((entry, i) =>
    entry.cost != null && chartData[i - 1]?.cost == null && chartData[i + 1]?.cost == null);
  const parts = [
    ['cachedInputTokens', 'cachedInput', 'var(--chart-1)'],
    ['uncachedInputTokens', 'uncachedInput', 'var(--chart-2)'],
    ['outputTokens', 'outputTokens', 'var(--chart-3)'],
  ] as const;

  return (
    <section className='usage-series wivre-glass-card' aria-label={t('analytics.chart.trendTitle')}
      data-testid='analysis-series' data-metric={metric} aria-busy={isLoading}>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div>
          <h2 className='font-semibold' aria-live='polite'>
            {metric === 'all' ? t('analytics.chart.trendTitle') : t('analytics.chart.' + metric)}
          </h2>
          {!!data.length && (
            <p className='text-xs text-muted-foreground'>
              {data[0].date}{data.length > 1 && ' – ' + data[data.length - 1].date}
            </p>
          )}
        </div>
        <button type='button' data-testid='analysis-compare' aria-pressed={metric === 'all'}
          className='usage-compare' onClick={compare} disabled={metric !== 'all' && (isLoading || !sums.requestCount)}>
          <ChartNoAxesCombined className='size-4' aria-hidden />{t('analytics.compare')}
        </button>
      </div>
      {isLoading ? <Skeleton className='h-60' /> : !sums.requestCount ? (
        <p role='status' data-testid='analysis-series-empty' className='py-12 text-center text-sm text-muted-foreground'>{t('analytics.table.noData')}</p>
      ) : measures.filter((id) => metric === 'all' || metric === id).map((id) => (
        <div className='min-w-0 space-y-3' key={id}>
          {metric === 'all' && <div className='flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t pt-3 text-sm'>
            <h3 className='font-medium'>{t('analytics.chart.' + id)}</h3>
            <strong data-testid={'analysis-total-' + id} className='tabular-nums'>{id === 'cost'
              ? displayCost(sums.cost, sums.priced, sums.requestCount, currency, t) : fmt(sums[id])}</strong>
            {id === 'cost' && <span className='text-xs text-muted-foreground'>
              {t('usageCost.coverage', { priced: fmt(sums.priced), total: fmt(sums.requestCount) })}
            </span>}
          </div>}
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
          {id === 'cost' && !sums.priced ? (
            <p role='status' data-testid='analysis-no-price' className='py-8 text-center text-sm text-muted-foreground'>{t('analytics.noPriceSeries')}</p>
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
                    const hit = raw.inputTokens ? formatRate(100 * raw.cachedInputTokens / raw.inputTokens, locale) : '—';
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
                        {raw.requestCount > 0 && <small>{t('usageCost.coverage', {
                          priced: fmt(raw.pricedRecords), total: fmt(raw.requestCount),
                        })}</small>}
                      </div>
                    );
                  }} />
                  {id === 'totalTokens' ? parts.map(([key, label, color]) => (
                    <Bar key={key} dataKey={key} name={t('analytics.chart.' + label)} stackId='tokens' fill={color}
                      radius={key === 'outputTokens' ? [4, 4, 0, 0] : 0} maxBarSize={58} isAnimationActive={false} />
                  )) : null}
                  {/* Keep isolated priced days visible across gaps even in long date ranges. */}
                  <Line type='linear' dataKey={id} name={t('analytics.chart.' + id)}
                    stroke={id === 'cost' ? 'var(--chart-5)' : id === 'totalTokens' ? 'var(--foreground)' : 'var(--chart-1)'}
                    strokeWidth={2} activeDot={{ r: 5 }}
                    dot={data.length <= 45 ? { r: 2.5 } : id === 'cost' && isolatedPrice ? { r: 1.5 } : false}
                    connectNulls={false} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
