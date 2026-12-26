import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, BarChart4, DollarSign, ListChecks } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { terminalSuccessRate } from '@/features/dashboard/data/terminal-success-rate';
import { useGeneralSettings } from '@/features/system/data/system';
import { displayCost } from '@/utils/recorded-cost';
import type { AnalyticsOverview } from '../data/analytics';

interface OverviewCardsProps {
  overview: AnalyticsOverview | undefined;
  isLoading: boolean;
}

const grid = 'grid gap-4 sm:grid-cols-2 xl:grid-cols-4';

export function OverviewCards({ overview, isLoading }: OverviewCardsProps) {
  const { t, i18n } = useTranslation();
  const { data: generalSettings } = useGeneralSettings();
  const currencyCode = generalSettings?.currencyCode || 'USD';
  const locale = i18n.language.startsWith('zh') ? 'zh-CN' : 'en-US';
  const number = (value: number) => Math.round(value).toLocaleString(locale);
  const formatCurrency = useCallback(
    (val: number) =>
      t('currencies.format', {
        val,
        currency: currencyCode,
        locale,
        minimumFractionDigits: 4,
        maximumFractionDigits: 4,
      }),
    [currencyCode, locale, t]
  );

  if (isLoading) {
    return (
      <div className={grid}>
        {[1, 2, 3, 4].map((id) => <Skeleton key={id} className='h-[120px]' />)}
      </div>
    );
  }
  if (!overview) return <p role='alert'>{t('analytics.overview.unavailable')}</p>;

  const volume = overview.requestVolume;
  const rate = volume && terminalSuccessRate(volume.completed, volume.failed);
  const cached = overview.totalInputTokens
    ? ((overview.totalCachedInputTokens / overview.totalInputTokens) * 100).toFixed(1) + '%'
    : '—';
  const rows = overview.totalRequests;
  const priced = overview.pricedRecords;
  const cards = [
    {
      title: t('analytics.overview.gatewayRequests'),
      value: volume ? number(volume.total) : '—',
      icon: Activity,
      id: 'analytics-request-count',
      description: volume && t('analytics.overview.outcomes', {
        completed: number(volume.completed),
        failed: number(volume.failed),
        rate: rate == null ? '—' : rate.toFixed(1) + '%',
      }),
    },
    {
      title: t('analytics.overview.totalRequests'),
      value: number(rows),
      icon: ListChecks,
      id: 'usage-record-count',
      description: t('analytics.overview.usageNote'),
    },
    {
      title: t('analytics.overview.totalTokens'),
      value: number(overview.totalTokens),
      icon: BarChart4,
      id: 'analytics-token-count',
      description: t('analytics.overview.tokenSplit', {
        input: number(overview.totalInputTokens),
        output: number(overview.totalOutputTokens),
        cached,
      }),
    },
    {
      title: t('analytics.overview.totalCost'),
      value: displayCost(overview.totalCost, priced, rows, formatCurrency, t),
      icon: DollarSign,
      id: 'analytics-priced-cost',
      description: rows ? t('usageCost.coverage', { priced: number(priced), total: number(rows) }) : t('analytics.overview.empty'),
    },
  ];

  return (
    <section aria-label={t('analytics.title')} className='space-y-2'>
      <p className='text-muted-foreground text-xs' data-testid='analytics-units'>
        {t('analytics.overview.units', { timezone: overview.timezone, local: Intl.DateTimeFormat().resolvedOptions().timeZone, currency: currencyCode })}
      </p>
      <div className={grid}>
        {cards.map((card) => (
          <Card key={card.id} className='hover-card min-w-0 gap-2'>
            <CardHeader className='pb-1'>
              <div className='flex items-center gap-2'>
                <div className='bg-primary/10 text-primary dark:bg-primary/20 rounded-lg p-1.5'>
                  <card.icon className='size-4' />
                </div>
                <CardTitle className='text-sm font-medium'>{card.title}</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className='font-mono text-2xl font-bold [overflow-wrap:anywhere]' data-testid={card.id}>
                {card.value}
              </div>
              {card.description && <p className='text-muted-foreground mt-1 text-xs leading-relaxed'>{card.description}</p>}
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
