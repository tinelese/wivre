import { ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '@/utils/format-number';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { useDashboardStats } from '../data/dashboard';
import { terminalSuccessRate } from '../data/terminal-success-rate';

export function SuccessRateCard() {
  const { t } = useTranslation();
  const { data: stats, isLoading, error } = useDashboardStats();

  if (isLoading) {
    return (
      <Card>
        <CardHeader className='flex flex-row items-center justify-between space-y-0 pb-2'>
          <Skeleton className='h-4 w-[120px]' />
          <Skeleton className='h-4 w-4' />
        </CardHeader>
        <CardContent>
          <div className='space-y-2'>
            <Skeleton className='h-8 w-[80px]' />
            <Skeleton className='mt-1 h-4 w-[140px]' />
            <Skeleton className='mt-2 h-2 w-full' />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardHeader className='flex flex-row items-center justify-between space-y-0 pb-2'>
          <div className='flex items-center gap-2'>
            <div className='bg-primary/10 text-primary dark:bg-primary/20 rounded-lg p-1.5'>
              <ShieldCheck className='h-4 w-4' />
            </div>
            <CardTitle className='text-sm font-medium'>{t('dashboard.cards.successRate')}</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className='text-sm text-red-500'>{t('common.loadError')}</div>
        </CardContent>
      </Card>
    );
  }

  const completed = stats?.completedRequests ?? 0;
  const failed = stats?.failedRequests ?? 0;
  const successRate = terminalSuccessRate(completed, failed);

  return (
    <Card className='hover-card'>
      <CardHeader className='flex flex-row items-center justify-between space-y-0 pb-2'>
        <div className='flex items-center gap-2'>
          <div className='bg-primary/10 text-primary dark:bg-primary/20 rounded-lg p-1.5'>
            <ShieldCheck className='h-4 w-4' />
          </div>
          <CardTitle className='text-sm font-medium'>{t('dashboard.cards.successRate')}</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <div className='space-y-3'>
          <div className='flex items-end justify-between'>
            <div data-testid='dashboard-success' className='font-mono text-3xl font-bold'>
              {successRate === null ? '—' : successRate.toFixed(1) + '%'}
            </div>
          </div>
          {successRate !== null && <Progress aria-label={t('dashboard.cards.successRate')} value={successRate} className='h-2' />}
          <div className='text-muted-foreground flex flex-wrap justify-between gap-x-2 gap-y-1 text-xs tabular-nums'>
            <span>{t('dashboard.stats.completedCount', { value: formatNumber(completed) })}</span>
            <span>{t('dashboard.stats.failedCount', { value: formatNumber(failed) })}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
