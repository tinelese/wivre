import { Link } from '@tanstack/react-router';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { SelectionBar } from '@/components/layout/record-list';
import { instanceKey } from '../../../lib/app-path.ts';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  getSortedRowModel,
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
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TableSkeleton } from '@/components/ui/table-skeleton';
import { ServerSidePagination } from '@/components/server-side-pagination';
import { useChannels } from '../context/channels-context';
import { useBulkEnableChannels, useBulkDisableChannels, type ChannelListColumnVisibility } from '../data/channels';
import { Channel, ChannelConnection } from '../data/schema';
import { ChannelExpandedRow } from './channel-expanded-row';
import { DataTableToolbar } from './data-table-toolbar';

const MotionTableRow = motion.create(TableRow);
const MotionExpandedRow = motion.create(TableRow);

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    className: string;
  }
}

function ChannelSetup({ add }: { add: () => void }) {
  const { t } = useTranslation();
  const { checkRouteAccess } = useRoutePermissions();
  const market = checkRouteAccess('/plugins').hasAccess;
  return (
    <section className='mx-auto grid w-full max-w-xl gap-4 rounded-2xl border bg-card p-4 text-left whitespace-normal sm:p-6'>
      <h2 className='text-lg font-semibold'>{t('wivre.channelsEmpty')}</h2>
      <div className='grid gap-3 sm:grid-cols-2'>
        <div className='grid content-start gap-2'>
          <strong>{t('wivre.direct')}</strong>
          <p className='text-muted-foreground'>{t('wivre.directHint')}</p>
          <Button className='hidden min-h-12 md:inline-flex' onClick={add}>{t('channels.addChannel')}</Button>
        </div>
        {market && <div className='grid content-start gap-2'>
          <strong>{t('wivre.preset')}</strong>
          <p className='text-muted-foreground'>{t('wivre.presetHint')}</p>
          <Button asChild variant='outline' className='min-h-12'>
            <Link to='/plugins' search={{ tab: 'market' }}>{t('plugins.tabs.market')} →</Link>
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
  canWrite = true,
}: DataTableProps) {
  const { t } = useTranslation();
  const [fullTable, setFullTable] = useState(false);

  const { setSelectedChannels, setResetRowSelection, setOpen, selectedChannels, skipStatusConfirmation } = useChannels();
  const bulkEnableChannels = useBulkEnableChannels();
  const bulkDisableChannels = useBulkDisableChannels();
  const statusChangePending = bulkEnableChannels.isPending || bulkDisableChannels.isPending;
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const handleBulkStatusChange = (status: 'enabled' | 'disabled') => {
    if (statusChangePending || selectedChannels.length === 0) return;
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

  // Sync server state to local column filters using useMemo instead of useEffect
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
    localStorage.setItem(instanceKey('channels-table-column-visibility'), JSON.stringify(columnVisibility));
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

  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      columnVisibility,
      rowSelection,
      columnFilters,
      expanded,
    },
    enableRowSelection: true,
    getRowId: (row) => row.id,
    onRowSelectionChange: setRowSelection,
    onExpandedChange: setExpanded,
    onSortingChange,
    onColumnFiltersChange: handleColumnFiltersChange,
    onColumnVisibilityChange,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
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

  const selectedCount = useMemo(() => filteredSelectedRows.length, [filteredSelectedRows]);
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
    if (Object.keys(rowSelection).length > 0 && data.length > 0) {
      const dataIds = new Set(data.map((channel) => channel.id));
      const selectedIds = Object.keys(rowSelection);
      const anySelectedIdMissing = selectedIds.some((id) => !dataIds.has(id));

      if (anySelectedIdMissing) {
        // Some selected rows no longer exist in the new data, clear selection
        setRowSelection({});
      }
    }
  }, [data, rowSelection]);

  return (
    <div className='flex min-w-0 flex-1 flex-col overflow-hidden'>
      <DataTableToolbar
        table={table}
        isFiltered={isFiltered}
        selectedCount={selectedCount}
        selectedTypeTab={selectedTypeTab}
        showErrorOnly={showErrorOnly}
        statusChoices={statusChoices}
        providers={providers}
        onClearFilters={onClearFilters}
        compact={!fullTable}
        fullTable={fullTable}
        onToggleView={() => setFullTable(!fullTable)}
      />
      {hasErrors && <p role='status' className='py-2 text-sm text-[var(--wivre-alert)]'>{t('channels.filters.errorHelp')}</p>}
      <div className='wivre-channel-results relative min-w-0 min-h-48 flex-1 overflow-auto lg:scroll-pr-44' data-cards={!fullTable}>
        {!fullTable ? (
        <div className='wivre-channel-cards' data-testid='channel-cards'>
          {loading ? <div role='status' className='p-4 text-sm'>{t('common.loading')}</div> :
            table.getRowModel().rows.length ? table.getRowModel().rows.map(row=>{
              const channel=row.original;
              const cells=row.getVisibleCells();
              const activity = (channel as Channel & { probePoints?: { totalRequestCount: number }[] })
                .probePoints?.some((point) => point.totalRequestCount > 0);
              function value(id:string) {
                const cell=cells.find(cell=>cell.column.id===id);
                return cell ? flexRender(cell.column.columnDef.cell,cell.getContext()) : null;
              }
              return <article className='min-w-0 space-y-3 rounded-2xl border bg-card p-3' key={row.id} data-status={channel.status}>
                <div className='flex items-center gap-2'>
                  {value('select')}
                  <div className='min-w-0 flex-1'>{value('name')}</div>
                  {value('status')}
                </div>
                <div className='flex flex-wrap items-center gap-2 text-xs text-muted-foreground'>
                  <span>{t('channels.filters.modelCount', { count: channel.supportedModels.length })}</span>
                  <span className='min-w-0 flex-1 truncate'>{channel.supportedModels.join(', ') || '—'}</span>
                </div>
                {(activity || row.getIsExpanded()) && value('health')}
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <button className='min-h-11 rounded-xl border px-3 text-sm' aria-expanded={row.getIsExpanded()} onClick={row.getToggleExpandedHandler()}>{t('wivre.details')}</button>
                  {value('action')}
                </div>
                {row.getIsExpanded() && <div className='min-w-0 overflow-x-auto'><ChannelExpandedRow channel={channel} columnsLength={columns.length} getApiFormatLabel={getApiFormatLabel}/></div>}
              </article>;
            }) : <div className='grid gap-3 p-4 text-center text-sm'>
              {canWrite && !isFiltered && selectedTypeTab==='all' && !showErrorOnly ? <ChannelSetup add={() => setOpen('add')} /> : t('wivre.noMatch')}
            </div>}
        </div>
      ) : (
        <div className={data.length ? 'min-w-max' : 'w-full'}>
          <Table
            data-testid='channels-table'
            className='w-full border-separate border-spacing-0 rounded-2xl bg-[var(--table-background)]'
          >
            <TableHeader hidden={!data.length && !loading} className='sticky top-0 z-20 bg-[var(--table-header)] shadow-sm'>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className='group/row border-0'>
                  {headerGroup.headers.map((header) => {
                    const isAction = header.column.id === 'action';
                    return (
                      <TableHead
                        key={header.id}
                        colSpan={header.colSpan}
                        data-pinned-actions={isAction || undefined}
                        data-column={header.column.id}
                        className={`${header.column.columnDef.meta?.className ?? ''} ${isAction ? 'overflow-visible whitespace-nowrap' : 'overflow-hidden whitespace-nowrap'} text-muted-foreground border-0 text-xs font-semibold tracking-wider uppercase`}
                      >
                        {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody className='!bg-[var(--table-background)]'>
              {loading ? (
                <TableSkeleton rows={pageSize} columns={columns.length} />
              ) : table.getRowModel().rows?.length ? (
                table.getRowModel().rows.map((row) => {
                  const channel = row.original;
                  return (
                    <React.Fragment key={row.id}>
                      <MotionTableRow
                        key={row.id}
                        data-state={row.getIsSelected() && 'selected'}
                        className='group/row table-row-hover rounded-xl border-0 !bg-[var(--table-background)]'
                      >
                        {row.getVisibleCells().map((cell) => {
                          const isAction = cell.column.id === 'action';
                          return (
                            <TableCell
                              key={cell.id}
                              data-pinned-actions={isAction || undefined}
                              data-column={cell.column.id}
                              className={`${cell.column.columnDef.meta?.className ?? ''} ${isAction ? 'overflow-visible whitespace-nowrap' : 'overflow-hidden'} border-0 bg-inherit px-2 py-3 transition-colors duration-200`}
                            >
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </TableCell>
                          );
                        })}
                      </MotionTableRow>
                      <AnimatePresence initial={false}>
                        {row.getIsExpanded() && (
                          <MotionExpandedRow
                            key={`${row.id}-expanded`}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className='border-0'
                          >
                            <TableCell colSpan={columns.length} className='border-0 p-0 whitespace-normal'>
                              <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: 'auto', opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.2, ease: 'easeInOut' }}
                                className='overflow-hidden'
                              >
                                <ChannelExpandedRow channel={channel} columnsLength={columns.length} getApiFormatLabel={getApiFormatLabel} />
                              </motion.div>
                            </TableCell>
                          </MotionExpandedRow>
                        )}
                      </AnimatePresence>
                    </React.Fragment>
                  );
                })
              ) : (
                <TableRow className='!bg-[var(--table-background)]'>
                  <TableCell colSpan={columns.length} className='h-24 !bg-[var(--table-background)] text-center'>
                    {canWrite && !nameFilter && !typeFilter.length && !statusFilter.length && !tagFilter && !modelFilter && !showErrorOnly && selectedTypeTab === 'all' ? (
                      <ChannelSetup add={() => setOpen('add')} />
                    ) : t('common.noData')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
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
