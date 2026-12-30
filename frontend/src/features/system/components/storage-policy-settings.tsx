'use client';

import { DraftGuard } from './draft-guard';

import { useQueryClient } from '@tanstack/react-query';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Clock3, Database, FileJson, Gauge, Loader2, Play, Save, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { usePermissions } from '@/hooks/usePermissions';
import { useSystemContext } from '../context/system-context';
import {
  CleanupOption,
  type StoragePolicy,
  type StorageCleanupSelection,
  StorageCleanupPreviewItem,
  StorageCleanupResourceType,
  usePreviewStorageCleanup,
  useStartStorageCleanup,
  useStorageCleanupJob,
  useStoragePolicy,
  useUpdateStoragePolicy,
} from '../data/system';

const cleanupResources: StorageCleanupResourceType[] = [
  'request_payloads',
  'response_payloads',
  'requests',
  'usage_logs',
  'channel_probes',
];

const sensitiveResources = new Set<StorageCleanupResourceType>([
  'request_payloads',
  'response_payloads',
  'requests',
  'usage_logs',
]);

const resourceIcons: Record<StorageCleanupResourceType, React.ComponentType<{ className?: string }>> = {
  request_payloads: FileJson,
  response_payloads: Database,
  requests: Trash2,
  usage_logs: Gauge,
  channel_probes: Activity,
};

type ManualSelectionState = Record<StorageCleanupResourceType, { selected: boolean; retentionDays: number }>;

const defaultManualSelection: ManualSelectionState = {
  request_payloads: { selected: false, retentionDays: 7 },
  response_payloads: { selected: false, retentionDays: 7 },
  requests: { selected: false, retentionDays: 30 },
  usage_logs: { selected: false, retentionDays: 30 },
  channel_probes: { selected: false, retentionDays: 3 },
};

