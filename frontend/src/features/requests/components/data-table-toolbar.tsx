import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Table } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, Filter, RefreshCw, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSelectedProjectId } from '@/stores/projectStore';
import { DEFAULT_END_TIME, DEFAULT_START_TIME, isSameTime, type DateTimeRangeValue } from '@/utils/date-range';
import type { AutoRefreshInterval } from '@/hooks/use-auto-refresh-interval';
import { useDebounce } from '@/hooks/use-debounce';
import { useIsMobile } from '@/hooks/use-mobile';
import { useRequestPermissions } from '@/hooks/useRequestPermissions';
import { StatusChoices } from '@/components/layout/status-choices';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { AutoRefreshControl } from '@/components/auto-refresh-control';
import { DataTableColumnOrderDialog } from '@/components/data-table-column-order-dialog';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { DateRangePicker } from '@/components/date-range-picker';
import { formatRange, timeToString } from '@/components/date-range-picker/utils';
import { useApiKeyOptions, useApiKeyOptionsByIDs } from '@/features/apikeys/data';
import { useAllChannelSummarys } from '@/features/channels/data/channels';
import { REQUEST_STATUS_FILTER_RETRIED } from '../utils/request-filters';
import { DataTableViewOptions } from './data-table-view-options';
import { MetricColorDialog } from './metric-color-dialog';
import { MODEL_ID_COLUMN } from './requests-columns';

interface DataTableToolbarProps<TData> {
  table: Table<TData>;
  dateRange?: DateTimeRangeValue;
  onDateRangeChange: (range: DateTimeRangeValue | undefined) => void;
  onResetFilters: () => void;
  onRefresh: () => void | Promise<unknown>;
  showRefresh: boolean;
  autoRefreshInterval: AutoRefreshInterval;
  onAutoRefreshIntervalChange: (interval: AutoRefreshInterval) => void;
  getColumnLabel: (columnId: string) => string;
}

function dateRangeLabel(range: DateTimeRangeValue, language: string) {
  if (isSameTime(range.startTime, DEFAULT_START_TIME) && isSameTime(range.endTime, DEFAULT_END_TIME)) {
    return formatRange(range.from, range.to, '', language);
  }
  const date = new Intl.DateTimeFormat(language, { dateStyle: 'short' });
  const from = range.from ? [date.format(range.from), timeToString(range.startTime)].join(' ') : '…';
  const to = range.to ? [date.format(range.to), timeToString(range.endTime)].join(' ') : '…';
  return [from, to].join(' – ');
}

function ArchiveToggle({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div
      className='flex items-center gap-2 px-2 py-1.5'
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <Checkbox id={id} checked={checked} onCheckedChange={(checked) => onChange(checked === true)} />
      <label htmlFor={id} className='cursor-pointer text-sm'>{t('common.showArchived')}</label>
    </div>
  );
}

