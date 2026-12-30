import { ListOrder } from '@/components/layout/list-order';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { Copy, Check } from 'lucide-react';
import { StatusChoices } from '@/components/layout/status-choices';
import { Search } from 'lucide-react';
import { SelectionBar } from '@/components/layout/record-list';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { format } from 'date-fns';
import {
  ColumnDef,
  ColumnFiltersState,
  ExpandedState,
  RowSelectionState,
  SortingState,
  VisibilityState,
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  IconBan,
  IconCheck,
  IconX,
  IconTrash,
  IconChevronDown,
  IconChevronRight,
  IconChevronsDown,
  IconChevronsUp,
  IconLink,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PermissionGuard } from '@/components/permission-guard';
import { useModelSettings } from '@/features/system/data/system';
import { useModels } from '../context/models-context';
import { referencePriceFields, type Model } from '../data/schema';
import { useReferencePriceFormat } from './models-catalog-prices';


export function useDeveloperLabel() {
  const { t, i18n } = useTranslation();
  return useCallback(
    (developer: string) => {
      const key = `models.developers.${developer}`;
      return i18n.exists(key) ? t(key) : developer;
    },
    [t, i18n]
  );
}

interface ModelsTableProps {
  columns: ColumnDef<Model>[];
  data: Model[];
  searchAction?: React.ReactNode;
  tools: React.ReactNode;
  loading?: boolean;
  totalCount?: number;
  nameFilter: string;
  sorting: SortingState;
  onSortingChange: (updater: SortingState | ((prev: SortingState) => SortingState)) => void;
  onNameFilterChange: (filter: string) => void;
  canWrite?: boolean;
}

