'use client';

import { useSettingDraft } from './use-setting-draft';
import { DraftGuard } from './draft-guard';
import { PluginQuotaSources, RefreshProviderQuotas } from './plugin-quota-sources';
import React, { useCallback } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { CollectedProviderQuotas } from '@/components/quota-badges';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  useProviderQuotaCollectionSettings,
  useQuotaRoutingSettings,
  useUpdateProviderQuotaCollectionSettings,
  useUpdateQuotaRoutingSettings,
  type ProviderQuotaCollectionProvider,
  type QuotaRoutingMode,
} from '../data/system';

interface ProviderQuotaCollectionFormData {
  enabled: boolean;
  providers: ProviderQuotaCollectionProvider[];
}

export function QuotaSettings() {
  const { t } = useTranslation();
  const { data: routingSettings, isError: isRoutingSettingsError, isLoading: isRoutingSettingsLoading } = useQuotaRoutingSettings();
  const { data: collectionSettings, isLoading: isCollectionSettingsLoading, isError: failedCollection, refetch: reloadCollection } = useProviderQuotaCollectionSettings();
  const updateQuotaRoutingSettings = useUpdateQuotaRoutingSettings();
  const updateProviderQuotaCollectionSettings = useUpdateProviderQuotaCollectionSettings();

  const [routingMode, setRoutingMode, routingChanged, revertRouting] =
    useSettingDraft<QuotaRoutingMode>(routingSettings?.defaultMode ?? 'IGNORE_QUOTA');
  const [collectionFormData, setCollectionFormData, collectionChanged, revertCollection] =
    useSettingDraft<ProviderQuotaCollectionFormData>({
      enabled: collectionSettings?.enabled ?? false,
      providers: collectionSettings?.providers ?? [],
    }, (a, b) => a.enabled === b.enabled && a.providers.length === b.providers.length &&
      a.providers.every((item,index) => item.provider === b.providers[index]?.provider && item.enabled === b.providers[index]?.enabled));

  const handleCollectionProviderChange = useCallback((providerType: string, checked: boolean) => {
    setCollectionFormData((prev) => ({
      ...prev,
      providers: prev.providers.map((provider) => (provider.provider === providerType ? { ...provider, enabled: checked } : provider)),
    }));
  }, []);

  const handleCollectionSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!collectionChanged || !collectionSettings || failedCollection) return;
      await updateProviderQuotaCollectionSettings.mutateAsync(collectionFormData);
    },
    [collectionFormData, updateProviderQuotaCollectionSettings, collectionSettings, failedCollection, collectionChanged]
  );

  const handleRoutingSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!routingChanged || !routingSettings || isRoutingSettingsError) return;
      await updateQuotaRoutingSettings.mutateAsync({ defaultMode: routingMode });
    },
    [routingMode, updateQuotaRoutingSettings, routingChanged, routingSettings, isRoutingSettingsError]
  );

  if (isRoutingSettingsLoading || isCollectionSettingsLoading) {
    return (
      <div className='flex items-center justify-center p-8'>
        <Loader2 className='h-8 w-8 animate-spin' />
      </div>
    );
  }

  return (
    <div className='space-y-3'>
      <DraftGuard dirty={collectionChanged || routingChanged}/>
      <Card>
        <CardHeader>
          <CardTitle>{t('system.quota.collection.title')}</CardTitle>
          {collectionFormData.providers.length > 0 && <CardDescription>{t('system.quota.collection.description')}</CardDescription>}
        </CardHeader>
        <CardContent>
          {failedCollection || !collectionSettings ? <Button variant='outline' onClick={()=>void reloadCollection()}>{t('common.errors.loadFailed')} · {t('common.buttons.retry')}</Button> :
          <>
          {collectionFormData.providers.length > 0 && <form onSubmit={handleCollectionSubmit} className='space-y-4'>
            <div className='flex items-center justify-between gap-4' id='provider-quota-collection-enabled-switch'>
              <div className='space-y-0.5'>
                <Label htmlFor='provider-quota-collection-enabled' className='text-base'>
                  {t('system.quota.collection.enabled.label')}
                </Label>
                <div className='text-muted-foreground text-sm'>{t('system.quota.collection.enabled.description')}</div>
              </div>
              <Switch
                id='provider-quota-collection-enabled'
                checked={collectionFormData.enabled} disabled={updateProviderQuotaCollectionSettings.isPending}
                onCheckedChange={(checked) => setCollectionFormData((prev) => ({ ...prev, enabled: checked }))}
              />
            </div>

            <div className='wivre-quota-providers'>
              {collectionFormData.providers.map((provider) => {
                const switchID = `provider-quota-collection-${provider.provider}`;
                return (
                  <div key={provider.provider} className='flex items-center justify-between gap-4'>
                    <Label htmlFor={switchID}>{t(`system.quota.collection.providers.${provider.provider}`)}</Label>
                    <Switch
                      id={switchID}
                      checked={provider.enabled}
                      disabled={!collectionFormData.enabled || updateProviderQuotaCollectionSettings.isPending}
                      onCheckedChange={(checked) => handleCollectionProviderChange(provider.provider, checked)}
                    />
                  </div>
                );
              })}
            </div>

            <div className='wivre-settings-save flex flex-wrap justify-end' hidden={!collectionChanged}>
              <Button type='button' variant='outline' disabled={updateProviderQuotaCollectionSettings.isPending} onClick={revertCollection}>{t('system.general.revert')}</Button>
              <Button type='submit' disabled={updateProviderQuotaCollectionSettings.isPending} className='min-w-24'>
                {updateProviderQuotaCollectionSettings.isPending ? <Loader2 className='h-4 w-4 animate-spin' /> : t('common.buttons.save')}
              </Button>
            </div>
            {!collectionChanged && collectionFormData.enabled && collectionFormData.providers.some(item => item.enabled) &&
              <RefreshProviderQuotas disabled={updateProviderQuotaCollectionSettings.isPending} />}
          </form>}
          {collectionSettings.enabled && collectionSettings.providers.some(provider => provider.enabled) &&
            <CollectedProviderQuotas providers={collectionSettings.providers.filter(provider => provider.enabled).map(provider => provider.provider)} />}
          <PluginQuotaSources hasBuiltIn={collectionFormData.providers.length > 0} />
          </>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('system.quota.routing.title')}</CardTitle>
          <CardDescription>{t('system.quota.routing.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          {isRoutingSettingsError || !routingSettings ? <p role='alert'>{t('common.errors.loadFailed')}</p> :
          <form onSubmit={handleRoutingSubmit} className='space-y-4'>
            <div className='space-y-2'>
              <Label htmlFor='quota-routing-default-mode'>{t('system.quota.routing.mode.label')}</Label>
              <Select disabled={!routingSettings || isRoutingSettingsError || updateQuotaRoutingSettings.isPending} value={routingMode} onValueChange={(value) => setRoutingMode(value as QuotaRoutingMode)}>
                <SelectTrigger id='quota-routing-default-mode' aria-describedby='quota-routing-mode-hint' className='w-full max-w-sm'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='IGNORE_QUOTA'>{t('system.quota.routing.modes.IGNORE_QUOTA')}</SelectItem>
                  <SelectItem value='REMOVE_ON_EXHAUSTED'>{t('system.quota.routing.modes.REMOVE_ON_EXHAUSTED')}</SelectItem>
                  <SelectItem value='BACKPRESSURE'>{t('system.quota.routing.modes.BACKPRESSURE')}</SelectItem>
                </SelectContent>
              </Select>

              <p id='quota-routing-mode-hint' className='text-muted-foreground text-sm leading-relaxed'>
                {t(`system.quota.routing.modes.${routingMode}.description`)}
              </p>
            </div>

            <div className='wivre-settings-save flex flex-wrap justify-end' hidden={!routingChanged}>
              <Button type='button' variant='outline' disabled={updateQuotaRoutingSettings.isPending} onClick={revertRouting}>{t('system.general.revert')}</Button>
              <Button
                type='submit'
                disabled={updateQuotaRoutingSettings.isPending || isRoutingSettingsLoading || isRoutingSettingsError || !routingSettings}
                className='min-w-24'
              >
                {updateQuotaRoutingSettings.isPending ? <Loader2 className='h-4 w-4 animate-spin' /> : t('common.buttons.save')}
              </Button>
            </div>
          </form>}
        </CardContent>
      </Card>
    </div>
  );
}