export function DataTableToolbar<TData>({
  table,
  dateRange,
  onDateRangeChange,
  onResetFilters,
  onRefresh,
  showRefresh,
  autoRefreshInterval,
  onAutoRefreshIntervalChange,
  getColumnLabel,
}: DataTableToolbarProps<TData>) {
  const { t, i18n } = useTranslation();
  const mobile = useIsMobile();
  const filterPanelId = useId();
  const filterButton = useRef<HTMLButtonElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [columnOrderOpen, setColumnOrderOpen] = useState(false);
  const [metricColorOpen, setMetricColorOpen] = useState(false);
  const [showArchivedApiKeys, setShowArchivedApiKeys] = useState(false);
  const [showArchivedChannels, setShowArchivedChannels] = useState(false);
  const [apiKeySearch, setApiKeySearch] = useState('');
  const debouncedApiKeySearch = useDebounce(apiKeySearch, 300);

  const { columnFilters, sorting } = table.getState();
  const selectedValues = (id: string) => (columnFilters.find((filter) => filter.id === id)?.value as string[] | undefined) ?? [];
  const selectedStatuses = selectedValues('status');
  const selectedSources = selectedValues('source');
  const selectedChannels = selectedValues('channel');
  const selectedApiKeyIDs = selectedValues('caller');
  const hasDateRange = !!dateRange?.from || !!dateRange?.to;
  const rangeLabel = dateRange && hasDateRange ? dateRangeLabel(dateRange, i18n.language) : '';
  const activeFilterCount = columnFilters.filter(({ id }) => id !== MODEL_ID_COLUMN).length + Number(hasDateRange);

  // Debounce the router write too. Composition text remains local until IME
  // confirmation, and Enter applies the current draft immediately.
  const modelID = (table.getColumn(MODEL_ID_COLUMN)?.getFilterValue() as string | undefined) ?? '';
  const [draft, setDraft] = useState(modelID);
  const [composing, setComposing] = useState(false);
  useEffect(() => setDraft(modelID), [modelID]);
  useEffect(() => {
    const value = draft.trim();
    if (composing || value === modelID) return;
    const timer = window.setTimeout(() => table.getColumn(MODEL_ID_COLUMN)?.setFilterValue(value || undefined), 300);
    return () => window.clearTimeout(timer);
  }, [draft, composing, modelID, table]);

  const reset = () => {
    setDraft('');
    setApiKeySearch('');
    onResetFilters();
    setFiltersOpen(false);
    filterButton.current?.focus();
  };

  const { canViewApiKeys, canViewChannels } = useRequestPermissions();
  const selectedProjectId = useSelectedProjectId();
  const { data: channelsData, isFetching: isFetchingChannels } = useAllChannelSummarys(selectedProjectId, {
    enabled: canViewChannels && (filtersOpen || selectedChannels.length > 0),
    includeArchived: showArchivedChannels,
  });
  const {
    data: apiKeysData,
    isFetching: isFetchingApiKeyOptions,
    fetchNextPage: fetchNextApiKeyPage,
    hasNextPage: hasNextApiKeyPage,
    isFetchingNextPage: isFetchingNextApiKeyPage,
  } = useApiKeyOptions({
    search: debouncedApiKeySearch,
    includeArchived: showArchivedApiKeys,
    enabled: canViewApiKeys && filtersOpen,
  });
  const { data: selectedApiKeysData, isFetching: isFetchingSelectedApiKeys } = useApiKeyOptionsByIDs(selectedApiKeyIDs, {
    enabled: canViewApiKeys && selectedApiKeyIDs.length > 0,
  });

  const channelOptions = useMemo(() => {
    if (!canViewChannels || !channelsData?.edges) return [];
    return channelsData.edges.map(({ node }) => ({ value: node.id, label: node.name }));
  }, [canViewChannels, channelsData]);

  const apiKeyOptions = useMemo(() => {
    if (!canViewApiKeys) return [];
    const options = new Map<string, { value: string; label: string }>();
    for (const { node } of selectedApiKeysData?.edges ?? []) {
      options.set(node.id, { value: node.id, label: node.name });
    }
    for (const page of apiKeysData?.pages ?? []) {
      for (const { node } of page.edges) options.set(node.id, { value: node.id, label: node.name });
    }
    return Array.from(options.values());
  }, [canViewApiKeys, apiKeysData, selectedApiKeysData]);

  // Only remove IDs explicitly confirmed archived. A page of search results
  // cannot establish that an unlisted selection was archived.
  const pruneArchived = (id: 'channel' | 'caller', options: { id: string; status?: string | null }[]) => {
    const archived = new Set(options.filter((item) => item.status === 'archived').map((item) => item.id));
    const current = selectedValues(id);
    const next = current.filter((item) => !archived.has(item));
    if (next.length !== current.length) table.getColumn(id)?.setFilterValue(next.length ? next : undefined);
  };

  const requestStatuses = [
    { value: 'pending', label: t('requests.status.pending') },
    { value: 'processing', label: t('requests.status.processing') },
    { value: 'completed', label: t('requests.status.completed') },
    { value: 'failed', label: t('requests.status.failed') },
    { value: 'canceled', label: t('requests.status.canceled') },
    { value: REQUEST_STATUS_FILTER_RETRIED, label: t('requests.status.retried') },
  ];
  const requestSources = [
    { value: 'api', label: t('requests.source.api') },
    { value: 'playground', label: t('requests.source.playground') },
    { value: 'test', label: t('requests.source.test') },
  ];
  const quickChoices = [
    { id: 'all', label: t('requests.filters.all') },
    { id: 'completed', label: t('requests.status.completed'), tone: 'good' as const },
    { id: 'failed', label: t('requests.status.failed'), tone: 'error' as const },
    { id: REQUEST_STATUS_FILTER_RETRIED, label: t('requests.status.retried'), tone: 'warning' as const },
  ];
  const status = table.getColumn('status');
  const hasQuickStatus = selectedStatuses.length === 1 && quickChoices.some(({ id }) => id === selectedStatuses[0]);
  const groups = [
    { id: 'status', label: t('requests.filters.status'), values: hasQuickStatus ? [] : selectedStatuses, options: requestStatuses },
    { id: 'source', label: t('requests.filters.source'), values: selectedSources, options: requestSources },
    { id: 'channel', label: t('requests.filters.channel'), values: selectedChannels, options: channelOptions },
    { id: 'caller', label: t('requests.filters.apiKey'), values: selectedApiKeyIDs, options: apiKeyOptions },
  ].filter(({ values }) => values.length);
  const sort = sorting[0];

  const filters = (
    <div className='request-log-facets'>
      <DataTableFacetedFilter column={status} title={t('requests.filters.status')} options={requestStatuses} />
      <DataTableFacetedFilter column={table.getColumn('source')} title={t('requests.filters.source')} options={requestSources} />
      {canViewChannels && table.getColumn('channel') && (
        <DataTableFacetedFilter
          column={table.getColumn('channel')}
          title={t('requests.filters.channel')}
          options={channelOptions}
          isLoading={isFetchingChannels}
          footer={<ArchiveToggle checked={showArchivedChannels} onChange={(checked) => {
            setShowArchivedChannels(checked);
            if (!checked) pruneArchived('channel', channelsData?.edges.map(({ node }) => node) ?? []);
          }} />}
        />
      )}
      {canViewApiKeys && (
        <DataTableFacetedFilter
          column={table.getColumn('caller')}
          title={t('requests.filters.apiKey')}
          options={apiKeyOptions}
          searchValue={apiKeySearch}
          onSearchValueChange={setApiKeySearch}
          isLoading={isFetchingApiKeyOptions || isFetchingSelectedApiKeys}
          hasMore={!!hasNextApiKeyPage}
          isLoadingMore={isFetchingNextApiKeyPage}
          onLoadMore={fetchNextApiKeyPage}
          footer={<ArchiveToggle checked={showArchivedApiKeys} onChange={(checked) => {
            setShowArchivedApiKeys(checked);
            if (!checked) pruneArchived('caller', [
              ...(selectedApiKeysData?.edges.map(({ node }) => node) ?? []),
              ...(apiKeysData?.pages.flatMap((page) => page.edges.map(({ node }) => node)) ?? []),
            ]);
          }} />}
        />
      )}
      <DateRangePicker
        value={dateRange}
        formatLabel={() => rangeLabel || t('common.filters.dateRange')}
        onChange={(range) => {
          onDateRangeChange(range);
          if (mobile) setFiltersOpen(false);
        }}
      />
      {(activeFilterCount > 0 || draft) && (
        <Button variant='ghost' onClick={reset}><X aria-hidden />{t('common.clearFilters')}</Button>
      )}
    </div>
  );

  return (
    <div className='wivre-list-bar request-log-toolbar'>
      <div className='request-log-controls'>
        <StatusChoices
          testId='request-status-filters'
          label={t('requests.filters.status')}
          current={selectedStatuses.length ? selectedStatuses : 'all'}
          onChange={(id) => status?.setFilterValue(id === 'all' ? undefined : [id])}
          choices={quickChoices}
        />
        <div className='request-log-search'>
          <Search aria-hidden />
          <Input
            type='search'
            data-testid='request-search'
            aria-label={t('requests.filters.filterModelId')}
            placeholder={t('requests.filters.filterModelId')}
            value={draft}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={() => setComposing(false)}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || composing) return;
              if (event.key === 'Enter' || event.key === 'Escape') {
                event.preventDefault();
                const value = event.key === 'Escape' ? '' : draft.trim();
                setDraft(value);
                if (value !== modelID) table.getColumn(MODEL_ID_COLUMN)?.setFilterValue(value || undefined);
              }
            }}
          />
        </div>
        <div className='request-log-actions'>
          <Button
            type='button'
            ref={filterButton}
            variant='outline'
            aria-label={activeFilterCount
              ? [t('common.filters.title'), t('common.filters.activeCount', { count: activeFilterCount })].join(' · ')
              : t('common.filters.title')}
            aria-expanded={filtersOpen}
            aria-controls={filtersOpen ? filterPanelId : undefined}
            data-testid='request-filters'
            onClick={() => setFiltersOpen(!filtersOpen)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setFiltersOpen(false);
            }}
          >
            <Filter aria-hidden /><span className='request-log-filter-label'>{t('common.filters.title')}</span>
            {activeFilterCount > 0 && (
              <span className='request-log-filter-count' aria-hidden>
                {activeFilterCount}
              </span>
            )}
          </Button>
          <DataTableViewOptions
            table={table}
            getColumnLabel={getColumnLabel}
            onReorder={() => setColumnOrderOpen(true)}
            onMetricColors={() => setMetricColorOpen(true)}
          />
          {showRefresh ? (
            <AutoRefreshControl
              className='request-log-refresh'
              interval={autoRefreshInterval}
              onIntervalChange={onAutoRefreshIntervalChange}
              onRefresh={onRefresh}
            />
          ) : (
            <Button variant='outline' onClick={onRefresh}><RefreshCw aria-hidden />{t('common.refresh')}</Button>
          )}
        </div>
      </div>
      {mobile ? (
        <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
          <SheetContent
            id={filterPanelId}
            side='bottom'
            className='request-log-filter-sheet max-h-[85dvh] overflow-y-auto p-4'
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => { event.preventDefault(); filterButton.current?.focus(); }}
          >
            <SheetHeader className='px-0 py-1 pe-12'><SheetTitle>{t('common.filters.title')}</SheetTitle></SheetHeader>
            {filters}
            <Button variant='outline' onClick={() => setFiltersOpen(false)}>{t('common.close')}</Button>
          </SheetContent>
        </Sheet>
      ) : filtersOpen && (
        <div
          id={filterPanelId}
          role='group'
          aria-label={t('common.filters.title')}
          className='request-log-filter-panel'
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
            event.preventDefault();
            setFiltersOpen(false);
            filterButton.current?.focus();
          }}
        >
          {filters}
        </div>
      )}
      {(groups.length > 0 || hasDateRange || sort) && (
        <div className='request-log-applied'>
          {sort && (
            <button
              type='button'
              onClick={() => table.resetSorting()}
              title={t('common.filters.reset')}
              aria-label={[t('common.filters.reset'), getColumnLabel(sort.id), t(sort.desc ? 'common.sort.descending' : 'common.sort.ascending')].join(' · ')}
            >
              {sort.desc ? <ArrowDown aria-hidden /> : <ArrowUp aria-hidden />}
              <span>{t('requests.list.sortPage', { field: getColumnLabel(sort.id) })}</span>
              <X aria-hidden />
            </button>
          )}
          {groups.map(({ id, label, values, options }) => {
            const selected = options.filter(({ value }) => values.includes(value)).map((option) => option.label);
            const summary = selected.length === values.length && values.length <= 2
              ? selected.join(' · ') : t('common.selectedItems', { count: values.length });
            const name = label + ' · ' + summary;
            return (
              <button
                type='button'
                key={id}
                title={name}
                aria-label={t('requests.list.removeFilter', { filter: name })}
                onClick={() => table.setColumnFilters((current) => current.filter((filter) => filter.id !== id))}
              >
                <span>{name}</span><X aria-hidden />
              </button>
            );
          })}
          {hasDateRange && (
            <button
              type='button'
              title={rangeLabel}
              aria-label={t('requests.list.removeFilter', { filter: rangeLabel })}
              onClick={() => onDateRangeChange(undefined)}
            >
              <span>{rangeLabel}</span><X aria-hidden />
            </button>
          )}
          {activeFilterCount > 0 && !filtersOpen && (
            <Button variant='ghost' size='sm' onClick={reset}>{t('common.clearFilters')}</Button>
          )}
        </div>
      )}
      {columnOrderOpen && (
        <DataTableColumnOrderDialog
          table={table}
          open={columnOrderOpen}
          onOpenChange={setColumnOrderOpen}
          getColumnLabel={getColumnLabel}
        />
      )}
      {metricColorOpen && <MetricColorDialog open={metricColorOpen} onOpenChange={setMetricColorOpen} />}
    </div>
  );
}
