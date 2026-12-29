'use client';

import { ColumnDef, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import type { PageInfo } from '@/gql/pagination';
import { useTranslation } from 'react-i18next';
import { CatalogToolbar } from '@/components/layout/catalog-toolbar';
import { RecordList } from '@/components/layout/record-list';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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
        <RecordList kind='storage' table={table} loading={loading} desktopCards />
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
