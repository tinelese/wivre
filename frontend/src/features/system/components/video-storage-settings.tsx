'use client';

import { useSettingDraft } from './use-setting-draft';
import { DraftGuard } from './draft-guard';
import React from 'react';
import { Loader2, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useDataStorages } from '@/features/data-storages/data/data-storages';
import { extractNumberID } from '@/lib/utils';
import { useSystemContext } from '../context/system-context';
import { useUpdateVideoStorageSettings, useVideoStorageSettings } from '../data/system';

export function VideoStorageSettings() {
  const { t } = useTranslation();
  const { isLoading, setIsLoading } = useSystemContext();

  const { data: settings, isLoading: isLoadingSettings } = useVideoStorageSettings();
  const updateSettings = useUpdateVideoStorageSettings();

  const { data: dataStorages, isLoading: isLoadingStorages, isError: failedStorages } = useDataStorages({ first: 100 });

  const externalStorages = React.useMemo(() => {
    return (
      dataStorages?.edges
        ?.map((e) => e.node)
        ?.filter((s) => s.status === 'active' && s.type !== 'database') ?? []
    );
  }, [dataStorages]);

  const [form, setForm, dirty, revert] = useSettingDraft({
    enabled: settings?.enabled ?? false,
    dataStorageID: settings?.dataStorageID ?? 0,
    scanIntervalMinutes: settings?.scanIntervalMinutes ?? 1,
    scanLimit: settings?.scanLimit ?? 50,
  }, (a, b) => a.enabled === b.enabled && a.dataStorageID === b.dataStorageID &&
    a.scanIntervalMinutes === b.scanIntervalMinutes && a.scanLimit === b.scanLimit);

  const canSave = dirty && Number.isInteger(form.scanIntervalMinutes) && form.scanIntervalMinutes > 0 &&
    Number.isInteger(form.scanLimit) && form.scanLimit > 0 && (!form.enabled || form.dataStorageID > 0);

  const handleSave = async () => {
    setIsLoading(true);
    try {
      await updateSettings.mutateAsync({
        enabled: form.enabled,
        dataStorageID: form.dataStorageID,
        scanIntervalMinutes: form.scanIntervalMinutes,
        scanLimit: form.scanLimit,
      });
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoadingSettings || isLoadingStorages) {
    return (
      <div className='flex h-32 items-center justify-center'>
        <Loader2 className='h-6 w-6 animate-spin' />
        <span className='text-muted-foreground ml-2'>{t('common.loading')}</span>
      </div>
    );
  }

  if (!settings || failedStorages) return <p role='alert'>{t('common.errors.loadFailed')}</p>;

  return (
    <Card>
      <DraftGuard dirty={dirty}/>
      <CardHeader>
        <CardTitle>{t('system.videoStorage.title')}</CardTitle>
        <CardDescription>{t('system.videoStorage.description')}</CardDescription>
      </CardHeader>
      <CardContent className='space-y-6'>
        <div className='flex items-center justify-between'>
          <div className='space-y-0.5'>
            <Label htmlFor='video-storage-enabled'>{t('system.videoStorage.enabled.label')}</Label>
            <div className='text-muted-foreground text-sm'>{t('system.videoStorage.enabled.description')}</div>
          </div>
          <Switch
            id='video-storage-enabled'
            checked={form.enabled}
            onCheckedChange={(checked) => setForm((prev) => ({ ...prev, enabled: checked }))}
            disabled={isLoading}
          />
        </div>

        <div className='grid gap-2'>
          <Label htmlFor='video-storage-data-storage'>{t('system.videoStorage.dataStorage.label')}</Label>
          <Select
            value={form.dataStorageID > 0 ? String(form.dataStorageID) : ''}
            onValueChange={(value) => setForm((prev) => ({ ...prev, dataStorageID: parseInt(value) || 0 }))}
            disabled={isLoading || !form.enabled}
          >
            <SelectTrigger id='video-storage-data-storage'>
              <SelectValue placeholder={t('system.videoStorage.dataStorage.placeholder')} />
            </SelectTrigger>
            <SelectContent>
              {externalStorages.map((s) => (
                <SelectItem key={s.id} value={extractNumberID(s.id)}>
                  {s.name} ({s.type})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className='text-muted-foreground text-sm'>{t('system.videoStorage.dataStorage.hint')}</p>
        </div>

        <div className='grid gap-2'>
          <Label htmlFor='video-storage-interval'>{t('system.videoStorage.scanInterval.label')}</Label>
          <Input
            id='video-storage-interval'
            type='number'
            min={1}
            value={Number.isFinite(form.scanIntervalMinutes) ? form.scanIntervalMinutes : ''}
            onChange={(e) => setForm((prev) => ({ ...prev, scanIntervalMinutes: e.target.valueAsNumber }))}
            disabled={isLoading}
          />
          <p className='text-muted-foreground text-sm'>{t('system.videoStorage.scanInterval.hint')}</p>
        </div>

        <div className='grid gap-2'>
          <Label htmlFor='video-storage-limit'>{t('system.videoStorage.scanLimit.label')}</Label>
          <Input
            id='video-storage-limit'
            type='number'
            min={1}
            value={Number.isFinite(form.scanLimit) ? form.scanLimit : ''}
            onChange={(e) => setForm((prev) => ({ ...prev, scanLimit: e.target.valueAsNumber }))}
            disabled={isLoading}
          />
        </div>

        <div className='wivre-settings-save flex flex-wrap justify-end' hidden={!dirty}>
          <Button variant='outline' disabled={isLoading} onClick={revert}>{t('system.general.revert')}</Button>
          <Button onClick={handleSave} disabled={isLoading || updateSettings.isPending || !canSave} size='sm'>
            {isLoading || updateSettings.isPending ? (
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
      </CardContent>
    </Card>
  );
}
