import type { CSSProperties, KeyboardEvent } from 'react';
import { flexRender, type Table } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, CircleAlert, FileSearch, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { Request } from '../data/schema';

interface RequestsGridProps {
  table: Table<Request>;
  loading?: boolean;
  error?: boolean;
  isFiltered: boolean;
  getColumnLabel: (id: string) => string;
  onRetry: () => void;
  onResetFilters: () => void;
  onPreview: (id: string) => void;
}

// Move between equivalent actions. Leave Tab, browser shortcuts, tooltips
// and nested menus alone. The sticky header is offset by scroll-padding.
function moveFocus(event: KeyboardEvent<HTMLTableSectionElement>) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return;
  if (!(event.target instanceof HTMLButtonElement) || !event.currentTarget.contains(event.target)) return;
  const action = event.target.dataset.testid;
  if (action !== 'request-preview' && action !== 'request-details') return;
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-testid="' + action + '"]')];
  const index = buttons.indexOf(event.target);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : index + (event.key === 'ArrowDown' ? 1 : -1);
  event.preventDefault();
  buttons[next]?.focus();
}

export function RequestsGrid({ table, loading, error, isFiltered, getColumnLabel, onRetry, onResetFilters, onPreview }: RequestsGridProps) {
  const { t } = useTranslation();
  const columns = table.getVisibleLeafColumns();
  const rows = table.getRowModel().rows;
  const minWidth = columns.reduce((sum, column) => sum + column.getSize(), 0);
  const sort = table.getState().sorting[0];

  return (
    <>
      {error && rows.length > 0 && (
        <div role='alert' className='request-log-warning'>
          <CircleAlert aria-hidden />
          {t('requests.list.refreshFailed')}
          <Button variant='outline' size='sm' onClick={onRetry}>{t('common.buttons.retry')}</Button>
        </div>
      )}
      <table
        role='table'
        className='request-log-table'
        data-testid='request-table'
        aria-label={t('requests.title')}
        aria-busy={!!loading}
        style={{ '--log-table-min': (minWidth * 0.86) / 16 + 'rem' } as CSSProperties}
      >
        <colgroup>
          {columns.map((column) => <col key={column.id} style={{ width: (column.getSize() / minWidth) * 100 + '%' }} />)}
        </colgroup>
        <thead role='rowgroup'>
          <tr role='row'>
            {columns.map((column) => {
              const order = column.getIsSorted();
              const label = getColumnLabel(column.id);
              const SortIcon = order === 'asc' ? ArrowUp : order === 'desc' ? ArrowDown : ArrowUpDown;
              return (
                <th
                  role='columnheader'
                  scope='col'
                  key={column.id}
                  data-field={column.id}
                  aria-sort={order === 'asc' ? 'ascending' : order === 'desc' ? 'descending' : undefined}
                >
                  {column.getCanSort() ? (
                    <button
                      type='button'
                      onClick={column.getToggleSortingHandler()}
                      title={t('requests.list.sortPage', { field: label })}
                      aria-label={t('requests.list.sortPage', { field: label })}
                    >
                      <span>{label}</span>
                      <SortIcon aria-hidden />
                    </button>
                  ) : label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody role='rowgroup' onKeyDown={moveFocus}>
          {loading || !rows.length ? (
            <tr role='row'>
              <td role='cell' colSpan={columns.length}>
                <div className='request-log-empty' role={error ? 'alert' : 'status'}>
                  {loading ? (
                    <><LoaderCircle aria-hidden className='motion-safe:animate-spin' />{t('common.loading')}</>
                  ) : error ? (
                    <>
                      <CircleAlert aria-hidden />
                      {t('common.errors.loadFailed')}
                      <Button variant='outline' onClick={onRetry}>{t('common.buttons.retry')}</Button>
                    </>
                  ) : (
                    <>
                      <FileSearch aria-hidden />
                      {isFiltered ? t('common.noResultsFound') : t('common.noData')}
                      {isFiltered && <Button variant='outline' onClick={onResetFilters}>{t('common.clearFilters')}</Button>}
                    </>
                  )}
                </div>
              </td>
            </tr>
          ) : rows.map((row) => (
            <tr
              role='row'
              data-request-row={row.id}
              data-status={row.original.status}
              key={row.id}
              onClick={(event) => {
                const target = event.target;
                if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                if (!(target instanceof Element) || !event.currentTarget.contains(target)) return;
                if (target.closest('a,button,input,select,textarea,[role=img],[role=dialog]') || window.getSelection()?.isCollapsed === false) return;
                onPreview(row.id);
              }}
            >
              {row.getVisibleCells().map((cell) => (
                <td role='cell' key={cell.id} data-field={cell.column.id} data-sorted={sort?.id === cell.column.id}>
                  <span className='request-log-mobile-label'>{getColumnLabel(cell.column.id)}</span>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
