import { formatRate } from '@/utils/format-number';
import { useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useSelectedProjectId } from '@/stores/projectStore';
import { displayCost } from '@/utils/recorded-cost';
import { useMyProjects } from '@/features/projects/data/projects';
import { useUsageStatsByUser } from '@/features/dashboard/data/dashboard';
import { ReportWindow, useReportWindow } from '@/features/dashboard/components/report-window';
import { amountFormatter } from '../utils/format-currency';

// Project owners see only their selected project's membership report. The
// system-wide user dimension uses a separate authorization check and query.
export default function Members({ currencyCode }: { currencyCode?: string }) {
  const { t, i18n } = useTranslation();
  const projectId = useSelectedProjectId();
  const { data: projects } = useMyProjects();
  const project = projects?.find(item => item.id === projectId);
  const [period, setPeriod] = useReportWindow('members', 'day');
  const { data, isError, isLoading, refetch } = useUsageStatsByUser(period);
  const rows = useMemo(() => [...(data ?? [])].sort((a, b) => b.totalTokens - a.totalTokens).slice(0, 10), [data]);
  const tokens = rows.reduce((sum, item) => sum + item.totalTokens, 0);
  const cost = rows.reduce((sum, item) => sum + (item.pricedRecords ? item.totalCost : 0), 0);
  const fmt = (n: number) => n.toLocaleString(i18n.language);
  const currency = amountFormatter(t, i18n.language, currencyCode);
  const title = t('analytics.view.members');
  return (
    <section className='usage-members' data-testid='analysis-members-panel'>
      <header>
        <h2>{title}{project && ' · ' + project.name}</h2>
        <ReportWindow label={title} value={period} change={setPeriod} />
        <Link to='/project/usage-stats' className='inline-flex min-h-12 items-center gap-1 hover:underline'>
          {t('dashboard.viewAll')} <ArrowUpRight className='size-4' aria-hidden />
        </Link>
      </header>
      <p>{t('analytics.membersBasis', { currency: currencyCode || t('analytics.currencyUnknown') })}</p>
      {isError ? (
        <p role='alert'>{t('common.loadError')} <Button variant='outline' onClick={() => void refetch()}>{t('analytics.retry')}</Button></p>
      ) : isLoading ? <Skeleton className='h-48' /> : !rows.length ? <p>{t('dashboard.charts.noUserData')}</p> : (
        <ol>
          {rows.map((item, index) => (
            <li key={item.userId}>
              <strong>{index + 1}. {item.userName}</strong>
              <div>
                <span>{t('home.recentTokens', { count: item.totalTokens, value: fmt(item.totalTokens) })}{tokens > 0 && ' · ' + formatRate(item.totalTokens / tokens * 100, i18n.language)}</span>
                <span>{fmt(item.requestCount)} {t('analytics.chart.requestCount')}</span>
                <span>
                  {displayCost(item.totalCost, item.pricedRecords, item.requestCount, currency, t)}
                  {item.pricedRecords > 0 && cost > 0 && ' · ' + formatRate(item.totalCost / cost * 100, i18n.language)}
                </span>
                <small>{t('usageCost.coverage', { priced: fmt(item.pricedRecords), total: fmt(item.requestCount) })}</small>
              </div>
              {tokens > 0 && <div aria-hidden className='usage-rank-track'>
                <div style={{ width: item.totalTokens / tokens * 100 + '%' }} />
              </div>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
