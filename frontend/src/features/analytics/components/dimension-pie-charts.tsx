import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Cell, Pie, PieChart } from 'recharts';
import { FilterOption, SegmentedFilter } from '@/components/ui/segmented-filter';
import { Skeleton } from '@/components/ui/skeleton';
import { displayCost, knownCost } from '@/utils/recorded-cost';
import type { AnalyticsDimensionStat } from '../data/analytics';
import { formatCurrencySimple } from '../utils/format-currency';

type Metric = 'totalTokens' | 'requestCount' | 'cost';
const colors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)'];

export function DimensionDistribution({ data, currencyCode, isLoading, metric, select, inspect }: {
  metric: Metric;
  select: (metric: string) => void;
  inspect: (id: string) => void;
  data: AnalyticsDimensionStat[];
  currencyCode: string;
  isLoading: boolean;
}) {
  const { t, i18n } = useTranslation();
  const cost = metric === 'cost';
  const fmt = (amount: number) => cost ? formatCurrencySimple(amount, currencyCode) : amount.toLocaleString(i18n.language);
  const ranked = data.map((row) => ({ row, value: cost ? knownCost(row.cost, row.pricedRecords) : row[metric] }))
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const total = ranked.reduce((sum, { value }) => sum + (value ?? 0), 0);
  const records = data.reduce((sum, row) => sum + row.requestCount, 0);
  const priced = data.reduce((sum, row) => sum + row.pricedRecords, 0);
  const slices = ranked.slice(0, colors.length).filter(({ value }) => value != null && value > 0)
    .map(({ row, value }, index) => ({ name: row.name, value, color: colors[index] }));
  const rest = ranked.slice(colors.length).reduce((sum, { value }) => sum + (value ?? 0), 0);
  if (rest > 0) slices.push({ name: t('analytics.pie.other'), value: rest, color: 'var(--muted-foreground)' });

  return (
    <div className='wivre-glass-card space-y-4 rounded-2xl border p-3 sm:p-5'>
      <SegmentedFilter className='wivre-measures' aria-label={t('analytics.metric')} value={metric} onValueChange={select}>
        <FilterOption value='totalTokens'>Token</FilterOption>
        <FilterOption value='requestCount'>{t('analytics.chart.requestCount')}</FilterOption>
        <FilterOption value='cost'>{t('analytics.chart.cost')}</FilterOption>
      </SegmentedFilter>
      {isLoading ? <Skeleton className='h-60' /> : !data.length ? (
        <p className='py-12 text-center text-sm text-muted-foreground'>{t('analytics.table.noData')}</p>
      ) : (
        <div className='wivre-share-layout'>
          <div className='wivre-donut'>
            {total > 0 && (
              <div aria-hidden className='pointer-events-none'>
                <PieChart width={228} height={228} accessibilityLayer={false}>
                  <Pie data={slices} dataKey='value' innerRadius={80} outerRadius={108} startAngle={90} endAngle={-270}
                    paddingAngle={slices.length > 1 ? 1 : 0} stroke='none' isAnimationActive={false}>
                    {slices.map((slice, i) => <Cell key={i} fill={slice.color} />)}
                  </Pie>
                </PieChart>
              </div>
            )}
            <div className='wivre-donut-label'>
              <span>{t('analytics.total')}</span>
              <strong>{cost ? displayCost(total, priced, records, fmt, t) : fmt(total)}</strong>
            </div>
          </div>
          <ol className='min-w-0 divide-y' data-testid='analysis-ranking'>
            {ranked.map(({ row, value }, index) => {
              const share = total > 0 && value != null ? value / total * 100 : null;
              const color = colors[index] ?? 'var(--muted-foreground)';
              return (
                <li key={row.id} className='wivre-share-line'>
                  <button type='button' className='flex min-h-11 min-w-0 cursor-pointer items-center gap-2 text-left wrap-anywhere underline-offset-4 hover:underline'
                    data-testid='inspect-dimension' aria-label={t('analytics.inspect', {name:row.name})} onClick={() => inspect(row.id)}>
                    <i aria-hidden className='size-2.5 shrink-0 rounded-full' style={{ backgroundColor: color }} />
                    {row.name}<ChevronRight aria-hidden className='size-4 shrink-0 text-primary' />
                  </button>
                  <strong>{cost ? displayCost(value, row.pricedRecords, row.requestCount, fmt, t) : fmt(value ?? 0)}</strong>
                  <span>{share == null ? '—' : share.toFixed(1) + '%'}</span>
                  {share != null && <div aria-hidden><div style={{ width: share + '%', backgroundColor: color }} /></div>}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
