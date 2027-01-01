import { displayCost } from '@/utils/recorded-cost';
import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { StatusChoices } from '@/components/layout/status-choices';
import { Skeleton } from '@/components/ui/skeleton';
import { Main } from '@/components/layout/main';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { DateRangePicker, type DateTimeRangeValue } from '@/components/date-range-picker';
import { buildDateRangeWhereClause } from '@/utils/date-range';
import { formatNumber } from '@/utils/format-number';
import { useGeneralSettings } from '@/features/system/data/system';
import { useUsageStatsByUser } from '@/features/dashboard/data/dashboard';
import { Input } from '@/components/ui/input';
export default function UsageStatisticsPage() {
  const { t, i18n } = useTranslation();
  const [dateRange, setDateRange] = useState<DateTimeRangeValue | undefined>();
  const [searchTerm, setSearchTerm] = useState('');

  const timeWindowParam = useMemo(() => {
    if (!dateRange) return undefined;
    const where = buildDateRangeWhereClause(dateRange);
    if (!where.createdAtGTE && !where.createdAtLTE) return undefined;
    const fromStr = where.createdAtGTE || new Date(0).toISOString();
    const toStr = where.createdAtLTE || new Date().toISOString();
    return `custom:${fromStr},${toStr}`;
  }, [dateRange]);

  const { data, isLoading, isFetching, error, refetch } = useUsageStatsByUser(timeWindowParam);
  const { data: generalSettings, isLoading: isSettingsLoading } = useGeneralSettings();

  const currencyCode = generalSettings?.currencyCode || 'USD';
  const locale = i18n.language === 'zh' ? 'zh-CN' : i18n.language === 'en' ? 'en-US' : i18n.language;

  const formatCurrency = (val: number) =>
    t('currencies.format', {
      val,
      currency: currencyCode,
      locale,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const [metric, setMetric] = useState('records');
  const members = useMemo(() => {
    const term = searchTerm.trim().toLocaleLowerCase();
    const weight = (row: NonNullable<typeof data>[number]) =>
      metric === 'tokens' ? row.totalTokens : metric === 'cost' ? (row.pricedRecords ? row.totalCost : -Infinity) : row.requestCount;
    return (data ?? []).filter(row => row.userName.toLocaleLowerCase().includes(term))
      .sort((a, b) => weight(b) - weight(a) || a.userName.localeCompare(b.userName, locale));
  }, [data, metric, searchTerm, locale]);
  const labels = [
    { id: 'records', label: t('dashboard.stats.requestCount') },
    { id: 'tokens', label: t('dashboard.stats.tokenCount') },
    { id: 'cost', label: t('usageCost.known') },
  ];

  return (
    <>
      <PageHeader title={t('sidebar.items.usageStats')} description={t('usageStats.description')} />
      <Main fixed className='flex flex-col'>
        <div className='wivre-list-bar wivre-catalog-tools'>
          <div className='wivre-quick-row'>
            <StatusChoices label={t('wivre.rankBy')} testId='usage-rank' current={metric} onChange={setMetric} choices={labels} />
            <div className='wivre-search-tools flex-wrap'>
              <label className='wivre-list-search min-w-0 basis-36'>
                <Search aria-hidden='true' />
                <Input type='search' aria-label={t('wivre.findMember')} placeholder={t('wivre.findMember')}
                  value={searchTerm} onChange={event => setSearchTerm(event.target.value)} />
              </label>
              <DateRangePicker value={dateRange} onChange={setDateRange} className='min-w-0 max-w-full' />
              {dateRange && <Button variant='ghost' onClick={() => setDateRange(undefined)}>{t('common.filters.reset')}</Button>}
            </div>
          </div>
        </div>
        <section className='min-h-0 flex-1 overflow-auto' aria-busy={isFetching} data-testid='member-usage'>
          <p className='text-muted-foreground mb-3 text-sm'>{t('wivre.usageUnits', {
            currency: currencyCode, zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          })}</p>
          {error ? (
            <div role='alert' className='wivre-directory-note'>
              <p>{t('common.errors.loadFailed')}</p>
              <Button variant='outline' onClick={() => void refetch()}>{t('common.buttons.retry')}</Button>
            </div>
          ) : isLoading || isSettingsLoading ? <Skeleton className='h-32 rounded-2xl' /> :
            !members.length ? <p role='status'>{t(searchTerm ? 'common.noResults' : 'dashboard.charts.noUserData')}</p> : (
              <ol className='grid gap-3'>
                {members.map((row, index) => (
                  <li key={row.userId} className='wivre-member-line'>
                    <div className='flex min-w-0 items-center gap-3'>
                      <span className='bg-accent text-accent-foreground grid size-9 shrink-0 place-items-center rounded-xl tabular-nums'>{index + 1}</span>
                      <strong className='[overflow-wrap:anywhere]'>{row.userName}</strong>
                    </div>
                    <dl>
                      {labels.map(({ id, label }) => (
                        <div key={id} data-active={metric === id}>
                          <dt>{label}</dt>
                          <dd>{id === 'records' ? formatNumber(row.requestCount) : id === 'tokens' ? formatNumber(row.totalTokens) :
                            displayCost(row.totalCost, row.pricedRecords, row.requestCount, formatCurrency, t)}</dd>
                        </div>
                      ))}
                    </dl>
                    <small>{t('usageCost.coverage', { priced: row.pricedRecords, total: row.requestCount })}</small>
                  </li>
                ))}
              </ol>
            )}
        </section>
      </Main>
    </>
  );
}
