import { formatRate } from '@/utils/format-number';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, ChevronDown } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { terminalSuccessRate } from '@/features/dashboard/data/terminal-success-rate';
import { displayCost } from '@/utils/recorded-cost';
import { amountFormatter } from '../utils/format-currency';
import type { AnalyticsOverview, Measure } from '../data/analytics';

interface OverviewCardsProps {
  inspect: (metric: Measure) => void;
  metric: Measure | 'all';
  currencyCode?: string;
  overview: AnalyticsOverview | undefined;
  isLoading: boolean;
  ranking: boolean;
}

function RequestStatus({ volume }: { volume: AnalyticsOverview['requestVolume'] }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const number = (value: number) => value.toLocaleString(i18n.language);
  if (!volume) return (
    <p className='usage-status'>{t('analytics.overview.gatewayRequests')} <strong data-testid='analytics-request-count'>—</strong></p>
  );

  const { total, completed, failed } = volume;
  const rate = terminalSuccessRate(completed, failed);
  const other = total - completed - failed;
  const outcomes = { completed, failed, other };
  return (
    <section className='usage-status' aria-label={t('analytics.overview.gatewayRequests')}>
      <button type='button' className='usage-status-toggle' data-testid='analysis-request-status'
        aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
        <span className='usage-status-count'>
          <Activity aria-hidden />{t('analytics.overview.gatewayRequests')}
          <strong data-testid='analytics-request-count'>{number(total)}</strong>
        </span>
        <span className='usage-status-outcomes'>
          <span>{t('analytics.overview.outcomes', {
            completed: number(completed), failed: number(failed),
            rate: rate == null ? '—' : formatRate(rate, i18n.language),
          })}</span>
          <span data-testid='analysis-request-other'>{t('analytics.overview.otherCount', { value: number(other) })}</span>
        </span>
        <ChevronDown className={open ? 'rotate-180' : ''} aria-hidden />
      </button>
      <div hidden={!open} id={panelId} className='usage-status-details' data-testid='analysis-request-details'>
        <dl className='usage-status-split'>
          {(['completed', 'failed', 'other'] as const).map(status => {
            const value = outcomes[status];
            const percent = total ? value / total * 100 : null;
            return (
              <div key={status} data-outcome={status}>
                <dt>{t('analytics.overview.' + status)}</dt>
                <dd>
                  <strong>{number(value)}</strong>
                  <span>{percent == null ? '—' : formatRate(percent, i18n.language)}</span>
                  <div className='usage-rank-track' aria-hidden><div style={{ width: (percent ?? 0) + '%' }} /></div>
                </dd>
              </div>
            );
          })}
        </dl>
        <p>{t('analytics.overview.statusBasis')}</p>
        <p>{t('analytics.overview.usageBasis')}</p>
      </div>
    </section>
  );
}

export function OverviewCards({ overview, isLoading, metric, inspect, currencyCode, ranking }: OverviewCardsProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'zh' ? 'zh-CN' : i18n.language === 'en' ? 'en-US' : i18n.language;
  const number = (value: number) => Math.round(value).toLocaleString(locale);
  const formatCurrency = amountFormatter(t, locale, currencyCode);

  if (isLoading) return <Skeleton className='h-40 rounded-2xl' />;
  if (!overview) return <p role='alert'>{t('analytics.overview.unavailable')}</p>;

  const cached = overview.totalInputTokens
    ? formatRate(overview.totalCachedInputTokens / overview.totalInputTokens * 100, locale)
    : '—';
  const rows = overview.totalRequests;
  const priced = overview.pricedRecords;
  const cards = [
    {
      title: t('analytics.overview.totalRequests'),
      value: number(rows),
      id: 'usage-record-count',
      measure: 'requestCount',
      description: t('analytics.overview.usageNote'),
    },
    {
      title: t('analytics.overview.totalTokens'),
      value: number(overview.totalTokens),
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
      id: 'analytics-priced-cost',
      measure: 'cost',
      description: rows ? t('usageCost.coverage', { priced: number(priced), total: number(rows) }) : t('analytics.overview.empty'),
    },
  ] as const;

  return (
    <section aria-label={t('analytics.title')} className='usage-overview'>
      <RequestStatus volume={overview.requestVolume} />
      <div className='wivre-analysis-numbers wivre-glass-card' role='group' aria-label={t('analytics.metric')}>
        {cards.map(card => (
          <button key={card.id} className='usage-measure' type='button'
            data-testid={'inspect-' + card.measure} aria-pressed={metric === card.measure}
            title={t(ranking ? 'analytics.rankBy' : 'analytics.inspect', { metric: card.title })}
            onClick={() => inspect(card.measure)}>
            <span className='measure-title'>{card.title}</span>
            <strong data-testid={card.id}>{card.value}</strong>
            <span className='measure-note'>{card.description}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
