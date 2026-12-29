import { useEffect, useMemo, useState } from 'react';
import {
  ColumnDef,
  RowSelectionState,
  SortingState,
  VisibilityState,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { IconBan, IconCheck, IconTrash, IconX } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { CatalogToolbar } from '@/components/layout/catalog-toolbar';
import { RecordList, SelectionBar } from '@/components/layout/record-list';
import { ServerSidePagination } from '@/components/server-side-pagination';
import { PermissionGuard } from '@/components/permission-guard';
import { usePromptProtectionRules } from '../context/rules-context';
import { PromptProtectionRule, PromptProtectionRuleConnection } from '../data/schema';

interface RulesTableProps {
  columns: ColumnDef<PromptProtectionRule>[];
  data: PromptProtectionRule[];
  loading?: boolean;
  pageInfo?: PromptProtectionRuleConnection['pageInfo'];
  pageSize: number;
  totalCount?: number;
  nameFilter: string;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  sorting: SortingState;
  onSortingChange: (updater: SortingState | ((prev: SortingState) => SortingState)) => void;
  onNextPage: () => void;
  onPreviousPage: () => void;
  onPageSizeChange: (pageSize: number) => void;
  onNameFilterChange: (filter: string) => void;
  canWrite?: boolean;
}

export function RulesTable({
  columns,
  data,
  loading,
  pageInfo,
  pageSize,
  totalCount,
  nameFilter,
  statusFilter,
  onStatusFilterChange,
  sorting,
  onSortingChange,
  onNextPage,
  onPreviousPage,
  onPageSizeChange,
  onNameFilterChange,
  canWrite = true,
}: RulesTableProps) {
  const { t } = useTranslation();
  const { setSelectedRules, setResetRowSelection, setOpen } = usePromptProtectionRules();
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      columnVisibility,
      rowSelection,
    },
    enableRowSelection: true,
    getRowId: (row) => row.id,
    onRowSelectionChange: setRowSelection,
    onSortingChange,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    manualPagination: true,
    manualFiltering: true,
  });

  const filteredSelectedRows = useMemo(() => table.getFilteredSelectedRowModel().rows, [data, rowSelection, table]);
  const selectedCount = filteredSelectedRows.length;

  useEffect(() => {
    setResetRowSelection(() => () => setRowSelection({}));
  }, [setResetRowSelection]);

  useEffect(() => {
    setSelectedRules(filteredSelectedRows.map((row) => row.original as PromptProtectionRule));
  }, [filteredSelectedRows, setSelectedRules]);

  useEffect(() => {
    if (Object.keys(rowSelection).length > 0 && data.length > 0) {
      const dataIds = new Set(data.map((item) => item.id));
      const selectedIds = Object.keys(rowSelection);
      if (selectedIds.some((id) => !dataIds.has(id))) {
        setRowSelection({});
      }
    }
  }, [data, rowSelection]);

  return (
    <div className='flex flex-1 flex-col overflow-hidden'>
      <CatalogToolbar
        kind='rules'
        label={t('promptProtectionRules.filters.filterByName')}
        query={nameFilter}
        onQuery={value => { setRowSelection({}); onNameFilterChange(value); }}
        status={statusFilter}
        onStatus={status => { setRowSelection({}); onStatusFilterChange(status); }}
      />
      <div className='wivre-record-frame wivre-catalog relative min-h-0 flex-1 overflow-auto rounded-2xl border'>
        <RecordList kind='rules' table={table} loading={loading} desktopCards />
      </div>

      <div className='mt-4 flex-shrink-0'>
        <ServerSidePagination
          pageInfo={pageInfo}
          pageSize={pageSize}
          dataLength={data.length}
          totalCount={totalCount}
          selectedRows={selectedCount}
          onNextPage={onNextPage}
          onPreviousPage={onPreviousPage}
          onPageSizeChange={onPageSizeChange}
        />
      </div>

      {selectedCount > 0 && canWrite && (
        <SelectionBar>
          <div className='flex items-center gap-2 rounded-lg border bg-[var(--table-background)] px-4 py-2 shadow-lg'>
            <Button variant='ghost' size='icon' className='h-8 w-8' aria-label={t('wivre.deselect')} onClick={() => setRowSelection({})}>
              <IconX className='h-4 w-4' />
            </Button>
            <div className='flex items-center gap-1.5 px-2'>
              <span className='bg-primary text-primary-foreground flex h-6 min-w-6 items-center justify-center rounded px-1.5 text-xs font-medium'>
                {selectedCount}
              </span>
              <span className='text-muted-foreground text-sm'>{t('common.selected')}</span>
            </div>
            <PermissionGuard requiredScope='write_channels'>
              <>
                <Button variant='ghost' size='icon' className='h-8 w-8 text-green-600 hover:bg-green-100 hover:text-green-700' onClick={() => setOpen('bulkEnable')} title={t('common.buttons.enable')}>
                  <IconCheck className='h-4 w-4' />
                </Button>
                <Button variant='ghost' size='icon' className='h-8 w-8 text-amber-600 hover:bg-amber-100 hover:text-amber-700' onClick={() => setOpen('bulkDisable')} title={t('common.buttons.disable')}>
                  <IconBan className='h-4 w-4' />
                </Button>
                <Button variant='ghost' size='icon' className='text-destructive h-8 w-8 hover:bg-red-100 hover:text-red-700' onClick={() => setOpen('bulkDelete')} title={t('common.buttons.delete')}>
                  <IconTrash className='h-4 w-4' />
                </Button>
              </>
            </PermissionGuard>
          </div>
        </SelectionBar>
      )}
    </div>
  );
}
