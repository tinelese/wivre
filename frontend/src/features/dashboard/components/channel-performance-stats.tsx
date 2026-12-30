import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { PerformanceChart } from './performance-chart';

import { useChannelPerformanceStats } from '../data/dashboard';

interface ChannelPerformanceStatsProps {
  onTotalRequestsChange?: (total: number | null) => void;
}

export function ChannelPerformanceStats({ onTotalRequestsChange }: ChannelPerformanceStatsProps) {
  const { t } = useTranslation();
  const { data: performanceStats, isLoading, error, refetch } = useChannelPerformanceStats();

  const mappedData = useMemo(() => performanceStats?.map((stat) => ({
    date: stat.date,
    id: stat.channelId,
    name: stat.channelName,
    throughput: stat.throughput,
    ttftMs: stat.ttftMs,
    requestCount: stat.requestCount,
  })), [performanceStats]);

  return (
    <PerformanceChart
      data={mappedData}
      isLoading={isLoading}
      error={error}
      onTotalRequestsChange={onTotalRequestsChange}
      emptyMessage={t('dashboard.charts.noChannelData')}
      refetch={refetch}
      label={t('dashboard.charts.channelPerformance')}
    />
  );
}
