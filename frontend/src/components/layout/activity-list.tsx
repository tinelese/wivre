import { type ReactNode, useState } from 'react';
import { type Table, flexRender } from '@tanstack/react-table';
import { useTranslation } from 'react-i18next';
import { CalendarRange, Eye, EyeOff, MessageSquareText, Search, Waypoints } from 'lucide-react';
import type { DateRangeField, DateTimeRangeValue } from '@/utils/date-range';
import type { AutoRefreshInterval } from '@/hooks/use-auto-refresh-interval';
import { useIsMobile } from '@/hooks/use-mobile';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { AutoRefreshControl } from '@/components/auto-refresh-control';
import { DateRangePicker } from '@/components/date-range-picker';
import { RecordView } from './record-list';
import { StatusChoices } from './status-choices';

type Activity = 'threads' | 'traces';

interface ActivityControls<T> {
  kind: Activity;
  table: Table<T>;
  query: string;
  onQueryChange: (query: string) => void;
  dateRange?: DateTimeRangeValue;
  onDateRangeChange?: (range?: DateTimeRangeValue) => void;
  dateRangeField?: DateRangeField;
  onDateRangeFieldChange?: (field: DateRangeField) => void;
  onDateRangeOpenChange?: (open: boolean) => void;
  statusFilter?: string[];
  onStatusFilterChange?: (statuses: string[]) => void;
  onRefresh?: () => void;
  showRefresh?: boolean;
  autoRefreshInterval?: AutoRefreshInterval;
  onAutoRefreshIntervalChange?: (interval: AutoRefreshInterval) => void;
  children?: ReactNode;
}

export function ActivityToolbar<T>({
  kind, table, query, onQueryChange, dateRange, onDateRangeChange, dateRangeField = 'lastRequestAt',
  onDateRangeFieldChange, onDateRangeOpenChange, statusFilter = [], onStatusFilterChange,
  onRefresh, showRefresh, autoRefreshInterval = null, onAutoRefreshIntervalChange, children,
}: ActivityControls<T>) {
  const { t } = useTranslation();
  const mobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const hasDate = Boolean(dateRange?.from || dateRange?.to);
  const search = kind === 'threads' ? t('threads.filters.filterThreadId') : t('traces.filters.filterTraceId');
  const filters = (
    <div className='wivre-activity-filters'>
      <DateRangePicker
        value={dateRange} onChange={onDateRangeChange} onOpenChange={onDateRangeOpenChange}
        headerExtra={onDateRangeFieldChange && (
          <div className='flex flex-wrap gap-2' role='group' aria-label={t('traces.filters.dateField')}>
            {(['lastRequestAt', 'createdAt'] as const).map(field => (
              <Button key={field} type='button' aria-pressed={dateRangeField === field}
                variant={dateRangeField === field ? 'secondary' : 'ghost'} onClick={() => onDateRangeFieldChange(field)}>
                {field === 'createdAt' ? t('common.columns.createdAt') : t('traces.columns.lastRequestAt')}
              </Button>
            ))}
          </div>
        )}
      />
      {showRefresh && onRefresh && onAutoRefreshIntervalChange && (
        <AutoRefreshControl interval={autoRefreshInterval} onIntervalChange={onAutoRefreshIntervalChange} onRefresh={onRefresh} />
      )}
      {children}
      {Boolean(hasDate || query.trim() || statusFilter.length || table.getState().columnFilters.length) && (
        <Button variant='ghost' onClick={() => {
          table.resetColumnFilters();
          onDateRangeChange?.(undefined);
          onQueryChange('');
          onStatusFilterChange?.([]);
          setOpen(false);
        }}>{t('common.clearFilters')}</Button>
      )}
    </div>
  );
  return (
    <div className='wivre-list-bar'>
      <div className='wivre-quick-row'>
        <StatusChoices
          label={t('common.columns.status')}
          testId={kind + '-status'}
          current={statusFilter.length ? statusFilter : ['default']}
          onChange={id => {
            if (id === 'default') onStatusFilterChange?.([]);
            else onStatusFilterChange?.(statusFilter.includes(id) ? statusFilter.filter(s => s !== id) : [...statusFilter, id]);
          }}
          choices={[
            { id: 'default', label: t('wivre.unarchived') },
            { id: 'active', label: t(kind + '.status.active'), tone: 'good' },
            { id: 'retained', label: t(kind + '.status.retained'), tone: 'warning' },
            { id: 'archived', label: t(kind + '.status.archived'), tone: 'idle' },
          ]}
        />
        <div className='wivre-search-tools'>
          <label className='wivre-list-search'>
            <Search aria-hidden='true' />
            <Input type='search' aria-label={search} placeholder={search} value={query}
              data-testid={kind + '-search'} onChange={event => onQueryChange(event.target.value)} />
          </label>
          <Button variant='outline' aria-expanded={open} data-testid={kind + '-filters'} onClick={() => setOpen(!open)}>
            <CalendarRange aria-hidden='true' />{t('common.filters.title')}{hasDate && <span>1</span>}
          </Button>
        </div>
      </div>
      {mobile ? (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side='bottom' className='max-h-[85dvh] overflow-y-auto px-4 pb-6'>
            <SheetHeader><SheetTitle>{t('common.filters.title')}</SheetTitle></SheetHeader>
            {filters}
          </SheetContent>
        </Sheet>
      ) : open && <div className='wivre-list-filters'>{filters}</div>}
    </div>
  );
}

