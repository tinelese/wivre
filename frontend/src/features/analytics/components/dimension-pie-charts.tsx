import { useTranslation } from 'react-i18next';
import { Cell, Pie, PieChart } from 'recharts';
import { displayCost } from '@/utils/recorded-cost';
import type { Measure } from '../data/analytics';
import type { Ranking } from '../utils/ranking';

const colors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)'];

export function rankColor(index: number) {
  return colors[index] ?? 'var(--muted-foreground)';
}

export function DimensionDistribution({ ranking, metric, ascending, currency }: {
  ranking: Ranking;
  metric: Measure;
  ascending: boolean;
  currency: (value: number) => string;
}) {
  const { t, i18n } = useTranslation();
  const { rows, total, records, priced } = ranking;
  const highest = ascending ? rows.filter(item => item.value != null).reverse() : rows;
  const slices = highest.slice(0, colors.length).map(({ row, value }) => ({ name: row.name, value }))
    .filter(item => item.value != null && item.value > 0);
  const rest = highest.slice(colors.length).reduce((sum, { value }) => sum + (value ?? 0), 0);
  if (rest > 0) slices.push({ name: t('analytics.pie.other'), value: rest });
  const fmt = (n: number) => n.toLocaleString(i18n.language);
  return (
    <div className='usage-distribution'>
      {total > 0 && <div aria-hidden className='pointer-events-none shrink-0'>
        <PieChart width={70} height={70} accessibilityLayer={false}>
          <Pie data={slices} dataKey='value' innerRadius={23} outerRadius={33} startAngle={90} endAngle={-270}
            paddingAngle={slices.length > 1 ? 1 : 0} stroke='none' isAnimationActive={false}>
            {slices.map((_, i) => <Cell key={i} fill={rankColor(i)} />)}
          </Pie>
        </PieChart>
      </div>}
      <div className='min-w-0'>
        <h2 aria-live='polite'>{t('analytics.ranking', { metric: t('analytics.chart.' + metric), count: rows.length })}</h2>
        <strong data-testid='analysis-ranking-total'>{metric === 'cost' ? displayCost(total, priced, records, currency, t) : fmt(total)}</strong>
        <p>{t('analytics.shareBasis')} · {t('usageCost.coverage', { priced: fmt(priced), total: fmt(records) })}</p>
      </div>
    </div>
  );
}
