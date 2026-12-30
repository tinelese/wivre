import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, ArrowUpRight, BarChart4, DollarSign, ListChecks } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { terminalSuccessRate } from '@/features/dashboard/data/terminal-success-rate';
import { useGeneralSettings } from '@/features/system/data/system';
import { displayCost } from '@/utils/recorded-cost';
import type { AnalyticsOverview } from '../data/analytics';

interface OverviewCardsProps {
  inspect: (metric: string) => void;
  metric: string;
  overview: AnalyticsOverview | undefined;
  isLoading: boolean;
}

const grid = 'wivre-analysis-numbers wivre-glass-card';

export function OverviewCards({ overview, isLoading, metric, inspect }: OverviewCardsProps) {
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
      measure: '',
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
      measure: 'requestCount',
      description: t('analytics.overview.usageNote'),
    },
    {
      title: t('analytics.overview.totalTokens'),
      value: number(overview.totalTokens),
      icon: BarChart4,
      id: 'analytics-token-count',
      measure: 'totalTokens',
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
      measure: 'cost',
      description: rows ? t('usageCost.coverage', { priced: number(priced), total: number(rows) }) : t('analytics.overview.empty'),
    },
  ];

  return (
    <section aria-label={t('analytics.title')} className='space-y-2'>
      <div className={grid}>
        {cards.map((card) => {
          const content = (
            <>
              <span className='measure-title'>
                <card.icon aria-hidden />{card.title}
                {card.measure && <ArrowUpRight aria-hidden />}
              </span>
              <strong id={card.id} data-testid={card.id}>{card.value}</strong>
              {card.description && <span className='measure-note' id={'note-' + card.id}>{card.description}</span>}
            </>
          );
          if (!card.measure) return <div className='usage-measure' key={card.id}>{content}</div>;
          return (
            <button key={card.id} className='usage-measure' type='button'
              data-testid={'inspect-' + card.measure} aria-pressed={metric === card.measure}
              aria-label={t('analytics.inspect', { metric: card.title })}
              aria-describedby={card.description ? card.id + ' note-' + card.id : card.id}
              onClick={() => inspect(card.measure)}>
              {content}
            </button>
          );
        })}
      </div>
      <p className='px-1 text-xs leading-relaxed text-muted-foreground' data-testid='analytics-units'>
        {t('analytics.overview.units', { timezone: overview.timezone, local: Intl.DateTimeFormat().resolvedOptions().timeZone, currency: currencyCode })}
      </p>
    </section>
  );
}
