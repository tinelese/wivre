import { Button } from '@/components/ui/button';
import { useTranslation } from 'react-i18next';
import { Skeleton } from '@/components/ui/skeleton';
import { displayCost } from '@/utils/recorded-cost';
import type { AnalyticsDimensionStat } from '../data/analytics';

export function DimensionDetailTable({ data, isLoading, currencyCode, focus, clear }: {
  focus: string | null;
  clear: () => void;
  data: AnalyticsDimensionStat[];
  isLoading: boolean;
  currencyCode: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('zh') ? 'zh-CN' : 'en-US';
  const number = (value: number) => Math.round(value).toLocaleString(locale);
  const currency = (val: number) => t('currencies.format', {
    val, currency: currencyCode, locale, minimumFractionDigits: 4, maximumFractionDigits: 4,
  });
  const columns: [string, (row: AnalyticsDimensionStat) => string][] = [
    ['totalTokens', (row) => number(row.totalTokens)],
    ['cost', (row) => displayCost(row.cost, row.pricedRecords, row.requestCount, currency, t)],
    ['requests', (row) => number(row.requestCount)],
    ['cacheHitRate', (row) => row.inputTokens ? ((row.cachedInputTokens / row.inputTokens) * 100).toFixed(1) + '%' : '—'],
    ['inputTokens', (row) => number(row.inputTokens)],
    ['outputTokens', (row) => number(row.outputTokens)],
    ['cachedTokens', (row) => number(row.cachedInputTokens)],
    ['uncachedTokens', (row) => number(row.inputTokens - row.cachedInputTokens)],
    ['tokensPerSecond', (row) => row.tokensPerSecond == null ? '—' : row.tokensPerSecond.toFixed(2)],
    ['ttft', (row) => row.ttftMs == null ? '—' : number(row.ttftMs)],
  ];
  if (isLoading) return <Skeleton className='h-64 w-full' />;
  const visible = focus == null ? data : data.filter(item => item.id === focus);
  if (!data.length && focus == null) return <p className='py-12 text-center text-sm text-muted-foreground'>{t('analytics.table.noData')}</p>;

  return (
    <>
      {focus != null && <div className='flex flex-wrap items-center gap-3'>
        <Button type='button' variant='outline' onClick={clear} data-testid='show-all-dimensions'>{t('analytics.showAll')}</Button>
        {!visible.length && <span role='status'>{t('common.noResults')}</span>}
      </div>}
      <div className='wivre-detail-table wivre-glass-card rounded-2xl border' tabIndex={0} role='region' aria-label={t('analytics.table.title')}>
        <table className='w-full text-sm tabular-nums'>
          <thead>
            <tr>
              <th scope='col'>{t('analytics.table.name')}</th>
              {columns.map(([field]) => <th key={field} scope='col'>{t('analytics.table.' + field)}</th>)}
            </tr>
          </thead>
          <tbody>
            {visible.map((item) => (
              <tr key={item.id}>
                <th scope='row'>{item.name}</th>
                {columns.map(([field, render]) => <td key={field}>{render(item)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className='wivre-detail-cards'>
        {visible.map((item) => (
          <article className='wivre-glass-card rounded-2xl border p-4' key={item.id}>
            <h2 className='wrap-anywhere font-semibold'>{item.name}</h2>
            <dl>
              {columns.map(([field, render]) => (
                <div key={field}>
                  <dt>{t('analytics.table.' + field)}</dt>
                  <dd>{render(item)}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>
    </>
  );
}
