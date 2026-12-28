import { instanceKey } from '../../../lib/app-path.ts';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ColumnFiltersState,
  ColumnOrderState,
  RowData,
  SortingState,
  VisibilityState,
  Updater,
  flexRender,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { format } from 'date-fns';
import { useLocation } from '@tanstack/react-router';
import { useAuthStore } from '@/stores/authStore';
import { useSelectedProjectId } from '@/stores/projectStore';
import { useGeneralSettings } from '@/features/system/data/system';
import { formatDuration } from '@/utils/format-duration';
import { getEffectiveRequestLatencyMs } from '../utils/tokens-per-second';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { readColumnOrder, writeColumnOrder, reconcileColumnOrder, isReorderableColumn } from '@/lib/column-order';
import type { DateTimeRangeValue } from '@/utils/date-range';
import type { AutoRefreshInterval } from '@/hooks/use-auto-refresh-interval';
import { useIsMobile, useMediaMatch, MOBILE_BREAKPOINT } from '@/hooks/use-mobile';
import { useAnimatedList } from '@/hooks/useAnimatedList';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TableSkeleton } from '@/components/ui/table-skeleton';
import { ServerSidePagination } from '@/components/server-side-pagination';
import { Request, RequestConnection } from '../data/schema';
import { DataTableToolbar } from './data-table-toolbar';
import { RequestBodyDrawer } from './request-body-drawer';
import { DEFAULT_HIDDEN_COLUMN_IDS, DEFAULT_MOBILE_HIDDEN_COLUMN_IDS, useRequestsColumns } from './requests-columns';

const COLUMN_VISIBILITY_STORAGE_KEY = instanceKey('requests-table-column-visibility');
const COLUMN_VISIBILITY_STORAGE_VERSION = 6;

const COLUMN_ORDER_STORAGE_KEY = instanceKey('requests-table-column-order');
const COLUMN_ORDER_STORAGE_VERSION = 1;

const MotionTableRow = motion.create(TableRow);

// Only hold the last list position in memory. A different history entry,
// account or project must never inherit the previous user's selection.
let returnPosition: { scope: string; id: string; top: number; left: number; fullTable: boolean } | null = null;

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    className: string;
  }
}

interface RequestsTableProps {
  data: Request[];
  loading?: boolean;
  pageInfo?: RequestConnection['pageInfo'];
  pageSize: number;
  totalCount?: number;
  statusFilter: string[];
  sourceFilter: string[];
  channelFilter: string[];
  apiKeyFilter: string[];
  modelIDFilter: string;
  dateRange?: DateTimeRangeValue;
  queryWhere?: Record<string, any>;
  queryHasRetries?: boolean;
  onNextPage: () => void;
  onPreviousPage: () => void;
  onPageSizeChange: (pageSize: number) => void;
  onFiltersChange: (filters: RequestTableFilters) => void;
  onDateRangeChange: (range: DateTimeRangeValue | undefined) => void;
  onResetFilters: () => void;
  onViewDetail: (requestId: string) => void;
  onRefresh: () => void;
  showRefresh: boolean;
  autoRefreshInterval?: AutoRefreshInterval;
  autoRefreshResumeKey?: number;
  onAutoRefreshIntervalChange?: (interval: AutoRefreshInterval) => void;
}

export interface RequestTableFilters {
  statusFilter: string[];
  sourceFilter: string[];
  channelFilter: string[];
  apiKeyFilter: string[];
  modelIDFilter: string;
}

