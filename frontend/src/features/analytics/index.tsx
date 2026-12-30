import { lazy, Suspense, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, Logs } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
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
  useAnalyticsMetadata, useAnalyticsOverview, useAnalyticsDailyStats, useAnalyticsDimensionStats,
  type Dimension, type Measure,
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
type View = UsageView | 'members' | 'performance';

function RetryPanel({ retry }: { retry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className='flex flex-wrap items-center gap-3 rounded-xl border p-4' role='alert'>
      {t('common.loadError')}
      <Button variant='outline' onClick={retry}>{t('analytics.retry')}</Button>
    </div>
  );
}

function Breakdown({ dimension, currencyCode, metric, ascending, sort }: {
  dimension: Dimension;
  currencyCode?: string;
  metric: Measure;
  ascending: boolean;
  sort: (metric: Measure) => void;
}) {
  const filter = useAnalyticsFilterStore((state) => state.filter);
  const { data, isLoading, isError, refetch } = useAnalyticsDimensionStats(filter, dimension);
  if (isError) return <RetryPanel retry={() => void refetch()} />;
  if (isLoading) return <Skeleton className='h-64' />;
  return <DimensionDetailTable key={JSON.stringify(filter)} data={data ?? []} currencyCode={currencyCode} metric={metric} ascending={ascending} sort={sort} />;
}

function Trend({ currencyCode, metric, compare, focus }: {
  currencyCode?: string;
  metric: Measure | 'all';
  compare: () => void;
  focus: (target: HTMLElement | null) => void;
}) {
  const filter = useAnalyticsFilterStore((state) => state.filter);
  const { data, isLoading, isError, refetch } = useAnalyticsDailyStats(filter);
  if (isError) return <RetryPanel retry={() => void refetch()} />;
  return <CombinedTrendChart ref={focus} metric={metric} compare={compare} data={data ?? []} isLoading={isLoading} currencyCode={currencyCode} />;
}

function UsageSummary({ metric, inspect, currencyCode, preset, setPreset }: {
  currencyCode?: string;
  metric?: Measure | 'all';
  inspect: (next: Measure) => void;
  preset: string;
  setPreset: (preset: string) => void;
}) {
  const filter = useAnalyticsFilterStore((state) => state.filter);
  const { data: metadata } = useAnalyticsMetadata();
  const overview = useAnalyticsOverview(filter);
  return (
    <>
      <AnalyticsFilterBar selected={preset} setSelected={setPreset} earliestTime={metadata?.earliestActivityTime ?? metadata?.earliestTime} />
      {overview.isError ? <RetryPanel retry={() => void overview.refetch()} /> :
        <OverviewCards currencyCode={currencyCode} inspect={inspect} metric={metric} overview={overview.data} isLoading={overview.isLoading} />}
    </>
  );
}

// The filter store survives route changes. On an account or permission change
// reset it before mounting any reports, including a project-specific key filter.
let savedFilterScope: string | undefined;

export default function AnalyticsPage() {
  const projectId = useSelectedProjectId();
  const { viewer: scope, error, refetch } = useReportIdentity(projectId);
  const [boundScope, setBoundScope] = useState(savedFilterScope);
  useLayoutEffect(() => {
    if (!scope || scope === savedFilterScope) return;
    useAnalyticsFilterStore.getState().resetFilter();
    savedFilterScope = scope;
    setBoundScope(scope);
  }, [scope]);

  if (error && !scope) return <RetryPanel retry={() => void refetch()} />;
  if (!scope || boundScope !== scope) return <Skeleton className='m-5 h-72' />;
  return <ReportWindowProvider key={scope}><AnalyticsWorkspace /></ReportWindowProvider>;
}

