'use client';

import { useState } from 'react';
import { IconArrowUp, IconCircleCheckFilled, IconDownload, IconLoader2, IconBuildingStore, IconSearch } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { usePluginMarket, type PluginMarketEntry } from '../data/plugins';
import { examplePluginText, matchesPluginSearch, PluginAvatar, PluginEmptyState, PluginGrid, PluginGridSkeleton } from './plugin-visuals';

interface PluginMarketProps {
  search: string;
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

export function PluginMarket({ search, canManage, busy, onInstall }: PluginMarketProps) {
  const { t } = useTranslation();
  const marketQuery = usePluginMarket();
  const [activeID, setActiveID] = useState<string | null>(null);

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
  const visible = entries
    .map((entry) => ({ entry, text: examplePluginText(t, entry.id, entry.name, entry.description, entry.registryID) }))
    .filter(({ entry, text }) =>
      matchesPluginSearch(search, entry.name, entry.id, entry.description, entry.registryName, entry.registryID, text.name, text.description)
    );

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
  if (visible.length === 0) {
    return <PluginEmptyState icon={<IconSearch />} title={t('plugins.noMatch')} />;
  }

  return (
    <PluginGrid>
      {visible.map(({ entry, text }) => (
        <div
          key={marketKey(entry)}
          data-testid='plugin-market-entry'
          className='bg-card flex flex-col overflow-hidden rounded-2xl border shadow-xs transition-all hover:shadow-md'
        >
          <div className='flex flex-1 flex-col gap-3 p-4'>
            <div className='flex items-start gap-3'>
              <PluginAvatar id={entry.id} name={entry.name} />
              <div className='min-w-0 flex-1'>
                <div className='truncate font-semibold' title={entry.name}>{text.name}</div>
                <div className='text-muted-foreground truncate font-mono text-xs'>{entry.id}</div>
              </div>
              <span className='text-muted-foreground bg-muted shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[11px]'>{entry.version}</span>
            </div>
            <div className='flex flex-wrap items-center justify-between gap-2 text-xs'>
              <span className='truncate' title={entry.registryID}>{entry.registryName} · {entry.registryID}</span>
              {entry.versions.length > 1 && (
                <select className='bg-background min-h-12 md:min-h-10 rounded-lg border px-2' aria-label={t('plugins.market.selectVersion', {name:entry.name})}
                  value={entry.version} disabled={busy} onChange={(event) => {
                    const next = event.target.value;
                    setSelections((prev) => ({ ...prev, [marketKey(entry)]: next }));
                  }}>
                  {entry.versions.map(version => <option key={version} value={version}>{version}</option>)}
                </select>
              )}
            </div>
            <details className='text-muted-foreground text-xs'>
              <summary className='cursor-pointer py-1'>SHA-256 · {entry.sha256.slice(0, 12)}…</summary>
              <code className='select-all break-all'>{entry.sha256}</code>
            </details>
            {entry.sourceConflict && <p className='text-destructive text-xs'>{t('plugins.market.sourceConflict')}</p>}
            <p className='text-muted-foreground min-h-10 text-sm break-words'>{text.description}</p>
          </div>
          <div className='bg-muted/30 flex min-h-[52px] items-center gap-3 border-t px-4 py-2.5'>
            <MarketState entry={entry} />
            <div className='ml-auto'>
              <MarketAction entry={entry} canManage={canManage} busy={busy} active={activeID === marketKey(entry)} onBegin={begin} />
            </div>
          </div>
        </div>
      ))}
    </PluginGrid>
  );
}

function MarketState({ entry }: { entry: PluginMarketEntry }) {
  const { t } = useTranslation();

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
  return null;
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
      variant={upgrade ? 'default' : 'outline'}
      disabled={busy}
      onClick={() => {
        if (upgrade && !window.confirm(t('plugins.market.confirmChange', {name:entry.name, source:entry.registryName, from:entry.installedVersion, to:entry.version}))) return;
        onBegin(entry, upgrade ? 'upgrade' : 'install');
      }}
    >
      <Icon className={active ? 'size-4 animate-spin' : 'size-4'} />
      {upgrade ? t('plugins.market.change') : t('plugins.market.install')}
    </Button>
  );
}
