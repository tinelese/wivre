import { useState, useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '@/utils/format-number';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { TimePeriodSelector, type TimePeriod } from '@/components/time-period-selector';
import { ChannelPerformanceStats } from './components/channel-performance-stats';
import { ChannelSuccessRate } from './components/channel-success-rate';
import { DailyRequestStats } from './components/daily-requests-stats';
import { FastestChannelsCard } from './components/fastest-channels-card';
import { FastestModelsCard } from './components/fastest-models-card';
import { ModelPerformanceStats } from './components/model-performance-stats';
import { RequestsByAPIKeyChart } from './components/requests-by-api-key-chart';
import { RequestsByChannelChart } from './components/requests-by-channel-chart';
import { RequestsByModelChart } from './components/requests-by-model-chart';
import { TokenStatsCard } from './components/token-stats-card';
import { TokensByAPIKeyChart } from './components/tokens-by-api-key-chart';
import { TokensByChannelChart } from './components/tokens-by-channel-chart';
import { TokensByModelChart } from './components/tokens-by-model-chart';
import { TokensByUserChart } from './components/tokens-by-user-chart';

export default function DashboardReports({ team }: { team: boolean }) {
  const { t } = useTranslation();
  const { isProjectOwner } = useRoutePermissions();
  const [modelTotalRequests, setModelTotalRequests] = useState(0);
  const [channelTotalRequests, setChannelTotalRequests] = useState(0);

  const [channelTimePeriod, setChannelTimePeriod] = useState<TimePeriod>('allTime');
  const [channelTokensTimePeriod, setChannelTokensTimePeriod] = useState<TimePeriod>('allTime');
  const [modelTimePeriod, setModelTimePeriod] = useState<TimePeriod>('allTime');
  const [modelTokensTimePeriod, setModelTokensTimePeriod] = useState<TimePeriod>('allTime');
  const [apiKeyTimePeriod, setApiKeyTimePeriod] = useState<TimePeriod>('allTime');
  const [apiKeyTokensTimePeriod, setApiKeyTokensTimePeriod] = useState<TimePeriod>('allTime');
  const [userTokensTimePeriod, setUserTokensTimePeriod] = useState<TimePeriod>('day');

  const modelPerformanceDescription = useMemo(() => {
    return t('dashboard.charts.performanceDescription', { count: formatNumber(modelTotalRequests) });
  }, [t, modelTotalRequests]);

  const channelPerformanceDescription = useMemo(() => {
    return t('dashboard.charts.performanceDescription', { count: formatNumber(channelTotalRequests) });
  }, [t, channelTotalRequests]);

  const showUsers = team && isProjectOwner;
  const sections = ['overview', ...(showUsers ? ['users'] : []), 'channels', 'models', ...(!team ? ['apiKeys'] : []), 'performance'];

  return (
    <Tabs defaultValue='overview' className='wivre-reports min-w-0 gap-4'>
      <TabsList aria-label={t('dashboard.sections.analytics')} className='h-auto max-w-full flex-wrap justify-start gap-1 rounded-2xl p-1'>
        {sections.map(section => (
          <TabsTrigger key={section} value={section} data-testid={'home-report-' + section} className='min-h-12 flex-auto rounded-xl px-3 whitespace-normal'>
            {t(section === 'overview' ? 'home.activity' : 'dashboard.sections.' + section)}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value='overview' className='wivre-report-grid'>
        <Card>
          <CardHeader><CardTitle>{t('dashboard.charts.dailyRequestOverview')}</CardTitle></CardHeader>
          <CardContent><DailyRequestStats /></CardContent>
        </Card>
        <div className='min-w-0 space-y-4'>
          <TokenStatsCard />
          <Card>
            <CardHeader>
              <CardTitle>{t('dashboard.charts.channelSuccessRate')}</CardTitle>
              <CardAction>
                <Link to='/dashboard/channel-success-rates' className='inline-flex min-h-10 items-center text-sm text-accent-foreground underline-offset-4 hover:underline'>
                  {t('dashboard.viewAll')}
                </Link>
              </CardAction>
            </CardHeader>
            <CardContent><ChannelSuccessRate /></CardContent>
          </Card>
        </div>
      </TabsContent>
      <TabsContent value='channels' className='space-y-4'>
        <div className='grid gap-4 md:grid-cols-2'>
          <Card>
            <CardHeader>
              <CardTitle>{t('dashboard.charts.requestsCostByChannel')}</CardTitle>
              <CardDescription>{t('dashboard.charts.requestsCostByChannelDescription')}</CardDescription>
              <CardAction>
                <TimePeriodSelector value={channelTimePeriod} onChange={setChannelTimePeriod} />
              </CardAction>
            </CardHeader>
            <CardContent>
              <RequestsByChannelChart timePeriod={channelTimePeriod} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t('dashboard.charts.tokensByChannel')}</CardTitle>
              <CardDescription>{t('dashboard.charts.tokensByChannelDescription')}</CardDescription>
              <CardAction>
                <TimePeriodSelector value={channelTokensTimePeriod} onChange={setChannelTokensTimePeriod} />
              </CardAction>
            </CardHeader>
            <CardContent>
              <TokensByChannelChart timePeriod={channelTokensTimePeriod} />
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      <TabsContent value='models' className='space-y-4'>
        <div className='grid gap-4 md:grid-cols-2'>
          <Card>
            <CardHeader>
              <CardTitle>{t('dashboard.charts.requestsCostByModel')}</CardTitle>
              <CardDescription>{t('dashboard.charts.requestsCostByModelDescription')}</CardDescription>
              <CardAction>
                <TimePeriodSelector value={modelTimePeriod} onChange={setModelTimePeriod} />
              </CardAction>
            </CardHeader>
            <CardContent>
              <RequestsByModelChart timePeriod={modelTimePeriod} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t('dashboard.charts.tokensByModel')}</CardTitle>
              <CardDescription>{t('dashboard.charts.tokensByModelDescription')}</CardDescription>
              <CardAction>
                <TimePeriodSelector value={modelTokensTimePeriod} onChange={setModelTokensTimePeriod} />
              </CardAction>
            </CardHeader>
            <CardContent>
              <TokensByModelChart timePeriod={modelTokensTimePeriod} />
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      <TabsContent value='apiKeys' className='space-y-4'>
        <div className='grid gap-4 md:grid-cols-2'>
          <Card>
            <CardHeader>
              <CardTitle>{t('dashboard.charts.requestsCostByAPIKey')}</CardTitle>
              <CardDescription>{t('dashboard.charts.requestsCostByAPIKeyDescription')}</CardDescription>
              <CardAction>
                <TimePeriodSelector value={apiKeyTimePeriod} onChange={setApiKeyTimePeriod} />
              </CardAction>
            </CardHeader>
            <CardContent>
              <RequestsByAPIKeyChart timePeriod={apiKeyTimePeriod} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t('dashboard.charts.tokensByAPIKey')}</CardTitle>
              <CardDescription>{t('dashboard.charts.tokensByAPIKeyDescription')}</CardDescription>
              <CardAction>
                <TimePeriodSelector value={apiKeyTokensTimePeriod} onChange={setApiKeyTokensTimePeriod} />
              </CardAction>
            </CardHeader>
            <CardContent>
              <TokensByAPIKeyChart timePeriod={apiKeyTokensTimePeriod} />
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      {showUsers && (
        <TabsContent value='users' className='space-y-4'>
          <div className='grid gap-4 md:grid-cols-1 lg:grid-cols-7'>
            <Card className='col-span-1 lg:col-span-4'>
              <CardHeader>
                <CardTitle>{t('dashboard.charts.tokensByUser')}</CardTitle>
                <CardDescription>{t('dashboard.charts.tokensByUserDescription')}</CardDescription>
                <CardAction>
                  <TimePeriodSelector value={userTokensTimePeriod} onChange={setUserTokensTimePeriod} />
                </CardAction>
              </CardHeader>
              <CardContent>
                <TokensByUserChart timePeriod={userTokensTimePeriod} />
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      )}

      <TabsContent value='performance' className='space-y-4'>
        <div className='grid gap-4 md:grid-cols-1 lg:grid-cols-7'>
          <Card className='col-span-1 lg:col-span-4'>
            <CardHeader>
              <CardTitle>{t('dashboard.charts.modelPerformance')}</CardTitle>
              <CardDescription>{modelPerformanceDescription}</CardDescription>
            </CardHeader>
            <CardContent>
              <ModelPerformanceStats onTotalRequestsChange={setModelTotalRequests} />
            </CardContent>
          </Card>
          <div className='col-span-1 lg:col-span-3'>
            <FastestModelsCard />
          </div>
        </div>
        <div className='grid gap-4 md:grid-cols-1 lg:grid-cols-7'>
          <Card className='col-span-1 lg:col-span-4'>
            <CardHeader>
              <CardTitle>{t('dashboard.charts.channelPerformance')}</CardTitle>
              <CardDescription>{channelPerformanceDescription}</CardDescription>
            </CardHeader>
            <CardContent>
              <ChannelPerformanceStats onTotalRequestsChange={setChannelTotalRequests} />
            </CardContent>
          </Card>
          <div className='col-span-1 lg:col-span-3'>
            <FastestChannelsCard />
          </div>
        </div>
      </TabsContent>
    </Tabs>
  );
}