function getFilterArrayValue(filters: ColumnFiltersState, id: string) {
  const value = filters.find((filter) => filter.id === id)?.value;
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function getFilterStringValue(filters: ColumnFiltersState, id: string) {
  const value = filters.find((filter) => filter.id === id)?.value;
  return typeof value === 'string' ? value : '';
}

export function RequestsTable({
  data,
  loading,
  pageInfo,
  totalCount,
  pageSize,
  statusFilter,
  sourceFilter,
  channelFilter,
  apiKeyFilter,
  modelIDFilter,
  dateRange,
  queryWhere,
  queryHasRetries,
  onNextPage,
  onPreviousPage,
  onPageSizeChange,
  onFiltersChange,
  onDateRangeChange,
  onResetFilters,
  onViewDetail,
  onRefresh,
  showRefresh,
  autoRefreshInterval = null,
  autoRefreshResumeKey = 0,
  onAutoRefreshIntervalChange,
}: RequestsTableProps) {
  const { t, i18n } = useTranslation();
  const { data: general } = useGeneralSettings();
  const entry = useLocation({ select: (location) => location.state.__TSR_key ?? location.state.key });
  const project = useSelectedProjectId();
  const account = useAuthStore((state) => state.auth.user?.id);
  const scope = JSON.stringify([entry, project, account]);
  const results = useRef<HTMLDivElement>(null);
  const returning = useRef(returnPosition?.scope === scope && entry ? returnPosition : null);
  const [fullTable, setFullTable] = useState(returning.current?.fullTable ?? false);
  const viewDetail = useCallback((id: string) => {
    const { scrollTop = 0, scrollLeft = 0 } = results.current ?? {};
    returnPosition = { id, scope, top: scrollTop, left: scrollLeft, fullTable };
    onViewDetail(id);
  }, [scope, fullTable, onViewDetail]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerInitialRequestId, setDrawerInitialRequestId] = useState<string | null>(null);
  const [drawerInitialIndex, setDrawerInitialIndex] = useState(0);

  const handleBodyClick = useCallback((requestId: string, index: number) => {
    setDrawerInitialRequestId(requestId);
    setDrawerInitialIndex(index);
    setDrawerOpen(true);
  }, []);

  const requestsColumns = useRequestsColumns({ onBodyClick: handleBodyClick, onViewDetail: viewDetail });
  const [sorting, setSorting] = useState<SortingState>([]);
  const isMobile = useIsMobile();
  const compact = useMediaMatch('(max-width: 1023px)');
  const cards = compact && !fullTable;

  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const userOverridesRef = useRef<VisibilityState>({});
  const columnVisibilityRef = useRef<VisibilityState>({});
  const [visibilityReady, setVisibilityReady] = useState(false);

  useEffect(() => {
    const position = returning.current;
    if (!position || position.scope !== scope || loading || !visibilityReady) return;
    const animation = requestAnimationFrame(() => {
      const list = results.current;
      if (!list) return;
      const row = list.querySelector<HTMLElement>('[data-record="' + CSS.escape(position.id) + '"]');
      if (row) {
        list.scrollTop = position.top;
        list.scrollLeft = position.left;
        const button = row.matches('button') ? row : row.querySelector<HTMLElement>('[data-testid=request-details]');
        button?.focus({ preventScroll: true });
        if (button) {
          const bounds = button.getBoundingClientRect();
          const viewport = list.getBoundingClientRect();
          if (bounds.top < viewport.top || bounds.bottom > viewport.bottom) button.scrollIntoView({ block: 'nearest' });
        }
      }
      returning.current = null;
      if (returnPosition === position) returnPosition = null;
    });
    return () => cancelAnimationFrame(animation);
  }, [scope, loading, visibilityReady, cards]);

  // Hydrate column visibility from localStorage once viewport is known
  useEffect(() => {
    const isMobileInit = window.innerWidth < MOBILE_BREAKPOINT;
    const desktopDefaults: VisibilityState = Object.fromEntries(DEFAULT_HIDDEN_COLUMN_IDS.map((id) => [id, false]));
    const mobileDefaults: VisibilityState = isMobileInit
      ? { ...desktopDefaults, ...Object.fromEntries(DEFAULT_MOBILE_HIDDEN_COLUMN_IDS.map((id) => [id, false])) }
      : desktopDefaults;

    let overrides: VisibilityState = {};
    try {
      const raw = localStorage.getItem(COLUMN_VISIBILITY_STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          if ((parsed as { v?: number }).v === COLUMN_VISIBILITY_STORAGE_VERSION) {
            const stored = (parsed as { overrides?: VisibilityState }).overrides;
            if (stored && typeof stored === 'object') overrides = stored;
          }
        }
      }
    } catch {
      // localStorage unavailable or corrupt — use defaults
    }

    userOverridesRef.current = overrides;
    setColumnVisibility({ ...mobileDefaults, ...overrides });
    setVisibilityReady(true);
  }, []); // Run once on mount

  // Mirror columnVisibility into a ref so the visibility-change handler can read prev without a closure
  useEffect(() => {
    columnVisibilityRef.current = columnVisibility;
  }, [columnVisibility]);

  const [rowSelection, setRowSelection] = useState({});

  // Persist only user-driven overrides (never responsive defaults)
  useEffect(() => {
    if (!visibilityReady) return;
    try {
      localStorage.setItem(
        COLUMN_VISIBILITY_STORAGE_KEY,
        JSON.stringify({ v: COLUMN_VISIBILITY_STORAGE_VERSION, overrides: userOverridesRef.current })
      );
    } catch {
      // localStorage unavailable or quota exceeded — skip persistence
    }
  }, [columnVisibility, visibilityReady]);

  useEffect(() => {
    if (!visibilityReady) return;
    setColumnVisibility((prev) => {
      const hidden = DEFAULT_MOBILE_HIDDEN_COLUMN_IDS.filter((id) => !DEFAULT_HIDDEN_COLUMN_IDS.includes(id));
      const overrides = userOverridesRef.current;
      const next = { ...prev };

      if (isMobile) {
        // Hide responsive defaults, preserve user overrides
        hidden.forEach((id) => {
          if (next[id] === undefined && overrides[id] === undefined) {
            next[id] = false;
          }
        });
      } else {
        // On desktop, remove responsive defaults but keep user overrides
        hidden.forEach((id) => {
          if (overrides[id] === undefined) {
            delete next[id];
          }
        });
      }
      return next;
    });
  }, [isMobile, visibilityReady]);

  const [columnOrder, setColumnOrder] = useState<ColumnOrderState>([]);
  const columnOrderRef = useRef<ColumnOrderState>([]);

  // Hydrate column order from localStorage once table is mounted
  useEffect(() => {
    const allIds = table.getAllLeafColumns().map((c) => c.id);
    const reorderable = allIds.filter((id) => {
      const col = table.getColumn(id);
      return col ? isReorderableColumn(col) : false;
    });
    const stored = readColumnOrder(COLUMN_ORDER_STORAGE_KEY, COLUMN_ORDER_STORAGE_VERSION);
    setColumnOrder(
      reconcileColumnOrder({
        allColumnIds: allIds,
        reorderableColumnIds: reorderable,
        storedOrder: stored,
        pinnedLast: ['details'],
      })
    );
  }, []);

  useEffect(() => {
    columnOrderRef.current = columnOrder;
  }, [columnOrder]);

  const handleColumnOrderChange = useCallback((updater: Updater<ColumnOrderState>) => {
    const next = typeof updater === 'function' ? updater(columnOrderRef.current) : updater;
    setColumnOrder(next);
    writeColumnOrder(COLUMN_ORDER_STORAGE_KEY, COLUMN_ORDER_STORAGE_VERSION, next);
  }, []);

  const animationResetKey = useMemo(
    () => JSON.stringify({ queryWhere: queryWhere ?? null, queryHasRetries: queryHasRetries ?? null, autoRefreshResumeKey }),
    [queryWhere, queryHasRetries, autoRefreshResumeKey]
  );
  const displayedData = useAnimatedList(data, showRefresh && autoRefreshInterval !== null, pageSize, animationResetKey);

  const columnFilters = useMemo<ColumnFiltersState>(() => {
    const filters: ColumnFiltersState = [];
    if (statusFilter.length > 0) {
      filters.push({ id: 'status', value: statusFilter });
    }
    if (sourceFilter.length > 0) {
      filters.push({ id: 'source', value: sourceFilter });
    }
    if (channelFilter.length > 0) {
      filters.push({ id: 'channel', value: channelFilter });
    }
    if (apiKeyFilter.length > 0) {
      filters.push({ id: 'caller', value: apiKeyFilter });
    }
    if (modelIDFilter) {
      filters.push({ id: 'modelID', value: modelIDFilter });
    }
    return filters;
  }, [statusFilter, sourceFilter, channelFilter, apiKeyFilter, modelIDFilter]);

  const handleColumnFiltersChange = useCallback(
    (updater: any) => {
      const newFilters = typeof updater === 'function' ? updater(columnFilters) : updater;

      onFiltersChange({
        statusFilter: getFilterArrayValue(newFilters, 'status'),
        sourceFilter: getFilterArrayValue(newFilters, 'source'),
        channelFilter: getFilterArrayValue(newFilters, 'channel'),
        apiKeyFilter: getFilterArrayValue(newFilters, 'caller'),
        modelIDFilter: getFilterStringValue(newFilters, 'modelID'),
      });
    },
    [columnFilters, onFiltersChange]
  );

  const handleColumnVisibilityChange = useCallback((updater: Updater<VisibilityState>) => {
    const prev = columnVisibilityRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    // Record only user-driven changes as explicit overrides
    Object.entries(next).forEach(([id, visible]) => {
      if (prev[id] !== visible) {
        userOverridesRef.current = { ...userOverridesRef.current, [id]: visible };
      }
    });
    setColumnVisibility(next);
  }, []);

  const table = useReactTable({
    data: displayedData,
    getRowId: (row) => row.id,
    columns: requestsColumns,
    state: {
      sorting,
      columnVisibility,
      columnOrder,
      rowSelection,
      columnFilters,
    },
    enableRowSelection: true,
    onRowSelectionChange: setRowSelection,
    onSortingChange: setSorting,
    onColumnFiltersChange: handleColumnFiltersChange,
    onColumnVisibilityChange: handleColumnVisibilityChange,
    onColumnOrderChange: handleColumnOrderChange,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    // Disable client-side pagination since we're using server-side
    manualPagination: true,
    manualFiltering: true, // Enable manual filtering for server-side filtering
  });

  return (
    <div className='flex flex-1 flex-col overflow-hidden'>
      <DataTableToolbar
        table={table}
        dateRange={dateRange}
        onDateRangeChange={onDateRangeChange}
        onResetFilters={onResetFilters}
        onRefresh={onRefresh}
        showRefresh={showRefresh}
        autoRefreshInterval={autoRefreshInterval}
        onAutoRefreshIntervalChange={onAutoRefreshIntervalChange}
        mobileCards={cards}
        onSwitchView={compact ? () => setFullTable(!fullTable) : undefined}
        enableColumnOrdering
        enableMetricColors
        getColumnLabel={(id) => t(`requests.columns.${id}`, { defaultValue: id })}
      />
      <div ref={results} className='wivre-request-results relative min-w-0 min-h-48 flex-1 overflow-auto' data-cards={cards}>
        {cards ? (
        <div className='wivre-request-cards' data-testid='request-cards'>
          {loading ? <div role='status' className='p-4 text-sm'>{t('common.loading')}</div> :
            table.getRowModel().rows.length ? table.getRowModel().rows.map(({ original: item }) => {
              const usage = item.usageLogs?.edges?.[0]?.node;
              const latency = getEffectiveRequestLatencyMs(item);
              return <button type='button' key={item.id} data-record={item.id} onClick={() => viewDetail(item.id)} className='grid min-w-0 gap-2 rounded-2xl border bg-card p-4 text-left text-sm active:bg-accent'>
                <span className='flex min-w-0 justify-between gap-3'>
                  <strong className='min-w-0 flex-1 truncate'>{item.modelID}</strong>
                  <span className='wivre-request-state' data-status={item.status}>{t('requests.status.' + item.status)}</span>
                </span>
                <span className='flex min-w-0 justify-between gap-3 tabular-nums text-muted-foreground'>
                  <span className='truncate'>{item.channel?.name || item.source || '—'}</span>
                  <span>{latency == null ? '—' : formatDuration(latency)}</span>
                </span>
                {usage && (
                  <span className='wivre-request-bill'>
                    <span>{t('requests.columns.tokens')} {usage.totalTokens?.toLocaleString(i18n.language) ?? '—'}</span>
                    <span>{usage.totalCost == null ? t('usageCost.noPrice') : t('currencies.format', {
                      val: usage.totalCost, currency: general?.currencyCode ?? 'USD', locale: i18n.language, minimumFractionDigits: 6,
                    })}</span>
                  </span>
                )}
                <span className='flex justify-between text-xs text-muted-foreground'>
                  <time dateTime={new Date(item.createdAt).toISOString()}>{format(new Date(item.createdAt), 'yyyy-MM-dd HH:mm:ss')}</time>
                  <span className='text-primary'>{t('wivre.view')} ›</span>
                </span>
              </button>;
            }) : <p className='px-3 py-8 text-center text-sm text-muted-foreground'>{t('common.noData')}</p>}
        </div>
      ) : (
        <div className={data.length ? 'min-w-max' : 'w-full'}>
          <Table data-testid='requests-table' className='border-separate border-spacing-0 rounded-2xl bg-[var(--table-background)]'>
            <TableHeader hidden={!data.length && !loading} className='sticky top-0 z-20 bg-[var(--table-header)] shadow-sm'>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className='group/row border-0'>
                  {headerGroup.headers.map((header) => {
                    return (
                      <TableHead
                        key={header.id}
                        colSpan={header.colSpan}
                        data-pinned-actions={header.column.id === 'details' || undefined}
                        className={`${header.column.columnDef.meta?.className ?? ''} text-muted-foreground border-0 text-xs font-semibold tracking-wider uppercase`}
                      >
                        {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody className='space-y-1 !bg-[var(--table-background)] p-2'>
              {loading ? (
                <TableSkeleton rows={pageSize} columns={table.getVisibleLeafColumns().length} />
              ) : table.getRowModel().rows?.length ? (
                <AnimatePresence initial={false} mode='popLayout'>
                  {table.getRowModel().rows.map((row) => (
                    <MotionTableRow
                      key={row.id}
                      data-state={row.getIsSelected() && 'selected'}
                      data-record={row.original.id}
                      initial={{ opacity: 0, y: -20, height: 0 }}
                      animate={{ opacity: 1, y: 0, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{
                        type: 'spring',
                        stiffness: 500,
                        damping: 30,
                        mass: 1,
                        opacity: { duration: 0.2 },
                      }}
                      layout
                      className='group/row hover:bg-muted/50 data-[state=selected]:bg-muted'
                    >
                      {row.getVisibleCells().map((cell) => (
                        <TableCell
                          key={cell.id}
                          data-pinned-actions={cell.column.id === 'details' || undefined}
                          className={`${cell.column.columnDef.meta?.className ?? ''} border-b border-[var(--table-border)] py-3 group-last/row:border-0`}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </MotionTableRow>
                  ))}
                </AnimatePresence>
              ) : (
                <TableRow className='!bg-[var(--table-background)]'>
                  <TableCell colSpan={requestsColumns.length} className='h-24 !bg-[var(--table-background)] text-center'>
                    {t('common.noData')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
      </div>
      <div className='mt-2 flex-shrink-0 sm:mt-4'>
        <ServerSidePagination
          pageInfo={pageInfo}
          pageSize={pageSize}
          dataLength={data.length}
          totalCount={totalCount}
          selectedRows={table.getFilteredSelectedRowModel().rows.length}
          onNextPage={onNextPage}
          onPreviousPage={onPreviousPage}
          onPageSizeChange={onPageSizeChange}
        />
      </div>

      <RequestBodyDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        initialRequestId={drawerInitialRequestId}
        initialIndex={drawerInitialIndex}
        initialRequests={data}
        pageInfo={pageInfo}
        queryWhere={queryWhere}
        queryHasRetries={queryHasRetries}
        onViewDetail={viewDetail}
      />
    </div>
  );
}
