import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { flexRender, type Table } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, CircleAlert, FileSearch, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { Request } from '../data/schema';
import { useRequestColumnDrag } from './requests-column-drag';
import { RequestColumnResize } from './requests-column-resize';
import { requestColumnWidths, type RequestLayoutControls } from './requests-layout';

interface RequestsGridProps {
  table: Table<Request>;
  layout: RequestLayoutControls;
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
  if (!(event.target instanceof HTMLElement) || !event.currentTarget.contains(event.target)) return;
  const action = event.target.dataset.testid;
  if (action !== 'request-preview' && action !== 'request-details') return;
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
  const buttons = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-testid="' + action + '"]')];
  const index = buttons.indexOf(event.target);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : index + (event.key === 'ArrowDown' ? 1 : -1);
  event.preventDefault();
  buttons[next]?.focus();
}

export function RequestsGrid({ table, layout, loading, error, isFiltered, getColumnLabel, onRetry, onResetFilters, onPreview }: RequestsGridProps) {
  const { t } = useTranslation();
  const columns = table.getVisibleLeafColumns();
  const rows = table.getRowModel().rows;
  const sort = table.getState().sorting[0];
  const tableElement = useRef<HTMLTableElement>(null);
  const [viewport, setViewport] = useState(0);
  const [resizing, setResizing] = useState<{ id: string; width: number } | null>(null);
  const drag = useRequestColumnDrag(columns.map((column) => column.id), layout.move);
  useLayoutEffect(() => {
    const scrollport = tableElement.current?.parentElement;
    if (!scrollport) return;
    const measure = () => setViewport(scrollport.clientWidth);
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(scrollport);
    return () => observer.disconnect();
  }, []);

  const widths = requestColumnWidths(
    columns.map((column) => ({ id: column.id, size: column.getSize() })),
    resizing ? { ...layout.value.widths, [resizing.id]: resizing.width } : layout.value.widths,
    viewport
  );
  const tableWidth = widths.reduce((sum, width) => sum + width, 0);
  const labels = useMemo(() => new Map(columns.map(({ id }) => [id, getColumnLabel(id)] as const)), [columns, getColumnLabel]);

  // Resizing only changes colgroup widths. Reuse the full row tree until a
  // filter, sort, translation or set of visible columns changes.
  const renderedRows = useMemo(
    () => rows.map((row) => (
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
            <span className='request-log-mobile-label'>{labels.get(cell.column.id)}</span>
            {flexRender(cell.column.columnDef.cell, cell.getContext())}
          </td>
        ))}
      </tr>
    )),
    [rows, labels, sort, onPreview]
  );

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
        ref={tableElement}
        role='table'
        className={layout.value.wide ? 'request-log-table' : 'request-log-table request-log-adaptive'}
        data-density={layout.value.density}
        data-wide={layout.value.wide}
        data-testid='request-table'
        aria-label={t('requests.title')}
        aria-busy={!!loading}
        style={{ '--log-table-width': tableWidth + 'px' } as CSSProperties}
      >
        <colgroup>
          {columns.map((column, index) => <col key={column.id} style={{ width: widths[index] }} />)}
        </colgroup>
        <thead role='rowgroup'>
          <tr role='row'>
            {columns.map((column, index) => {
              const order = column.getIsSorted();
              const label = getColumnLabel(column.id);
              const SortIcon = order === 'asc' ? ArrowUp : order === 'desc' ? ArrowDown : ArrowUpDown;
              return (
                <th
                  role='columnheader'
                  scope='col'
                  key={column.id}
                  data-field={column.id}
                  {...drag.destination(column.id)}
                  aria-sort={order === 'asc' ? 'ascending' : order === 'desc' ? 'descending' : undefined}
                >
                  <div
                    className='request-heading-label'
                    title={t('common.dragToReorder', { label })}
                    tabIndex={column.getCanSort() ? undefined : 0}
                    aria-keyshortcuts='Shift+ArrowLeft Shift+ArrowRight'
                    {...drag.handle(column.id)}
                    onKeyDown={(event) => {
                      if (!event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
                      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                      const target = columns[index + (event.key === 'ArrowLeft' ? -1 : 1)];
                      event.preventDefault();
                      if (!target) return;
                      const control = event.target;
                      layout.move(column.id, target.id);
                      if (control instanceof HTMLElement) {
                        requestAnimationFrame(() => control.focus());
                      }
                    }}
                  >
                    {column.getCanSort() ? (
                      <button
                        type='button'
                        onClick={column.getToggleSortingHandler()}
                        aria-keyshortcuts='Shift+ArrowLeft Shift+ArrowRight'
                        title={t('requests.list.sortPage', { field: label })}
                        aria-label={t('requests.list.sortPage', { field: label })}
                      >
                        <span>{label}</span>
                        <SortIcon aria-hidden />
                      </button>
                    ) : label}
                  </div>
                  <RequestColumnResize
                    id={column.id}
                    label={label}
                    width={widths[index]}
                    active={resizing?.id === column.id}
                    preview={(width) => setResizing(width === undefined ? null : { id: column.id, width })}
                    commit={(width) => layout.resize(column.id, width)}
                  />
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
          ) : renderedRows}
        </tbody>
      </table>
    </>
  );
}
