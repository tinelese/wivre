import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { IconX, IconFilter } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useAnalyticsFilterStore } from '@/stores/analyticsStore';
import { useSelectedProjectId } from '@/stores/projectStore';
import { Button } from '@/components/ui/button';
import { PopoverClose } from '@/components/ui/popover';
import { DateRangePicker, type DateTimeRangeValue } from '@/components/date-range-picker';
import { usePermissions } from '@/hooks/usePermissions';
import { isAccessDenied, useAnalyticsMetadata } from '../data/analytics';
import { useChannelOptions, useDirectoryOptions } from '../data/filter-options';
import { dateTimeRangeToTimestamps, defaultPeriod, timestampsToDateTimeRange } from '../utils/date-range';
import { AnalyticsFacetedFilter } from './analytics-faceted-filter';

const shortcuts = ['today', 'last7Days', 'last30Days'] as const;
const calendarRanges = ['thisMonth', 'thisYear', 'allTime'] as const;

function dateLabel(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function customLabel(range: DateTimeRangeValue, now: string) {
  const format = (day: Date, { hh, mm, ss }: DateTimeRangeValue['startTime']) =>
    dateLabel(day) + ' ' + [hh, mm, ss].join(':');
  const from = range.from ? format(range.from, range.startTime) : '…';
  return from + ' – ' + (range.to ? format(range.to, range.endTime) : now);
}

function useRollingDates(rolling: boolean, refresh: () => void) {
  useEffect(() => {
    if (!rolling) return;
    let timer: number;
    const schedule = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      refresh();
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(schedule, Math.max(1, midnight.getTime() - Date.now()));
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [rolling, refresh]);
}

export function AnalyticsFilterBar({ timezone, currencyCode }: { timezone?: string; currencyCode?: string }) {
  const { t } = useTranslation();
  const { filter, period, selectDates, selectPeriod, selectAllTime, resetFilter, refreshPeriod } = useAnalyticsFilterStore();
  useRollingDates(period !== 'custom' && period !== 'allTime', refreshPeriod);
  const { hasSystemScope, apiKeyPermissions } = usePermissions();
  const project = useSelectedProjectId();
  const canFilter = hasSystemScope('read_projects') || hasSystemScope('read_users') ||
    hasSystemScope('read_channels') || (!!project && apiKeyPermissions.canRead);
  const [expanded, setExpanded] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const metadata = useAnalyticsMetadata(calendarOpen);
  const earliest = metadata.isError ? undefined : metadata.data?.earliestActivityTime ?? metadata.data?.earliestTime;
  const panelId = useId();
  const defaultShortcut = useRef<HTMLButtonElement>(null);
  const bounds = useMemo(() => timestampsToDateTimeRange(filter.startTime, filter.endTime), [filter.startTime, filter.endTime]);

  function handleRangeChange(range: DateTimeRangeValue | undefined) {
    const { startTime, endTime } = dateTimeRangeToTimestamps(range, bounds);
    if (startTime && endTime && new Date(startTime) > new Date(endTime)) {
      toast.error(t('analytics.filter.startAfterEndError'));
      return;
    }
    selectDates(startTime, endTime);
  }

  const count = [filter.projectIDs, filter.channelIDs, filter.modelIDs, filter.apiKeyIDs, filter.userIDs]
    .reduce((sum, ids) => sum + (ids?.length ?? 0), 0);
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const showZones = timezone && timezone !== local;
  const periodLabel = period === 'custom' ? t('analytics.filter.dateRange') :
    calendarRanges.some(id => period === id) ? t('analytics.filter.' + period) : t('analytics.filter.dateRangePlaceholder');

  return (
    <div className='usage-filter-bar'>
      <div className='wivre-time-row'>
        <div className='usage-ranges' role='group' aria-label={t('analytics.filter.dateRange')}>
          {shortcuts.map(id => (
            <button key={id} type='button' ref={id === defaultPeriod ? defaultShortcut : undefined}
              data-testid={'analysis-range-' + id} aria-pressed={period === id}
              onClick={() => selectPeriod(id)}>{t('analytics.filter.' + id)}</button>
          ))}
        </div>
        <div className='usage-time-actions flex min-w-0 flex-wrap items-center gap-2' data-period={period}>
          <DateRangePicker
            className='max-w-full min-w-0'
            value={bounds.range}
            onOpenChange={setCalendarOpen}
            headerExtra={
              <div className='min-w-0 space-y-1'>
                <div className='flex min-w-0 flex-wrap gap-1' role='group' aria-label={t('analytics.filter.dateRange')}
                  data-testid='analysis-calendar-ranges' aria-busy={metadata.isLoading}>
                  {calendarRanges.map(id => (
                    <PopoverClose asChild key={id}>
                      <Button type='button' variant='ghost' size='sm' className='min-h-11'
                        aria-pressed={period === id} disabled={id === 'allTime' && !earliest}
                        onClick={() => {
                          if (id !== 'allTime') selectPeriod(id);
                          else if (earliest) selectAllTime(earliest);
                        }}>
                        {t('analytics.filter.' + id)}
                      </Button>
                    </PopoverClose>
                  ))}
                </div>
                <p className='px-1 text-xs text-muted-foreground'>{t('analytics.filter.cutoffHint')}</p>
                {metadata.isSuccess && !earliest && <p role='status' className='px-1 text-xs text-muted-foreground'>
                  {t('analytics.filter.noActivity')}
                </p>}
                {metadata.isError && (isAccessDenied(metadata.error)
                  ? <p role='alert' className='px-1 text-xs'>{t('common.errors.forbidden')}</p>
                  : <Button variant='ghost' size='sm' onClick={() => void metadata.refetch()}>
                    {t('analytics.filter.retryEarliest')}
                  </Button>)}
              </div>
            }
            onChange={handleRangeChange}
            formatLabel={range => period === 'custom' && range ? customLabel(range, t('analytics.filter.now')) : periodLabel}
          />
          {canFilter && <Button variant='outline' aria-expanded={expanded} aria-controls={panelId}
            data-testid='analysis-filters' onClick={() => setExpanded(value => !value)}>
            <IconFilter aria-hidden /><span>{t('analytics.filter.more')}</span>{count > 0 && <span>({count})</span>}
          </Button>}
          {(period !== defaultPeriod || count > 0) && (
            <Button variant='ghost' className='usage-reset' data-testid='analysis-reset' aria-label={t('analytics.filter.reset')}
              title={t('analytics.filter.reset')} onClick={() => {
                resetFilter();
                defaultShortcut.current?.focus({ preventScroll: true });
              }}>
              <IconX aria-hidden /><span>{t('analytics.filter.reset')}</span>
            </Button>
          )}
        </div>
      </div>
      <div id={panelId} className='usage-filter-panel' hidden={!expanded}>
        {expanded && canFilter && <DimensionFilters />}
      </div>
      <p className='usage-units' data-testid='analytics-units'>
        <span>{filter.endTime ? t('analytics.filter.fixed') :
          t('analytics.filter.live', { date: bounds.range?.from ? dateLabel(bounds.range.from) : '—' })}</span>
        <span>{showZones ? t('analytics.overview.units', { local, timezone }) : local}</span>
        <span>{currencyCode || t('analytics.currencyUnknown')}</span>
      </p>
    </div>
  );
}

function DirectoryFilter({ kind, selected = [], change, projectId }: {
  kind: 'apiKey' | 'project' | 'user';
  selected?: string[];
  change: (next: string[]) => void;
  projectId?: string;
}) {
  const { t } = useTranslation();
  const options = useDirectoryOptions(kind, selected, projectId);
  return (
    <AnalyticsFacetedFilter kind={kind} title={t(kind === 'apiKey' ? 'analytics.filter.projectKey' : 'analytics.filter.' + kind)}
      selectedValues={selected} onSelectedValuesChange={change} {...options} />
  );
}

function ChannelFilters() {
  const { t } = useTranslation();
  const { filter, setChannelIDs, setModelIDs } = useAnalyticsFilterStore();
  const [active, setActive] = useState<'channel' | 'model'>();
  const query = useChannelOptions(!!active || !!filter.channelIDs?.length || !!filter.modelIDs?.length);
  const forbidden = isAccessDenied(query.error);
  return (
    <>
      {(['channel', 'model'] as const).map(kind => (
        <AnalyticsFacetedFilter key={kind} kind={kind} title={t('analytics.filter.' + kind)}
          options={forbidden ? [] : query.data?.[kind] ?? []} isLoading={query.isLoading}
          error={query.isError} forbidden={forbidden}
          retry={() => void query.refetch()}
          selectedValues={(kind === 'channel' ? filter.channelIDs : filter.modelIDs) ?? []}
          onSelectedValuesChange={kind === 'channel' ? setChannelIDs : setModelIDs}
          onOpenChange={open => setActive(previous => open ? kind : previous === kind ? undefined : previous)} />
      ))}
    </>
  );
}

// Mount authorized option sources only. Empty pickers do no work until opened.
function DimensionFilters() {
  const { filter, setProjectIDs, setAPIKeyIDs, setUserIDs } = useAnalyticsFilterStore();
  const { hasSystemScope, apiKeyPermissions } = usePermissions();
  const project = useSelectedProjectId();
  return (
    <div className='flex min-w-0 flex-wrap items-center gap-2'>
      {hasSystemScope('read_projects') && <DirectoryFilter kind='project' selected={filter.projectIDs} change={setProjectIDs} />}
      {hasSystemScope('read_channels') && <ChannelFilters />}
      {project && apiKeyPermissions.canRead && (
        <DirectoryFilter kind='apiKey' projectId={project} selected={filter.apiKeyIDs} change={setAPIKeyIDs} />
      )}
      {hasSystemScope('read_users') && <DirectoryFilter kind='user' selected={filter.userIDs} change={setUserIDs} />}
    </div>
  );
}