export function ModelsTable({
  columns,
  data: available,
  searchAction,
  tools,
  loading,
  totalCount,
  nameFilter,
  sorting,
  onSortingChange,
  onNameFilterChange,
  canWrite = true,
}: ModelsTableProps) {
  const { t } = useTranslation();
  const getDeveloperLabel = useDeveloperLabel();
  const [view, setView] = useState('all');
  // The list API already returns the full model catalog matching the query.
  // Derive coverage from actual associations rather than assuming an enabled
  // model has an upstream. Never include hidden rows in bulk operations.
  const rowsByView = useMemo(() => ({
    all: available,
    linked: available.filter(model => model.associatedChannelCount > 0),
    unlinked: available.filter(model => model.associatedChannelCount === 0),
    disabled: available.filter(model => model.status === 'disabled'),
  }), [available]);
  const data = rowsByView[view as keyof typeof rowsByView] ?? available;
  const countsAvailable = !loading && available.length === totalCount;

  const { setSelectedModels, setResetRowSelection, setOpen, setCurrentDeveloper } = useModels();
  const { data: modelSettings } = useModelSettings();
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());

  useEffect(() => {
    const newColumnFilters: ColumnFiltersState = [];
    if (nameFilter) {
      newColumnFilters.push({ id: 'name', value: nameFilter });
    }
    setColumnFilters(newColumnFilters);
  }, [nameFilter]);

  const handleColumnFiltersChange = (updater: ColumnFiltersState | ((prev: ColumnFiltersState) => ColumnFiltersState)) => {
    const newFilters = typeof updater === 'function' ? updater(columnFilters) : updater;
    setColumnFilters(newFilters);

    const nameFilterValue = newFilters.find((filter) => filter.id === 'name')?.value as string;
    const newNameFilter = nameFilterValue || '';

    if (newNameFilter !== nameFilter) {
      setRowSelection({});
      setCollapsedGroups(new Set());
      onNameFilterChange(newNameFilter);
    }
  };

  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      columnVisibility,
      rowSelection,
      columnFilters,
      expanded,
    },
    enableRowSelection: true,
    getRowId: (row) => row.id,
    onRowSelectionChange: setRowSelection,
    onExpandedChange: setExpanded,
    onSortingChange,
    onColumnFiltersChange: handleColumnFiltersChange,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    getExpandedRowModel: getExpandedRowModel(),
    manualFiltering: true,
  });

  // Group rows by developer
  const groupedRows = useMemo(() => {
    const rows = table.getRowModel().rows;
    const groups = new Map<string, typeof rows>();
    rows.forEach((row) => {
      const developer = row.original.developer || 'Unknown';
      if (!groups.has(developer)) groups.set(developer, []);
      groups.get(developer)!.push(row);
    });
    return new Map([...groups.entries()].sort(([a], [b]) => a.localeCompare(b)));
  }, [table, data, sorting]);

  const allGroupsCollapsed = groupedRows.size > 0 && Array.from(groupedRows.keys()).every(key => collapsedGroups.has(key));
  const developerRuleCounts = useMemo(() => {
    const counts = new Map<string, number>();
    modelSettings?.developerSettings?.forEach((settings) => {
      counts.set(settings.developer, settings.associations?.length || 0);
    });
    return counts;
  }, [modelSettings?.developerSettings]);

  const toggleGroup = useCallback((developer: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(developer)) {
        next.delete(developer);
      } else {
        next.add(developer);
      }
      return next;
    });
  }, []);

  const toggleAllGroups = useCallback(() => {
    if (allGroupsCollapsed) {
      setCollapsedGroups(new Set());
    } else {
      setCollapsedGroups(new Set(groupedRows.keys()));
    }
  }, [allGroupsCollapsed, groupedRows]);

  const filteredSelectedRows = useMemo(() => table.getFilteredSelectedRowModel().rows, [table, rowSelection, data]);

  const selectedCount = filteredSelectedRows.length;

  useEffect(() => {
    const resetFn = () => {
      setRowSelection({});
    };
    setResetRowSelection(resetFn);
  }, [setResetRowSelection]);

  useEffect(() => {
    const selected = filteredSelectedRows.map((row) => row.original as Model);
    setSelectedModels(selected);
  }, [filteredSelectedRows, setSelectedModels]);

  useEffect(() => {
    if (selectedCount === 0) {
      setSelectedModels([]);
    }
  }, [selectedCount, setSelectedModels]);

  useEffect(() => {
    if (Object.keys(rowSelection).length > 0 && data.length > 0) {
      const dataIds = new Set(data.map((model) => model.id));
      const selectedIds = Object.keys(rowSelection);
      const anySelectedIdMissing = selectedIds.some((id) => !dataIds.has(id));

      if (anySelectedIdMissing) {
        setRowSelection({});
      }
    }
  }, [data, rowSelection]);

  return (
    <div className='wivre-models flex min-w-0 flex-1 flex-col overflow-hidden'>
      <div className='wivre-list-bar'>
        <div className='wivre-quick-row'>
          <StatusChoices
            label={t('models.filters.coverage')} testId='model-coverage' current={view}
            choices={[
              { id: 'all', label: t('models.filters.all'), count: loading ? undefined : totalCount },
              { id: 'linked', label: t('models.filters.linked'), count: countsAvailable ? rowsByView.linked.length : undefined, tone: 'good' },
              { id: 'unlinked', label: t('models.filters.unlinked'), count: countsAvailable ? rowsByView.unlinked.length : undefined, tone: 'warning' },
              { id: 'disabled', label: t('models.filters.disabled'), count: countsAvailable ? rowsByView.disabled.length : undefined, tone: 'idle' },
            ]}
            onChange={next => {
              setRowSelection({});
              setCollapsedGroups(new Set());
              setExpanded({});
              setView(next);
            }}
          />
          <div className='wivre-search-tools'>
            <div className='wivre-list-search'>
              <Search aria-hidden='true' />
              <Input
                type='search'
                aria-label={t('models.filters.filterByName')}
                placeholder={t('models.filters.filterByName')}
                value={(table.getColumn('name')?.getFilterValue() as string) ?? ''}
                onChange={event => table.getColumn('name')?.setFilterValue(event.target.value)}
              />
            </div>
            {searchAction}
          </div>
        </div>
        <div className='wivre-catalog-commands'>
          <div className='wivre-model-groups flex flex-wrap items-center gap-2'>
            {!loading && data.length > 0 && (
              <>
                <span className='text-muted-foreground text-sm'>
                  {t('models.groupedView.summary', { groups: groupedRows.size, models: data.length })}
                </span>
                {canWrite && <label className='flex min-h-12 cursor-pointer items-center gap-2 text-sm'>
                  <input type='checkbox' data-testid='models-select-all' className='size-5 shrink-0 accent-primary'
                    ref={node => { if (node) node.indeterminate = table.getIsSomePageRowsSelected(); }}
                    checked={table.getIsAllPageRowsSelected()} onChange={table.getToggleAllPageRowsSelectedHandler()} />
                  {t('common.columns.selectAll')}
                </label>}
                <Button data-testid='model-groups-toggle' variant='outline' size='sm' onClick={toggleAllGroups}
                  title={allGroupsCollapsed ? t('models.groupedView.expandAll') : t('models.groupedView.collapseAll')}
                  aria-label={allGroupsCollapsed ? t('models.groupedView.expandAll') : t('models.groupedView.collapseAll')}>
                  {allGroupsCollapsed ? <IconChevronsDown /> : <IconChevronsUp />}
                  <span>{allGroupsCollapsed ? t('models.groupedView.expandAll') : t('models.groupedView.collapseAll')}</span>
                </Button>
              </>
            )}
          </div>
          <ListOrder table={table} fields={['createdAt','name','status']}/>
          {tools}
        </div>
      </div>
      <div data-view='full' className='wivre-record-frame relative min-h-48 flex-1 overflow-auto rounded-2xl border border-[var(--table-border)]'>
        <div className='wivre-model-list' data-testid='models-cards'>
          {loading ? <p role='status'>{t('common.loading')}</p> : !groupedRows.size ? <p>{t('common.noData')}</p> :
            Array.from(groupedRows, ([developer, rows]) => {
              const collapsed = collapsedGroups.has(developer);
              return <section key={developer}>
                <div className='flex flex-wrap items-center justify-between gap-x-2 bg-muted/50 px-2'>
                  <button type='button' data-testid='model-group' className='flex min-h-12 min-w-0 flex-auto items-center gap-2 text-left font-semibold'
                    aria-expanded={!collapsed} onClick={() => toggleGroup(developer)}>
                    {collapsed ? <IconChevronRight /> : <IconChevronDown />}
                    <span className='break-all'>{getDeveloperLabel(developer)}</span>
                    <Badge variant='secondary'>{rows.length}</Badge>
                  </button>
                  {canWrite && <Button type='button' className='min-h-12' variant='ghost' size='sm'
                    onClick={() => { setCurrentDeveloper(developer); setOpen('developerAssociation'); }}>
                    <IconLink /><span className='max-sm:sr-only'>{t('models.actions.manageDeveloperAssociation')}</span><span aria-hidden className='sm:hidden'>{t('models.columns.associationRules')}</span>
                    <Badge variant='secondary'>{developerRuleCounts.get(developer) ?? 0}</Badge>
                  </Button>}
                </div>
                {!collapsed && rows.map(row => {
                  const cells = new Map(row.getVisibleCells().map(cell => [cell.column.id, cell]));
                  const render = (id: string) => {
                    const cell = cells.get(id);
                    return cell && flexRender(cell.column.columnDef.cell, cell.getContext());
                  };
                  return <article key={row.id} aria-label={row.original.modelID} data-selected={row.getIsSelected()}>
                    <div className='wivre-model-line'>
                      <div className='model-identity'>
                        {render('select')}{render('expand')}{render('icon')}
                        <div className='min-w-0 flex-1'>
                          {render('name')}
                          <ModelCode id={row.original.modelID}/>
                        </div>
                      </div>
                      <ModelFacts model={row.original}/>
                      <div className='model-bindings'>
                        {(['associationRules','associatedChannels'] as const).map(key =>
                          <div key={key}><span>{t('models.columns.' + key)}</span>{render(key)}</div>)}
                      </div>
                      <div className='model-actions'>
                        {render('type')}{render('status')}{render('actions')}
                      </div>
                    </div>
                    {row.getIsExpanded() && <ModelDetails model={row.original} />}
                  </article>;
                })}
              </section>;
            })}
        </div>
      </div>

      {selectedCount > 0 && canWrite && (
        <SelectionBar>
          <div className='flex items-center gap-2 rounded-lg border bg-[var(--table-background)] px-4 py-2 shadow-lg'>
            <div className='bg-border mx-2 h-6 w-px' />
            <Button variant='ghost' size='icon' className='h-8 w-8' aria-label={t('home.clear')} onClick={() => setRowSelection({})}>
              <IconX className='h-4 w-4' />
            </Button>
            <div className='flex items-center gap-1.5 px-2'>
              <span className='bg-primary text-primary-foreground flex h-6 min-w-6 items-center justify-center rounded px-1.5 text-xs font-medium'>
                {selectedCount}
              </span>
              <span className='text-muted-foreground text-sm'>{t('common.selected')}</span>
            </div>
            <div className='bg-border mx-2 h-6 w-px' />
            <PermissionGuard requiredScope='write_channels'>
              <>
                <Button
                  variant='ghost'
                  size='icon'
                  className='h-8 w-8 text-green-600 hover:bg-green-100 hover:text-green-700'
                  onClick={() => setOpen('bulkEnable')}
                  title={t('common.buttons.enable')}
                >
                  <IconCheck className='h-4 w-4' />
                </Button>
                <Button
                  variant='ghost'
                  size='icon'
                  className='h-8 w-8 text-amber-600 hover:bg-amber-100 hover:text-amber-700'
                  onClick={() => setOpen('bulkDisable')}
                  title={t('common.buttons.disable')}
                >
                  <IconBan className='h-4 w-4' />
                </Button>
                <Button
                  variant='ghost'
                  size='icon'
                  className='text-destructive h-8 w-8 hover:bg-red-100 hover:text-red-700'
                  onClick={() => setOpen('delete')}
                  title={t('common.buttons.delete')}
                >
                  <IconTrash className='h-4 w-4' />
                </Button>
              </>
            </PermissionGuard>
          </div>
        </SelectionBar>
      )}
    </div>
  );
}


