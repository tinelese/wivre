import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from '@tanstack/react-router';
import {
  type ColumnFiltersState,
  type ColumnOrderState,
  type SortingState,
  type VisibilityState,
  type Updater,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { useTranslation } from 'react-i18next';
import { instanceKey } from '@/lib/app-path';
import { readColumnOrder, writeColumnOrder, reconcileColumnOrder, NON_REORDERABLE_COLUMN_IDS } from '@/lib/column-order';
import { useAuthStore } from '@/stores/authStore';
import { useExperience } from '@/stores/experience';
import { useSelectedProjectId } from '@/stores/projectStore';
import type { DateTimeRangeValue } from '@/utils/date-range';
import type { AutoRefreshInterval } from '@/hooks/use-auto-refresh-interval';
import { useMediaMatch } from '@/hooks/use-mobile';
import { useAnimatedList } from '@/hooks/useAnimatedList';
import type { Request, RequestConnection } from '../data/schema';
import { DataTableToolbar } from './data-table-toolbar';
import { DataTablePagination } from './data-table-pagination';
import { RequestBodyDrawer } from './request-body-drawer';
import { DEFAULT_HIDDEN_COLUMN_IDS, useRequestsColumns } from './requests-columns';
import { RequestsGrid } from './requests-grid';
import './requests-list.css';

const COLUMN_VISIBILITY_STORAGE_KEY = instanceKey('requests-table-column-visibility');
const COLUMN_VISIBILITY_STORAGE_VERSION = 6;
const COLUMN_ORDER_STORAGE_KEY = instanceKey('requests-table-column-order');
const COLUMN_ORDER_STORAGE_VERSION = 1;
const defaultVisibility: VisibilityState = Object.fromEntries(DEFAULT_HIDDEN_COLUMN_IDS.map((id) => [id, false]));

function readVisibility(): VisibilityState {
  try {
    const stored = JSON.parse(localStorage.getItem(COLUMN_VISIBILITY_STORAGE_KEY) ?? 'null');
    if (stored?.v === COLUMN_VISIBILITY_STORAGE_VERSION && stored.overrides && typeof stored.overrides === 'object') {
      return Object.fromEntries(Object.entries(stored.overrides).filter((pair): pair is [string, boolean] => typeof pair[1] === 'boolean'));
    }
  } catch {
    // Storage can be unavailable in embedded browsers.
  }
  return {};
}

// Only hold the last list position in memory. A different history entry,
// account or project must never inherit the previous user's selection.
interface ListPosition {
  scope: string;
  id: string;
  triggerId: string | null;
  sorting: SortingState;
  top: number;
  left: number;
}

let returnPosition: ListPosition | null = null;

interface RequestsTableProps extends RequestTableFilters {
  data: Request[];
  loading?: boolean;
  error?: boolean;
  pageInfo?: RequestConnection['pageInfo'];
  pageSize: number;
  pageNumber: number;
  dateRange?: DateTimeRangeValue;
  queryWhere?: Record<string, unknown>;
  queryHasRetries?: boolean;
  onNextPage: () => void;
  onPreviousPage: () => void;
  onFirstPage: () => void;
  onPageSizeChange: (pageSize: number) => void;
  onFiltersChange: (filters: RequestTableFilters) => void;
  onDateRangeChange: (range: DateTimeRangeValue | undefined) => void;
  onResetFilters: () => void;
  onViewDetail: (requestId: string) => void;
  onRefresh: () => void | Promise<unknown>;
  showRefresh: boolean;
  autoRefreshInterval?: AutoRefreshInterval;
  autoRefreshResumeKey?: number;
  onAutoRefreshIntervalChange: (interval: AutoRefreshInterval) => void;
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

function focusRow(list: HTMLDivElement, id: string, fallbackId?: string | null) {
  const getTrigger = (value: string) => list.querySelector<HTMLButtonElement>('button[data-record="' + CSS.escape(value) + '"]');
  const trigger = getTrigger(id) ?? (fallbackId && getTrigger(fallbackId)) ?? null;
  if (!trigger) {
    list.focus({ preventScroll: true });
    return;
  }
  trigger.focus({ preventScroll: true });
  trigger.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function RequestsTable({
  data,
  loading,
  error,
  pageInfo,
  pageNumber,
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
  onFirstPage,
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
  const { t } = useTranslation();
  const entry = useLocation({ select: (location) => location.state.__TSR_key ?? location.state.key });
  const project = useSelectedProjectId();
  const account = useAuthStore((state) => state.auth.user?.id);
  const scope = JSON.stringify([entry, project, account]);
  const results = useRef<HTMLDivElement>(null);
  const returning = useRef(returnPosition?.scope === scope && entry ? returnPosition : null);
  const [sorting, setSorting] = useState<SortingState>(() => returning.current?.sorting ?? []);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const previewTrigger = useRef<string | null>(null);

  const viewDetail = useCallback((id: string) => {
    const { scrollTop = 0, scrollLeft = 0 } = results.current ?? {};
    returnPosition = { id, scope, sorting, triggerId: previewTrigger.current, top: scrollTop, left: scrollLeft };
    onViewDetail(id);
  }, [scope, sorting, onViewDetail]);

  const preview = useCallback((id: string) => {
    previewTrigger.current = id;
    setPreviewId(id);
  }, []);

  // The drawer has no single Radix trigger. Restore focus by record even if a
  // poll inserted a new row while it was open.
  useEffect(() => {
    const trigger = previewTrigger.current;
    if (!trigger || previewId) return;
    const frame = requestAnimationFrame(() => {
      if (results.current) focusRow(results.current, trigger);
      previewTrigger.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [previewId]);

  useEffect(() => {
    const position = returning.current;
    if (position && position.scope === scope) {
      if (loading) return;
      const frame = requestAnimationFrame(() => {
        const list = results.current;
        if (!list) return;
        list.scrollTop = position.top;
        list.scrollLeft = position.left;
        focusRow(list, position.id, position.triggerId);
        returning.current = null;
        if (returnPosition === position) returnPosition = null;
      });
      return () => cancelAnimationFrame(frame);
    }
    // A new query, sort or cursor starts at the top. Background polls retain
    // the user's place because they do not change this history entry.
    if (results.current) results.current.scrollTop = 0;
  }, [scope, loading, sorting]);

  const requestsColumns = useRequestsColumns({ onBodyClick: preview, onViewDetail: viewDetail });
  const [visibilityOverrides, setVisibilityOverrides] = useState<VisibilityState>(readVisibility);
  const columnVisibility = useMemo<VisibilityState>(() => ({
    ...defaultVisibility,
    ...visibilityOverrides,
    // These two columns only back server filters. The state lives beside the ID.
    status: false, source: false, id: true, modelID: true, details: true,
  }), [visibilityOverrides]);

  const handleColumnVisibilityChange = (updater: Updater<VisibilityState>) => {
    const next = typeof updater === 'function' ? updater(columnVisibility) : updater;
    const overrides = Object.fromEntries(Object.entries(next).filter(([id, value]) => value !== (defaultVisibility[id] ?? true)));
    setVisibilityOverrides(overrides);
    try {
      localStorage.setItem(COLUMN_VISIBILITY_STORAGE_KEY, JSON.stringify({ v: COLUMN_VISIBILITY_STORAGE_VERSION, overrides }));
    } catch {
      // Keep the current visit's choices.
    }
  };

  const [savedOrder, setSavedOrder] = useState<ColumnOrderState>(() => readColumnOrder(COLUMN_ORDER_STORAGE_KEY, COLUMN_ORDER_STORAGE_VERSION) ?? []);
  const columnOrder = useMemo(() => {
    const ids = requestsColumns.flatMap((column) => column.id ? [column.id] : []);
    return reconcileColumnOrder({
      allColumnIds: ids,
      reorderableColumnIds: ids.filter((id) => !(NON_REORDERABLE_COLUMN_IDS as readonly string[]).includes(id)),
      storedOrder: savedOrder,
      pinned: ['status', 'source'],
      pinnedLast: ['details'],
    });
  }, [requestsColumns, savedOrder]);

  const handleColumnOrderChange = (updater: Updater<ColumnOrderState>) => {
    const next = typeof updater === 'function' ? updater(columnOrder) : updater;
    setSavedOrder(next);
    writeColumnOrder(COLUMN_ORDER_STORAGE_KEY, COLUMN_ORDER_STORAGE_VERSION, next);
  };

  const animationResetKey = JSON.stringify([project, account, queryWhere, queryHasRetries, pageNumber, pageSize, autoRefreshResumeKey]);
  const reduceMotion = useExperience((state) => state.reduce);
  const systemReduceMotion = useMediaMatch('(prefers-reduced-motion: reduce)');
  const animate = showRefresh && autoRefreshInterval !== null && !reduceMotion && !systemReduceMotion;
  const animatedData = useAnimatedList(data, animate, pageSize, animationResetKey);

  const columnFilters = useMemo<ColumnFiltersState>(() => {
    const filters: ColumnFiltersState = [];
    if (statusFilter.length) filters.push({ id: 'status', value: statusFilter });
    if (sourceFilter.length) filters.push({ id: 'source', value: sourceFilter });
    if (channelFilter.length) filters.push({ id: 'channel', value: channelFilter });
    if (apiKeyFilter.length) filters.push({ id: 'caller', value: apiKeyFilter });
    if (modelIDFilter) filters.push({ id: 'modelID', value: modelIDFilter });
    return filters;
  }, [statusFilter, sourceFilter, channelFilter, apiKeyFilter, modelIDFilter]);

  const handleColumnFiltersChange = (updater: Updater<ColumnFiltersState>) => {
    const next = typeof updater === 'function' ? updater(columnFilters) : updater;
    onFiltersChange({
      statusFilter: getFilterArrayValue(next, 'status'),
      sourceFilter: getFilterArrayValue(next, 'source'),
      channelFilter: getFilterArrayValue(next, 'channel'),
      apiKeyFilter: getFilterArrayValue(next, 'caller'),
      modelIDFilter: getFilterStringValue(next, 'modelID'),
    });
  };

  const table = useReactTable({
    data: animate ? animatedData : data,
    getRowId: (row) => row.id,
    columns: requestsColumns,
    state: { sorting, columnVisibility, columnOrder, columnFilters },
    enableMultiSort: false,
    onSortingChange: setSorting,
    onColumnFiltersChange: handleColumnFiltersChange,
    onColumnVisibilityChange: handleColumnVisibilityChange,
    onColumnOrderChange: handleColumnOrderChange,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    manualPagination: true,
    manualFiltering: true,
  });

  // Match the actual display order, including user sorting and queued inserts.
  const rows = table.getRowModel().rows;
  const orderedRequests = useMemo(() => rows.map((row) => row.original), [rows]);
  const previewIndex = previewId ? orderedRequests.findIndex((request) => request.id === previewId) : -1;
  const isFiltered = columnFilters.length > 0 || !!dateRange?.from || !!dateRange?.to;
  const getColumnLabel = (id: string) => {
    const label = table.getColumn(id)?.columnDef.header;
    return typeof label === 'string' ? label : id;
  };

  return (
    <>
      <DataTableToolbar
        table={table}
        dateRange={dateRange}
        onDateRangeChange={onDateRangeChange}
        onResetFilters={onResetFilters}
        onRefresh={onRefresh}
        showRefresh={showRefresh}
        autoRefreshInterval={autoRefreshInterval}
        onAutoRefreshIntervalChange={onAutoRefreshIntervalChange}
        getColumnLabel={getColumnLabel}
      />
      <div ref={results} className='request-log-results' data-testid='request-cards' aria-label={t('requests.title')} role='region' tabIndex={0}>
        <RequestsGrid
          table={table}
          loading={loading}
          error={error}
          isFiltered={isFiltered}
          getColumnLabel={getColumnLabel}
          onRetry={onRefresh}
          onResetFilters={onResetFilters}
          onPreview={preview}
        />
      </div>
      <DataTablePagination
        pageInfo={pageInfo}
        pageNumber={pageNumber}
        pageSize={pageSize}
        dataLength={data.length}
        onNextPage={onNextPage}
        onPreviousPage={onPreviousPage}
        onFirstPage={onFirstPage}
        onPageSizeChange={onPageSizeChange}
      />
      <RequestBodyDrawer
        open={previewId !== null}
        onOpenChange={(open) => { if (!open) setPreviewId(null); }}
        initialRequestId={previewId}
        initialIndex={Math.max(previewIndex, 0)}
        initialRequests={orderedRequests}
        pageInfo={pageInfo}
        queryWhere={queryWhere}
        queryHasRetries={queryHasRetries}
        onViewDetail={viewDetail}
      />
    </>
  );
}
