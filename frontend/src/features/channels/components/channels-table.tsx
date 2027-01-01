import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Plus, PackageOpen, ArrowUpRight } from 'lucide-react';
import { Link, useLocation } from '@tanstack/react-router';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { usePermissions } from '@/hooks/usePermissions';
import { SelectionBar } from '@/components/layout/record-list';
import { instanceKey } from '../../../lib/app-path.ts';

import React, { useState, useEffect, useMemo, useCallback, useLayoutEffect, useRef } from 'react';
import {
  ColumnDef,
  ColumnFiltersState,
  ExpandedState,
  RowData,
  RowSelectionState,
  SortingState,
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  getFilteredRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  IconArchive,
  IconBan,
  IconCheck,
  IconFlask,
  IconTag,
  IconTrash,
  IconTemplate,
  IconX,
  IconEraser,
  IconShieldOff,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { ServerSidePagination } from '@/components/server-side-pagination';
import { useChannels } from '../context/channels-context';
import { useBulkEnableChannels, useChannelTypes, useBulkDisableChannels, type ChannelListColumnVisibility } from '../data/channels';
import { Channel, ChannelConnection } from '../data/schema';
import { ChannelExpandedRow } from './channel-expanded-row';
import { DataTableToolbar } from './data-table-toolbar';
import { ChannelListEdits } from './channel-inline-cell';
import { channelColumnOrder, channelListLayout, type ChannelListField } from './channel-list-layout';

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    className: string;
  }
}

function ChannelSetup({ add, viewArchived }: { add: () => void; viewArchived: () => void }) {
  const { t } = useTranslation();
  const { checkRouteAccess } = useRoutePermissions();
  // Only the unfiltered, empty list needs an archive lookup. Reuse the
  // per-type counts so this screen never loads channel keys or model lists.
  const { data: archives, isPending, isError } = useChannelTypes(['archived']);
  const { setSetupVisible } = useChannels();
  useLayoutEffect(() => {
    if (isPending) return;
    setSetupVisible(true);
    return () => setSetupVisible(false);
  }, [isPending, setSetupVisible]);
  if (isPending) return <span role='status'>{t('common.loading')}</span>;
  if (archives?.some(channel => channel.count > 0)) {
    return (
      <section className='wivre-channel-welcome' data-testid='archived-channels' aria-labelledby='archived-channels-title'>
        <h2 id='archived-channels-title'>{t('channels.setup.archivesOnly')}</h2>
        <div className='mt-4 flex flex-wrap justify-center gap-2'>
          <Button onClick={viewArchived} data-testid='view-archived-channels'>
            <IconArchive aria-hidden />{t('channels.setup.viewArchived')}
          </Button>
          <Button variant='outline' onClick={add}><Plus aria-hidden />{t('channels.addChannel')}</Button>
        </div>
      </section>
    );
  }
  const market = checkRouteAccess('/plugins').hasAccess;
  return (
    <section className='wivre-channel-welcome' data-testid='first-channel' aria-labelledby='first-channel-title'>
      <h2 id='first-channel-title'>{t(isError ? 'channels.addChannel' : 'wivre.channelsEmpty')}</h2>
      <div className='wivre-channel-options' data-market={market}>
        <div>
          <h3>{t('wivre.direct')}</h3>
          <p>{t('wivre.directHint')}</p>
          <Button onClick={add}><Plus aria-hidden />{t('channels.addChannel')}</Button>
        </div>
        {market && <div>
          <h3>{t('wivre.preset')}</h3>
          <p>{t('wivre.presetHint')}</p>
          <Button asChild variant='outline'>
            <Link to='/plugins' search={{ tab: 'market' }}>
              <PackageOpen aria-hidden />{t('plugins.tabs.market')}<ArrowUpRight aria-hidden />
            </Link>
          </Button>
        </div>}
      </div>
    </section>
  );
}

