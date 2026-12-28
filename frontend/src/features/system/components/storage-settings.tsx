'use client';

import React, { useState } from 'react';
import { ArrowDown, Loader2, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from '@tanstack/react-router';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDataStorages } from '@/features/data-storages/data/data-storages';
import { useSystemContext } from '../context/system-context';
import { useDefaultDataStorageID, useStorageFootprint, useUpdateDefaultDataStorage } from '../data/system';
import { StoragePolicySettings } from './storage-policy-settings';
import { VideoStorageSettings } from './video-storage-settings';

function formatStorageBytes(bytes: number) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
}

export function StorageSettings() {
  const { t } = useTranslation();
  const { checkRouteAccess } = useRoutePermissions();
  const { data: defaultDataStorageID, isLoading: isLoadingDefaultDataStorage } = useDefaultDataStorageID();
  const footprintQuery = useStorageFootprint();
  const { data: dataStorages } = useDataStorages({
    first: 100,
    where: { statusIn: ['active'] },
  });
  const updateDefaultDataStorage = useUpdateDefaultDataStorage();
  const { isLoading, setIsLoading } = useSystemContext();

  const [selectedDataStorageID, setSelectedDataStorageID] = useState<string | undefined>(defaultDataStorageID || undefined);

  // Update selected data storage when loaded
  React.useEffect(() => {
    if (defaultDataStorageID) {
      setSelectedDataStorageID(defaultDataStorageID);
    }
  }, [defaultDataStorageID]);

  const handleSaveDefaultDataStorage = async () => {
    if (!selectedDataStorageID) return;

    setIsLoading(true);
    try {
      await updateDefaultDataStorage.mutateAsync({
        dataStorageID: selectedDataStorageID,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const hasDataStorageChanges = defaultDataStorageID !== selectedDataStorageID;

  if (isLoadingDefaultDataStorage) {
    return (
      <div className='flex h-32 items-center justify-center'>
        <Loader2 className='h-6 w-6 animate-spin' />
        <span className='text-muted-foreground ml-2'>{t('common.loading')}</span>
      </div>
    );
  }

  return (
    <div className='wivre-storage space-y-6'>
      <div className='wivre-storage-jumps' role='group' aria-label={t('system.tabs.storage')}>
        {(['destination', 'policy', 'retention', 'video'] as const).map(key => (
          <button key={key} type='button' data-testid={'jump-' + key} onClick={() => {
            const section = document.getElementById('storage-' + key);
            section?.focus({ preventScroll: true });
            section?.scrollIntoView({ block: 'start' });
          }}>
            {t('system.storage.jump.' + key)}<ArrowDown aria-hidden />
          </button>
        ))}
      </div>
      <Card>
        <CardHeader>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <CardTitle>{t('system.storage.footprint.title')}</CardTitle>
            <Button variant='outline' size='sm' onClick={() => void footprintQuery.refetch()} disabled={footprintQuery.isFetching}>
              {footprintQuery.isFetching && <Loader2 className='animate-spin'/>}{t('system.storage.footprint.refresh')}
            </Button>
          </div>
          <CardDescription>{t('system.storage.footprint.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          {footprintQuery.isPending ? (
            <div role='status'>{t('common.loading')}</div>
          ) : footprintQuery.isError ? (
            <div className='flex items-center gap-3'><p role='alert'>{t('common.errors.loadFailed')}</p><Button variant='outline' size='sm' onClick={() => void footprintQuery.refetch()}>{t('common.buttons.retry')}</Button></div>
          ) : footprintQuery.data?.available ? (
            <div className='wivre-disk' data-testid='storage-summary'>
              <div>
                <span>{t('system.storage.footprint.database')}</span>
                <strong>{formatStorageBytes(Number(footprintQuery.data.databaseBytes))}</strong>
              </div>
              <details>
                <summary>{t('system.storage.details')}</summary>
                <dl>
              {[
                ...(footprintQuery.data.databaseType.startsWith('sqlite') ? [
                  [t('system.storage.footprint.mainFileBytes'),footprintQuery.data.mainFileBytes],
                  [t('system.storage.footprint.walBytes'),footprintQuery.data.walBytes],
                ] : []),
                [t('system.storage.footprint.tables'), footprintQuery.data.breakdownAvailable ? footprintQuery.data.tableBytes : null],
                [t('system.storage.footprint.indexes'), footprintQuery.data.breakdownAvailable ? footprintQuery.data.indexBytes : null],
                [t('system.storage.footprint.reusable'), footprintQuery.data.databaseType.startsWith('sqlite') ? footprintQuery.data.reusableBytes : null],
              ].map(([label, bytes]) => (
                <div key={String(label)}>
                  <dt>{label}</dt>
                  <dd>{bytes == null ? '—' : formatStorageBytes(Number(bytes))}</dd>
                </div>
              ))}
                </dl>
              </details>
              <p>
                {t('system.storage.footprint.source', { type: footprintQuery.data.databaseType })}
                {footprintQuery.data.databaseType.startsWith('sqlite') && !footprintQuery.data.breakdownAvailable
                  ? ' ' + t('system.storage.footprint.inspect')
                  : footprintQuery.data.message ? ' ' + footprintQuery.data.message : ''}
              </p>
            </div>
          ) : (
            <p className='text-muted-foreground'>{t('system.storage.footprint.unavailable', { type: footprintQuery.data?.databaseType ?? 'unknown' })}</p>
          )}
        </CardContent>
      </Card>

      {/* Data Storage Selection */}
      <Card id='storage-destination' tabIndex={-1}>
        <CardHeader>
          <CardTitle>{t('system.storage.dataStorage.title')}</CardTitle>
          <CardDescription>{t('system.storage.dataStorage.description')}</CardDescription>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='grid gap-2'>
            <Label htmlFor='default-data-storage'>{t('system.storage.dataStorage.label')}</Label>
            <Select value={selectedDataStorageID} onValueChange={setSelectedDataStorageID} disabled={isLoading}>
              <SelectTrigger id='default-data-storage'>
                <SelectValue placeholder={t('system.storage.dataStorage.placeholder')} />
              </SelectTrigger>
              <SelectContent>
                {dataStorages?.edges?.map((edge) => (
                  <SelectItem key={edge.node.id} value={edge.node.id}>
                    {edge.node.name} ({edge.node.type})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

      {checkRouteAccess('/data-storages').hasAccess && (
        <Button asChild variant='outline' className='min-h-12 w-fit'>
          <Link to='/data-storages'>{t('sidebar.items.dataStorages')} →</Link>
        </Button>
      )}
          {hasDataStorageChanges && (
            <div className='flex justify-end'>
              <Button onClick={handleSaveDefaultDataStorage} disabled={isLoading || updateDefaultDataStorage.isPending} size='sm'>
                {isLoading || updateDefaultDataStorage.isPending ? (
                  <>
                    <Loader2 className='mr-2 h-4 w-4 animate-spin' />
                    {t('system.buttons.saving')}
                  </>
                ) : (
                  <>
                    <Save className='mr-2 h-4 w-4' />
                    {t('system.buttons.save')}
                  </>
                )}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <StoragePolicySettings />

      <div id='storage-video' tabIndex={-1}><VideoStorageSettings /></div>

    </div>
  );
}