function formatBytes(bytes: number) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function StoragePolicySettings({ cleanup }: { cleanup: boolean }) {
  const { t } = useTranslation();
  const { isLoading, setIsLoading } = useSystemContext();
  const { hasSystemScope } = usePermissions();
  const canWrite = hasSystemScope('write_settings');
  const policyQuery = useStoragePolicy();
  const updateStoragePolicy = useUpdateStoragePolicy();
  const { mutateAsync: previewCleanupAsync, isPending: isPreviewPending } = usePreviewStorageCleanup();
  const startCleanup = useStartStorageCleanup();
  const { data: cleanupJob } = useStorageCleanupJob();

  const [draft, setDraft] = useState<Partial<StoragePolicy>>({});
  const [manualDialogOpen, setManualDialogOpen] = useState(false);
  const [review, setReview] = useState<{ resources:StorageCleanupSelection[]; items:StorageCleanupPreviewItem[]; sensitive:boolean } | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [attempt, retryPreview] = useState(0);
  const client = useQueryClient();
  useEffect(() => {
    if (cleanupJob?.status === 'completed') void client.invalidateQueries({queryKey:['storageFootprint']});
  }, [cleanupJob?.id, cleanupJob?.status, client]);
  const [manualSelection, setManualSelection] = useState<ManualSelectionState>(defaultManualSelection);
  const [previewItems, setPreviewItems] = useState<StorageCleanupPreviewItem[]>([]);
  const [confirmationText, setConfirmationText] = useState('');
  const [autoConfirmOpen, setAutoConfirmOpen] = useState(false);
  const [autoConfirmationText, setAutoConfirmationText] = useState('');

  const selectedResources = useMemo(
    () =>
      cleanupResources
        .filter((resourceType) => manualSelection[resourceType].selected)
        .map((resourceType) => ({
          resourceType,
          retentionDays: manualSelection[resourceType].retentionDays,
        })),
    [manualSelection]
  );

  const invalid = selectedResources.some(({retentionDays}) => !Number.isInteger(retentionDays) || retentionDays < 0 || retentionDays > 3650);
  const previewIsCurrent =
    previewItems.length === selectedResources.length &&
    selectedResources.every((selection) =>
      previewItems.some(
        (item) => item.resourceType === selection.resourceType && item.retentionDays === selection.retentionDays
      )
    );

  useEffect(() => {
    setPreviewItems([]);
    setPreviewFailed(false);
    if (!manualDialogOpen || !selectedResources.length || invalid) return;
    let current = true;
    const timer = setTimeout(() => {
      previewCleanupAsync({ resources: selectedResources })
        .then(items => { if (current) setPreviewItems(items); })
        .catch(() => { if (current) setPreviewFailed(true); });
    }, 400);
    return () => { current = false; clearTimeout(timer); };
  }, [manualDialogOpen, selectedResources, previewCleanupAsync, invalid, attempt]);

  if (policyQuery.isPending || (policyQuery.isError && policyQuery.isFetching)) {
    return (
      <div className='flex h-32 items-center justify-center'>
        <Loader2 className='h-6 w-6 animate-spin' />
        <span className='text-muted-foreground ml-2'>{t('common.loading')}</span>
      </div>
    );
  }

  const storagePolicy = policyQuery.data;
  if (policyQuery.isError || !storagePolicy) {
    return (
      <div className='flex items-center gap-3'>
        <p role='alert'>{t('common.errors.loadFailed')}</p>
        <Button variant='outline' size='sm' onClick={() => void policyQuery.refetch()}>
          {t('common.buttons.retry')}
        </Button>
      </div>
    );
  }

  const storagePolicyState = { ...storagePolicy, ...draft };
  const storagePolicyDisabled = !canWrite || isLoading || updateStoragePolicy.isPending;

  const handleCleanupOptionChange = (index: number, field: keyof CleanupOption, value: boolean | number) => {
    const cleanupOptions = [...storagePolicyState.cleanupOptions];
    cleanupOptions[index] = { ...cleanupOptions[index], [field]: value };
    setDraft({ ...draft, cleanupOptions });
  };

  const persistStoragePolicy = async () => {
    setIsLoading(true);
    try {
      await updateStoragePolicy.mutateAsync({
        ...(storagePolicyState.optimizationMode !== storagePolicy.optimizationMode ? { optimizationMode: storagePolicyState.optimizationMode } : {}),
        storeChunks: storagePolicyState.storeChunks,
        livePreview: storagePolicyState.livePreview,
        storeRequestBody: storagePolicyState.storeRequestBody,
        discardBase64Media: storagePolicyState.discardBase64Media,
        storeResponseBody: storagePolicyState.storeResponseBody,
        cleanupOptions: storagePolicyState.cleanupOptions.map((option) => ({
          resourceType: option.resourceType,
          enabled: option.enabled,
          cleanupDays: option.enabled || (Number.isInteger(option.cleanupDays) && option.cleanupDays > 0 && option.cleanupDays<=3650) ? option.cleanupDays : storagePolicy.cleanupOptions.find(o=>o.resourceType===option.resourceType)?.cleanupDays ?? 7,
        })),
      });
      setDraft({});
      setAutoConfirmOpen(false);
      setAutoConfirmationText('');
    } catch {
      // The mutation reports the error. Keep the draft available for retry.
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = () => {
    const makesSensitiveCleanupMoreAggressive = storagePolicyState.cleanupOptions.some((option) => {
      if (!sensitiveResources.has(option.resourceType as StorageCleanupResourceType) || !option.enabled) return false;
      const saved = storagePolicy?.cleanupOptions.find((item) => item.resourceType === option.resourceType);
      return !saved?.enabled || option.cleanupDays < saved.cleanupDays;
    });

    if (makesSensitiveCleanupMoreAggressive) {
      setAutoConfirmOpen(true);
      return;
    }
    void persistStoragePolicy();
  };

  const handleManualDialogOpen = (open: boolean) => {
    setManualDialogOpen(open);
    if (!open) return;

    const next = structuredClone(defaultManualSelection);
    for (const resourceType of cleanupResources) {
      const option = storagePolicyState.cleanupOptions.find((item) => item.resourceType === resourceType);
      if (option && option.cleanupDays > 0) {
        next[resourceType].retentionDays = option.cleanupDays;
      }
    }
    setManualSelection(next);
    setPreviewItems([]);
  };

  const updateManualSelection = (
    resourceType: StorageCleanupResourceType,
    patch: Partial<ManualSelectionState[StorageCleanupResourceType]>
  ) => {
    setManualSelection((current) => ({
      ...current,
      [resourceType]: { ...current[resourceType], ...patch },
    }));
  };

  const openManualConfirmation = () => {
    if (!selectedResources.length || isPreviewPending || invalid || !previewIsCurrent || previewFailed) return;
    setReview({ resources:selectedResources, items:previewItems, sensitive:previewItems.some(item => item.sensitive || sensitiveResources.has(item.resourceType)) });
    setManualDialogOpen(false);
    setConfirmationText('');

  };

  const runManualCleanup = () => {
    if (!review || startCleanup.isPending || storagePolicyDisabled || cleanupRunning ||
      (review.sensitive && confirmationText !== 'DELETE')) return;
    startCleanup.mutate({
      resources: review.resources,
      confirmation: review.sensitive ? confirmationText : undefined,
    }, { onSuccess: () => { setReview(null); setConfirmationText(''); } });
  };

  const invalidAuto = storagePolicyState.cleanupOptions.some(item => item.enabled &&
    (!Number.isInteger(item.cleanupDays) || item.cleanupDays < 1 || item.cleanupDays > 3650));
  const hasChanges =
    storagePolicy.optimizationMode !== storagePolicyState.optimizationMode ||
    storagePolicy.discardBase64Media !== storagePolicyState.discardBase64Media ||
    storagePolicy.storeChunks !== storagePolicyState.storeChunks ||
      storagePolicy.livePreview !== storagePolicyState.livePreview ||
      storagePolicy.storeRequestBody !== storagePolicyState.storeRequestBody ||
      storagePolicy.storeResponseBody !== storagePolicyState.storeResponseBody ||
      JSON.stringify(storagePolicy.cleanupOptions) !== JSON.stringify(storagePolicyState.cleanupOptions);

  const cleanupRunning = cleanupJob?.status === 'running';
  const cleanupPhase = cleanupJob?.phase
    ? t(`system.storage.policy.job.phases.${cleanupJob.phase}`, {
        defaultValue: t(`system.storage.policy.resourceTypes.${cleanupJob.phase}`, { defaultValue: cleanupJob.phase }),
      })
    : '';

  return (
    <>
      <Card id='storage-policy' tabIndex={-1}>
        <CardContent className='space-y-3'>
          {cleanupJob && (
            <Alert variant={cleanupJob.status === 'failed' ? 'destructive' : 'default'}>
              {cleanupRunning ? <Loader2 className='animate-spin' /> : <Clock3 />}
              <AlertTitle>{t(`system.storage.policy.job.status.${cleanupJob.status}`)}</AlertTitle>
              <AlertDescription>
                {cleanupJob.status === 'failed'
                  ? cleanupJob.error
                  : t('system.storage.policy.job.phase', { phase: cleanupPhase })}
              </AlertDescription>
            </Alert>
          )}

          <div hidden={cleanup}>
            <div className='storage-mode'>
              <div>
                <Label htmlFor='storage-optimization-mode'>{t('wivre.storage.mode')}</Label>
                <p id='storage-optimization-mode-help'>{t('wivre.storage.' + storagePolicyState.optimizationMode)}</p>
              </div>
              <Select disabled={storagePolicyDisabled} value={storagePolicyState.optimizationMode}
                onValueChange={value => {
                  if (value === 'speed' || value === 'balanced' || value === 'space') {
                    setDraft(current => ({...current, optimizationMode:value}));
                  }
                }}>
                <SelectTrigger id='storage-optimization-mode' aria-describedby='storage-optimization-mode-help' data-mode={storagePolicyState.optimizationMode}>
                  <SelectValue/>
                </SelectTrigger>
                <SelectContent>
                  {(['speed','balanced','space'] as const).map(mode =>
                    <SelectItem key={mode} value={mode} data-testid={'mode-' + mode}>{t('system.storage.policy.optimizationMode.'+mode)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          <div className='wivre-policy-rows'>
            {([
              ['storeChunks', 'storage-policy-store-chunks'],
              ['livePreview', 'storage-policy-live-preview'],
              ['storeRequestBody', 'storage-policy-store-request-body'],
              ['storeResponseBody', 'storage-policy-store-response-body'],
            ] as const).map(([key, id]) => (
              <div key={key} className='flex items-start justify-between gap-4 rounded-lg border p-4'>
                <div className='space-y-1'>
                  <Label htmlFor={id}>{t(`system.storage.policy.${key}.label`)}</Label>
                  <p id={id + '-help'} className='text-muted-foreground text-sm'>{t(`system.storage.policy.${key}.description`)}</p>
                </div>
                <Switch
                  id={id}
                  aria-describedby={id + '-help'}
                  className='mt-0.5 shrink-0'
                  checked={storagePolicyState[key]}
                  onCheckedChange={(checked) => setDraft({ ...draft, [key]: checked })}
                  disabled={storagePolicyDisabled}
                />
              </div>
            ))}
            <div className='flex items-center justify-between gap-4 rounded-lg border p-4'>
              <div className='space-y-0.5'>
                <Label htmlFor='storage-policy-discard-base64-media'>{t('system.storage.policy.discardBase64Media.label')}</Label>
                <div id='storage-policy-discard-base64-media-description' className='text-muted-foreground text-sm'>
                  {t('system.storage.policy.discardBase64Media.description')}
                </div>
              </div>
              <Switch
                id='storage-policy-discard-base64-media'
                aria-describedby='storage-policy-discard-base64-media-description'
                checked={storagePolicyState.discardBase64Media}
                onCheckedChange={(checked) => setDraft((current) => ({ ...current, discardBase64Media: checked }))}
                disabled={storagePolicyDisabled || !storagePolicyState.storeRequestBody}
              />
            </div>
          </div>

          </div>
          <div hidden={!cleanup}>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <h2 id='storage-retention' className='font-semibold'>{t('wivre.storage.auto')}</h2>
          <Button variant='outline' size='sm' data-testid='cleanup-start' onClick={() => handleManualDialogOpen(true)} disabled={cleanupRunning || storagePolicyDisabled}>
            {cleanupRunning ? <Loader2 className='mr-2 h-4 w-4 animate-spin' /> : <Play className='mr-2 h-4 w-4' />}
            {cleanupRunning ? t('system.storage.policy.cleanupRunning') : t('system.storage.policy.runCleanupNow')}
          </Button>
            </div>
            <p className='text-muted-foreground text-sm'>{t('system.storage.policy.cleanupDescription')}</p>
            {storagePolicyState.cleanupOptions.map((option, index) => {
              const type = option.resourceType as StorageCleanupResourceType;
              const name = t('system.storage.policy.resourceTypes.' + type, {defaultValue:type});
              const Icon = resourceIcons[type] ?? Database;
              return <div key={type} className='retention-rule' id={'storage-cleanup-option-' + type}>
                <label htmlFor={'auto-' + type}><Icon aria-hidden className='size-4'/>{name}</label>
                {option.enabled && <div>
                  <Input id={'cleanup-days-' + index} type='number' min='1' max='3650' step='1'
                    aria-label={name + ' ' + t('system.storage.policy.runCleanupRetentionLabel')}
                    value={Number.isFinite(option.cleanupDays) ? option.cleanupDays : ''}
                    onChange={event => handleCleanupOptionChange(index, 'cleanupDays', event.target.valueAsNumber)}
                    disabled={storagePolicyDisabled} />
                  {t('system.storage.policy.days')}
                </div>}
                <Switch id={'auto-' + type} checked={option.enabled} disabled={storagePolicyDisabled}
                  onCheckedChange={value => {
                    handleCleanupOptionChange(index,'enabled',value);
                    if (value) requestAnimationFrame(() => {
                      const row = document.getElementById('storage-cleanup-option-' + type);
                      if (row && row.getBoundingClientRect().bottom > window.innerHeight - 164) row.scrollIntoView({block:'center'});
                    });
                  }} />
              </div>;
            })}
            {invalidAuto && <p role='alert'>{t('wivre.storage.invalid')}</p>}
          </div>

          <>
            <DraftGuard dirty={hasChanges}/>
            <div className='flex flex-wrap justify-end wivre-settings-save' hidden={!hasChanges}>
            <Button variant='outline' disabled={storagePolicyDisabled} onClick={() => setDraft({})}>
              {t('system.general.revert')}
            </Button>
            <Button data-testid='storage-policy-save' onClick={handleSave} disabled={storagePolicyDisabled || invalidAuto || !hasChanges} size='sm'>
              {isLoading || updateStoragePolicy.isPending ? (
                <Loader2 className='mr-2 h-4 w-4 animate-spin' />
              ) : (
                <Save className='mr-2 h-4 w-4' />
              )}
              {t(isLoading || updateStoragePolicy.isPending ? 'system.buttons.saving' : 'system.buttons.save')}
            </Button>
          </div>
          </>
        </CardContent>
      </Card>

      <Dialog open={manualDialogOpen} onOpenChange={handleManualDialogOpen}>
        <DialogContent className='max-h-[85vh] overflow-y-auto sm:max-w-2xl'>
          <DialogHeader>
            <DialogTitle>{t('system.storage.policy.runCleanupManualTitle')}</DialogTitle>
            <DialogDescription>{t('system.storage.policy.runCleanupManualDescription')}</DialogDescription>
          </DialogHeader>
          <Alert variant='destructive'>
            <ShieldAlert />
            <AlertTitle>{t('system.storage.policy.manualWarningTitle')}</AlertTitle>
            <AlertDescription>{t('system.storage.policy.manualWarningDescription')}</AlertDescription>
          </Alert>
          <div className='space-y-3'>
            {cleanupResources.map((resourceType) => {
              const Icon = resourceIcons[resourceType];
              const state = manualSelection[resourceType];
              const preview = previewItems.find((item) => item.resourceType === resourceType);
              return (
                <div key={resourceType} className='rounded-lg border p-3'>
                  <div className='flex items-start gap-3'>
                    <Checkbox
                      id={`manual-cleanup-${resourceType}`}
                      checked={state.selected}
                      onCheckedChange={(checked) => updateManualSelection(resourceType, { selected: checked === true })}
                      className='mt-1'
                    />
                    <Icon className='text-muted-foreground mt-0.5 h-5 w-5 shrink-0' />
                    <div className='min-w-0 flex-1'>
                      <Label htmlFor={`manual-cleanup-${resourceType}`} className='cursor-pointer font-medium'>
                        {t(`system.storage.policy.resourceTypes.${resourceType}`)}
                      </Label>
                      <p className='text-muted-foreground mt-0.5 text-sm'>
                        {t(`system.storage.policy.resourceDescriptions.${resourceType}`)}
                      </p>
                      {state.selected && (
                        <div className='mt-3 flex flex-wrap items-center gap-2'>
                          <span className='text-sm'>{t('system.storage.policy.runCleanupRetentionLabel')}</span>
                          <Input
                            type='number'
                            aria-label={t('system.storage.policy.resourceTypes.'+resourceType)+' '+t('system.storage.policy.runCleanupRetentionLabel')}
                            min='1'
                            max='3650'
                            disabled={state.retentionDays===0}
                            value={Number.isFinite(state.retentionDays) && state.retentionDays > 0 ? state.retentionDays : ''}
                            onChange={(event) =>
                              updateManualSelection(resourceType, {
                                retentionDays: event.target.valueAsNumber === 0 ? NaN : event.target.valueAsNumber,
                              })
                            }
                            className='w-24'
                          />
                          <span className='text-muted-foreground text-sm'>{t('system.storage.policy.days')}</span>
                          <label className='flex min-h-11 items-center gap-2 text-sm'>
                            <Checkbox checked={state.retentionDays===0} onCheckedChange={all =>
                              updateManualSelection(resourceType,{retentionDays: all===true ? 0 : defaultManualSelection[resourceType].retentionDays})}/>
                            {t('system.storage.policy.allFinishedData')}
                          </label>
                          <span className='text-muted-foreground ml-auto text-sm'>
                            {invalid ? t('wivre.storage.invalid') : previewFailed ? t('wivre.storage.previewFailed')
                              : !previewIsCurrent || !preview ? t('system.storage.policy.runCleanupPreviewLoading')
                              : t('system.storage.policy.previewSummary', {count:preview.estimatedCount, size:formatBytes(preview.estimatedBytes)})}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {previewFailed && <Button variant='outline' onClick={()=>retryPreview(n=>n+1)}>{t('common.buttons.retry')}</Button>}
          <DialogFooter>
            <Button variant='outline' onClick={() => setManualDialogOpen(false)}>
              {t('system.storage.policy.runCleanupCancel')}
            </Button>
            <Button
              data-testid='cleanup-review' onClick={openManualConfirmation}
              disabled={!selectedResources.length || invalid || previewFailed || isPreviewPending || !previewIsCurrent || cleanupRunning}
            >
              <Search className='mr-2 h-4 w-4' />
              {t('system.storage.policy.reviewCleanup')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!review} onOpenChange={open => { if (!open && !startCleanup.isPending) { setReview(null); setConfirmationText(''); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('system.storage.policy.runCleanupConfirmTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('system.storage.policy.runCleanupConfirmDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className='space-y-3'>
            {review?.items.map((item) => (
              <div data-testid='cleanup-summary' key={item.resourceType} className='flex items-center justify-between rounded-md border px-3 py-2 text-sm'>
                <span>{t('system.storage.policy.resourceTypes.'+item.resourceType)}
                  <small className='block'>{item.retentionDays===0 ? t('system.storage.policy.allFinishedData') : t('wivre.storage.keep',{count:item.retentionDays})}</small>
                </span>
                <span className='text-muted-foreground'>
                  {t('system.storage.policy.previewSummary', {
                    count: item.estimatedCount,
                    size: formatBytes(item.estimatedBytes),
                  })}
                </span>
              </div>
            ))}
            {review?.sensitive && (
              <div className='space-y-2'>
                <Label htmlFor='manual-cleanup-confirmation'>{t('system.storage.policy.typeDeleteLabel')}</Label>
                <Input
                  id='manual-cleanup-confirmation'
                  value={confirmationText}
                  onChange={(event) => setConfirmationText(event.target.value)}
                  placeholder='DELETE'
                  autoComplete='off'
                />
              </div>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('system.storage.policy.runCleanupCancel')}</AlertDialogCancel>
            <AlertDialogAction
              data-testid='cleanup-submit' onClick={e => { e.preventDefault(); runManualCleanup(); }}
              disabled={!review || cleanupRunning || storagePolicyDisabled || startCleanup.isPending || (review?.sensitive && confirmationText !== 'DELETE')}
              className='bg-destructive text-white hover:bg-destructive/90'
            >
              {startCleanup.isPending && <Loader2 className='mr-2 h-4 w-4 animate-spin' />}
              {t('system.storage.policy.runCleanupConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={autoConfirmOpen} onOpenChange={open=>{setAutoConfirmOpen(open); setAutoConfirmationText('');}}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('system.storage.policy.autoConfirmTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('system.storage.policy.autoConfirmDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className='space-y-2'>
            <Label htmlFor='auto-cleanup-confirmation'>{t('system.storage.policy.typeEnableLabel')}</Label>
            <Input
              id='auto-cleanup-confirmation'
              value={autoConfirmationText}
              onChange={(event) => setAutoConfirmationText(event.target.value)}
              placeholder='ENABLE'
              autoComplete='off'
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('system.storage.policy.runCleanupCancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={e => {e.preventDefault(); void persistStoragePolicy();}} disabled={storagePolicyDisabled || autoConfirmationText !== 'ENABLE'}>
              {t('system.storage.policy.enableAutoCleanup')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
