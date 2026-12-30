import { type Ref, useCallback, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ChartNoAxesCombined, ChartPie, Logs, TableProperties } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { FilterOption, SegmentedFilter } from '@/components/ui/segmented-filter';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePermissions } from '@/hooks/usePermissions';
import { useAnalyticsFilterStore } from '@/stores/analyticsStore';
import { useGeneralSettings } from '@/features/system/data/system';
import { useAnalyticsMetadata, useAnalyticsOverview, useAnalyticsDailyStats, useAnalyticsDimensionStats } from './data/analytics';
import { AnalyticsFilterBar } from './components/analytics-filter-bar';
import { OverviewCards } from './components/overview-cards';
import { CombinedTrendChart } from './components/combined-trend-chart';
import { DimensionDistribution } from './components/dimension-pie-charts';
import { DimensionDetailTable } from './components/dimension-detail-table';
import './analytics.css';

const sections = [
  ['trend', ChartNoAxesCombined],
  ['distribution', ChartPie],
  ['details', TableProperties],
] as const;

function RetryPanel({ retry }: { retry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className='flex flex-wrap items-center gap-3 rounded-xl border p-4' role='alert'>
      {t('analytics.overview.unavailable')}
      <Button variant='outline' onClick={retry}>{t('analytics.retry')}</Button>
    </div>
  );
}

function Trend({ currencyCode, metric, select, ref }: {
  currencyCode: string;
  metric: string;
  select: (metric: string) => void;
  ref?: Ref<HTMLElement>;
}) {
  const filter = useAnalyticsFilterStore((state) => state.filter);
  const { data, isLoading, isError, refetch } = useAnalyticsDailyStats(filter);
  if (isError) return <RetryPanel retry={() => void refetch()} />;
  return <CombinedTrendChart ref={ref} metric={metric} setMetric={select} data={data ?? []} isLoading={isLoading} currencyCode={currencyCode} />;
}

function Breakdown({ details, dimension, select, currencyCode, metric, changeMetric, focus, inspect, ref }: {
  ref?: Ref<HTMLElement>;
  metric: string;
  changeMetric: (metric: string) => void;
  focus: string | null;
  inspect: (id: string | null) => void;
  details: boolean;
  dimension: string;
  select: (value: string) => void;
  currencyCode: string;
}) {
  const { t } = useTranslation();
  const filter = useAnalyticsFilterStore((state) => state.filter);
  const { userPermissions } = usePermissions();
  const dimensions = ['channel', 'model', 'apiKey', ...(userPermissions.canRead ? ['user'] : [])];
  const active = dimensions.includes(dimension) ? dimension : 'channel';
  const { data, isLoading, isError, refetch } = useAnalyticsDimensionStats(filter, active);
  return (
    <section ref={ref} tabIndex={-1} className='space-y-3' data-testid={details ? 'analysis-table' : 'analysis-shares'}>
      <SegmentedFilter aria-label={t('analytics.table.dimension')} className='wivre-measures' value={active} onValueChange={select}>
        {dimensions.map((id) => <FilterOption key={id} value={id}>{t('analytics.table.' + id)}</FilterOption>)}
      </SegmentedFilter>
      {isError ? <RetryPanel retry={() => void refetch()} /> : details
        ? <DimensionDetailTable focus={focus} clear={() => inspect(null)} data={data ?? []} isLoading={isLoading} currencyCode={currencyCode} />
        : <DimensionDistribution metric={metric === 'cost' || metric === 'requestCount' ? metric : 'totalTokens'} select={changeMetric} inspect={inspect} data={data ?? []} isLoading={isLoading} currencyCode={currencyCode} />}
    </section>
  );
}

export default function AnalyticsPage() {
  const { t } = useTranslation();
  const [section, setSection] = useState('trend');
  const [metric, setMetric] = useState('totalTokens');
  const [jump, setJump] = useState<{ to: 'trend' | 'details' }>();
  const handled = useRef<typeof jump>(undefined);

  // Inactive panels mount after the tab changes. Focus the actual section
  // once when it attaches, or on a new activation of the same metric. Never
  // defer a focus change to the next frame or replay it on a data refresh.
  const focusPanel = useCallback((destination: HTMLElement | null) => {
    if (!jump || !destination || handled.current === jump) return;
    handled.current = jump;
    destination.focus({ preventScroll: true });
    destination.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [jump]);

  function inspect(next: string) {
    setMetric(next);
    setSection('trend');
    setJump({ to: 'trend' });
  }
  const [dimension, setDimension] = useState('channel');
  const [focus, setFocus] = useState<string | null>(null);
  const filter = useAnalyticsFilterStore((state) => state.filter);
  const { data: generalSettings } = useGeneralSettings();
  const currencyCode = generalSettings?.currencyCode || 'USD';
  const { data: metadata } = useAnalyticsMetadata();
  const overview = useAnalyticsOverview(filter);

  return (
    <div className='wivre-usage mx-auto w-full min-w-0 max-w-[1600px] flex-1 space-y-4 px-4 pt-5 pb-8 sm:px-6 xl:px-9'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h1 className='text-2xl font-semibold tracking-tight lg:text-3xl'>{t('analytics.title')}</h1>
        <Button variant='outline' asChild>
          <Link to='/project/requests'><Logs aria-hidden />{t('analytics.requests')}</Link>
        </Button>
      </div>
      <AnalyticsFilterBar earliestTime={metadata?.earliestActivityTime ?? metadata?.earliestTime} />
      {overview.isError ? <RetryPanel retry={() => void overview.refetch()} /> :
        <OverviewCards inspect={inspect} metric={section === 'trend' ? metric : ''} overview={overview.data} isLoading={overview.isLoading} />}
      <Tabs value={section} onValueChange={value => { setJump(undefined); setFocus(null); setSection(value); }} className='wivre-analysis gap-4'>
        <TabsList aria-label={t('analytics.title')}>
          {sections.map(([id, Icon]) => (
            <TabsTrigger key={id} value={id} data-testid={'analysis-' + id}>
              <Icon aria-hidden />{t('analytics.view.' + id)}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* Inactive tab content unmounts, including its minute-by-minute query. */}
        <TabsContent value='trend'><Trend ref={jump?.to === 'trend' ? focusPanel : undefined} metric={metric} select={setMetric} currencyCode={currencyCode} /></TabsContent>
        {(['distribution', 'details'] as const).map((id) => (
          <TabsContent key={id} value={id}>
            <Breakdown ref={id === 'details' && jump?.to === 'details' ? focusPanel : undefined} details={id === 'details'} dimension={dimension} select={value => { setFocus(null); setDimension(value); }} currencyCode={currencyCode}
              metric={metric} changeMetric={setMetric} focus={focus} inspect={id => {
                setFocus(id);
                setSection('details');
                setJump({ to: 'details' });
              }} />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
