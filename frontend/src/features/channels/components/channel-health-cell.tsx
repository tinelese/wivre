import { memo } from 'react';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { formatDuration } from '@/utils/format-duration';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ChannelProbePoint } from '../data/schema';

interface ChannelHealthCellProps {
  points: ChannelProbePoint[];
}

export const ChannelHealthCell = memo(({ points }: ChannelHealthCellProps) => {
  const { t } = useTranslation();

  const displayPoints = points?.slice(-15) ?? [];
  const total = displayPoints.reduce((sum, point) => sum + point.totalRequestCount, 0);
  const successful = displayPoints.reduce((sum, point) => sum + point.successRequestCount, 0);
  const recent = displayPoints.slice().reverse().find((point) => point.totalRequestCount > 0);
  const latency = recent?.avgTimeToFirstTokenMs;
  if (!total) return <span className='text-muted-foreground text-xs'>{t('channels.filters.noActivity')}</span>;

  return (
    <div className='wivre-probe'>
      <span title={t('channels.filters.window', { count: displayPoints.length })}>
        <span className='sr-only'>{t('channels.columns.healthTooltip.successRate')} </span>
        {(successful * 100 / total).toFixed(1)}%
      </span>
      <div className='flex items-end gap-0.5'>
      {displayPoints.map((point, index) => {
        const hasRequests = point.totalRequestCount > 0;
        const successRate = hasRequests
          ? point.successRequestCount / point.totalRequestCount
          : 0;

        const isHealthy = hasRequests && successRate >= 0.9;
        const isWarning = hasRequests && successRate >= 0.5 && successRate < 0.9;
        const isError = hasRequests && successRate < 0.5;
        const isIdle = !hasRequests;

        const probeTime = format(new Date(point.timestamp * 1000), 'MM-dd HH:mm');

        return (
          <Tooltip key={`${point.timestamp}-${index}`}>
            <TooltipTrigger asChild>
              <div
                className={cn(
                  'wivre-probe-bar cursor-help rounded-sm',
                  isHealthy && 'bg-green-500',
                  isWarning && 'bg-yellow-500',
                  isError && 'bg-red-500',
                  isIdle && 'bg-muted-foreground/20'
                )}
              />
            </TooltipTrigger>
            <TooltipContent>
              <div className='space-y-1 text-xs'>
                <div>{t('channels.columns.healthTooltip.probeTime')}: {probeTime}</div>
                <div>{t('channels.columns.healthTooltip.successRate')}: {point.successRequestCount}/{point.totalRequestCount}</div>
                <div>{t('channels.columns.healthTooltip.firstTokenLatency')}: {point.avgTimeToFirstTokenMs != null ? formatDuration(point.avgTimeToFirstTokenMs) : '-'}</div>
                <div>{t('channels.columns.healthTooltip.tokensPerSecond')}: {point.avgTokensPerSecond != null ? point.avgTokensPerSecond.toFixed(1) : '-'}</div>
              </div>
            </TooltipContent>
          </Tooltip>
        );
      })}
      </div>
      {recent && latency != null && (
        <span className='wivre-probe-latency' title={format(new Date(recent.timestamp * 1000), 'MM-dd HH:mm')}>
          {t('channels.columns.healthTooltip.firstTokenLatency')} {formatDuration(latency)}
        </span>
      )}
    </div>
  );
});

ChannelHealthCell.displayName = 'ChannelHealthCell';
