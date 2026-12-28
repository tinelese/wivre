import { Cross2Icon } from '@radix-ui/react-icons';
import { Table } from '@tanstack/react-table';
import { Search, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DateRangePicker } from '@/components/date-range-picker';
import type { DateTimeRangeValue } from '@/utils/date-range';
import { formatUserName } from '@/lib/utils';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { useApiKeyCreators } from '../data/creator-options';
import { ApiKeyStatus } from '../data/schema';

interface DataTableToolbarProps<TData> {
  table: Table<TData>;
  dateRange?: DateTimeRangeValue;
  onDateRangeChange?: (range: DateTimeRangeValue | undefined) => void;
  onResetFilters?: () => void;
  canViewCreators?: boolean;
}

export function DataTableToolbar<TData>({
  table,
  dateRange,
  onDateRangeChange,
  onResetFilters,
  canViewCreators = false,
}: DataTableToolbarProps<TData>) {
  const { t } = useTranslation();
  const hasDateRange = !!dateRange?.from || !!dateRange?.to;
  const isFiltered = table.getState().columnFilters.length > 0 || hasDateRange;

  const [advanced, setAdvanced] = useState(false);
  const extras = table.getState().columnFilters.filter(filter => filter.id !== 'name').length + Number(hasDateRange);
  const { data: usersData } = useApiKeyCreators(canViewCreators && advanced);

  const userOptions = useMemo(() => {
    if (!canViewCreators || !usersData?.edges) return [];

    return usersData.edges.map((edge) => ({
      value: edge.node.id,
      label: `${formatUserName(edge.node.firstName, edge.node.lastName)} (${edge.node.email})`,
    }));
  }, [canViewCreators, usersData]);

  const statusOptions = [
    {
      value: 'enabled' as ApiKeyStatus,
      label: t('apikeys.status.enabled'),
    },
    {
      value: 'disabled' as ApiKeyStatus,
      label: t('apikeys.status.disabled'),
    },
    {
      value: 'archived' as ApiKeyStatus,
      label: t('apikeys.status.archived'),
    },
  ];

  return (
    <div className='wivre-list-bar'>
      <div className='wivre-quick-row'>
        <div className='wivre-search-tools'>
          <div className='wivre-list-search'>
            <Search aria-hidden='true' />
            <Input
              type='search'
              aria-label={t('apikeys.filters.filterName')}
              placeholder={t('apikeys.filters.filterName')}
              value={(table.getColumn('name')?.getFilterValue() as string) ?? ''}
              onChange={event => table.getColumn('name')?.setFilterValue(event.target.value)}
            />
          </div>
          <Button variant='outline' aria-expanded={advanced} onClick={() => setAdvanced(!advanced)} data-testid='key-filters'>
            <SlidersHorizontal aria-hidden='true' />{t('common.filters.title')}{extras > 0 && <span>{extras}</span>}
          </Button>
        </div>
      </div>
      {advanced && (
        <div className='wivre-list-filters'>
          <div>
            {table.getColumn('status') && (
              <DataTableFacetedFilter column={table.getColumn('status')} title={t('apikeys.filters.status')} options={statusOptions} />
            )}
            {canViewCreators && table.getColumn('creator') && userOptions.length > 0 && usersData?.edges && (
              <DataTableFacetedFilter column={table.getColumn('creator')} title={t('apikeys.filters.creator')} options={userOptions} />
            )}
            <DateRangePicker value={dateRange} onChange={onDateRangeChange} />
            {isFiltered && (
              <Button
                variant='ghost'
                onClick={() => {
                  table.resetColumnFilters();
                  onDateRangeChange?.(undefined);
                  onResetFilters?.();
                }}
                className='h-8 px-2 lg:px-3'
              >
                {t('common.filters.reset')}
                <Cross2Icon className='ml-2 h-4 w-4' />
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
