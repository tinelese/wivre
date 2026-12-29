import { useRolesContext } from '../context/roles-context';
import { Button } from '@/components/ui/button';
import { RecordList } from '@/components/layout/record-list';
import { useState } from 'react';
import {
  ColumnDef,
  RowData,
  SortingState,
  VisibilityState,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  useReactTable,
} from '@tanstack/react-table';
import { useTranslation } from 'react-i18next';
import { ServerSidePagination } from '@/components/server-side-pagination';
import { Role, RoleConnection } from '../data/schema';
import { CatalogToolbar } from '@/components/layout/catalog-toolbar';
import { usePermissions } from '@/hooks/usePermissions';
import { ShieldCheck } from 'lucide-react';

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    className: string;
  }
}

interface DataTableProps {
  columns: ColumnDef<Role>[];
  loading?: boolean;
  data: Role[];
  pageInfo?: RoleConnection['pageInfo'];
  pageSize: number;
  totalCount?: number;
  onNextPage: () => void;
  onPreviousPage: () => void;
  onPageSizeChange: (pageSize: number) => void;
  searchFilter: string;
  onSearchFilterChange: (value: string) => void;
}

export function RolesTable({
  columns,
  data,
  loading,
  pageInfo,
  pageSize,
  totalCount,
  onNextPage,
  onPreviousPage,
  onPageSizeChange,
  searchFilter,
  onSearchFilterChange,
}: DataTableProps) {
  const { t } = useTranslation();
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [sorting, setSorting] = useState<SortingState>([]);

  const { setEditingRole: edit } = useRolesContext();
  const { rolePermissions } = usePermissions();
  const canEdit = rolePermissions.canEdit;

  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      columnVisibility,
    },
    getRowId: role => role.id,
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    manualFiltering: true,
    manualPagination: true,
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  });

  return (
    <div className='flex flex-1 flex-col overflow-hidden' data-testid='roles-table'>
      <CatalogToolbar kind='project-roles' label={t('roles.searchRoles')} query={searchFilter}
        onQuery={onSearchFilterChange} />
      <div className='wivre-record-frame wivre-catalog relative min-h-0 flex-1 overflow-auto rounded-2xl border'>
        <RecordList kind='roles' table={table} loading={loading} desktopCards
          directoryActions={role => canEdit && (
            <Button variant='outline' onClick={() => edit(role)}>
              <ShieldCheck />{t('roles.dialogs.edit.title')}
            </Button>
          )} />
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
          data-testid='pagination'
        />
      </div>
    </div>
  );
}
