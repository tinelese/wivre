import { lazy, Suspense, useLayoutEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePermissions } from '@/hooks/usePermissions';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { useSelectedProjectId } from '@/stores/projectStore';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { useAnalyticsFilterStore } from '@/stores/analyticsStore';
import { useReportIdentity } from '@/features/dashboard/data/report-viewer';
import { ReportWindowProvider } from '@/features/dashboard/components/report-window';
import { useGeneralSettings } from '@/features/system/data/system';
import {
  useAnalyticsOverview, useAnalyticsDailyStats, useAnalyticsDimensionStats,
  isAccessDenied, type AnalyticsFilter, type Dimension, type Measure,
} from './data/analytics';
import { AnalyticsFilterBar } from './components/analytics-filter-bar';
import { OverviewCards } from './components/overview-cards';
import { CombinedTrendChart } from './components/combined-trend-chart';
import { DimensionDetailTable } from './components/dimension-detail-table';
import { AdditionalReports } from './components/additional-reports';
import './analytics.css';

const Performance = lazy(() => import('./components/performance'));
const Members = lazy(() => import('./components/members'));

type UsageView = 'trend' | Dimension;
type Report = 'usage' | 'performance';

function RetryPanel({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useTranslation();
  if (isAccessDenied(error)) {
    return <p className='rounded-xl border p-4' role='alert' data-testid='analysis-forbidden'>{t('common.errors.forbidden')}</p>;
  }
  return (
    <div className='flex flex-wrap items-center gap-3 rounded-xl border p-4' role='alert' data-testid='analysis-load-error'>
      {t('analytics.loadError')}
      <Button variant='outline' onClick={retry}>{t('analytics.retry')}</Button>
    </div>
  );
}

function Breakdown({ filter, records, dimension, currencyCode, metric, ascending, sort }: {
  filter: AnalyticsFilter;
  records?: number;
  dimension: Dimension;
  currencyCode?: string;
  metric: Measure;
  ascending: boolean;
  sort: (metric: Measure) => void;
}) {
  const { data, isLoading, error, refetch } = useAnalyticsDimensionStats(filter, dimension);
  if (error) return <RetryPanel error={error} retry={() => void refetch()} />;
  if (isLoading) return <Skeleton className='h-64' />;
  return <DimensionDetailTable key={JSON.stringify(filter)} data={data ?? []} records={records}
    dimension={dimension} currencyCode={currencyCode} metric={metric} ascending={ascending} sort={sort} />;
}

function Trend({ filter, currencyCode, metric, compare }: {
  filter: AnalyticsFilter;
  currencyCode?: string;
  metric: Measure | 'all';
  compare: () => void;
}) {
  const { data, isLoading, error, refetch } = useAnalyticsDailyStats(filter);
  if (error) return <RetryPanel error={error} retry={() => void refetch()} />;
  return <CombinedTrendChart metric={metric} compare={compare} data={data ?? []} isLoading={isLoading} currencyCode={currencyCode} />;
}

interface UsageSelection {
  view: UsageView;
  measure: Measure;
  compare: boolean;
  ascending: boolean;
}

// Use the very same filter for both mounted reports. Keep only the selection
// when switching to performance so hidden reports stop polling.
function UsageReport({ currencyCode, selection, select }: {
  currencyCode?: string;
  selection: UsageSelection;
  select: (next: UsageSelection) => void;
}) {
  const { t } = useTranslation();
  const { hasSystemScope } = usePermissions();
  const views: UsageView[] = ['trend', 'channel', 'model', 'apiKey'];
  if (hasSystemScope('read_users')) views.push('user');
  const view = views.includes(selection.view) ? selection.view : 'trend';
  const { measure, compare, ascending } = selection;
  const metric = view === 'trend' && compare ? 'all' : measure;
  const filter = useAnalyticsFilterStore(state => state.filter);
  const overview = useAnalyticsOverview(filter);
  const summary = overview.isError ? undefined : overview.data;

  function inspect(next: Measure) {
    select({ view, measure: next, compare: false, ascending: false });
  }

  function sort(next: Measure) {
    select({ view, measure: next, compare: false, ascending: next === measure && !ascending });
  }

  return (
    <>
      <AnalyticsFilterBar timezone={summary?.timezone} currencyCode={currencyCode} />
      {overview.isError ? <RetryPanel error={overview.error} retry={() => void overview.refetch()} /> :
        <OverviewCards currencyCode={currencyCode} inspect={inspect} metric={metric}
          ranking={view !== 'trend'} overview={summary} isLoading={overview.isLoading} />}
      <Tabs value={view} activationMode='manual' className='usage-results'
        onValueChange={next => select({ ...selection, view: next as UsageView, compare: false })}>
        <TabsList aria-label={t('analytics.table.dimension')} className='usage-views'>
          {views.map(id => (
            <TabsTrigger key={id} value={id} data-testid={'analysis-' + id}>
              {t('analytics.view.' + id)}
            </TabsTrigger>
          ))}
        </TabsList>
        {views.map(id => (
          <TabsContent key={id} value={id}>
            {view === id && (
              <>
                {id === 'trend'
                  ? <Trend filter={filter} metric={metric} compare={() => select({ ...selection, compare: !compare })}
                      currencyCode={currencyCode} />
                  : <Breakdown filter={filter} records={summary?.totalRequests} dimension={id} metric={measure}
                      sort={sort} ascending={ascending} currencyCode={currencyCode} />}
                {id !== 'user' && <AdditionalReports view={id} currencyCode={currencyCode} />}
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </>
  );
}

// Project tools keep their own authorization and time windows. Opening a
// member report never changes the gateway's selected filters or results.
function ProjectTools({ currencyCode }: { currencyCode?: string }) {
  const { t } = useTranslation();
  const projectId = useSelectedProjectId();
  const team = useWorkspaceModeStore(state => state.mode === 'team');
  const { checkRouteAccess, isProjectOwner } = useRoutePermissions();
  const usage = checkRouteAccess('/project/usage-stats').hasAccess;
  const requests = checkRouteAccess('/project/requests').hasAccess;
  if (!projectId || (!usage && !requests)) return null;
  return (
    <nav aria-label={t('analytics.currentProject')} className='usage-project-tools'>
      {usage && (
        <Link to='/project/usage-stats' data-testid='usage-project-link'>
          {t('wivre.projectUsage')}<ArrowUpRight aria-hidden />
        </Link>
      )}
      {requests && (
        <Link to='/project/requests' data-testid='usage-requests-link'>
          {t('analytics.requests')}<ArrowUpRight aria-hidden />
        </Link>
      )}
      {usage && team && isProjectOwner && (
        <Dialog>
          <DialogTrigger asChild>
            <button type='button' data-testid='analysis-members'><Users aria-hidden />{t('analytics.view.members')}</button>
          </DialogTrigger>
          <DialogContent className='usage-member-dialog sm:max-w-2xl' aria-describedby={undefined}>
            <DialogTitle className='sr-only'>{t('analytics.view.members')}</DialogTitle>
            <Suspense fallback={<Skeleton className='h-64' />}>
              <Members currencyCode={currencyCode} />
            </Suspense>
          </DialogContent>
        </Dialog>
      )}
    </nav>
  );
}

// The filter store survives route changes. On an account or permission change
// reset it before mounting any reports, including a project-specific key filter.
let savedFilterScope: string | undefined;

export default function AnalyticsPage() {
  const projectId = useSelectedProjectId();
  const { viewer: scope, error, refetch } = useReportIdentity(projectId);
  // Rebind before mounting observers, including returns after local midnight.
  const [boundScope, setBoundScope] = useState<string>();
  useLayoutEffect(() => {
    if (!scope) return;
    const store = useAnalyticsFilterStore.getState();
    if (scope === savedFilterScope) store.refreshPeriod();
    else store.resetFilter();
    savedFilterScope = scope;
    setBoundScope(scope);
  }, [scope]);

  if (error && (!scope || isAccessDenied(error))) return <RetryPanel error={error} retry={() => void refetch()} />;
  if (!scope || boundScope !== scope) return <Skeleton className='m-5 h-72' />;
  return <ReportWindowProvider key={scope}><AnalyticsWorkspace /></ReportWindowProvider>;
}

function AnalyticsWorkspace() {
  const { t } = useTranslation();
  const { hasSystemScope } = usePermissions();
  const { data: settings } = useGeneralSettings();
  const currencyCode = hasSystemScope('read_settings') ? settings?.currencyCode : undefined;
  const [report, setReport] = useState<Report>('usage');
  const [selection, select] = useState<UsageSelection>({
    view: 'trend', measure: 'totalTokens', compare: false, ascending: false,
  });

  return (
    <div className='wivre-usage mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-4 pt-4 pb-8 sm:px-6 xl:px-9'>
      <Tabs value={report} className='wivre-analysis' activationMode='manual' onValueChange={next => {
        if (next === 'usage') useAnalyticsFilterStore.getState().refreshPeriod();
        setReport(next as Report);
      }}>
        <header className='usage-heading'>
          <h1 className='text-2xl font-semibold tracking-tight lg:text-3xl'>{t('wivre.gatewayUsage')}</h1>
          <TabsList aria-label={t('wivre.gatewayUsage')} className='usage-reports-nav'>
            <TabsTrigger value='usage' data-testid='analysis-usage'>{t('analytics.view.usage')}</TabsTrigger>
            <TabsTrigger value='performance' data-testid='analysis-performance'>{t('analytics.view.performance')}</TabsTrigger>
          </TabsList>
          <ProjectTools currencyCode={currencyCode} />
        </header>
        <TabsContent value='usage' className='usage-body'>
          {report === 'usage' && <UsageReport currencyCode={currencyCode} selection={selection} select={select} />}
        </TabsContent>
        <TabsContent value='performance'>
          {report === 'performance' && (
            <Suspense fallback={<Skeleton className='h-64' />}><Performance /></Suspense>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