function AnalyticsWorkspace() {
  const { t } = useTranslation();
  const projectId = useSelectedProjectId();
  const team = useWorkspaceModeStore((state) => state.mode === 'team');
  const { checkRouteAccess, isProjectOwner } = useRoutePermissions();
  const { hasSystemScope } = usePermissions();
  const { data: settings } = useGeneralSettings();
  const currencyCode = hasSystemScope('read_settings') ? settings?.currencyCode : undefined;
  const showMembers = !!projectId && team && isProjectOwner && checkRouteAccess('/project/usage-stats').hasAccess;
  const views: View[] = ['trend', 'channel', 'model', 'apiKey'];
  if (hasSystemScope('read_users')) views.push('user');
  if (showMembers) views.push('members');
  views.push('performance');

  const [requested, setView] = useState<View>('trend');
  const [preset, setPreset] = useState('');
  const view = views.includes(requested) ? requested : 'trend';
  const [measure, setMeasure] = useState<Measure>('totalTokens');
  const [compare, setCompare] = useState(false);
  const [ascending, setAscending] = useState(false);
  const metric = compare ? 'all' : measure;
  const [jump, setJump] = useState(0);
  const handled = useRef(0);

  // Attach focus during commit, never in a deferred frame that could steal
  // the user's next keystroke. A query refresh must not refocus the chart.
  const focus = useCallback((target: HTMLElement | null) => {
    if (!target || jump === handled.current) return;
    handled.current = jump;
    target.focus({ preventScroll: true });
    target.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [jump]);

  function sort(next: Measure) {
    setAscending(next === measure && !ascending);
    setMeasure(next);
    setCompare(false);
  }

  function inspect(next: Measure) {
    setAscending(false);
    setMeasure(next);
    setCompare(false);
    setView('trend');
    setJump(value => value + 1);
  }

  return (
    <div className='wivre-usage mx-auto w-full min-w-0 max-w-[1600px] flex-1 space-y-3 px-4 pt-5 pb-8 sm:px-6 xl:px-9'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h1 className='text-2xl font-semibold tracking-tight lg:text-3xl'>{t('wivre.gatewayUsage')}</h1>
        {projectId && (
          <div className='flex flex-wrap items-center gap-x-2 text-sm'>
            {checkRouteAccess('/project/usage-stats').hasAccess && (
              <Link className='inline-flex min-h-12 items-center gap-1 px-2 hover:underline' to='/project/usage-stats'
                data-testid='usage-project-link'>
                {t('wivre.projectUsage')}<ArrowUpRight className='size-4' aria-hidden />
              </Link>
            )}
            {checkRouteAccess('/project/requests').hasAccess && (
              <Button variant='ghost' className='min-h-12 px-2' asChild>
                <Link to='/project/requests'><Logs aria-hidden />{t('analytics.requests')}</Link>
              </Button>
            )}
          </div>
        )}
      </div>
      <Tabs value={view} activationMode='manual' onValueChange={next => {
        handled.current = jump;
        setView(next as View);
      }} className='wivre-analysis gap-4'>
        <TabsList aria-label={t('wivre.gatewayUsage')} className='usage-views'>
          {views.map(id => (
            <TabsTrigger key={id} value={id} data-testid={'analysis-' + id}>{t('analytics.view.' + id)}</TabsTrigger>
          ))}
        </TabsList>
        {view !== 'performance' && view !== 'members' && (
          <UsageSummary currencyCode={currencyCode} metric={view === 'trend' ? metric : undefined}
            inspect={inspect} preset={preset} setPreset={setPreset} />
        )}
        {views.map(id => (
          <TabsContent key={id} value={id}>
            {view === id && (
              <Suspense fallback={<Skeleton className='h-64' />}>
                {id === 'performance' ? <Performance /> : id === 'members' ? (
                  showMembers && <Members currencyCode={currencyCode} />
                ) : (
                  <div className='min-w-0 space-y-4'>
                    {id !== 'user' && id !== 'trend' && <AdditionalReports view={id} currencyCode={currencyCode} />}
                    {id === 'trend'
                      ? <Trend focus={focus} metric={metric} compare={() => setCompare(value => !value)} currencyCode={currencyCode} />
                      : <Breakdown dimension={id} metric={measure} sort={sort} ascending={ascending} currencyCode={currencyCode} />}
                    {id === 'trend' && <AdditionalReports view={id} currencyCode={currencyCode} />}
                  </div>
                )}
              </Suspense>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
