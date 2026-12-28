import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { Search, SearchX, RotateCw } from 'lucide-react';
import type { PageInfo } from '@/gql/pagination';
import { useDebounce } from '@/hooks/use-debounce';
import { usePaginationSearch } from '@/hooks/use-pagination-search';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ServerSidePagination } from '@/components/server-side-pagination';
import { RecordList } from './record-list';
import { StatusChoices } from './status-choices';

export function useTeamDirectory(kind: 'projects' | 'users' | 'members') {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(0);
  const key = kind === 'members' ? 'project-users' : kind;
  const paging = usePaginationSearch({ pageSizeStorageKey: key + '-table-page-size' });
  const query = useDebounce(search.trim(), 250);
  const resetPage = () => {
    setPage(0);
    if (paging.startCursor || paging.endCursor || paging.cursorHistory.length) paging.resetCursor();
  };
  return {
    kind, search, status, query, paging, page, setPage, resetPage,
    update: (term: string, choice: string) => {
      if (term === search && status === choice) return;
      setSearch(term);
      setStatus(choice);
      resetPage();
    },
  };
}

interface DirectoryProps<T> {
  controls: ReturnType<typeof useTeamDirectory>;
  data: T[];
  columns: ColumnDef<T>[];
  loading: boolean;
  failed: boolean;
  retry: () => void;
  total?: number;
  pageInfo?: PageInfo;
  actions?: (item: T) => ReactNode;
}

export function TeamDirectory<T extends { id: string }>({
  controls, data, columns, loading, failed, retry, total, pageInfo, actions,
}: DirectoryProps<T>) {
  const { t } = useTranslation();
  const { kind, status, search, update, paging, setPage, page, resetPage } = controls;
  const { pageSize, setPageSize, setCursors } = paging;
  const projects = kind === 'projects';
  const members = kind === 'members';
  const table = useReactTable({
    data, columns, getCoreRowModel: getCoreRowModel(), getRowId: item => item.id,
    manualFiltering: true, manualPagination: true,
  });
  const term = projects ? t('projects.searchProjects') : t('users.searchDirectory');
  const filtered = search.trim() !== '' || status !== 'all';
  const previous = members ? page > 0 : Boolean(pageInfo?.hasPreviousPage || paging.paginationArgs.after);
  const next = members ? (page + 1) * pageSize < (total ?? 0) : Boolean(pageInfo?.hasNextPage);
  const step = (direction: 'before' | 'after') => {
    if (members) setPage(page + (direction === 'after' ? 1 : -1));
    else setCursors(pageInfo?.startCursor ?? undefined, pageInfo?.endCursor ?? undefined, direction);
  };
  return (
    <div className='wivre-directory flex min-h-0 flex-1 flex-col overflow-hidden' data-testid={kind + '-table'}>
      <div className='wivre-list-bar'>
        <div className='wivre-quick-row'>
          <StatusChoices
            testId={kind + '-status'}
            label={t('common.columns.status')}
            current={status}
            onChange={choice => update(search, choice)}
            choices={[
              { id: 'all', label: t('common.all') },
              projects ? { id: 'active', label: t('projects.status.active'), tone: 'good' } :
                { id: 'activated', label: t('users.status.activated'), tone: 'good' },
              projects ? { id: 'archived', label: t('projects.status.archived'), tone: 'idle' } :
                { id: 'deactivated', label: t('users.status.deactivated'), tone: 'idle' },
            ]}
          />
          <div className='wivre-search-tools'>
            <label className='wivre-list-search'>
              <Search aria-hidden='true' />
              <Input type='search' aria-label={term} placeholder={term} value={search}
                data-testid={kind + '-search'} onChange={event => update(event.target.value, status)} />
            </label>
          </div>
        </div>
      </div>
      <div className='wivre-record-frame relative min-h-0 flex-1 overflow-auto rounded-2xl border' aria-busy={loading}>
        {failed ? (
          <div role='alert' className='wivre-directory-note'>
            <p>{t('common.errors.loadFailed')}</p>
            <Button variant='outline' onClick={retry}><RotateCw />{t('common.buttons.retry')}</Button>
          </div>
        ) : !loading && !data.length ? (
          <div role='status' className='wivre-directory-note' data-testid={kind + '-empty'}>
            <SearchX aria-hidden='true' />
            <p>{filtered ? t('common.noResults') : t('common.noData')}</p>
            {filtered && <Button variant='outline' onClick={() => update('', 'all')}>{t('common.filters.reset')}</Button>}
          </div>
        ) : (
          <RecordList kind={projects ? 'projects' : 'users'} table={table} loading={loading} directoryActions={actions} desktopCards>
            <Table>
              <TableHeader className='sticky top-0 z-20 bg-[var(--table-header)]'>
                {table.getHeaderGroups().map(group => (
                  <TableRow key={group.id}>
                    {group.headers.map(header => (
                      <TableHead key={header.id}>{flexRender(header.column.columnDef.header, header.getContext())}</TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {loading && <TableRow><TableCell colSpan={columns.length}>{t('common.loading')}</TableCell></TableRow>}
                {table.getRowModel().rows.map(row => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map(cell => (
                      <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </RecordList>
        )}
      </div>
      {!failed && (previous || next || pageSize !== 20 || data.length >= 10) && (
        <div className='mt-3 shrink-0'>
          <ServerSidePagination
            pageInfo={{ hasPreviousPage: previous, hasNextPage: next }}
            pageSize={pageSize} dataLength={data.length} totalCount={total}
            onPreviousPage={() => step('before')} onNextPage={() => step('after')}
            onFirstPage={resetPage} onPageSizeChange={size => { setPage(0); setPageSize(size); }}
          />
        </div>
      )}
    </div>
  );
}
