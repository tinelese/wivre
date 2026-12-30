import { useState, useCallback, useMemo, useId } from 'react';
import { IconX, IconFilter } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useAnalyticsFilterStore } from '@/stores/analyticsStore';
import { useSelectedProjectId } from '@/stores/projectStore';
import { Button } from '@/components/ui/button';
import { PopoverClose } from '@/components/ui/popover';
import { DateRangePicker } from '@/components/date-range-picker';
import type { DateTimeRangeValue } from '@/utils/date-range';
import { useChannelOptions, useDirectoryOptions } from '../data/filter-options';
import { usePermissions } from '@/hooks/usePermissions';
import { dateTimeRangeToTimestamps, startOfLocalDay, timestampsToDateTimeRange } from '../utils/date-range';
import { AnalyticsFacetedFilter } from './analytics-faceted-filter';

// Formats the selected range with second precision for the trigger label.
function formatDateTimeLabel(range: DateTimeRangeValue | undefined, placeholder: string): string {
  if (!range?.from && !range?.to) return placeholder;

  const format = (day: Date, time: { hh: string; mm: string; ss: string }) => {
    const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;

    return `${date} ${time.hh}:${time.mm}:${time.ss}`;
  };

  const from = range.from ? format(range.from, range.startTime) : '...';
  const to = range.to ? format(range.to, range.endTime) : '...';

  return `${from} ~ ${to}`;
}

// Commit both inclusive bounds together. Updating one bound at a time can
// briefly issue an invalid request against the previous interval.
function setBounds(startTime: string | null, endTime: string | null) {
  useAnalyticsFilterStore.setState(({ filter }) => ({ filter: { ...filter, startTime, endTime } }));
}

interface AnalyticsFilterBarProps {
  earliestTime?: string | null;
  selected: string;
  setSelected: (preset: string) => void;
}

export function AnalyticsFilterBar({ earliestTime, selected, setSelected }: AnalyticsFilterBarProps) {
  const { t } = useTranslation();
  const filter = useAnalyticsFilterStore((state) => state.filter);
  const resetFilter = useAnalyticsFilterStore(state => state.resetFilter);
  const { hasSystemScope, apiKeyPermissions } = usePermissions();
  const project = useSelectedProjectId();
  const canFilter = hasSystemScope('read_projects') || hasSystemScope('read_users') ||
    hasSystemScope('read_channels') || (!!project && apiKeyPermissions.canRead);
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const bounds = useMemo(
    () => timestampsToDateTimeRange(filter.startTime, filter.endTime),
    [filter.startTime, filter.endTime]
  );

  const applyRange = useCallback(
    (start: Date | null, end: Date | null) => {
      setBounds(start?.toISOString() ?? null, end?.toISOString() ?? null);
    },
    []
  );

  const handleRangeChange = useCallback(
    (range: DateTimeRangeValue | undefined) => {
      // Pass the stored bounds so an untouched range keeps its milliseconds.
      const { startTime, endTime } = dateTimeRangeToTimestamps(range, bounds);

      if (startTime && endTime && new Date(startTime) > new Date(endTime)) {
        toast.error(t('analytics.filter.startAfterEndError'));

        return;
      }

      setBounds(startTime, endTime);
    },
    [bounds, t]
  );

  const setQuickRange = useCallback(
    (days: number) => {
      const now = new Date();
      const start = startOfLocalDay(now);
      start.setDate(start.getDate() - days + 1);

      applyRange(start, now);
    },
    [applyRange]
  );

  const setQuickMonth = useCallback(() => {
    const now = new Date();

    applyRange(new Date(now.getFullYear(), now.getMonth(), 1), now);
  }, [applyRange]);

  const setQuickYear = useCallback(() => {
    const now = new Date();

    applyRange(new Date(now.getFullYear(), 0, 1), now);
  }, [applyRange]);

  const setAllTime = useCallback(() => {
    if (!earliestTime) return;

    // The API returns an instant, so no client-side timezone reinterpretation.
    applyRange(new Date(earliestTime), new Date());
  }, [earliestTime, applyRange]);

  const count = [filter.projectIDs, filter.channelIDs, filter.modelIDs, filter.apiKeyIDs, filter.userIDs]
    .reduce((sum, ids) => sum + (ids?.length ?? 0), 0);
  const hasFilters = Boolean(filter.startTime || filter.endTime || count);
  const ranges = [
    ['today', () => setQuickRange(1)],
    ['last7Days', () => setQuickRange(7)],
    ['last30Days', () => setQuickRange(30)],
  ] as const;
  const calendarRanges = [
    ['thisMonth', setQuickMonth],
    ['thisYear', setQuickYear],
    ['allTime', setAllTime],
  ] as const;

  return (
    <div className='space-y-2'>
      <div className='wivre-time-row'>
        <div className='usage-ranges' role='group' aria-label={t('analytics.filter.dateRange')}>
          {ranges.map(([id, apply]) => (
            <button key={id} type='button' aria-pressed={selected === id && hasFilters}
              onClick={() => { setSelected(id); apply(); }}>
              {t('analytics.filter.' + id)}
            </button>
          ))}
        </div>
        <div className='usage-time-actions flex min-w-0 flex-wrap items-center gap-2'>
          <DateRangePicker
            className='max-w-full min-w-0'
            value={bounds.range}
            headerExtra={
              <div className='flex min-w-0 flex-wrap gap-1' role='group' aria-label={t('analytics.filter.dateRange')} data-testid='analysis-calendar-ranges'>
                {calendarRanges.map(([id, apply]) => (
                  <PopoverClose asChild key={id}>
                    <Button type='button' variant='ghost' size='sm' className='min-h-11'
                      aria-pressed={selected === id && hasFilters} disabled={id === 'allTime' && !earliestTime}
                      onClick={() => { setSelected(id); apply(); }}>
                      {t('analytics.filter.' + id)}
                    </Button>
                  </PopoverClose>
                ))}
              </div>
            }
            onChange={(range) => { setSelected(''); handleRangeChange(range); }}
            formatLabel={(range) => formatDateTimeLabel(range, t('analytics.filter.dateRangePlaceholder'))}
          />
          {canFilter && <Button variant='outline' aria-expanded={expanded} aria-controls={panelId}
            data-testid='analysis-filters' onClick={() => setExpanded((value) => !value)}>
            <IconFilter aria-hidden />{t('analytics.filter.more')}{count > 0 && <span>({count})</span>}
          </Button>}
          {hasFilters && (
            <Button variant='ghost' onClick={() => { setSelected(''); resetFilter(); }}>
              <IconX aria-hidden />{t('analytics.filter.reset')}
            </Button>
          )}
        </div>
      </div>
      <p className='text-xs leading-relaxed text-muted-foreground'>
        {t(filter.endTime ? 'analytics.filter.until' : filter.startTime ? 'analytics.filter.since' : 'analytics.filter.defaultPeriod')}
      </p>
      <div id={panelId} hidden={!expanded}>
        {expanded && canFilter && <DimensionFilters />}
      </div>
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
  return (
    <>
      {(['channel', 'model'] as const).map(kind => (
        <AnalyticsFacetedFilter key={kind} kind={kind} title={t('analytics.filter.' + kind)}
          options={query.data?.[kind] ?? []} isLoading={query.isLoading} error={query.isError}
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
