import { useMemo, useState } from 'react';
import {
  ColumnFiltersState,
  RowData,
  SortingState,
  VisibilityState,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import type { DateTimeRangeValue } from '@/utils/date-range';
import type { AutoRefreshInterval } from '@/hooks/use-auto-refresh-interval';
import { useAnimatedList } from '@/hooks/useAnimatedList';
import { ServerSidePagination } from '@/components/server-side-pagination';
import { Thread, ThreadConnection } from '../data/schema';
import { ActivityList, ActivityToolbar } from '@/components/layout/activity-list';
import { useThreadsColumns } from './threads-columns';


declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    className: string;
  }
}

interface ThreadsTableProps {
  data: Thread[];
  loading?: boolean;
  pageInfo?: ThreadConnection['pageInfo'];
  pageSize: number;
  totalCount?: number;
  dateRange?: DateTimeRangeValue;
  threadIdFilter: string;
  statusFilter?: string[];
  onNextPage: () => void;
  onPreviousPage: () => void;
  onPageSizeChange: (pageSize: number) => void;
  onDateRangeChange: (range: DateTimeRangeValue | undefined) => void;
  onThreadIdFilterChange: (threadId: string) => void;
  onStatusFilterChange?: (statuses: string[]) => void;
  onRefresh: () => void;
  showRefresh: boolean;
  autoRefreshInterval?: AutoRefreshInterval;
  autoRefreshResumeKey?: number;
  onAutoRefreshIntervalChange?: (interval: AutoRefreshInterval) => void;
}

export function ThreadsTable({
  data,
  loading,
  pageInfo,
  totalCount,
  pageSize,
  dateRange,
  threadIdFilter,
  statusFilter = [],
  onNextPage,
  onPreviousPage,
  onPageSizeChange,
  onDateRangeChange,
  onThreadIdFilterChange,
  onStatusFilterChange,
  onRefresh,
  showRefresh,
  autoRefreshInterval = null,
  autoRefreshResumeKey = 0,
  onAutoRefreshIntervalChange,
}: ThreadsTableProps) {
  const threadsColumns = useThreadsColumns();
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState({});

  const animationResetKey = useMemo(
    () => JSON.stringify({ dateRange, threadIdFilter, statusFilter, autoRefreshResumeKey }),
    [dateRange, threadIdFilter, statusFilter, autoRefreshResumeKey]
  );
  const displayedData = useAnimatedList(data, showRefresh && autoRefreshInterval !== null, pageSize, animationResetKey);

  const table = useReactTable({
    data: displayedData,
    getRowId: (row) => row.id,
    columns: threadsColumns,
    state: {
      sorting,
      columnFilters,
      columnVisibility,
      rowSelection,
    },
    enableRowSelection: true,
    onRowSelectionChange: setRowSelection,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    manualPagination: true,
    manualFiltering: true,
  });

  return (
    <div className='flex flex-1 flex-col overflow-hidden'>
      <ActivityToolbar
        kind='threads'
        table={table}
        dateRange={dateRange}
        onDateRangeChange={onDateRangeChange}
        query={threadIdFilter}
        onQueryChange={onThreadIdFilterChange}
        statusFilter={statusFilter}
        onStatusFilterChange={onStatusFilterChange}
        onRefresh={onRefresh}
        showRefresh={showRefresh}
        autoRefreshInterval={autoRefreshInterval}
        onAutoRefreshIntervalChange={onAutoRefreshIntervalChange}
      />
      <div className='wivre-record-frame wivre-activity-frame relative min-h-0 flex-1 overflow-auto rounded-2xl border'>
        <ActivityList kind='threads' loading={loading} table={table} />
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
