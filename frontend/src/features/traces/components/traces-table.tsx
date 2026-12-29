import { instanceKey } from '../../../lib/app-path.ts';
import { useEffect, useMemo, useState } from 'react';
import {
  ColumnFiltersState,
  RowData,
  SortingState,
  VisibilityState,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  useReactTable,
} from '@tanstack/react-table';
import type { DateRangeField, DateTimeRangeValue } from '@/utils/date-range';
import type { AutoRefreshInterval } from '@/hooks/use-auto-refresh-interval';
import { useAnimatedList } from '@/hooks/useAnimatedList';
import { ServerSidePagination } from '@/components/server-side-pagination';
import { Trace, TraceConnection } from '../data/schema';
import { ActivityList, ActivityToolbar } from '@/components/layout/activity-list';
import { DataTableViewOptions } from './data-table-view-options';
import { DEFAULT_TRACES_COLUMN_VISIBILITY, parseTracesColumnVisibility, useTracesColumns } from './traces-columns';



const COLUMN_VISIBILITY_STORAGE_KEY = instanceKey('traces-table-column-visibility');

function readColumnVisibility(): VisibilityState {
  try {
    const stored = localStorage.getItem(COLUMN_VISIBILITY_STORAGE_KEY);
    if (!stored) return DEFAULT_TRACES_COLUMN_VISIBILITY;
    return parseTracesColumnVisibility(JSON.parse(stored));
  } catch {
    return DEFAULT_TRACES_COLUMN_VISIBILITY;
  }
}

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    className: string;
  }
}

interface TracesTableProps {
  data: Trace[];
  loading?: boolean;
  pageInfo?: TraceConnection['pageInfo'];
  pageSize: number;
  totalCount?: number;
  dateRange?: DateTimeRangeValue;
  dateRangeField?: DateRangeField;
  traceIdFilter: string;
  statusFilter?: string[];
  sorting: SortingState;
  onNextPage: () => void;
  onPreviousPage: () => void;
  onPageSizeChange: (pageSize: number) => void;
  onDateRangeChange: (range: DateTimeRangeValue | undefined) => void;
  onDateRangeFieldChange?: (field: DateRangeField) => void;
  onDateRangeOpenChange?: (open: boolean) => void;
  onTraceIdFilterChange: (traceId: string) => void;
  onStatusFilterChange?: (statuses: string[]) => void;
  onSortingChange: (updater: SortingState | ((previous: SortingState) => SortingState)) => void;
  onRefresh: () => void;
  showRefresh: boolean;
  autoRefreshInterval?: AutoRefreshInterval;
  autoRefreshResumeKey?: number;
  onAutoRefreshIntervalChange?: (interval: AutoRefreshInterval) => void;
}

export function TracesTable({
  data,
  loading,
  pageInfo,
  totalCount,
  pageSize,
  dateRange,
  dateRangeField,
  traceIdFilter,
  statusFilter = [],
  sorting,
  onNextPage,
  onPreviousPage,
  onPageSizeChange,
  onDateRangeChange,
  onDateRangeFieldChange,
  onDateRangeOpenChange,
  onTraceIdFilterChange,
  onStatusFilterChange,
  onSortingChange,
  onRefresh,
  showRefresh,
  autoRefreshInterval = null,
  autoRefreshResumeKey = 0,
  onAutoRefreshIntervalChange,
}: TracesTableProps) {
  const tracesColumns = useTracesColumns();
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(readColumnVisibility);
  const [rowSelection, setRowSelection] = useState({});

  useEffect(() => {
    try {
      localStorage.setItem(COLUMN_VISIBILITY_STORAGE_KEY, JSON.stringify(columnVisibility));
    } catch {
      // Storage may be unavailable; the selection still applies for this session.
    }
  }, [columnVisibility]);

  const animationResetKey = useMemo(
    () => JSON.stringify({ dateRange, traceIdFilter, statusFilter, autoRefreshResumeKey }),
    [dateRange, traceIdFilter, statusFilter, autoRefreshResumeKey]
  );
  const displayedData = useAnimatedList(data, showRefresh && autoRefreshInterval !== null, pageSize, animationResetKey);

  const table = useReactTable({
    data: displayedData,
    getRowId: (row) => row.id,
    columns: tracesColumns,
    state: {
      sorting,
      columnVisibility,
      rowSelection,
      columnFilters,
    },
    enableRowSelection: true,
    onRowSelectionChange: setRowSelection,
    onSortingChange,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    manualPagination: true,
    manualFiltering: true,
    manualSorting: true,
  });

  return (
    <div className='flex flex-1 flex-col overflow-hidden'>
      <ActivityToolbar
        kind='traces'
        table={table}
        dateRange={dateRange}
        onDateRangeChange={onDateRangeChange}
        dateRangeField={dateRangeField}
        onDateRangeFieldChange={onDateRangeFieldChange}
        onDateRangeOpenChange={onDateRangeOpenChange}
        query={traceIdFilter}
        onQueryChange={onTraceIdFilterChange}
        statusFilter={statusFilter}
        onStatusFilterChange={onStatusFilterChange}
        onRefresh={onRefresh}
        showRefresh={showRefresh}
        autoRefreshInterval={autoRefreshInterval}
        onAutoRefreshIntervalChange={onAutoRefreshIntervalChange}
      >
        <DataTableViewOptions table={table} />
      </ActivityToolbar>
      <div className='wivre-record-frame wivre-activity-frame relative min-h-0 flex-1 overflow-auto rounded-2xl border'>
        <ActivityList kind='traces' loading={loading} table={table} />
      </div>
      <div className='mt-4 flex-shrink-0'>
        <ServerSidePagination
          pageInfo={pageInfo}
          pageSize={pageSize}
          dataLength={data.length}
          totalCount={totalCount}
          onNextPage={onNextPage}
          onPreviousPage={onPreviousPage}
          onPageSizeChange={onPageSizeChange}
        />
      </div>
    </div>
  );
}
