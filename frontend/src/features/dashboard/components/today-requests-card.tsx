import { Activity } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '@/utils/format-number';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useDashboardStats } from '../data/dashboard';

export function TodayRequestsCard() {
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
              <Activity className='h-4 w-4' />
            </div>
            <CardTitle className='text-sm font-medium'>{t('dashboard.stats.todayRequests')}</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className='text-sm text-red-500'>{t('common.loadError')}</div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className='hover-card'>
      <CardHeader className='flex flex-row items-center justify-between space-y-0 pb-2'>
        <div className='flex items-center gap-2'>
          <Activity className='text-primary h-4 w-4' />
          <CardTitle className='text-foreground text-sm font-medium'>{t('dashboard.stats.todayRequests')}</CardTitle>
        </div>

      </CardHeader>
      <CardContent>
        <div className='space-y-4'>
          <div data-testid='dashboard-today' className='font-mono text-3xl font-bold tracking-tight'>{formatNumber(stats?.requestVolume?.requestsToday || 0)}</div>
          <div className='border-border text-muted-foreground mt-4 flex justify-between border-t pt-3 text-xs'>
            <span>
              {t('dashboard.stats.thisWeek')}: {formatNumber(stats?.requestVolume?.requestsThisWeek || 0)}
            </span>
            <span>
              {t('dashboard.stats.thisMonth')}: {formatNumber(stats?.requestVolume?.requestsThisMonth || 0)}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
