import { useState } from 'react';
import { IconInfoCircle } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '@/utils/format-number';
import { Skeleton } from '@/components/ui/skeleton';
import { FilterOption, SegmentedFilter } from '@/components/ui/segmented-filter';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useTokenStats } from '../data/dashboard';

type TimeRange = 'allTime' | 'thisMonth' | 'thisWeek' | 'thisDay';

function formatLastUpdated(timestamp: string | null, locale: string): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return date.toLocaleString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

interface LastUpdatedInfoProps {
  lastUpdated: string | null;
  locale: string;
  t: import('i18next').TFunction;
}

function LastUpdatedInfo({ lastUpdated, locale, t }: LastUpdatedInfoProps) {
  if (!lastUpdated) return null;

  const formattedTime = formatLastUpdated(lastUpdated, locale);
  const label = t('dashboard.stats.updated', { time: formattedTime });

  return (
    <>
      <div className='hidden h-5 w-5 sm:block'>
        <TooltipProvider delayDuration={0}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button type='button' aria-label={label} className='text-muted-foreground hover:text-foreground flex h-5 w-5 items-center justify-center rounded-full transition-colors'>
                <IconInfoCircle className='h-3.5 w-3.5' />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <span>{label}</span>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      <div className='-my-2.5 h-11 w-11 sm:hidden'>
        <Popover>
          <PopoverTrigger asChild>
            <button type='button' aria-label={label} className='text-muted-foreground hover:text-foreground flex h-11 w-11 items-center justify-center rounded-full transition-colors'>
              <IconInfoCircle className='h-4 w-4' />
            </button>
          </PopoverTrigger>
          <PopoverContent className='w-fit'>
            <span className='text-sm'>{label}</span>
          </PopoverContent>
        </Popover>
      </div>
    </>
  );
}

export function TokenStatsCard() {
  const { t, i18n } = useTranslation();
  const { data: stats, isLoading, error } = useTokenStats();
  const [timeRange, setTimeRange] = useState<TimeRange>('thisDay');

  if (isLoading) return <Skeleton className='h-40 rounded-3xl' />;
  if (error) return <p role='alert' className='wivre-glass-card p-4 text-sm'>{t('common.loadError')}</p>;

  const getTokens = (range: TimeRange) => {
    if (range === 'allTime') {
      return {
        input: stats?.totalInputTokensAllTime || 0,
        output: stats?.totalOutputTokensAllTime || 0,
        cached: stats?.totalCachedTokensAllTime || 0,
      };
    }
    if (range === 'thisDay') {
      return {
        input: stats?.totalInputTokensToday || 0,
        output: stats?.totalOutputTokensToday || 0,
        cached: stats?.totalCachedTokensToday || 0,
      };
    }
    if (range === 'thisMonth') {
      return {
        input: stats?.totalInputTokensThisMonth || 0,
        output: stats?.totalOutputTokensThisMonth || 0,
        cached: stats?.totalCachedTokensThisMonth || 0,
      };
    }
    return {
      input: stats?.totalInputTokensThisWeek || 0,
      output: stats?.totalOutputTokensThisWeek || 0,
      cached: stats?.totalCachedTokensThisWeek || 0,
    };
  };

  const tokens = getTokens(timeRange);
  return (
    <section className='wivre-home-tokens wivre-glass-card' data-testid='home-tokens'>
      <div>
        <h3>{t('dashboard.cards.tokenStats')}</h3>
        {timeRange === 'allTime' && <LastUpdatedInfo lastUpdated={stats?.lastUpdated ?? null} locale={i18n.language} t={t} />}
        <SegmentedFilter aria-label={t('dashboard.cards.tokenStats')} value={timeRange} onValueChange={(v) => setTimeRange(v as TimeRange)}>
          <FilterOption value='allTime'>{t('dashboard.stats.all')}</FilterOption>
          <FilterOption value='thisMonth'>{t('dashboard.stats.month')}</FilterOption>
          <FilterOption value='thisWeek'>{t('dashboard.stats.week')}</FilterOption>
          <FilterOption value='thisDay'>{t('dashboard.stats.day')}</FilterOption>
        </SegmentedFilter>
      </div>
      <dl>
        {(['input', 'output', 'cached'] as const).map((field) => (
          <div key={field}>
            <dt>{t('dashboard.stats.' + field)}</dt>
            <dd title={tokens[field].toLocaleString(i18n.language)}>{formatNumber(tokens[field])}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
