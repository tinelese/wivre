import { formatDecimal } from '@/utils/format-number';
import { useTranslation } from 'react-i18next';
import type { UseQueryResult } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { ReportWindow, useReportWindow } from './report-window';

interface ThroughputData {
  throughput: number;
  requestCount: number;
  tokensCount: number;
  latencyMs: number;
}

interface FastestPerformersCardProps<T extends ThroughputData> {
  report: 'fastest-channels' | 'fastest-models';
  title: string;
  description: (totalRequests: number) => string;
  noDataLabel: string;
  useData: (timeWindow: string) => UseQueryResult<T[], Error>;
  getName: (item: T) => string;
}

export function FastestPerformersCard<T extends ThroughputData>({
  report, title, description, noDataLabel, useData, getName,
}: FastestPerformersCardProps<T>) {
  const { t, i18n } = useTranslation();
  const [timeWindow, setTimeWindow] = useReportWindow(report, 'month');
  const { data, isLoading, error, refetch } = useData(timeWindow);
  const items = (data ?? []).slice(0, 5).sort((a, b) => b.throughput - a.throughput);
  const count = items.reduce((sum, item) => sum + item.requestCount, 0);
  const totalSpeed = items.reduce((sum, item) => sum + item.throughput, 0);
  const peak = items[0]?.throughput;
  const fmt = (n: number) => n.toLocaleString(i18n.language, { maximumFractionDigits: 2 });
  return (
    <Card>
      <CardHeader>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <CardTitle>{title}</CardTitle>
          <ReportWindow label={title} value={timeWindow} change={setTimeWindow} includeAll={false} />
        </div>
        {!!items.length && !error && <CardDescription>{description(count)}</CardDescription>}
      </CardHeader>
      <CardContent>
        {isLoading ? <Skeleton className='h-56' /> : error ? (
          <p role='alert'>{t('common.loadError')} <Button variant='outline' onClick={() => void refetch()}>{t('analytics.retry')}</Button></p>
        ) : !items.length ? <p className='text-sm text-muted-foreground'>{noDataLabel}</p> : (
          <ol className='usage-fastest'>
            {items.map((item, index) => (
              <li key={index}>
                <strong>{index + 1}. {getName(item)}</strong>
                <span>{fmt(item.throughput)} {t('dashboard.stats.throughput')}</span>
                <div className='usage-rank-track' aria-hidden>
                  <div style={{ width: (peak > 0 ? item.throughput / peak * 100 : 0) + '%' }} />
                </div>
                <small>
                  {t('analytics.speedDetails', { requests: fmt(item.requestCount), tokens: fmt(item.tokensCount), ms: fmt(item.latencyMs) })}
                  {totalSpeed > 0 && ' · ' + t('analytics.speedShare', { percent: formatDecimal(item.throughput / totalSpeed * 100, i18n.language) })}
                </small>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
