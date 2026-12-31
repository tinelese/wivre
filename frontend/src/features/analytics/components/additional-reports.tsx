import { lazy, Suspense, useId, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Skeleton } from '@/components/ui/skeleton';
import type { Dimension } from '../data/analytics';

const PeriodReports = lazy(() => import('@/features/dashboard/reports'));
const CalendarTokens = lazy(() => import('@/features/dashboard/components/token-stats-card'));
const ChannelSuccess = lazy(() => import('@/features/dashboard/components/channel-success-rate')
  .then(module => ({ default: module.ChannelSuccessRate })));

function Disclosure({ testId, title, description, children }: {
  testId: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className='usage-report'>
      <button type='button' data-testid={testId} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        <span>{title}</span>
        <ChevronDown aria-hidden className={open ? 'rotate-180' : ''} />
      </button>
      <div hidden={!open} id={panelId}>
        {open && <p className='mb-3 text-sm text-muted-foreground'>{description}</p>}
        {open && <Suspense fallback={<Skeleton className='h-48' />}>{children}</Suspense>}
      </div>
    </div>
  );
}

export function AdditionalReports({ view, currencyCode }: {
  view: 'trend' | Exclude<Dimension, 'user'>;
  currencyCode?: string;
}) {
  const { t } = useTranslation();
  return (
    <aside className='usage-reports' aria-label={t('analytics.independentReports')}>
      <p className='usage-reports-scope'>{t('analytics.independentReports')}</p>
      {view === 'channel' && (
        <Disclosure testId='analysis-success' title={t('analytics.channelSuccess')} description={t('analytics.executionBasis')}>
          <ChannelSuccess />
          <Link className='inline-flex min-h-12 items-center gap-1 text-sm font-medium hover:underline' to='/dashboard/channel-success-rates'>
            {t('dashboard.viewAll')}<ArrowUpRight className='size-4' aria-hidden />
          </Link>
        </Disclosure>
      )}
      <Disclosure testId='analysis-periods' title={t(view === 'trend' ? 'analytics.calendarTokens' : 'analytics.periods')}
        description={t('analytics.periodBasis')}>
        {view === 'trend' ? <CalendarTokens /> : <PeriodReports view={view} currencyCode={currencyCode} />}
      </Disclosure>
    </aside>
  );
}
