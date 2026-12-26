import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { useAnalyticsFilterStore } from '@/stores/analyticsStore';
import { useAnalyticsMetadata, useAnalyticsOverview, useAnalyticsDailyStats, useAnalyticsDimensionStats } from './data/analytics';
import { AnalyticsFilterBar } from './components/analytics-filter-bar';
import { OverviewCards } from './components/overview-cards';
import { CombinedTrendChart } from './components/combined-trend-chart';
import { DimensionPieCharts } from './components/dimension-pie-charts';
import { DimensionDetailTable } from './components/dimension-detail-table';
import { useGeneralSettings } from '@/features/system/data/system';

export default function AnalyticsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const filter = useAnalyticsFilterStore((state) => state.filter);
  const { data: generalSettings } = useGeneralSettings();

  const currencyCode = generalSettings?.currencyCode || 'USD';

  const { data: metadata } = useAnalyticsMetadata();
  const { data: overview, isLoading: isOverviewLoading } = useAnalyticsOverview(filter);
  const { data: dailyStats, isLoading: isDailyLoading } = useAnalyticsDailyStats(filter);
  const { data: channelStats, isLoading: isChannelLoading } = useAnalyticsDimensionStats(filter, 'channel');
  const { data: modelStats, isLoading: isModelLoading } = useAnalyticsDimensionStats(filter, 'model');
  const { data: apiKeyStats, isLoading: isApiKeyLoading } = useAnalyticsDimensionStats(filter, 'apiKey');
  const { data: userStats, isLoading: isUserLoading } = useAnalyticsDimensionStats(filter, 'user');

  return (
    <div className='wivre-usage mx-auto w-full min-w-0 max-w-[1700px] flex-1 space-y-5 px-4 pt-5 pb-8 sm:px-6 xl:px-9'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h1 className='text-2xl font-semibold tracking-tight lg:text-3xl'>{t('analytics.title')}</h1>
      <Button onClick={() => navigate({ to: '/' })} variant='outline' className='self-start'>
        {t('dashboard.channelSuccessRates.backToDashboard')}
      </Button>
      </div>
      <AnalyticsFilterBar earliestTime={metadata?.earliestActivityTime ?? metadata?.earliestTime} />
      <OverviewCards overview={overview} isLoading={isOverviewLoading} />
      <CombinedTrendChart data={dailyStats || []} isLoading={isDailyLoading} currencyCode={currencyCode} />
      <DimensionPieCharts
        channelStats={channelStats || []}
        modelStats={modelStats || []}
        apiKeyStats={apiKeyStats || []}
        userStats={userStats || []}
        isLoading={isChannelLoading || isModelLoading || isApiKeyLoading || isUserLoading}
        currencyCode={currencyCode}
      />
      <DimensionDetailTable
        channelStats={channelStats || []}
        modelStats={modelStats || []}
        apiKeyStats={apiKeyStats || []}
        userStats={userStats || []}
        isLoading={isChannelLoading || isModelLoading || isApiKeyLoading || isUserLoading}
      />
    </div>
  );
}
