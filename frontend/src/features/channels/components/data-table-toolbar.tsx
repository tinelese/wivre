import { useMemo, useEffect, useState, type ReactNode } from 'react';
import { Cross2Icon } from '@radix-ui/react-icons';
import { IconAdjustmentsHorizontal, IconSearch, IconList, IconTable } from '@tabler/icons-react';
import { Table } from '@tanstack/react-table';
import { useQueryModels } from '@/gql/models';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { useAllChannelTags } from '../data/channels';
import { useChannels } from '../context/channels-context';
import { DataTableViewOptions } from './data-table-view-options';

interface DataTableToolbarProps<TData> {
  table: Table<TData>;
  isFiltered?: boolean;
  selectedCount?: number;
  selectedTypeTab?: string;
  showErrorOnly?: boolean;
  statusChoices: ReactNode;
  providers: ReactNode;
  onClearFilters: () => void;
  compact: boolean;
  fullTable: boolean;
  onToggleView: () => void;
}

export function DataTableToolbar<TData>({
  table,
  isFiltered: externalIsFiltered,
  showErrorOnly,
  selectedTypeTab, statusChoices, providers, onClearFilters, compact, fullTable, onToggleView,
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
    <div className='wivre-list-bar'>
      <div className='wivre-quick-row'>
        {statusChoices}
        <div className='wivre-search-tools'>
          <div className='wivre-list-search'>
            <IconSearch aria-hidden='true' />
            <Input
              type='search'
              aria-label={t('channels.filters.filterByName')}
              placeholder={t('channels.filters.filterByName')}
              value={(table.getColumn('name')?.getFilterValue() as string) ?? ''}
              onChange={event => table.getColumn('name')?.setFilterValue(event.target.value)}
            />
          </div>
          <Button type='button' variant='outline' aria-expanded={advanced} onClick={() => setAdvanced(!advanced)} data-testid='channel-filters'>
            <IconAdjustmentsHorizontal aria-hidden='true' />{t('channels.filters.open')}{extra > 0 && <span>{extra}</span>}
          </Button>
          {!compact && <DataTableViewOptions table={table} />}
          {(
            <Button variant='outline' data-testid='channel-view' onClick={onToggleView} aria-pressed={fullTable}
              aria-label={t(fullTable ? 'wivre.compactList' : 'wivre.table')} title={t(fullTable ? 'wivre.compactList' : 'wivre.table')}>
              {fullTable ? <IconList /> : <IconTable />}
            </Button>
          )}
        </div>
      </div>
      {advanced && (
        <div className='wivre-list-filters'>
          <div>
            <Button variant='outline' aria-pressed={showTypeTabs} onClick={() => setShowTypeTabs(!showTypeTabs)}>
              {t('channels.filters.providerToggle')}
            </Button>
            <ChannelFacets table={table} />
            {compact && <DataTableViewOptions table={table} />}
            {(isFiltered || showErrorOnly || selectedTypeTab !== 'all') && (
              <Button variant='ghost' onClick={onClearFilters}>
                {t('common.filters.reset')}<Cross2Icon />
              </Button>
            )}
          </div>
          {providers}
        </div>
      )}
      {!advanced && extra > 0 && (
        <button className='wivre-filter-reset' onClick={onClearFilters}>
          {t('common.filters.reset')} <Cross2Icon />
        </button>
      )}
    </div>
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