interface DataTableProps {
  columns: ColumnDef<Channel>[];
  loading?: boolean;
  data: Channel[];
  pageInfo?: ChannelConnection['pageInfo'];
  pageSize: number;
  totalCount?: number;
  nameFilter: string;
  typeFilter: string[];
  statusFilter: string[];
  tagFilter: string;
  modelFilter: string;
  selectedTypeTab?: string;
  showErrorOnly?: boolean;
  statusChoices: React.ReactNode;
  providers: React.ReactNode;
  onClearFilters: () => void;
  hasErrors: boolean;
  sorting: SortingState;
  onSortingChange: (updater: SortingState | ((prev: SortingState) => SortingState)) => void;
  onNextPage: () => void;
  onPreviousPage: () => void;
  onPageSizeChange: (pageSize: number) => void;
  onResetCursor?: () => void;
  onNameFilterChange: (filter: string) => void;
  onTypeFilterChange: (filters: string[]) => void;
  onStatusFilterChange: (filters: string[]) => void;
  onTagFilterChange: (filter: string) => void;
  onModelFilterChange: (filter: string) => void;
  columnVisibility: ChannelListColumnVisibility;
  onColumnVisibilityChange: React.Dispatch<React.SetStateAction<ChannelListColumnVisibility>>;
  canWrite?: boolean;
}

