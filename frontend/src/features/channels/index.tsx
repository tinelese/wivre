import { instanceKey } from '../../lib/app-path.ts';
import { useState, useMemo, useCallback, useEffect, useRef, lazy, Suspense } from 'react';
import { Link, useSearch } from '@tanstack/react-router';
import { SortingState } from '@tanstack/react-table';
import { useTranslation } from 'react-i18next';
import { useDebounce } from '@/hooks/use-debounce';
import { usePaginationSearch } from '@/hooks/use-pagination-search';
import { usePermissions } from '@/hooks/usePermissions';
import { Main } from '@/components/layout/main';
import { GatewayLink } from '@/components/layout/management-toolbar';
import { PageHeader } from '@/components/layout/page-header';
import { createColumns } from './components/channels-columns';
import { StatusChoices } from '@/components/layout/status-choices';
import { ChannelsPrimaryButtons } from './components/channels-primary-buttons';
import { ChannelsRoutingDialog } from './components/channels-routing-dialog';
import { ChannelsTable } from './components/channels-table';
import { ChannelsTypeTabs } from './components/channels-type-tabs';
import ChannelsProvider, { useChannels } from './context/channels-context';
import {
  DEFAULT_CHANNEL_COLUMN_VISIBILITY,
  parseChannelColumnVisibility,
  useQueryChannels,
  useChannelTypes,
  useChannelStatusCounts,
  useChannelProbeData,
  type ChannelListColumnVisibility,
} from './data/channels';
import { useQuotaRoutingSettings } from '@/features/system/data/system';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';

const ChannelsDialogs = lazy(() => import('./components/channels-dialogs').then((m) => ({ default: m.ChannelsDialogs })));

