import { useId, useRef, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import type { Table } from '@tanstack/react-table';
import { ArrowRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SelectionBar } from './record-list';

export function GatewayLink({ to }: { to: '/models' | '/channels' }) {
  const { t } = useTranslation();
  const { checkRouteAccess } = useRoutePermissions();
  if (!checkRouteAccess(to).hasAccess) return null;

  return (
    <nav aria-label={t('wivre.flow.connect')} className='wivre-gateway-link' data-testid='task-navigation'>
      <Link to={to}>
        {t(to === '/models' ? 'wivre.routing' : 'wivre.upstream')}
        <ArrowRight aria-hidden />
      </Link>
    </nav>
  );
}

// PageHeader moves this group into the phone dock without the surrounding main.
export function ManagementActions({ testId, children }: { testId: string; children: ReactNode }) {
  return (
    <div className='wivre-channel-actions wivre-management-controls' data-testid={testId}>
      {children}
    </div>
  );
}

interface ManagementSelectionProps {
  count: number;
  onClear: () => void;
  children: ReactNode;
}

export function ManagementSelection({ count, onClear, children }: ManagementSelectionProps) {
  const { t } = useTranslation();
  return (
    <SelectionBar>
      <div className='wivre-management-selection wivre-management-controls bg-background flex items-center gap-2 rounded-xl border px-4 py-2 shadow-lg'>
        <Button type='button' variant='ghost' size='icon' aria-label={t('home.clear')} onClick={onClear}>
          <X aria-hidden />
        </Button>
        <div className='flex items-center gap-1.5 px-2' role='status'>
          <span className='bg-primary text-primary-foreground flex h-6 min-w-6 items-center justify-center rounded px-1.5 text-xs font-medium'>
            {count}
          </span>
          <span className='text-muted-foreground text-sm'>{t('common.selected')}</span>
        </div>
        <div className='bg-border mx-2 h-6 w-px' />
        {children}
      </div>
    </SelectionBar>
  );
}

interface Filters {
  label: string;
  testId: string;
  count: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReset?: () => void;
  controls: ReactNode;
  footer?: ReactNode;
}

interface ManagementToolbarProps<T> {
  table: Table<T>;
  choices: ReactNode;
  searchLabel: string;
  searchPlaceholder?: string;
  actions?: ReactNode;
  filters?: Filters;
  children?: ReactNode;
}

export function ManagementToolbar<T>({
  table, choices, searchLabel, searchPlaceholder = searchLabel, actions, filters, children,
}: ManagementToolbarProps<T>) {
  const { t } = useTranslation();
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const name = table.getColumn('name');
  const reset = filters?.onReset && (
    <Button
      type='button'
      variant='ghost'
      className='wivre-filter-reset'
      onClick={() => {
        filters.onReset?.();
        // Reset removes its own button. Return focus to the disclosure.
        trigger.current?.focus();
      }}
    >
      {t('common.filters.reset')}<X aria-hidden />
    </Button>
  );

  return (
    <div className='wivre-list-bar wivre-management-bar wivre-management-controls'>
      <div className='wivre-quick-row'>
        {choices}
        <div className='wivre-search-tools'>
          <div className='wivre-list-search'>
            <Search aria-hidden />
            <Input
              type='search'
              aria-label={searchLabel}
              placeholder={searchPlaceholder}
              value={(name?.getFilterValue() as string) ?? ''}
              onChange={event => name?.setFilterValue(event.target.value)}
            />
          </div>
          {filters && (
            <Button
              type='button'
              ref={trigger}
              variant='outline'
              data-testid={filters.testId}
              aria-expanded={filters.open}
              aria-controls={filters.open ? panelId : undefined}
              onClick={() => filters.onOpenChange(!filters.open)}
              onKeyDown={event => {
                if (event.key === 'Escape' && filters.open) {
                  event.preventDefault();
                  filters.onOpenChange(false);
                }
              }}
            >
              <SlidersHorizontal aria-hidden />
              {filters.label}
              {filters.count > 0 && <small>{filters.count}</small>}
            </Button>
          )}
          {actions}
        </div>
      </div>
      {filters?.open && (
        <div
          id={panelId}
          role='group'
          aria-label={filters.label}
          className='wivre-list-filters'
          onKeyDown={event => {
            // Portalled menus and date pickers handle their own Escape.
            if (event.key !== 'Escape' || event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
            event.preventDefault();
            filters.onOpenChange(false);
            trigger.current?.focus();
          }}
        >
          <div>{filters.controls}{reset}</div>
          {filters.footer}
        </div>
      )}
      {filters && !filters.open && filters.count > 0 && reset}
      {children}
    </div>
  );
}
