import { displayCost } from '@/utils/recorded-cost';
import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FilterOption, SegmentedFilter } from '@/components/ui/segmented-filter';

import { Skeleton } from '@/components/ui/skeleton';
function formatExactNumber(value: number): string {
  return Math.round(value).toLocaleString();
}
import { useGeneralSettings } from '@/features/system/data/system';
import type { AnalyticsDimensionStat } from '../data/analytics';

type Dimension = 'channel' | 'model' | 'apiKey' | 'user';

interface DimensionDetailTableProps {
  channelStats: AnalyticsDimensionStat[];
  modelStats: AnalyticsDimensionStat[];
  apiKeyStats: AnalyticsDimensionStat[];
  userStats: AnalyticsDimensionStat[];
  isLoading: boolean;
}

export function DimensionDetailTable({
  channelStats,
  modelStats,
  apiKeyStats,
  userStats,
  isLoading,
}: DimensionDetailTableProps) {
  const { t, i18n } = useTranslation();
  const [dimension, setDimension] = useState<Dimension>('channel');
  const { data: generalSettings } = useGeneralSettings();

  const currencyCode = generalSettings?.currencyCode || 'USD';
  const locale = i18n.language.startsWith('zh') ? 'zh-CN' : 'en-US';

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

  const dimensionData: Record<Dimension, AnalyticsDimensionStat[]> = {
    channel: channelStats,
    model: modelStats,
    apiKey: apiKeyStats,
    user: userStats,
  };

  const currentData = dimensionData[dimension] || [];

  if (isLoading) {
    return (
      <Card className='hover-card'>
        <CardHeader>
          <Skeleton className='h-6 w-[200px]' />
        </CardHeader>
        <CardContent>
          <Skeleton className='h-[300px] w-full' />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className='hover-card'>
      <CardHeader className='flex min-w-0 flex-wrap items-center justify-between gap-3 px-3 sm:px-6'>
        <CardTitle>{t('analytics.table.title')}</CardTitle>
        <SegmentedFilter aria-label={t('analytics.table.title')} value={dimension} onValueChange={(v) => setDimension(v as Dimension)} className='flex-wrap'>
          <FilterOption value='channel' className='min-h-9 text-xs'>
            {t('analytics.table.channel')}
          </FilterOption>
          <FilterOption value='model' className='min-h-9 text-xs'>
            {t('analytics.table.model')}
          </FilterOption>
          <FilterOption value='apiKey' className='min-h-9 text-xs'>
            {t('analytics.table.apiKey')}
          </FilterOption>
          <FilterOption value='user' className='min-h-9 text-xs'>
            {t('analytics.table.user')}
          </FilterOption>
        </SegmentedFilter>
      </CardHeader>
      <CardContent>
        {currentData.length === 0 ? (
          <div className='flex h-[200px] items-center justify-center text-sm text-muted-foreground'>
            {t('analytics.table.noData')}
          </div>
        ) : (
          <div className='overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring' tabIndex={0} role='region' aria-label={t('analytics.table.title')}>
            <table className='w-full min-w-[1100px] table-fixed caption-bottom text-sm'>
              <colgroup>
                <col className='w-[20%]' />
                <col className='w-[8%]' />
                <col className='w-[8%]' />
                <col className='w-[8%]' />
                <col className='w-[8%]' />
                <col className='w-[8%]' />
                <col className='w-[8%]' />
                <col className='w-[8%]' />
                <col className='w-[8%]' />
                <col className='w-[8%]' />
                <col className='w-[8%]' />
              </colgroup>
              <thead className='[&_tr]:border-b'>
                <tr className='border-b transition-colors hover:bg-muted/50'>
                  <th className='sticky left-0 z-10 bg-card px-4 py-2 text-left text-xs font-medium text-muted-foreground'>{t('analytics.table.name')}</th>
                  <th className='px-4 py-2 text-right text-xs font-medium text-muted-foreground'>{t('analytics.table.totalTokens')}</th>
                  <th className='px-4 py-2 text-right text-xs font-medium text-muted-foreground'>{t('analytics.table.inputTokens')}</th>
                  <th className='px-4 py-2 text-right text-xs font-medium text-muted-foreground'>{t('analytics.table.cachedTokens')}</th>
                  <th className='px-4 py-2 text-right text-xs font-medium text-muted-foreground'>{t('analytics.table.uncachedTokens')}</th>
                  <th className='px-4 py-2 text-right text-xs font-medium text-muted-foreground'>{t('analytics.table.outputTokens')}</th>
                  <th className='px-4 py-2 text-right text-xs font-medium text-muted-foreground'>{t('analytics.table.cacheHitRate')}</th>
                  <th className='px-4 py-2 text-right text-xs font-medium text-muted-foreground'>{t('analytics.table.requests')}</th>
                  <th className='px-4 py-2 text-right text-xs font-medium text-muted-foreground'>{t('analytics.table.tokensPerSecond')}</th>
                  <th className='px-4 py-2 text-right text-xs font-medium text-muted-foreground'>{t('analytics.table.ttft')}</th>
                  <th className='px-4 py-2 text-right text-xs font-medium text-muted-foreground'>{t('analytics.table.cost')}</th>
                </tr>
              </thead>
              <tbody className='[&_tr:last-child]:border-0'>
                {currentData.map((item) => (
                  <tr key={item.id} className='border-b transition-colors hover:bg-muted/50'>
                    <td className='sticky left-0 z-10 truncate bg-card px-4 py-2 text-sm font-medium'>{item.name}</td>
                    <td className='whitespace-nowrap px-4 py-2 text-right text-sm font-medium tabular-nums'>{formatExactNumber(item.totalTokens)}</td>
                    <td className='whitespace-nowrap px-4 py-2 text-right text-sm tabular-nums'>{formatExactNumber(item.inputTokens)}</td>
                    <td className='whitespace-nowrap px-4 py-2 text-right text-sm tabular-nums'>{formatExactNumber(item.cachedInputTokens)}</td>
                    <td className='whitespace-nowrap px-4 py-2 text-right text-sm tabular-nums'>{formatExactNumber(item.inputTokens - item.cachedInputTokens)}</td>
                    <td className='whitespace-nowrap px-4 py-2 text-right text-sm tabular-nums'>{formatExactNumber(item.outputTokens)}</td>
                    <td className='whitespace-nowrap px-4 py-2 text-right text-sm tabular-nums'>
                      {item.inputTokens > 0 ? ((item.cachedInputTokens / item.inputTokens) * 100).toFixed(1) : '0'}%
                    </td>
                    <td className='whitespace-nowrap px-4 py-2 text-right text-sm tabular-nums'>{formatExactNumber(item.requestCount)}</td>
                    <td className='whitespace-nowrap px-4 py-2 text-right text-sm tabular-nums'>
                      {item.tokensPerSecond == null ? '—' : item.tokensPerSecond.toFixed(2)}
                    </td>
                    <td className='whitespace-nowrap px-4 py-2 text-right text-sm tabular-nums'>
                      {item.ttftMs == null ? '—' : Math.round(item.ttftMs).toLocaleString()}
                    </td>
                    <td className='whitespace-nowrap px-4 py-2 text-right text-sm tabular-nums'>{displayCost(item.cost, item.pricedRecords, item.requestCount, formatCurrency, t)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