function ChannelsContent() {
  const { t } = useTranslation();
  const { channel: focusedChannel } = useSearch({ from: '/_authenticated/channels/' });
  const { channelPermissions, hasSystemScope } = usePermissions();
  const { data: quotaRoutingSettings } = useQuotaRoutingSettings();
  const queryClient = useQueryClient();
  const authUserId = useAuthStore((state) => state.auth.user?.id);
  const canReadSystemSettings = hasSystemScope('read_settings');
  const quotaRoutingCacheKey = `${authUserId ?? 'signed-out'}:${canReadSystemSettings}`;
  const previousQuotaRoutingCacheKey = useRef<string | undefined>(undefined);
  const currentQuotaRoutingSettings = previousQuotaRoutingCacheKey.current === quotaRoutingCacheKey ? quotaRoutingSettings : undefined;
  useEffect(() => {
    if (previousQuotaRoutingCacheKey.current == null) {
      previousQuotaRoutingCacheKey.current = quotaRoutingCacheKey;
      return;
    }
    if (previousQuotaRoutingCacheKey.current === quotaRoutingCacheKey) return;
    previousQuotaRoutingCacheKey.current = quotaRoutingCacheKey;
    void queryClient.removeQueries({ queryKey: ['quotaRoutingSettings'] });
  }, [queryClient, quotaRoutingCacheKey]);
  const { showTypeTabs } = useChannels();
  const { pageSize, setCursors, setPageSize, resetCursor, paginationArgs } = usePaginationSearch({
    defaultPageSize: 20,
    pageSizeStorageKey: 'channels-table-page-size',
  });
  const [nameFilter, setNameFilter] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [tagFilter, setTagFilter] = useState<string>('');
  const [modelFilter, setModelFilter] = useState<string>('');
  const [selectedTypeTab, setSelectedTypeTab] = useState<string>('all');
  const [showErrorOnly, setShowErrorOnly] = useState<boolean>(false);
  const [sorting, setSorting] = useState<SortingState>(() => {
    const stored = localStorage.getItem(instanceKey('channels-table-sorting'));
    if (stored) {
      try {
        return JSON.parse(stored);
      } catch {
        return [{ id: 'createdAt', desc: true }];
      }
    }
    return [{ id: 'createdAt', desc: true }];
  });
  const [columnVisibility, setColumnVisibility] = useState<ChannelListColumnVisibility>(() => {
    try {
      const stored = localStorage.getItem(instanceKey('channels-table-column-visibility'));
      if (!stored) return DEFAULT_CHANNEL_COLUMN_VISIBILITY;
      return parseChannelColumnVisibility(JSON.parse(stored));
    } catch {
      return DEFAULT_CHANNEL_COLUMN_VISIBILITY;
    }
  });

  useEffect(() => {
    localStorage.setItem(instanceKey('channels-table-sorting'), JSON.stringify(sorting));
  }, [sorting]);

  useEffect(() => {
    if (!showTypeTabs && selectedTypeTab !== 'all') {
      setSelectedTypeTab('all');
      resetCursor();
    }
  }, [showTypeTabs, selectedTypeTab, resetCursor]);

  // Fetch channel types for tabs
  const { data: channelTypeCounts = [] } = useChannelTypes(statusFilter.length > 0 ? statusFilter : ['enabled', 'disabled']);

  const { data: counts } = useChannelStatusCounts();
  // A narrower result set must not show gateway-wide counts as matching rows.
  const totals = focusedChannel || nameFilter || typeFilter.length || tagFilter || modelFilter || selectedTypeTab !== 'all' ? undefined : counts;

  // Debounce the name filter to avoid excessive API calls
  const debouncedNameFilter = useDebounce(nameFilter, 300);

  // Get types for the selected tab
  const tabFilteredTypes = useMemo(() => {
    if (selectedTypeTab === 'all') {
      return [];
    }
    // Filter types that start with the selected prefix
    return channelTypeCounts.filter(({ type }) => type.startsWith(selectedTypeTab)).map(({ type }) => type);
  }, [selectedTypeTab, channelTypeCounts]);

  // Build where clause with filters using useMemo
  const whereClause = useMemo(() => {
    const where: Record<string, string | string[] | boolean> = {};
    if (focusedChannel) where.id = focusedChannel;
    if (debouncedNameFilter) {
      where.nameContainsFold = debouncedNameFilter;
    }
    // Combine tab filter with manual type filter
    const combinedTypeFilter = [...typeFilter];
    if (tabFilteredTypes.length > 0) {
      // If tab is selected, use tab types
      combinedTypeFilter.push(...tabFilteredTypes);
    }
    if (combinedTypeFilter.length > 0) {
      where.typeIn = Array.from(new Set(combinedTypeFilter)); // Remove duplicates
    }
    if (statusFilter.length > 0) {
      where.statusIn = statusFilter;
    } else {
      // By default, exclude archived channels when no status filter is applied
      where.statusIn = ['enabled', 'disabled'];
    }
    if (showErrorOnly) {
      where.errorMessageNotNil = true;
    }
    return Object.keys(where).length > 0 ? where : undefined;
  }, [focusedChannel, debouncedNameFilter, typeFilter, tabFilteredTypes, statusFilter, showErrorOnly]);

  const currentOrderBy = useMemo(() => {
    if (sorting.length === 0) {
      return { field: 'CREATED_AT', direction: 'DESC' } as const;
    }
    const [primary] = sorting;
    switch (primary.id) {
      case 'orderingWeight':
        return { field: 'ORDERING_WEIGHT', direction: primary.desc ? 'DESC' : 'ASC' } as const;
      case 'name':
        return { field: 'NAME', direction: primary.desc ? 'DESC' : 'ASC' } as const;
      case 'status':
        return { field: 'STATUS', direction: primary.desc ? 'DESC' : 'ASC' } as const;
      case 'provider':
      case 'type':
        return { field: 'TYPE', direction: primary.desc ? 'DESC' : 'ASC' } as const;
      case 'createdAt':
        return { field: 'CREATED_AT', direction: primary.desc ? 'DESC' : 'ASC' } as const;
      case 'updatedAt':
        return { field: 'UPDATED_AT', direction: primary.desc ? 'DESC' : 'ASC' } as const;
      default:
        return { field: 'CREATED_AT', direction: 'DESC' } as const;
    }
  }, [sorting]);

  const {
    data,
    isLoading,
    error, refetch,
  } = useQueryChannels({
    ...paginationArgs,
    where: whereClause,
    orderBy: currentOrderBy,
    hasTag: tagFilter || undefined,
    model: modelFilter || undefined,
    columnVisibility,
  });

  const channelIDs = useMemo(() => {
    return data?.edges?.map((edge) => edge.node.id) || [];
  }, [data?.edges]);

  const { data: probeData } = useChannelProbeData(channelIDs, { enabled: columnVisibility.health !== false });

  const channelsWithProbeData = useMemo(() => {
    if (!data?.edges) return [];
    
    const probeMap = new Map(probeData?.map((probe) => [probe.channelID, probe.points]) || []);
    
    return data.edges.map((edge) => ({
      ...edge.node,
      probePoints: probeMap.get(edge.node.id) || [],
    }));
  }, [data?.edges, probeData]);

  const handleNextPage = useCallback(() => {
    if (data?.pageInfo?.hasNextPage && data?.pageInfo?.endCursor) {
      setCursors(data.pageInfo.startCursor ?? undefined, data.pageInfo.endCursor ?? undefined, 'after');
    }
  }, [data?.pageInfo, setCursors]);

  const handlePreviousPage = useCallback(() => {
    if (data?.pageInfo?.hasPreviousPage) {
      setCursors(data.pageInfo.startCursor ?? undefined, data.pageInfo.endCursor ?? undefined, 'before');
    }
  }, [data?.pageInfo, setCursors]);

  const handlePageSizeChange = useCallback(
    (newPageSize: number) => {
      setPageSize(newPageSize);
    },
    [setPageSize]
  );

  const handleNameFilterChange = useCallback(
    (filter: string) => {
      setNameFilter(filter);
      resetCursor();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const handleTypeFilterChange = useCallback(
    (filters: string[]) => {
      setTypeFilter(filters);
      resetCursor();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const handleTabChange = useCallback(
    (tab: string) => {
      setSelectedTypeTab(tab);
      setTypeFilter([]);
      resetCursor();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setSelectedTypeTab, setTypeFilter]
  );

  const handleStatusFilterChange = useCallback(
    (filters: string[]) => {
      setStatusFilter(filters);
      setShowErrorOnly(false);
      resetCursor();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const handleTagFilterChange = useCallback(
    (filter: string) => {
      setTagFilter(filter);
      resetCursor();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const handleModelFilterChange = useCallback(
    (filter: string) => {
      setModelFilter(filter);
      resetCursor();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const selectStatus = (next: string) => {
    const filters = next === 'enabled' || next === 'disabled' ? [next] : [];
    setStatusFilter(filters);
    setShowErrorOnly(next === 'errors');
    setSelectedTypeTab('all');
    resetCursor();
  };

  const resetFilters = () => {
    setNameFilter('');
    setTypeFilter([]);
    setTagFilter('');
    setModelFilter('');
    selectStatus('all');
  };

  const columns = useMemo(
     () => createColumns(t, channelPermissions.canWrite, currentQuotaRoutingSettings?.defaultMode),
     [t, channelPermissions.canWrite, currentQuotaRoutingSettings?.defaultMode]
  );

  return (
    <div className='flex min-h-0 min-w-0 flex-1 flex-col'>
      {error && (
        <div role='alert' className='flex flex-wrap items-center gap-2 p-3 text-sm'>
          {t('common.loadError')}
          <button type='button' className='rounded-xl border px-3 py-2' onClick={() => void refetch()}>{t('channels.filters.retry')}</button>
        </div>
      )}
      {focusedChannel && (
        <div className='mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-accent px-3 py-2 text-sm text-accent-foreground'>
          <span>{t('channels.filters.focused')}</span>
          <Link to='/channels' search={{}} className='inline-flex min-h-11 items-center px-2 font-medium underline underline-offset-4'>
            {t('channels.filters.showAll')}
          </Link>
        </div>
      )}
      <ChannelsTable
        statusChoices={
          <StatusChoices
            testId='channel-status-filters'
            label={t('channels.filters.status')}
            current={showErrorOnly ? 'errors' : statusFilter.length ? statusFilter.length === 1 ? statusFilter[0] : undefined : 'all'}
            onChange={selectStatus}
            choices={[
              { id: 'all', label: t('channels.tabs.all'), count: totals?.all },
              { id: 'enabled', label: t('channels.filters.active'), count: totals?.enabled, tone: 'good' },
              { id: 'errors', label: t('channels.filters.errors'), count: totals?.errors, tone: 'warning' },
              { id: 'disabled', label: t('channels.filters.inactive'), count: totals?.disabled, tone: 'idle' },
            ]}
          />
        }
        onClearFilters={resetFilters}
        providers={showTypeTabs && (
          <ChannelsTypeTabs typeCounts={channelTypeCounts} selectedTab={selectedTypeTab} onTabChange={handleTabChange} />
        )}
        hasErrors={showErrorOnly && !!counts?.errors}
        loading={isLoading}
        data={channelsWithProbeData}
        columns={columns}
        pageInfo={data?.pageInfo}
        pageSize={pageSize}
        totalCount={data?.totalCount}
        nameFilter={nameFilter}
        typeFilter={typeFilter}
        statusFilter={statusFilter}
        tagFilter={tagFilter}
        modelFilter={modelFilter}
        selectedTypeTab={selectedTypeTab}
        showErrorOnly={showErrorOnly}
        sorting={sorting}
        onSortingChange={setSorting}
        onNextPage={handleNextPage}
        onPreviousPage={handlePreviousPage}
        onPageSizeChange={handlePageSizeChange}
        onResetCursor={resetCursor}
        onNameFilterChange={handleNameFilterChange}
        onTypeFilterChange={handleTypeFilterChange}
        onStatusFilterChange={handleStatusFilterChange}
        onTagFilterChange={handleTagFilterChange}
        onModelFilterChange={handleModelFilterChange}
        columnVisibility={columnVisibility}
        onColumnVisibilityChange={setColumnVisibility}
        canWrite={channelPermissions.canWrite}
      />
    </div>
  );
}

function ChannelsHeader() {
  const { t } = useTranslation();
  const { hasSystemScope } = usePermissions();
  const [routingOpen, setRoutingOpen] = useState(false);
  const toolsRef = useRef<HTMLButtonElement>(null);

  // The action buttons move into a portal on phones. Keep the editor mounted
  // across that transition so rotating a device doesn't discard the draft.
  return (
    <>
      <PageHeader
        alignActions='start'
        titleAside={<GatewayLink to='/models' />}
        mobileActions
        title={t('wivre.upstream')}
        description={t('channels.description')}
        actions={<ChannelsPrimaryButtons toolsRef={toolsRef} onOpenRouting={() => setRoutingOpen(true)} />}
      />
      {routingOpen && hasSystemScope('read_settings') && (
        <ChannelsRoutingDialog
          readOnly={!hasSystemScope('write_settings')}
          onClose={() => setRoutingOpen(false)}
          restoreFocus={() => toolsRef.current?.focus({ preventScroll: true })}
        />
      )}
    </>
  );
}

export default function ChannelsManagement() {
  return (
    <ChannelsProvider>
      <ChannelsHeader />

      <Main fixed className='wivre-management wivre-channels'>
        <ChannelsContent />
      </Main>
      <Suspense fallback={null}>
        <ChannelsDialogs />
      </Suspense>
    </ChannelsProvider>
  );
}
