import { formatDecimal, formatRate } from '@/utils/format-number';
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { displayCost } from '@/utils/recorded-cost';
import { Button } from '@/components/ui/button';
import type { AnalyticsDimensionStat, Dimension, Measure } from '../data/analytics';
import { rankUsage } from '../utils/ranking';
import { amountFormatter } from '../utils/format-currency';
import { DimensionDistribution, rankColor } from './dimension-pie-charts';

const measures = ['totalTokens', 'requestCount', 'cost'] as const;
const pageSize = 30;

export function DimensionDetailTable({ data, records, dimension, currencyCode, metric, ascending, sort }: {
  records?: number;
  dimension: Dimension;
  data: AnalyticsDimensionStat[];
  currencyCode?: string;
  metric: Measure;
  ascending: boolean;
  sort: (metric: Measure) => void;
}) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  const [focus, setFocus] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  const restore = useRef<string | null>(null);
  const ranking = useMemo(() => rankUsage(data, metric, ascending), [data, metric, ascending]);
  const pricedItems = ranking.rows.filter(item => item.value != null).length;
  const number = (n: number) => n.toLocaleString(i18n.language);
  const currency = amountFormatter(t, i18n.language, currencyCode);
  // The server can only group logs with a matching entity. A usage record
  // without an API key, for example, has no user to rank.
  const coverage = records != null && ranking.records < records ? (
    <p data-testid='analysis-dimension-coverage' className='text-sm text-muted-foreground'>
      {t('analytics.dimensionCoverage', { assigned: number(ranking.records), total: number(records) })}
    </p>
  ) : null;
  const visible = focus == null ? ranking.rows.slice(0, limit) : ranking.rows.filter(item => item.row.id === focus);
  const extra = focus != null || expanded;
  const fields: [string, (row: AnalyticsDimensionStat) => string][] = [
    ['cacheHitRate', row => row.inputTokens ? formatRate(row.cachedInputTokens / row.inputTokens * 100, i18n.language) : '—'],
    ['tokensPerSecond', row => row.tokensPerSecond == null ? '—' : formatDecimal(row.tokensPerSecond, i18n.language, 2)],
    ['ttft', row => row.ttftMs == null ? '—' : number(Math.round(row.ttftMs))],
  ];
  const tokenFields: [string, (row: AnalyticsDimensionStat) => string][] = [
    ['inputTokens', row => number(row.inputTokens)],
    ['outputTokens', row => number(row.outputTokens)],
    ['cachedTokens', row => number(row.cachedInputTokens)],
    ['uncachedTokens', row => number(row.inputTokens - row.cachedInputTokens)],
  ];

  useLayoutEffect(() => {
    if (focus != null) {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: 'nearest' });
    } else if (restore.current != null) {
      const target = Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('[data-dimension-id]') ?? [])
        .find(button => button.dataset.dimensionId === restore.current);
      (target ?? panel.current)?.focus();
      restore.current = null;
    }
  }, [focus]);

  function clearFocus() {
    const position = ranking.rows.findIndex(item => item.row.id === focus);
    if (position >= limit) setLimit(Math.ceil((position + 1) / pageSize) * pageSize);
    restore.current = focus;
    setFocus(null);
  }

  function changeSort(next: Measure) {
    sort(next);
    setLimit(pageSize);
  }

  if (!data.length && focus == null) return (
    <div role='status' data-testid='analysis-ranking-empty' className='py-12 text-center text-muted-foreground'>
      {coverage ?? t('analytics.table.noData')}
    </div>
  );
  return (
    <section ref={panel} className='usage-ranks wivre-glass-card' data-testid='analysis-table' tabIndex={-1}
      aria-label={t('analytics.table.title')} onKeyDown={event => {
        if (event.key === 'Escape' && focus != null) clearFocus();
      }}>
      <div className='usage-rank-intro'>
        <DimensionDistribution ranking={ranking} metric={metric} ascending={ascending} currency={currency} />
        {focus == null ? (
          <Button type='button' variant='outline' aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {t(expanded ? 'analytics.less' : 'analytics.more')}
          </Button>
        ) : (
          <Button type='button' variant='outline' onClick={clearFocus} data-testid='show-all-dimensions'>{t('analytics.showAll')}</Button>
        )}
      </div>
      {coverage}
      <table data-testid='analysis-ranking' data-metric={metric} aria-label={t('analytics.table.' + dimension)}>
        <thead>
          <tr>
            <th scope='col' className='usage-rank-name'>{t('analytics.filter.' + dimension)}</th>
            {measures.map(id => (
              <th scope='col' key={id} data-current={id === metric} aria-sort={id !== metric ? 'none' : ascending ? 'ascending' : 'descending'}>
                <button type='button' onClick={() => changeSort(id)} data-testid={'analysis-sort-' + id}>
                  {id === 'totalTokens' ? t('dashboard.stats.totalTokens') : t('analytics.chart.' + id)}
                  {id === metric && (ascending ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />)}
                </button>
              </th>
            ))}
            {fields.map(([key]) => <th scope='col' className='usage-secondary' key={key}>{t('analytics.table.' + key)}</th>)}
          </tr>
        </thead>
        <tbody>
          {visible.map(({ row, share }, index) => {
            const rank = focus == null ? index : ranking.rows.findIndex(item => item.row.id === row.id);
            const color = rankColor(ascending && share != null ? pricedItems - 1 - rank : rank);
            return (
              <Fragment key={row.id}>
                <tr className='usage-rank-line'>
                  <th className='usage-rank-name' scope='row'>
                    <button type='button' data-testid='inspect-dimension' data-dimension-id={row.id}
                      aria-label={focus == null ? t('analytics.inspectDimension', { name: row.name }) : t('analytics.showAll')}
                      onClick={() => focus == null ? setFocus(row.id) : clearFocus()}>
                      <span>{row.name}</span>
                      <small>{share == null ? '—' : formatRate(share, i18n.language)}</small>
                      <ChevronRight aria-hidden className={focus != null ? 'rotate-90' : ''} />
                    </button>
                    {share != null && <div aria-hidden className='usage-rank-track'>
                      <div style={{ width: Math.max(0, Math.min(100, share)) + '%', background: color }} />
                    </div>}
                  </th>
                  {measures.map(id => (
                    <td key={id} data-current={id === metric}>
                      {id === 'cost' ? displayCost(row.cost, row.pricedRecords, row.requestCount, currency, t) : number(row[id])}
                    </td>
                  ))}
                  {fields.map(([field, render]) => (
                    <td key={field} className='usage-secondary'><span>{t('analytics.table.' + field)}</span>{render(row)}</td>
                  ))}
                </tr>
                {extra && (
                  <tr className='usage-rank-extra' data-testid='analysis-detail'>
                    <td colSpan={7}>
                      <dl>
                        {tokenFields.map(([field, render]) => (
                          <div key={field}><dt>{t('analytics.table.' + field)}</dt><dd>{render(row)}</dd></div>
                        ))}
                      </dl>
                      <p>{t('usageCost.coverage', { priced: number(row.pricedRecords), total: number(row.requestCount) })}</p>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {!visible.length && <p className='p-4' role='status'>{t('common.noResults')}</p>}
      {focus == null && limit < ranking.rows.length && (
        <Button variant='ghost' type='button' className='min-h-12 w-full' onClick={() => setLimit(limit + pageSize)}>
          {t('analytics.showMore', { count: Math.min(pageSize, ranking.rows.length - limit) })}
        </Button>
      )}
      <div className='usage-rank-note'>
        {dimension === 'user' && <p>{t('analytics.userBasis')}</p>}
        <p>{t('analytics.performanceBasis')}</p>
      </div>
    </section>
  );
}