function ModelCode({id}:{id:string}) {
  const {t}=useTranslation();
  const {isCopied,handleCopy}=useCopyToClipboard({text:id});
  return <button className='model-code' type='button' onClick={handleCopy} title={id} aria-label={t('wivre.list.copyId')+' '+id}>
    <code>{id}</code>{isCopied?<Check size={14}/>:<Copy size={14}/>}
  </button>;
}

function ModelFacts({model}:{model:Model}) {
  const {t}=useTranslation();
  const price=useReferencePriceFormat();
  const card=model.modelCard;
  const rate=(key:'input'|'output')=>{
    const amount=card?.cost?.[key];
    return amount==null || model.missingReferencePrices?.includes(key) ? '—' : price(amount);
  };
  const traits=[
    [t('wivre.list.tools'),card?.toolCall],
    [t('wivre.list.vision'),card?.vision],
    [t('wivre.list.reasoning'),card?.reasoning?.supported],
  ] as const;
  const input = rate('input');
  const output = rate('output');
  return <div className='model-facts' data-testid='model-facts'>
    <dl>
      <div><dt>{t('wivre.list.context')}</dt><dd>{card?.limit?.context?.toLocaleString() ?? '—'}</dd></div>
      <div><dt>{t('wivre.list.prices')}</dt><dd>
        <span aria-hidden>{input} / {output}</span>
        <span className='sr-only'>
          {t('models.modelCard.input')} {input === '—' ? t('wivre.list.unreported') : input} ·{' '}
          {t('models.modelCard.output')} {output === '—' ? t('wivre.list.unreported') : output}
        </span>
      </dd></div>
    </dl>
    <div className='model-traits'>{traits.map(([label,state])=>
      <span key={label} data-supported={state===true}>{label}{' '}
        <span aria-hidden>{state==null?'—':state?'✓':'×'}</span>
        <span className='sr-only'>{t(state == null ? 'wivre.list.unreported' : state ? 'wivre.list.supported' : 'wivre.list.unsupported')}</span>
      </span>)}</div>
  </div>;
}

