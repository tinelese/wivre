import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { Skeleton } from '@/components/ui/skeleton';
import { WorkspaceHome } from './components/workspace-home';
import { useDashboardStats } from './data/dashboard';

const DashboardReports = lazy(() => import('./reports'));

export default function DashboardPage() {
  const { t } = useTranslation();
  const { data: stats, isLoading, error, refetch } = useDashboardStats();
  const team = useWorkspaceModeStore(state => state.mode === 'team');
  if (isLoading) {
    return <div className='space-y-5 p-5' aria-busy='true'>
      <Skeleton className='h-72 rounded-3xl' />
      <Skeleton className='h-52 rounded-3xl' />
    </div>;
  }
  if (error || !stats) {
    return <div role='alert' className='m-6 flex flex-wrap items-center gap-3'>
      {t('common.loadError')}
      <button className='rounded-xl border px-4 py-3 text-sm hover:bg-accent' onClick={() => void refetch()}>{t('wivre.refresh')}</button>
    </div>;
  }
  return (
    <div className='wivre-overview mx-auto w-full max-w-[1540px] min-w-0 flex-1 space-y-5 px-3 pt-4 pb-8 sm:px-6 xl:px-8'>
      <WorkspaceHome team={team} stats={stats} />
      {stats.totalRequests > 0 && (
        <Suspense fallback={<Skeleton className='h-60 rounded-3xl' />}>
          <DashboardReports team={team} key={team ? 'team' : 'personal'} />
        </Suspense>
      )}
    </div>
  );
}
