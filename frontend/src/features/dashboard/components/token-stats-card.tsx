import { useTranslation } from 'react-i18next';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { useTokenStats } from '../data/dashboard';

const windows = ['Today', 'ThisWeek', 'ThisMonth', 'AllTime'] as const;
const labels = ['today', 'thisWeek', 'thisMonth', 'all'] as const;

export default function TokenStatsCard() {
  const { t, i18n } = useTranslation();
  const { data, isLoading, error, refetch } = useTokenStats();
  if (isLoading) return <Skeleton className='h-40 rounded-3xl' />;
  if (error || !data) return (
    <p role='alert'>{t('common.loadError')} <Button variant='outline' onClick={() => void refetch()}>{t('analytics.retry')}</Button></p>
  );
  return (
    <div className='usage-calendar' data-testid='home-tokens'>
      {windows.map((period, index) => (
        <section key={period}>
          <h3>{t(period === 'AllTime' ? 'analytics.allTime' : 'dashboard.stats.' + labels[index])}</h3>
          <dl>
            {(['Input', 'Output', 'Cached'] as const).map(kind => (
              <div key={kind}>
                <dt>{t('dashboard.stats.' + kind.toLowerCase())}</dt>
                <dd>{data[`total${kind}Tokens${period}`].toLocaleString(i18n.language)}</dd>
              </div>
            ))}
          </dl>
          {period === 'AllTime' && data.lastUpdated && (
            <small>{t('dashboard.stats.updated', { time: new Date(data.lastUpdated).toLocaleString(i18n.language) })}</small>
          )}
        </section>
      ))}
    </div>
  );
}
