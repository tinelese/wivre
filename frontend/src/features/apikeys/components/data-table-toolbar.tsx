import { Table } from '@tanstack/react-table';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ManagementToolbar } from '@/components/layout/management-toolbar';
import { ListOrder } from '@/components/layout/list-order';
import { DateRangePicker } from '@/components/date-range-picker';
import type { DateTimeRangeValue } from '@/utils/date-range';
import { formatUserName } from '@/lib/utils';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { useApiKeyCreators } from '../data/creator-options';
import { ApiKeyStatus } from '../data/schema';

interface DataTableToolbarProps<TData> {
  table: Table<TData>;
  typeChoices: ReactNode;
  dateRange?: DateTimeRangeValue;
  onDateRangeChange?: (range: DateTimeRangeValue | undefined) => void;
  onResetFilters?: () => void;
  canViewCreators?: boolean;
}

export function DataTableToolbar<TData>({
  table,
  typeChoices,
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

  const reset = () => {
    if (onResetFilters) {
      onResetFilters();
      return;
    }
    table.resetColumnFilters();
    onDateRangeChange?.(undefined);
  };

  return (
    <ManagementToolbar
      table={table}
      choices={typeChoices}
      searchLabel={t('apikeys.filters.filterName')}
      filters={{
        label: t('common.filters.title'),
        testId: 'key-filters',
        count: extras,
        open: advanced,
        onOpenChange: setAdvanced,
        onReset: isFiltered ? reset : undefined,
        controls: (
          <>
            {table.getColumn('status') && (
              <DataTableFacetedFilter column={table.getColumn('status')} title={t('apikeys.filters.status')} options={statusOptions} />
            )}
            {canViewCreators && table.getColumn('creator') && userOptions.length > 0 && (
              <DataTableFacetedFilter column={table.getColumn('creator')} title={t('apikeys.filters.creator')} options={userOptions} />
            )}
            <DateRangePicker value={dateRange} onChange={onDateRangeChange} />
            <ListOrder table={table} fields={['createdAt', 'name', 'updatedAt']} />
          </>
        ),
      }}
    />
  );
}
