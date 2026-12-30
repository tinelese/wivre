import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChannelPerformanceStats } from '@/features/dashboard/components/channel-performance-stats';
import { FastestChannelsCard } from '@/features/dashboard/components/fastest-channels-card';
import { FastestModelsCard } from '@/features/dashboard/components/fastest-models-card';
import { ModelPerformanceStats } from '@/features/dashboard/components/model-performance-stats';

export default function Performance() {
  const { t, i18n } = useTranslation();
  const [models, setModels] = useState<number | null>(null);
  const [channels, setChannels] = useState<number | null>(null);
  return (
    <section className='usage-performance' data-testid='analysis-performance-panel'>
      <p>{t('analytics.performanceScope')}</p>
      <div className='usage-performance-pair'>
        <Card>
          <CardHeader>
            <CardTitle>{t('dashboard.charts.modelPerformance')}</CardTitle>
            <CardDescription>{t('analytics.modelBasis', { samples: models?.toLocaleString(i18n.language) ?? '—' })}</CardDescription>
          </CardHeader>
          <CardContent><ModelPerformanceStats onTotalRequestsChange={setModels} /></CardContent>
        </Card>
        <FastestModelsCard />
      </div>
      <div className='usage-performance-pair'>
        <Card>
          <CardHeader>
            <CardTitle>{t('dashboard.charts.channelPerformance')}</CardTitle>
            <CardDescription>{t('analytics.channelBasis', { samples: channels?.toLocaleString(i18n.language) ?? '—' })}</CardDescription>
          </CardHeader>
          <CardContent><ChannelPerformanceStats onTotalRequestsChange={setChannels} /></CardContent>
        </Card>
        <FastestChannelsCard />
      </div>
    </section>
  );
}
