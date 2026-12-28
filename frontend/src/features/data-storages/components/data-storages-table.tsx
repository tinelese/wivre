'use client';

import { ColumnDef, flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import type { PageInfo } from '@/gql/pagination';
import { useTranslation } from 'react-i18next';
import { CatalogToolbar } from '@/components/layout/catalog-toolbar';
import { RecordList } from '@/components/layout/record-list';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TableSkeleton } from '@/components/ui/table-skeleton';
import { ServerSidePagination } from '@/components/server-side-pagination';
import { DataStorage } from '../data/data-storages';

interface DataStoragesTableProps {
  data: DataStorage[];
  columns: ColumnDef<DataStorage>[];
  loading?: boolean;
  pageInfo?: PageInfo;
  pageSize: number;
  totalCount?: number;
  nameFilter: string;
  typeFilter: string[];
  statusFilter: string[];
  onNextPage: () => void;
  onPreviousPage: () => void;
  onPageSizeChange: (pageSize: number) => void;
  onNameFilterChange: (filter: string) => void;
  onTypeFilterChange: (filters: string[]) => void;
  onStatusFilterChange: (filters: string[]) => void;
}

export function DataStoragesTable({
  data,
  columns,
  loading,
  pageInfo,
  pageSize,
  totalCount,
  nameFilter,
  statusFilter,
  typeFilter,
  onStatusFilterChange,
  onTypeFilterChange,
  onNextPage,
  onPreviousPage,
  onPageSizeChange,
  onNameFilterChange,
}: DataStoragesTableProps) {
  const { t } = useTranslation();

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: record => record.id,
  });

  return (
    <div className='flex flex-1 flex-col overflow-hidden'>
      <CatalogToolbar
        kind='storage'
        label={t('dataStorages.filters.searchByName')}
        query={nameFilter}
        onQuery={onNameFilterChange}
        status={statusFilter.length > 1 ? 'all' : statusFilter[0] ?? 'active'}
        onStatus={value => onStatusFilterChange(value === 'all' ? ['active', 'archived'] : [value])}
        choices={[
          { id: 'all', label: t('common.all') },
          { id: 'active', label: t('dataStorages.status.active'), tone: 'good' },
          { id: 'archived', label: t('dataStorages.status.archived'), tone: 'idle' },
        ]}
      >
        <Select value={typeFilter[0] ?? 'all'} onValueChange={choice => onTypeFilterChange(choice === 'all' ? [] : [choice])}>
          <SelectTrigger aria-label={t('dataStorages.columns.type')} data-testid='storage-type' className='max-w-[48%]'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value='all'>{t('wivre.allStorage')}</SelectItem>
            {['database', 'fs', 's3', 'gcs', 'webdav'].map(type => (
              <SelectItem key={type} value={type}>{t('dataStorages.types.' + type)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CatalogToolbar>
      <div data-testid='data-storages-table-scroll' className='wivre-record-frame wivre-catalog relative min-h-0 flex-1 overflow-auto rounded-2xl border'>
        <RecordList kind='storage' table={table} loading={loading} desktopCards>
        <Table className='border-separate border-spacing-0 rounded-2xl bg-[var(--table-background)]'>
          <TableHeader className='sticky top-0 z-20 bg-[var(--table-header)] shadow-sm'>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className='group/row border-0'>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id} className='text-muted-foreground border-0 text-xs font-semibold tracking-wider uppercase'>
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody className='space-y-1 !bg-[var(--table-background)] p-2'>
            {loading ? (
              <TableSkeleton rows={pageSize} columns={columns.length} />
            ) : table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() && 'selected'}
                  className='group/row table-row-hover rounded-xl border-0 !bg-[var(--table-background)] transition-all duration-200 ease-in-out'
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className='border-0 bg-inherit px-4 py-3'>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow className='!bg-[var(--table-background)]'>
                <TableCell colSpan={columns.length} className='h-24 !bg-[var(--table-background)] text-center'>
                  {t('common.noData')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        </RecordList>
      </div>

      <div className='mt-4 flex-shrink-0' data-testid='data-storages-pagination'>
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