export function FirstMessage({ message }: { message?: string | null }) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  if (!message) return <span className='text-muted-foreground'>—</span>;
  return (
    <div className='wivre-activity-message'>
      <Button variant='ghost' size='sm' aria-expanded={visible} onClick={() => setVisible(!visible)}>
        {visible ? <EyeOff /> : <Eye />}{t(visible ? 'wivre.hideMessage' : 'wivre.viewMessage')}
      </Button>
      {visible && <p>{message}</p>}
    </div>
  );
}

export function ActivityList<T extends { status?: string }>({ table, kind, loading, children }: {
  kind: Activity;
  table: Table<T>;
  loading?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const thread = kind === 'threads';
  const rows = table.getRowModel().rows;
  return (
    <RecordView kind={kind} desktopCards cards={
      <div className='wivre-activity-list' data-testid={kind + '-cards'}>
        {loading ? <p role='status'>{t('common.loading')}</p> : !rows.length ? <p>{t('common.noData')}</p> : rows.map(row => {
          const cells = new Map(row.getVisibleCells().map(cell => [cell.column.id, cell]));
          const cell = (id: string) => {
            const entry = cells.get(id);
            return entry && flexRender(entry.column.columnDef.cell, entry.getContext());
          };
          const count = thread ? 'traceCount' : 'requestCount';
          return (
            <article key={row.id}>
              <div className='wivre-activity-heading'>
                {thread ? <MessageSquareText /> : <Waypoints />}
                {cell('id')}
                <span>{t(kind + '.status.' + (row.original.status ?? 'active'))}</span>
                {cell(thread ? 'threadID' : 'traceID')}
              </div>
              <div className='wivre-activity-details'>
                {cells.has(count) && <span>{t(kind + '.columns.' + count)}{cell(count)}</span>}
                {cells.has('thread') && <span>{t('traces.columns.thread')}{cell('thread')}</span>}
                {cells.has('createdAt') && <div>{t('common.columns.createdAt')}{cell('createdAt')}</div>}
                {cells.has('lastRequestAt') && <div>{t('traces.columns.lastRequestAt')}{cell('lastRequestAt')}</div>}
              </div>
              {cell('firstUserQuery')}
              <div className='wivre-activity-actions'>{cell('details')}{cell('actions')}</div>
            </article>
          );
        })}
      </div>
    }>
      {children}
    </RecordView>
  );
}