export function ChannelsTable({
  columns,
  loading,
  data,
  pageInfo,
  pageSize,
  totalCount,
  nameFilter,
  typeFilter,
  statusFilter,
  tagFilter,
  modelFilter,
  selectedTypeTab = 'all',
  showErrorOnly,
  sorting,
  onSortingChange,
  statusChoices, providers, onClearFilters, hasErrors,
  onNextPage,
  onPreviousPage,
  onPageSizeChange,
  onResetCursor,
  onNameFilterChange,
  onTypeFilterChange,
  onStatusFilterChange,
  onTagFilterChange,
  onModelFilterChange,
  columnVisibility,
  onColumnVisibilityChange,
  canWrite: allowEdits,
}: DataTableProps) {
  const { t } = useTranslation();
  const { user, channelPermissions } = usePermissions();
  const canWrite = channelPermissions.canWrite && allowEdits !== false;
  const focused = useLocation({ select: (location) => 'channel' in location.search && !!location.search.channel });

  const { setSelectedChannels, setResetRowSelection, setOpen, selectedChannels, skipStatusConfirmation } = useChannels();
  const bulkEnableChannels = useBulkEnableChannels();
  const bulkDisableChannels = useBulkDisableChannels();
  const statusChangePending = bulkEnableChannels.isPending || bulkDisableChannels.isPending;
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const handleBulkStatusChange = (status: 'enabled' | 'disabled') => {
    if (!canWrite || statusChangePending || selectedChannels.length === 0) return;
    if (!skipStatusConfirmation) {
      setOpen(status === 'enabled' ? 'bulkEnable' : 'bulkDisable');
      return;
    }
    const mutation = status === 'enabled' ? bulkEnableChannels : bulkDisableChannels;
    mutation.mutate(
      selectedChannels.map((channel) => channel.id),
      {
        onSuccess: () => {
          setRowSelection({});
          setSelectedChannels([]);
        },
      }
    );
  };
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);

  // Keep toolbar filters in sync with the server query.
  useEffect(() => {
    const newColumnFilters: ColumnFiltersState = [];

    if (nameFilter) {
      newColumnFilters.push({ id: 'name', value: nameFilter });
    }
    if (typeFilter.length > 0) {
      newColumnFilters.push({ id: 'provider', value: typeFilter });
    }
    if (statusFilter.length > 0) {
      newColumnFilters.push({ id: 'status', value: statusFilter });
    }
    if (tagFilter) {
      newColumnFilters.push({ id: 'tags', value: tagFilter });
    }
    if (modelFilter) {
      newColumnFilters.push({ id: 'model', value: modelFilter });
    }

    setColumnFilters(newColumnFilters);
  }, [nameFilter, typeFilter, statusFilter, tagFilter, modelFilter]);

  // Save column visibility to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem(instanceKey('channels-table-column-visibility'), JSON.stringify(columnVisibility));
    } catch {
      // Column toggles still work when storage is unavailable.
    }
  }, [columnVisibility]);

  // Handle column filter changes and sync with server
  const handleColumnFiltersChange = useCallback(
    (updater: ColumnFiltersState | ((prev: ColumnFiltersState) => ColumnFiltersState)) => {
      const newFilters = typeof updater === 'function' ? updater(columnFilters) : updater;
      setColumnFilters(newFilters);

      // Extract filter values
      const nameFilterValue = newFilters.find((filter) => filter.id === 'name')?.value as string;
      const typeFilterValue = newFilters.find((filter) => filter.id === 'provider')?.value as string[];
      const statusFilterValue = newFilters.find((filter) => filter.id === 'status')?.value as string[];
      const tagFilterValue = newFilters.find((filter) => filter.id === 'tags')?.value as string;
      const modelFilterValue = newFilters.find((filter) => filter.id === 'model')?.value as string;

      // Update server filters only if changed
      const newNameFilter = nameFilterValue || '';
      const newTypeFilter = Array.isArray(typeFilterValue) ? typeFilterValue : [];
      const newStatusFilter = Array.isArray(statusFilterValue) ? statusFilterValue : [];
      const newTagFilter = tagFilterValue || '';
      const newModelFilter = modelFilterValue || '';

      if (newNameFilter !== nameFilter) {
        onNameFilterChange(newNameFilter);
      }

      if (JSON.stringify([...newTypeFilter].sort()) !== JSON.stringify([...typeFilter].sort())) {
        onTypeFilterChange(newTypeFilter);
      }

      if (JSON.stringify([...newStatusFilter].sort()) !== JSON.stringify([...statusFilter].sort())) {
        onStatusFilterChange(newStatusFilter);
      }

      if (newTagFilter !== tagFilter) {
        onTagFilterChange(newTagFilter);
      }

      if (newModelFilter !== modelFilter) {
        onModelFilterChange(newModelFilter);
      }
    },
    [
      columnFilters,
      nameFilter,
      typeFilter,
      statusFilter,
      tagFilter,
      modelFilter,
      onNameFilterChange,
      onTypeFilterChange,
      onStatusFilterChange,
      onTagFilterChange,
      onModelFilterChange,
    ]
  );

  const [columnOrder, setColumnOrder] = useState<string[]>(() => {
    try {
      return channelColumnOrder(JSON.parse(localStorage.getItem(instanceKey('channels-table-column-order')) ?? '[]'));
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      const key = instanceKey('channels-table-column-order');
      if (columnOrder.length) localStorage.setItem(key, JSON.stringify(columnOrder));
      else localStorage.removeItem(key);
    } catch {
      // A blocked storage area still allows reordering for this visit.
    }
  }, [columnOrder]);

  const table = useReactTable({
    data,
    columns,
    state: {
      columnOrder,
      sorting,
      columnVisibility: { ...columnVisibility, name: true, status: true, action: canWrite, select: canWrite, model: false },
      rowSelection,
      columnFilters,
      expanded,
    },
    enableRowSelection: canWrite,
    autoResetExpanded: false,
    getRowId: (row) => row.id,
    onRowSelectionChange: setRowSelection,
    onExpandedChange: setExpanded,
    onSortingChange,
    onColumnFiltersChange: handleColumnFiltersChange,
    onColumnOrderChange: setColumnOrder,
    onColumnVisibilityChange,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    manualSorting: true,
    // A detail panel is expandable even though the channel has no child rows.
    getRowCanExpand: () => true,
    getExpandedRowModel: getExpandedRowModel(),
    // Enable server-side pagination and filtering
    manualPagination: true,
    manualFiltering: true, // Enable manual filtering for server-side filtering
  });

  const filteredSelectedRows = useMemo(
    () => table.getFilteredSelectedRowModel().rows,
    [table.getState().rowSelection, table.getFilteredRowModel().rows]
  );

  const getApiFormatLabel = useCallback(
    (apiFormat?: string) => {
      if (!apiFormat) return '-';

      const key = `channels.dialogs.fields.apiFormat.formats.${apiFormat}`;
      const label = t(key);
      return label === key ? apiFormat : label;
    },
    [t]
  );

  const selectedCount = canWrite ? filteredSelectedRows.length : 0;
  const isFiltered = useMemo(() => columnFilters.length > 0, [columnFilters.length]);

  useEffect(() => {
    const resetFn = () => {
      setRowSelection({});
    };
    setResetRowSelection(resetFn);
  }, [setResetRowSelection]);

  // Combine two useEffects into one to reduce re-renders
  useEffect(() => {
    if (selectedCount === 0) {
      setSelectedChannels([]);
    } else {
      const selected = filteredSelectedRows.map((row) => row.original as Channel);
      setSelectedChannels(selected);
    }
  }, [filteredSelectedRows, selectedCount, setSelectedChannels]);

  // Clear rowSelection when data changes and selected rows no longer exist
  useEffect(() => {
    if (Object.keys(rowSelection).length > 0) {
      const dataIds = new Set(data.map((channel) => channel.id));
      const selectedIds = Object.keys(rowSelection);
      const anySelectedIdMissing = selectedIds.some((id) => !dataIds.has(id));

      if (!canWrite || anySelectedIdMissing) {
        // Some selected rows no longer exist in the new data, clear selection
        setRowSelection({});
      }
    }
  }, [canWrite, data, rowSelection]);

  const list = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, touch: false });
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const touch = window.matchMedia('(pointer: coarse), (max-width: 767px)');
    const measure = () => {
      const width = element.clientWidth / parseFloat(getComputedStyle(document.documentElement).fontSize);
      setDimensions((current) => current.width === width && current.touch === touch.matches
        ? current : { width, touch: touch.matches });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    touch.addEventListener('change', measure);
    measure();
    return () => {
      observer.disconnect();
      touch.removeEventListener('change', measure);
    };
  }, []);

  const visible = new Map(table.getVisibleLeafColumns().map((column) => [column.id, column]));
  const layout = channelListLayout([...visible.keys()], dimensions.width, dimensions.touch, columnOrder);
  const tracks = { gridTemplateColumns: layout.columns, columnGap: `${layout.gap}rem` };
  const rows = table.getRowModel().rows;
  const label = (id: ChannelListField) => {
    if (id === 'action' && !canWrite) return <span className='sr-only'>{t('wivre.details')}</span>;
    if (id === 'supportedModels' && layout.dense) return t('channels.filters.model');
    return t((id === 'name' || id === 'status' || id === 'createdAt' ? 'common.columns.' : 'channels.columns.') + id);
  };
  const selectAll = canWrite && (
    <label className='channel-select-all'>
      <input
        type='checkbox'
        data-testid='channels-select-all'
        checked={table.getIsAllPageRowsSelected()}
        ref={(node) => { if (node) node.indeterminate = table.getIsSomePageRowsSelected(); }}
        onChange={table.getToggleAllPageRowsSelectedHandler()}
      />
      <span className={layout.compact ? '' : 'sr-only'}>{t('common.columns.selectAll')}</span>
    </label>
  );

  function heading(id: ChannelListField) {
    const column = visible.get(id);
    const direction = column?.getIsSorted();
    const Icon = direction === 'desc' ? ArrowDown : ArrowUp;
    return (
      <div key={id} data-column={id}>
        {id === 'name' && selectAll}
        {column?.getCanSort() ? (
          <button
            type='button'
            onClick={() => table.setSorting([{ id, desc: direction !== 'desc' }])}
            title={t(direction === 'desc' ? 'common.sort.ascending' : 'common.sort.descending')}
          >
            {label(id)}
            {direction && <Icon size={13} aria-label={t(direction === 'desc' ? 'common.sort.descending' : 'common.sort.ascending')} />}
          </button>
        ) : label(id)}
      </div>
    );
  }

  return (
    <div className='flex min-w-0 flex-1 flex-col overflow-hidden'>
      <DataTableToolbar
        table={table}
        isFiltered={isFiltered}
        compact={dimensions.width < 420}
        selectedCount={selectedCount}
        selectedTypeTab={selectedTypeTab}
        showErrorOnly={showErrorOnly}
        statusChoices={statusChoices}
        providers={providers}
        onClearFilters={onClearFilters}
      />
      {hasErrors && <p role='status' className='py-2 text-sm text-[var(--wivre-alert)]'>{t('channels.filters.errorHelp')}</p>}
      <div className='wivre-channel-results relative min-w-0 min-h-48 flex-1 overflow-auto' data-view='full'>
          <div
            ref={list}
            className='wivre-channel-cards'
            data-testid='channel-cards'
            data-empty={!loading && rows.length === 0}
            data-compact={layout.compact}
            data-dense={layout.dense}
          >
            {!loading && rows.length > 0 && (
              <div className='channel-list-header channel-line' data-testid='channel-list-header' style={tracks}>
                {layout.compact ? (
                  <>
                    {selectAll}
                    <span>{t('wivre.list.pageCount', { count: data.length })}</span>
                  </>
                ) : layout.main.map(heading)}
              </div>
            )}
            <ChannelListEdits key={String(user?.id) + '-' + canWrite} canWrite={canWrite}>
              {loading ? (
                <div role='status' className='p-4 text-sm'>{t('common.loading')}</div>
              ) : rows.length ? rows.map((row) => {
                const channel = row.original;
                const cells = new Map(row.getVisibleCells().map((cell) => [cell.column.id, cell]));
                const Details = row.getIsExpanded() ? ChevronUp : ChevronDown;
                const detailsId = 'channel-details-' + row.id;

                function value(id: string) {
                  const cell = cells.get(id);
                  return cell ? flexRender(cell.column.columnDef.cell, cell.getContext()) : null;
                }

                function content(id: ChannelListField) {
                  switch (id) {
                    case 'name':
                      return (
                        <div className='channel-main'>
                          {value('select')}
                          <div className='min-w-0 flex-1'>{value('name')}</div>
                        </div>
                      );
                    case 'status':
                      return value('status');
                    case 'health':
                      return value('health');
                    case 'action':
                      return (
                        <div className='channel-controls'>
                          <button
                            type='button'
                            data-testid='channel-details-toggle'
                            aria-expanded={row.getIsExpanded()}
                            aria-controls={row.getIsExpanded() ? detailsId : undefined}
                            aria-label={t('wivre.details') + ' · ' + channel.name}
                            title={t('wivre.details')}
                            onClick={row.getToggleExpandedHandler()}
                          >
                            <Details aria-hidden size={16} />
                            <span>{t('wivre.details')}</span>
                          </button>
                          {value('action')}
                        </div>
                      );
                    default:
                      return value(id);
                  }
                }

                return (
                  <article key={row.id} data-status={channel.status} data-selected={row.getIsSelected()} aria-label={channel.name}>
                    <div className='channel-line' style={tracks}>
                      {layout.main.map((id) => (
                        <div key={id} data-column={id}>{content(id)}</div>
                      ))}
                    </div>
                    {layout.extra.length > 0 && (
                      <dl className='channel-options'>
                        {layout.extra.map((id) => (
                          <div key={id} data-column={id}>
                            <dt>{label(id)}</dt>
                            <dd>{content(id)}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {layout.compact && content('action')}
                    {row.getIsExpanded() && (
                      <div id={detailsId} className='mt-2 min-w-0 overflow-x-auto'><ChannelExpandedRow
                        channel={channel}
                        getApiFormatLabel={getApiFormatLabel}
                      /></div>
                    )}
                  </article>
                );
              }) : (
                <div className='grid gap-3 p-4 text-center text-sm'>
                  {canWrite && totalCount === 0 && !focused && !pageInfo?.hasPreviousPage && !isFiltered && selectedTypeTab === 'all' && !showErrorOnly
                    ? <ChannelSetup add={() => setOpen('add')} viewArchived={() => onStatusFilterChange(['archived'])} />
                    : t('wivre.noMatch')}
                </div>
              )}
            </ChannelListEdits>
          </div>
      </div>
      {(data.length > 0 || pageInfo?.hasPreviousPage || pageInfo?.hasNextPage) && <div className='mt-2 sm:mt-4 flex-shrink-0'>
        <ServerSidePagination
          pageInfo={pageInfo}
          pageSize={pageSize}
          dataLength={data.length}
          totalCount={totalCount}
          selectedRows={selectedCount}
          onNextPage={onNextPage}
          onPreviousPage={onPreviousPage}
          onPageSizeChange={onPageSizeChange}
          onResetCursor={onResetCursor}
        />
      </div>}
      {/* Floating Bulk Actions Bar */}
      {selectedCount > 0 && canWrite && (
        <SelectionBar>
          <div className='bg-background flex items-center gap-2 rounded-lg border px-4 py-2 shadow-lg'>
            <Button variant='ghost' size='icon' className='h-8 w-8' aria-label={t('home.clear')} onClick={() => setRowSelection({})}>
              <IconX className='h-4 w-4' />
            </Button>
            <div className='flex items-center gap-1.5 px-2'>
              <span className='bg-primary text-primary-foreground flex h-6 min-w-6 items-center justify-center rounded px-1.5 text-xs font-medium'>
                {selectedCount}
              </span>
              <span className='text-muted-foreground text-sm'>{t('common.selected')}</span>
            </div>
            <div className='bg-border mx-2 h-6 w-px' />
            <Button
              variant='ghost'
              size='icon'
              className='h-8 w-8 text-violet-600 hover:bg-violet-100 hover:text-violet-700'
              onClick={() => setOpen('bulkManageTags')}
              title={t('channels.actions.bulkManageTags')}
              aria-label={t('channels.actions.bulkManageTags')}
            >
              <IconTag className='h-4 w-4' />
            </Button>
            <Button
              variant='ghost'
              size='icon'
              className='h-8 w-8 text-blue-600 hover:bg-blue-100 hover:text-blue-700'
              onClick={() => setOpen('bulkApplyTemplate')}
              title={t('channels.templates.bulk.applyButton')}
            >
              <IconTemplate className='h-4 w-4' />
            </Button>
            <Button
              variant='ghost'
              size='icon'
              className='h-8 w-8 text-violet-600 hover:bg-violet-100 hover:text-violet-700'
              onClick={() => setOpen('bulkAutoDisable')}
              title={t('channels.bulkAutoDisable.button')}
            >
              <IconShieldOff className='h-4 w-4' />
            </Button>
            <Button
              variant='ghost'
              size='icon'
              className='h-8 w-8 text-red-600 hover:bg-red-100 hover:text-red-700'
              onClick={() => setOpen('bulkClearTemplate')}
              title={t('channels.templates.bulkClear.button')}
            >
              <IconEraser className='h-4 w-4' />
            </Button>
            <Button
              variant='ghost'
              size='icon'
              className='h-8 w-8 text-sky-600 hover:bg-sky-100 hover:text-sky-700'
              onClick={() => setOpen('bulkTest')}
              title={t('channels.actions.bulkTest')}
            >
              <IconFlask className='h-4 w-4' />
            </Button>
            <Button
              variant='ghost'
              size='icon'
              className='h-8 w-8 text-green-600 hover:bg-green-100 hover:text-green-700'
              onClick={() => handleBulkStatusChange('enabled')}
              disabled={statusChangePending}
              data-testid='channels-bulk-enable'
              title={t('common.buttons.enable')}
            >
              <IconCheck className='h-4 w-4' />
            </Button>
            <Button
              variant='ghost'
              size='icon'
              className='h-8 w-8 text-amber-600 hover:bg-amber-100 hover:text-amber-700'
              onClick={() => handleBulkStatusChange('disabled')}
              disabled={statusChangePending}
              data-testid='channels-bulk-disable'
              title={t('common.buttons.disable')}
            >
              <IconBan className='h-4 w-4' />
            </Button>
            <Button
              variant='ghost'
              size='icon'
              className='h-8 w-8 text-orange-600 hover:bg-orange-100 hover:text-orange-700'
              onClick={() => setOpen('bulkArchive')}
              title={t('common.buttons.archive')}
            >
              <IconArchive className='h-4 w-4' />
            </Button>
            <Button
              variant='ghost'
              size='icon'
              className='text-destructive h-8 w-8 hover:bg-red-100 hover:text-red-700'
              onClick={() => setOpen('bulkDelete')}
              title={t('common.buttons.delete')}
            >
              <IconTrash className='h-4 w-4' />
            </Button>
          </div>
        </SelectionBar>
      )}
    </div>
  );
}
