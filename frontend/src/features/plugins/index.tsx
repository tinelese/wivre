'use client';

import { useState } from 'react';
import { IconBuildingStore, IconPlugConnected, IconRefresh, IconSearch, IconUpload } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { usePermissions } from '@/hooks/usePermissions';
import { Main } from '@/components/layout/main';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PluginCard } from './components/plugin-card';
import { PluginDetailSheet } from './components/plugin-detail-sheet';
import { PluginGrantDialog } from './components/plugin-grant-dialog';
import { PluginInstallDialog } from './components/plugin-install-dialog';
import { PluginMarket } from './components/plugin-market';
import { MarketSources } from './components/market-sources';
import { examplePluginText, matchesPluginSearch, PluginEmptyState, PluginGrid, PluginGridSkeleton } from './components/plugin-visuals';
import { useDeletePlugin, useDisablePlugin, usePluginMarket, usePlugins, type Plugin } from './data/plugins';
import './plugins.css';
import { usePluginGrantFlow } from './hooks/use-plugin-grant-flow';

export type PluginsTab = 'installed' | 'market';

interface PluginsManagementProps {
  tab: PluginsTab;
  onTabChange: (tab: PluginsTab) => void;
}

export default function PluginsManagement({ tab, onTabChange }: PluginsManagementProps) {
  const { t } = useTranslation();
  const { isOwner, hasSystemScope } = usePermissions();
  const canWrite = hasSystemScope('write_plugins');
  const pluginsQuery = usePlugins();
  // Only drives the toolbar refresh button; the market tab owns its own render.
  const marketQuery = usePluginMarket(tab === 'market');
  const flow = usePluginGrantFlow();
  const disablePlugin = useDisablePlugin();
  const deletePlugin = useDeletePlugin();
  const [installOpen, setInstallOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Plugin | null>(null);
  const [purgeTables, setPurgeTables] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [terms, setTerms] = useState({ installed: '', market: '' });
  const search = terms[tab];
  const setSearch = (value: string) => setTerms(current => ({ ...current, [tab]: value }));
  const [availability, setAvailability] = useState('all');
  const [state, setState] = useState('all');

  const runtimeStatuses = new Map((pluginsQuery.data?.pluginRuntimeStatuses ?? []).map((status) => [status.id, status]));
  const plugins = (pluginsQuery.data?.plugins ?? []).map((plugin) => {
    const status = runtimeStatuses.get(plugin.id);
    return {
      ...plugin,
      overloaded: status?.overloaded ?? 0,
      protectedDrops: status?.protectedDrops ?? 0,
      overriddenByPassThrough: status?.overriddenByPassThrough ?? 0,
    };
  });
  // Resolved from the query on every render so the sheet shows fresh data after a save.
  const detailPlugin = plugins.find((plugin) => plugin.id === detailId) ?? null;
  const matchingPlugins = plugins.filter((plugin) => {
    const text = examplePluginText(t, plugin.pluginID, plugin.name, plugin.description);
    return matchesPluginSearch(search, plugin.name, plugin.pluginID, plugin.description, text.name, text.description);
  });

  const byStatus = (status: string) => status === 'all'
    ? matchingPlugins : matchingPlugins.filter((plugin) => plugin.runtimeStatus === status);
  const visiblePlugins = byStatus(state);
  const resetSearch = () => { setState('all'); setSearch(''); };

  const upload = async () => {
    if (!selectedFile) {
      return;
    }
    if (await flow.install({ kind: 'file', file: selectedFile }, t('plugins.upload.success'))) {
      setInstallOpen(false);
      setSelectedFile(null);
    }
  };

  return (
    <>
      <PageHeader mobileActions
        title={t('plugins.page.title')}
        description={t('plugins.page.description')}
        actions={
          isOwner ? (
            <Button type='button' onClick={() => setInstallOpen(true)}>
              <IconUpload className='size-4' />
              {t('plugins.upload.title')}
            </Button>
          ) : undefined
        }
      />

      <Main>
        <Tabs value={tab} onValueChange={(value) => onTabChange(value as PluginsTab)} className='wivre-plugins w-full gap-4'>
          <div className='wivre-plugin-tools'>
            <TabsList className='h-auto w-fit max-w-full flex-wrap rounded-2xl p-1'>
              <TabsTrigger value='installed' className='min-h-12 shrink-0 whitespace-nowrap rounded-xl px-2 sm:min-h-10 sm:px-4'>
                <IconPlugConnected />
                {t('plugins.tabs.installed')}
                {/* bg-current keeps the pill legible on both the muted and the primary (active) tab background. */}
                {pluginsQuery.isSuccess && (
                  <span className='min-w-5 rounded-full bg-current/15 px-1.5 text-center text-xs leading-5 tabular-nums'>
                    {plugins.length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value='market' className='min-h-12 shrink-0 whitespace-nowrap rounded-xl px-2 sm:min-h-10 sm:px-4'>
                <IconBuildingStore />
                {t('plugins.tabs.market')}
              </TabsTrigger>
            </TabsList>
            <div className='flex items-center gap-2'>
              <div className='relative min-w-0 flex-1'>
                <IconSearch className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2' />
                <Input
                  type='search' data-testid='plugin-search' value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t('plugins.search')}
                  aria-label={t('plugins.search')}
                  className='pl-9'
                />
              </div>
              {tab === 'market' && (
                <Button
                  type='button'
                  variant='outline'
                  size='icon'
                  disabled={marketQuery.isFetching}
                  aria-label={t('plugins.market.refresh')}
                  title={t('plugins.market.refresh')}
                  onClick={() => marketQuery.refetch()}
                >
                  <IconRefresh className={marketQuery.isFetching ? 'size-4 animate-spin' : 'size-4'} />
                </Button>
              )}
            </div>
          </div>

          <TabsContent value='installed' className='wivre-installed'>
            {plugins.length > 0 && (
              <div className='wivre-status-choices mb-4' role='group' aria-label={t('plugins.filter.status')}>
                {['all', 'active', 'disabled', 'error'].map((id) => (
                  <button type='button' key={id} data-testid={'plugin-state-' + id}
                    aria-pressed={state === id} onClick={() => setState(id)}
                    data-tone={id === 'active' ? 'good' : id === 'error' ? 'error' : 'muted'}>
                    {id !== 'all' && <span className='wivre-status-dot' aria-hidden />}
                    {t(id === 'all' ? 'plugins.filter.all' : 'plugins.status.' + id)}
                    <small>{byStatus(id).length}</small>
                  </button>
                ))}
              </div>
            )}
            {pluginsQuery.isLoading && <PluginGridSkeleton />}
            {pluginsQuery.isError && (
              <PluginEmptyState
                icon={<IconPlugConnected />}
                title={t('plugins.loadFailed')}
                description={pluginsQuery.error instanceof Error ? pluginsQuery.error.message : undefined}
                action={
                  <Button type='button' variant='outline' size='sm' onClick={() => pluginsQuery.refetch()}>
                    {t('plugins.page.retry')}
                  </Button>
                }
              />
            )}
            {pluginsQuery.isSuccess && plugins.length === 0 && (
              <PluginEmptyState
                icon={<IconPlugConnected />}
                title={t('plugins.empty')}
                description={t('plugins.emptyHint')}
                action={
                  <Button type='button' variant='outline' size='sm' onClick={() => onTabChange('market')}>
                    <IconBuildingStore className='size-4' />
                    {t('plugins.tabs.market')}
                  </Button>
                }
              />
            )}
            {plugins.length > 0 && visiblePlugins.length === 0 && <PluginEmptyState icon={<IconSearch />} title={t('plugins.noMatch')}
              action={<Button variant='outline' onClick={resetSearch}>{t('plugins.filter.reset')}</Button>} />}
            {visiblePlugins.length > 0 && (
              <PluginGrid>
                {visiblePlugins.map((plugin) => (
                  <PluginCard
                    key={plugin.id}
                    plugin={plugin}
                    canManage={isOwner}
                    togglePending={disablePlugin.isPending || flow.busy}
                    onOpen={(target) => setDetailId(target.id)}
                    onEnable={(target) => {
                      if (!flow.enable(target)) {
                        setDetailId(target.id);
                      }
                    }}
                    onDisable={(target) => disablePlugin.mutate(target.id)}
                    onEditPermissions={flow.editPermissions}
                    onDelete={(plugin) => {
                      setPurgeTables(false);
                      setPendingDelete(plugin);
                    }}
                  />
                ))}
              </PluginGrid>
            )}
          </TabsContent>
          <TabsContent value='market'>
            {isOwner && <div className='mb-3 flex justify-end'><MarketSources /></div>}
            <PluginMarket
              search={search}
              availability={availability}
              setAvailability={setAvailability}
              installed={new Map(plugins.map(plugin => [plugin.pluginID, plugin.id]))}
              onInspect={setDetailId}
              clearSearch={() => setSearch('')}
              canManage={isOwner}
              busy={flow.busy}
              onInstall={(entry, intent) =>
                flow.install(
                  { kind: 'market', registryID: entry.registryID, expectedSHA256: entry.sha256, pluginID: entry.id, version: entry.version },
                  intent === 'upgrade' ? t('plugins.market.changed') : t('plugins.market.success')
                )
              }
            />
          </TabsContent>
        </Tabs>
      </Main>

      <PluginDetailSheet
        plugin={detailPlugin}
        canWrite={canWrite}
        canManage={isOwner}
        onEditPermissions={flow.editPermissions}
        onOpenChange={(open) => !open && setDetailId(null)}
      />

      <PluginInstallDialog
        open={installOpen}
        onOpenChange={(open) => {
          setInstallOpen(open);
          if (!open) {
            setSelectedFile(null);
          }
        }}
        file={selectedFile}
        onFileChange={setSelectedFile}
        pending={flow.pending}
        onSubmit={upload}
      />

      <PluginGrantDialog
        open={flow.grant !== null}
        onOpenChange={(open) => !open && flow.cancel()}
        mode={flow.grant?.mode ?? 'install'}
        pluginID={flow.grant?.plugin.pluginID ?? ''}
        installationID={flow.grant?.plugin.id}
        pluginName={flow.grant ? flow.grant.plugin.name || flow.grant.plugin.pluginID : ''}
        manifestHooks={flow.grant?.plugin.manifestHooks}
        permissions={flow.grant?.plugin.manifestPermissions ?? []}
        network={flow.grant?.plugin.manifestNetwork ?? []}
        initialGranted={flow.grant?.plugin.grantedPermissions ?? []}
        initialGrantedNetwork={flow.grant?.plugin.grantedNetwork ?? []}
        preview={flow.grant?.preview}
        pending={flow.pending}
        onConfirm={flow.confirm}
      />

      <Dialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('plugins.deleteTitle')}</DialogTitle>
            <DialogDescription>
              {t('plugins.deleteDescription', { name: pendingDelete?.name || pendingDelete?.pluginID })}
            </DialogDescription>
          </DialogHeader>
          <label className='flex items-center gap-2 text-sm'>
            <Checkbox
              checked={purgeTables}
              disabled={deletePlugin.isPending}
              onCheckedChange={(checked) => setPurgeTables(checked === true)}
            />
            {t('plugins.deleteTables')}
          </label>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={() => setPendingDelete(null)}>
              {t('plugins.cancel')}
            </Button>
            <Button
              type='button'
              variant='destructive'
              disabled={deletePlugin.isPending}
              onClick={() => {
                if (!pendingDelete) {
                  return;
                }
                deletePlugin.mutate({ id: pendingDelete.id, purgeTables }, { onSuccess: () => setPendingDelete(null) });
              }}
            >
              {t('plugins.deleteConfirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
