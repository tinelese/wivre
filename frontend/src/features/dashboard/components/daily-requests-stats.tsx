'use client';

import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { displayCost, knownCost } from '@/utils/recorded-cost';
import { formatNumber } from '@/utils/format-number';
import { FilterOption, SegmentedFilter } from '@/components/ui/segmented-filter';
import { Skeleton } from '@/components/ui/skeleton';
import { useGeneralSettings } from '../../system/data/system';
import { useDailyRequestStats } from '../data/dashboard';

type Measure = 'count' | 'tokens' | 'cost';

// Daily aggregates count usage records. Keep this separate from the request
// volume above, including failed requests that produced no usage at all.
export function DailyRequestStats() {
  const { t, i18n } = useTranslation();
  const { data, isLoading, error } = useDailyRequestStats();
  const { data: generalSettings } = useGeneralSettings();
  const [measure, setMeasure] = useState<Measure>('count');
  const gradient = useId().replace(/:/g, '');
  const locale = i18n.language.startsWith('zh') ? 'zh-CN' : 'en-US';
  const currencyCode = generalSettings?.currencyCode || 'USD';
  const formatCurrency = (val: number) => t('currencies.format', {
    val, currency: currencyCode, locale,
    minimumFractionDigits: Math.abs(val) < 1 ? 4 : 2, maximumFractionDigits: 6,
  });
  const label = { count: t('analytics.overview.totalRequests'), tokens: 'Token', cost: t('usageCost.known') };
  const series = (data ?? []).map((stat) => ({
    ...stat,
    value: measure === 'cost' ? knownCost(stat.cost, stat.pricedRecords) : stat[measure],
    day: stat.date.slice(5).replace('-', '/'),
  }));
  const sums = series.reduce((total, day) => ({
    count: total.count + day.count,
    tokens: total.tokens + day.tokens,
    cost: total.cost + day.cost,
    priced: total.priced + day.pricedRecords,
  }), { count: 0, tokens: 0, cost: 0, priced: 0 });
  const axis = new Intl.NumberFormat(locale, { notation: 'compact', maximumSignificantDigits: 3 });
  const stroke = measure === 'count' ? 'var(--chart-1)' : measure === 'tokens' ? 'var(--chart-2)' : 'var(--chart-3)';
  const total = measure === 'cost' ? displayCost(sums.cost, sums.priced, sums.count, formatCurrency, t) : sums[measure].toLocaleString(locale);

  if (isLoading) return <Skeleton className='h-72 w-full' />;
  if (error) return <p role='alert' className='text-sm text-destructive'>{t('dashboard.charts.errorLoadingChart')}</p>;
  if (!sums.count) return <p className='py-6 text-sm text-muted-foreground'>{t('analytics.overview.empty')}</p>;

  return (
    <div className='wivre-daily'>
      <SegmentedFilter aria-label={t('analytics.metric')} value={measure} onValueChange={(v) => setMeasure(v as Measure)}>
        {(['count', 'tokens', 'cost'] as const).map((key) => <FilterOption key={key} value={key}>{label[key]}</FilterOption>)}
      </SegmentedFilter>
      <div className='wivre-daily-total'>
        <strong>{total}</strong>
        <span>{series[0].date} — {series[series.length - 1].date}</span>
      </div>
      {measure === 'cost' && <p className='text-xs text-muted-foreground'>
        {t('usageCost.coverage', { priced: sums.priced, total: sums.count })} · {currencyCode}
      </p>}
      {series.some((day) => day.value != null) && (
        <div className='wivre-daily-plot'>
          <ResponsiveContainer width='100%' height='100%'>
            <AreaChart data={series} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={gradient} x1={0} y1={0} x2={0} y2={1}>
                  <stop offset='0%' stopColor={stroke} stopOpacity={0.36} />
                  <stop offset='95%' stopColor={stroke} stopOpacity={0.025} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray='3 4' stroke='var(--border)' />
              <XAxis dataKey='day' tickLine={false} axisLine={false} stroke='var(--muted-foreground)' fontSize={12} minTickGap={14} />
              <YAxis width={52} tickLine={false} axisLine={false} allowDecimals={measure === 'cost'} stroke='var(--muted-foreground)'
                fontSize={12} tickFormatter={(n) => measure === 'cost' ? axis.format(n) : formatNumber(n)} />
              <Tooltip filterNull={false} content={({ active, payload }) => {
                const day = payload?.[0]?.payload as typeof series[number] | undefined;
                return !active || !day ? null : (
                  <div className='wivre-daily-tooltip'>
                    <strong>{day.date}</strong>
                    <dl>
                      <div><dt>{label.count}</dt><dd>{day.count.toLocaleString(locale)}</dd></div>
                      <div><dt>Token</dt><dd>{day.tokens.toLocaleString(locale)}</dd></div>
                      <div><dt>{label.cost}</dt><dd>{displayCost(day.cost, day.pricedRecords, day.count, formatCurrency, t)}</dd></div>
                    </dl>
                  </div>
                );
              }} />
              <Area type='linear' dataKey='value' name={label[measure]} fill={'url(#' + gradient + ')'} stroke={stroke} strokeWidth={2.5}
                activeDot={{ r: 5 }} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
