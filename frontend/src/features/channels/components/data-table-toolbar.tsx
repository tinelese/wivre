import { ListOrder } from '@/components/layout/list-order';
import { useMemo, useEffect, useState, type ReactNode } from 'react';
import { ManagementToolbar } from '@/components/layout/management-toolbar';
import { Table } from '@tanstack/react-table';
import { useQueryModels } from '@/gql/models';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { useAllChannelTags } from '../data/channels';
import { useChannels } from '../context/channels-context';
import { DataTableViewOptions } from './data-table-view-options';

interface DataTableToolbarProps<TData> {
  table: Table<TData>;
  isFiltered?: boolean;
  compact?: boolean;
  selectedTypeTab?: string;
  showErrorOnly?: boolean;
  statusChoices: ReactNode;
  providers: ReactNode;
  onClearFilters: () => void;
}

export function DataTableToolbar<TData>({
  table,
  isFiltered: externalIsFiltered,
  compact,
  showErrorOnly,
  selectedTypeTab, statusChoices, providers, onClearFilters,
}: DataTableToolbarProps<TData>) {
  const { t } = useTranslation();
  const [advanced, setAdvanced] = useState(false);
  const { showTypeTabs, setShowTypeTabs } = useChannels();
  const tableState = table.getState();
  const isFiltered = externalIsFiltered ?? tableState.columnFilters.length > 0;

  const extra = tableState.columnFilters.filter(filter => filter.id !== 'name' &&
    (filter.id !== 'status' || !Array.isArray(filter.value) || filter.value.length > 1 || filter.value.includes('archived'))).length
    + Number(selectedTypeTab !== 'all');

  return (
    <ManagementToolbar
      table={table}
      choices={statusChoices}
      searchLabel={t('channels.filters.filterByName')}
      searchPlaceholder={compact ? t('search.placeholder') : undefined}
      actions={<DataTableViewOptions table={table} />}
      filters={{
        label: t('channels.filters.open'),
        testId: 'channel-filters',
        count: extra,
        open: advanced,
        onOpenChange: setAdvanced,
        onReset: isFiltered || showErrorOnly || selectedTypeTab !== 'all' ? onClearFilters : undefined,
        controls: (
          <>
            <Button variant='outline' aria-pressed={showTypeTabs} onClick={() => setShowTypeTabs(!showTypeTabs)}>
              {t('channels.filters.providerToggle')}
            </Button>
            <ChannelFacets table={table} />
            <ListOrder table={table} fields={['createdAt', 'name', 'status', 'provider', 'orderingWeight', 'updatedAt']} />
          </>
        ),
        footer: providers,
      }}
    />
  );
}

// Defer model and tag queries until someone opens the filters.
function ChannelFacets<TData>({ table }: { table: Table<TData> }) {
  const { t } = useTranslation();
  // Get all channel tags from GraphQL
  const { data: allTags = [] } = useAllChannelTags();

  // Fetch models using the models query
  const { mutate: fetchModels, data: modelsData } = useQueryModels();

  // Fetch models on component mount
  useEffect(() => {
    fetchModels({
      statusIn: ['enabled', 'disabled'],
      includeMapping: true,
      includePrefix: true,
    });
  }, [fetchModels]);

  const tagOptions = useMemo(
    () =>
      allTags.map((tag) => ({
        value: tag,
        label: tag,
      })),
    [allTags]
  );

  const modelOptions = useMemo(() => {
    if (!modelsData) return [];
    return modelsData.map((model) => ({
      value: model.id,
      label: model.id,
    }));
  }, [modelsData]);

  const channelStatuses = useMemo(
    () => [
      {
        value: 'enabled',
        label: t('channels.status.enabled'),
      },
      {
        value: 'disabled',
        label: t('channels.status.disabled'),
      },
      {
        value: 'archived',
        label: t('channels.status.archived'),
      },
    ],
    [t]
  );

  return (
    <>
      {table.getColumn('status') && (
        <DataTableFacetedFilter column={table.getColumn('status')} title={t('channels.filters.status')} options={channelStatuses} />
      )}
      {table.getColumn('tags') && tagOptions?.length > 0 && (
        <DataTableFacetedFilter column={table.getColumn('tags')} title={t('channels.filters.tags')} options={tagOptions} singleSelect />
      )}
      {table.getColumn('model') && modelOptions?.length > 0 && (
        <DataTableFacetedFilter column={table.getColumn('model')} title={t('channels.filters.model')} options={modelOptions} singleSelect />
      )}
    </>
  );
}
