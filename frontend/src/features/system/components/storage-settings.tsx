'use client';

import { useState } from 'react';
import { Archive, Eraser, FolderOpen, Loader2, RefreshCw, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from '@tanstack/react-router';
import { usePermissions } from '@/hooks/usePermissions';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDataStorages } from '@/features/data-storages/data/data-storages';
import { useSystemContext } from '../context/system-context';
import { useDefaultDataStorageID, useStorageFootprint, useUpdateDefaultDataStorage } from '../data/system';
import { useSettingDraft } from './use-setting-draft';
import { DraftGuard, SharedDraftGuard } from './draft-guard';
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
  const [task, setTask] = useState<'record'|'cleanup'|'location'>('record');
  const [visitedLocation, setVisitedLocation] = useState(false);
  const { hasSystemScope } = usePermissions();
  const canWrite = hasSystemScope('write_settings');
  const canLocate = checkRouteAccess('/data-storages').hasAccess;
  const footprint = useStorageFootprint();
  const info = footprint.data;
  const sqlite = info?.databaseType.startsWith('sqlite');
  const tabs = [
    {key:'record', Icon:Archive}, {key:'cleanup', Icon:Eraser}, {key:'location', Icon:FolderOpen},
  ] as const;
  return <SharedDraftGuard><div className='wivre-storage'>
    <section className='wivre-disk' aria-label={t('wivre.storage.total')}>
      <div className='disk-total'>
        <span>{t('wivre.storage.total')}</span>
        <strong>{info?.available ? formatStorageBytes(Number(info.databaseBytes)) : '—'}</strong>
        <Button variant='ghost' size='sm' onClick={() => void footprint.refetch()} disabled={footprint.isFetching}>
          <RefreshCw aria-hidden className={footprint.isFetching ? 'animate-spin' : ''}/>
          {t('system.storage.footprint.refresh')}
        </Button>
      </div>
      {footprint.isPending ? <p role='status'>{t('common.loading')}</p> :
        footprint.isError ? <p role='alert'>{t('system.storage.footprint.failed')}</p> :
        info?.available ? <div data-testid='storage-summary'>
          <dl>
            {[
              ...(sqlite ? [
                [t('system.storage.footprint.mainFileBytes'),info.mainFileBytes],
                [t('system.storage.footprint.walBytes'),info.walBytes],
                [t('wivre.storage.shm'),info.sharedMemoryBytes],
              ] : []),
              [t('system.storage.footprint.tables'),info.breakdownAvailable ? info.tableBytes : null],
              [t('system.storage.footprint.indexes'),info.breakdownAvailable ? info.indexBytes : null],
              ...(sqlite ? [[t('system.storage.footprint.reusable'),info.reusableBytes]] : []),
            ].map(([name,bytes]) => <div key={String(name)}>
              <dt>{name}</dt><dd>{bytes == null ? '—' : formatStorageBytes(Number(bytes))}</dd>
            </div>)}
          </dl>
        </div> : <p>{t('system.storage.footprint.unavailable', {type:info?.databaseType})}</p>}
      {info?.available && <small>{t('system.storage.footprint.scope',{databaseType:info.databaseType})}
        {sqlite && ' ' + t('wivre.storage.reclaim')}
        {sqlite && !info.breakdownAvailable ? ' ' + t('system.storage.footprint.inspect') : info.message && ' ' + info.message}
      </small>}
    </section>
    <div className='wivre-backup-actions' role='group' aria-label={t('wivre.setting.storage')}>
      {tabs.map(({key,Icon}) => key === 'location' && !canLocate ? null :
        <button type='button' key={key} data-testid={'storage-task-' + key} id={'storage-task-' + key}
          aria-pressed={task===key} aria-controls='storage-task-content'
          onClick={event => {
            setTask(key);
            if (key === 'location') setVisitedLocation(true);
            const menu = event.currentTarget.parentElement;
            if (menu && menu.clientWidth <= 640 && menu.getBoundingClientRect().top > window.innerHeight * .33) {
              requestAnimationFrame(() => menu.scrollIntoView({block:'start'}));
            }
          }}>
          <Icon size={17} aria-hidden/>{t('wivre.storage.' + key)}
        </button>)}
    </div>
    <section id='storage-task-content' aria-labelledby={'storage-task-' + task}>
      <div hidden={task==='location'}><StoragePolicySettings cleanup={task==='cleanup'}/></div>
      {canLocate && visitedLocation && <fieldset className='min-w-0' disabled={!canWrite} hidden={task!=='location'}>
        <StorageLocation/>
        <div id='storage-video'><VideoStorageSettings/></div>
      </fieldset>}
    </section>
  </div></SharedDraftGuard>;
}

function StorageLocation() {
  const { t } = useTranslation();
  const { checkRouteAccess } = useRoutePermissions();
  const { data: defaultDataStorageID, isLoading: isLoadingDefaultDataStorage } = useDefaultDataStorageID();
  const { data: dataStorages, isError } = useDataStorages({
    first: 100,
    where: { statusIn: ['active'] },
  });
  const updateDefaultDataStorage = useUpdateDefaultDataStorage();
  const { isLoading, setIsLoading } = useSystemContext();

  const [selectedDataStorageID, setSelectedDataStorageID, hasDataStorageChanges, revert] =
    useSettingDraft<string | undefined>(defaultDataStorageID || undefined);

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

  if (isError || defaultDataStorageID === undefined && !isLoadingDefaultDataStorage) return <p role='alert'>{t('common.errors.loadFailed')}</p>;
  if (isLoadingDefaultDataStorage) {
    return (
      <div className='flex h-32 items-center justify-center'>
        <Loader2 className='h-6 w-6 animate-spin' />
        <span className='text-muted-foreground ml-2'>{t('common.loading')}</span>
      </div>
    );
  }

  return (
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
            <div className='wivre-settings-save flex flex-wrap justify-end'>
              <DraftGuard dirty={hasDataStorageChanges}/>
              <Button variant='outline' disabled={isLoading} onClick={revert}>{t('system.general.revert')}</Button>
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
  );
}