function ModelDetails({ model }: { model: Model }) {
  const { t } = useTranslation();
  const formatPrice = useReferencePriceFormat();
  const card = model.modelCard;
  const capability = (value?: boolean | null) =>
    t(value == null ? 'wivre.list.unreported' : value ? 'wivre.list.supported' : 'wivre.list.unsupported');
  const reasoningDefault = card?.reasoning?.default;
  const groups: [string, [string, React.ReactNode][]][] = [
    [t('models.expandedRow.basic'), [
      [t('models.columns.group'), model.group],
      [t('common.columns.createdAt'), format(model.createdAt, 'yyyy-MM-dd HH:mm')],
      [t('common.columns.updatedAt'), format(model.updatedAt, 'yyyy-MM-dd HH:mm')],
      [t('models.columns.remark'), model.remark],
    ]],
    [t('models.expandedRow.capabilities'), [
      [t('models.modelCard.toolCall'), capability(card?.toolCall)],
      [t('models.modelCard.vision'), capability(card?.vision)],
      [t('models.modelCard.temperature'), capability(card?.temperature)],
      [t('models.modelCard.reasoning'), capability(card?.reasoning?.supported)],
      [t('wivre.list.defaultReasoning'), t(reasoningDefault == null ? 'wivre.list.unreported' : reasoningDefault ? 'wivre.list.yes' : 'wivre.list.no')],
    ]],
    [t('models.modelCard.modalities'), [
      [t('models.modelCard.input'), card?.modalities?.input?.join(', ')],
      [t('models.modelCard.output'), card?.modalities?.output?.join(', ')],
      [t('models.modelCard.context'), card?.limit?.context?.toLocaleString()],
      [t('models.modelCard.limit') + ' · ' + t('models.modelCard.output'), card?.limit?.output?.toLocaleString()],
    ]],
    [t('models.modelCard.cost') + ' ($/M)', referencePriceFields.map(field => {
      const cost = model.missingReferencePrices?.includes(field) ? undefined : card?.cost?.[field];
      return [t('models.modelCard.' + field), cost == null ? t('wivre.list.unreported') : formatPrice(cost)];
    })],
    [t('models.modelCard.dates'), [
      [t('models.modelCard.knowledge'), card?.knowledge],
      [t('models.modelCard.releaseDate'), card?.releaseDate],
      [t('models.modelCard.lastUpdated'), card?.lastUpdated],
    ]],
  ];
  return <div id={'model-details-' + model.id} className='wivre-model-details' data-testid='model-details'>
    {groups.map(([title, fields]) => <section className='min-w-0' key={title}>
      <h4 className='mb-2 font-semibold'>{title}</h4>
      <dl>{fields.map(([label,value]) => <div key={label} className='flex flex-wrap justify-between gap-x-2 py-0.5'>
        <dt className='text-muted-foreground'>{label}</dt>
        <dd className='break-all'>{value == null || value === '' ? '—' : value}</dd>
      </div>)}</dl>
    </section>)}
  </div>;
}
