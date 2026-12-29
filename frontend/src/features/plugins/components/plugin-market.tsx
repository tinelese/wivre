'use client';

import { useState } from 'react';
import { IconArrowUp, IconCircleCheckFilled, IconDownload, IconLoader2, IconBuildingStore, IconSearch } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogHeader, AlertDialogDescription,
  AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog';
import { usePluginMarket, type PluginMarketEntry } from '../data/plugins';
import { examplePluginText, matchesPluginSearch, PluginAvatar, PluginEmptyState, PluginGrid, PluginGridSkeleton } from './plugin-visuals';

interface PluginMarketProps {
  search: string;
  availability: string;
  setAvailability: (value: string) => void;
  installed: ReadonlyMap<string, string>;
  onInspect: (id: string) => void;
  clearSearch: () => void;
  canManage: boolean;
  busy: boolean;
  onInstall: (entry: PluginMarketEntry, intent: 'install' | 'upgrade') => Promise<unknown>;
}

function marketKey(entry: PluginMarketEntry) {
  return entry.registryID + '/' + entry.id;
}

function isSet(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.length > 0;
}

export function PluginMarket({ search, clearSearch, canManage, busy, onInstall, availability, setAvailability, installed, onInspect }: PluginMarketProps) {
  const { t } = useTranslation();
  const marketQuery = usePluginMarket();
  const [activeID, setActiveID] = useState<string | null>(null);

  const [confirmation, setConfirmation] = useState<PluginMarketEntry | null>(null);
  const [selections, setSelections] = useState<Record<string, string>>({});
  const entries = (marketQuery.data?.pluginMarket ?? []).map((entry) => {
    const selected = selections[marketKey(entry)];
    const index = entry.versions.indexOf(selected);
    if (index < 0 || !entry.versionDigests[index]) return entry;
    return {
      ...entry,
      version: selected,
      sha256: entry.versionDigests[index],
      updateFrom: entry.installedVersion !== selected ? entry.installedVersion : null,
    };
  });
  const matches = entries
    .map((entry) => ({ entry, text: examplePluginText(t, entry.id, entry.name, entry.description, entry.registryID) }))
    .filter(({ entry, text }) =>
      matchesPluginSearch(search, entry.name, entry.id, entry.description, entry.registryName, entry.registryID, text.name, text.description)
    );

  const byStatus = (id: string) => matches.filter(({ entry }) => {
    if (id === 'available') return !entry.installedVersion && !entry.sourceConflict;
    if (id === 'installed') return Boolean(entry.installedVersion);
    if (id === 'changes') return Boolean(entry.updateFrom) && !entry.sourceConflict;
    return true;
  });
  const visible = byStatus(availability);

  const begin = async (entry: PluginMarketEntry, intent: 'install' | 'upgrade') => {
    setActiveID(marketKey(entry));
    try {
      await onInstall(entry, intent);
    } finally {
      setActiveID(null);
    }
  };

  if (marketQuery.isLoading) {
    return <PluginGridSkeleton />;
  }
  if (marketQuery.isError) {
    return (
      <PluginEmptyState
        icon={<IconBuildingStore />}
        title={t('plugins.market.loadFailed')}
        description={marketQuery.error instanceof Error ? marketQuery.error.message : undefined}
        action={
          <Button type='button' variant='outline' size='sm' onClick={() => marketQuery.refetch()}>
            {t('plugins.page.retry')}
          </Button>
        }
      />
    );
  }
  if (entries.length === 0) {
    return <PluginEmptyState icon={<IconBuildingStore />} title={t('plugins.market.empty')} />;
  }
  return (
    <>
      <div className='wivre-status-choices mb-4' role='group' aria-label={t('plugins.filter.status')}>
        {['all', 'available', 'installed', 'changes'].map((id) => (
          <button key={id} type='button' aria-pressed={availability === id} data-testid={'market-state-' + id}
            onClick={() => setAvailability(id)}>
            {id === 'installed' ? t('plugins.tabs.installed') : t('plugins.filter.' + id)}
            <small>{byStatus(id).length}</small>
          </button>
        ))}
      </div>
      {!visible.length && (
        <PluginEmptyState icon={<IconSearch />} title={t('plugins.noMatch')} action={
          <Button variant='outline' onClick={() => { clearSearch(); setAvailability('all'); }}>{t('plugins.filter.reset')}</Button>
        } />
      )}
      <PluginGrid>
        {visible.map(({ entry, text }) => (
          <article key={marketKey(entry)} data-testid='plugin-market-entry' className='wivre-plugin wivre-glass-card'>
            <div className='wivre-plugin-body'>
              <div className='wivre-plugin-title'>
                <PluginAvatar id={entry.id} name={entry.name} />
                <div className='min-w-0 flex-1'>
                  <h2 className='wrap-anywhere font-semibold'>{text.name}</h2>
                  <div className='text-muted-foreground mt-1 font-mono text-xs wrap-anywhere'>{entry.id}</div>
                </div>
                {entry.versions.length > 1 ? (
                  <select className='min-h-11 max-w-full rounded-xl border bg-background px-2 text-sm'
                    aria-label={t('plugins.market.selectVersion', { name: text.name })}
                    value={entry.version} disabled={busy} onChange={(event) => {
                      const next = event.target.value;
                      setSelections((prev) => ({ ...prev, [marketKey(entry)]: next }));
                    }}>
                    {entry.versions.map((version, index) => (
                      <option key={version} value={version} disabled={!entry.versionDigests[index]}>{version}</option>
                    ))}
                  </select>
                ) : <span className='wrap-anywhere font-mono text-xs text-muted-foreground'>v{entry.version}</span>}
              </div>
              <p className='text-sm leading-relaxed text-muted-foreground wrap-anywhere'>{text.description}</p>
              {entry.sourceConflict && <p className='text-destructive text-sm'>{t('plugins.market.sourceConflict')}</p>}
              <details className='mt-auto text-sm text-muted-foreground'>
                <summary className='cursor-pointer rounded-md py-3 wrap-anywhere'>
                  {entry.registryName} · {t('plugins.market.provenance')}
                </summary>
                <dl className='space-y-2 pb-2'>
                  <div><dt>{t('plugins.market.registry')}</dt><dd className='wrap-anywhere'>{entry.registryID}</dd></div>
                  {entry.axonhubVersion && <div><dt>{t('plugins.market.api')}</dt><dd>{entry.axonhubVersion}</dd></div>}
                  <div><dt>SHA-256</dt><dd><code className='select-all break-all text-xs'>{entry.sha256}</code></dd></div>
                </dl>
              </details>
            </div>
            <div className='wivre-plugin-footer'>
              <MarketState entry={entry} />
              <span className='ml-auto flex flex-wrap items-center gap-2'>
                {entry.installedVersion && installed.has(entry.id) && !entry.sourceConflict && (
                  <Button type='button' variant='outline' disabled={busy} data-testid='market-inspect'
                    onClick={() => onInspect(installed.get(entry.id)!)}>
                    {t('plugins.details')}
                  </Button>
                )}
                <MarketAction entry={entry} canManage={canManage} busy={busy} active={activeID === marketKey(entry)}
                  onBegin={(target, intent) => {
                    if (intent === 'upgrade') setConfirmation(target);
                    else void begin(target, intent);
                  }} />
              </span>
            </div>
          </article>
        ))}
      </PluginGrid>
      <AlertDialog open={!!confirmation} onOpenChange={(open) => { if (!open) setConfirmation(null); }}>
        {confirmation && (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('plugins.market.change')}</AlertDialogTitle>
              <AlertDialogDescription>{t('plugins.market.confirmChange', {
                name: confirmation.name, source: confirmation.registryName,
                from: confirmation.installedVersion, to: confirmation.version,
              })}</AlertDialogDescription>
            </AlertDialogHeader>
            <code className='select-all rounded-xl bg-muted p-3 text-xs break-all'>SHA-256 · {confirmation.sha256}</code>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('plugins.cancel')}</AlertDialogCancel>
              <AlertDialogAction disabled={busy} onClick={() => void begin(confirmation, 'upgrade')}>
                {t('plugins.market.change')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </>
  );
}

function MarketState({ entry }: { entry: PluginMarketEntry }) {
  const { t } = useTranslation();

  if (entry.sourceConflict) return <span className='text-sm text-destructive'>{t('plugins.filter.conflict')}</span>;
  if (isSet(entry.updateFrom)) {
    return (
      <span className='text-primary inline-flex items-center gap-1 text-xs font-medium'>
        <IconArrowUp className='size-3.5' />
        {t('plugins.market.updateAvailable', { from: entry.updateFrom, to: entry.version })}
      </span>
    );
  }
  if (isSet(entry.installedVersion)) {
    return (
      <span className='text-muted-foreground inline-flex items-center gap-1 text-xs font-medium'>
        <IconCircleCheckFilled className='size-3.5 text-emerald-500' />
        {t('plugins.market.installedVersion', { version: entry.installedVersion })}
      </span>
    );
  }
  return <span className='text-sm text-muted-foreground'>{t('plugins.filter.available')}</span>;
}

function MarketAction({
  entry,
  canManage,
  busy,
  active,
  onBegin,
}: {
  entry: PluginMarketEntry;
  canManage: boolean;
  busy: boolean;
  active: boolean;
  onBegin: (entry: PluginMarketEntry, intent: 'install' | 'upgrade') => void;
}) {
  const { t } = useTranslation();

  if (entry.sourceConflict || !canManage || (isSet(entry.installedVersion) && !isSet(entry.updateFrom))) {
    return null;
  }

  const upgrade = isSet(entry.updateFrom);
  const Icon = active ? IconLoader2 : upgrade ? IconArrowUp : IconDownload;

  return (
    <Button
      type='button'
      size='sm'
      variant='default'
      disabled={busy}
      onClick={() => onBegin(entry, upgrade ? 'upgrade' : 'install')}
    >
      <Icon className={active ? 'size-4 animate-spin' : 'size-4'} />
      {upgrade ? t('plugins.market.change') : t('plugins.market.install')}
    </Button>
  );
}
