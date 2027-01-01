import { formatRate } from '@/utils/format-number';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useChannelSuccessRates } from '../data/dashboard';
import { terminalSuccessRate } from '../data/terminal-success-rate';

export function ChannelSuccessRate() {
  const { t, i18n } = useTranslation();
  const { data, isLoading, error, refetch } = useChannelSuccessRates();
  if (isLoading) return <Skeleton className='h-48' />;
  if (error) return <p role='alert'>{t('common.loadError')} <Button variant='outline' onClick={() => void refetch()}>{t('analytics.retry')}</Button></p>;
  if (!data?.length) return <p className='text-sm text-muted-foreground'>{t('dashboard.charts.noChannelData')}</p>;
  return (
    <ol className='usage-success'>
      {data.map(row => {
        const rate = terminalSuccessRate(row.successCount, row.failedCount);
        return (
          <li key={row.channelId}>
            <strong>{row.channelName || '—'}</strong>
            <span>{t('dashboard.stats.completedCount', { value: row.successCount.toLocaleString(i18n.language) })}</span>
            <span>{t('dashboard.stats.failedCount', { value: row.failedCount.toLocaleString(i18n.language) })}</span>
            <b>{rate == null ? '—' : formatRate(rate, i18n.language)}</b>
          </li>
        );
      })}
    </ol>
  );
}
