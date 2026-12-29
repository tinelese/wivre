import { Link } from '@tanstack/react-router';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { usePermissions } from '@/hooks/usePermissions';
import { useProxyPresets, useDeleteProxyPreset, type ProxyPreset } from '../data/system';
import { ProxyPresetEditDialog } from './proxy-preset-edit-dialog';

export function ProxyPresetsSettings() {
  const { t } = useTranslation();
  const { hasSystemScope } = usePermissions();
  const canEdit = hasSystemScope('write_settings');
  const { checkRouteAccess } = useRoutePermissions();
  const { data: presets, isLoading, isError, refetch } = useProxyPresets();
  const deletePreset = useDeleteProxyPreset();
  const [target, setTarget] = useState<ProxyPreset | null>(null);

  if (isLoading) return (
    <div role='status' className='flex min-h-32 items-center justify-center gap-2 text-muted-foreground'>
      <Loader2 aria-hidden className='size-5 animate-spin' />{t('common.loading')}
    </div>
  );
  if (isError) return <Button variant='outline' onClick={() => void refetch()}>{t('common.errors.loadFailed')} · {t('common.buttons.retry')}</Button>;
  if (!presets?.length) return <div className='space-y-4'>
    <p className='text-muted-foreground'>{t('system.proxy.empty')}</p>
    {checkRouteAccess('/channels').hasAccess && <Button asChild variant='outline'><Link to='/channels'>{t('system.proxy.channels')} →</Link></Button>}
  </div>;

  return (
    <>
      <ul className='divide-y border-t' data-testid='proxy-presets'>
        {presets.map(preset => (
          <li className='wivre-proxy-row' key={preset.url}>
            <div className='min-w-0'>
              <strong>{preset.name || t('system.proxy.title')}</strong>
              <p className='break-all font-mono text-sm text-muted-foreground'>{preset.url}</p>
            </div>
            {preset.username && <div className='min-w-0 text-sm'>
              <span className='text-muted-foreground'>{t('system.proxy.columns.username')} · </span>
              {preset.username}
            </div>}
            {canEdit && <div className='wivre-proxy-actions flex gap-1'>
              <ProxyPresetEditDialog preset={preset} />
              <Button variant='ghost' className='size-12 p-0 hover:text-destructive' data-testid='delete-proxy-preset'
                aria-label={t('common.buttons.delete') + ' · ' + (preset.name || preset.url)}
                onClick={() => setTarget(preset)} disabled={deletePreset.isPending}>
                <Trash2 aria-hidden className='size-4' />
              </Button>
            </div>}
          </li>
        ))}
      </ul>
      <ConfirmDialog open={!!target} destructive isLoading={deletePreset.isPending}
        onOpenChange={open => { if (!open && !deletePreset.isPending) setTarget(null); }}
        title={t('system.proxy.deleteTitle')}
        desc={<p className='break-all'>{target?.name || target?.url}</p>}
        confirmText={t('common.buttons.delete')} cancelBtnText={t('common.buttons.cancel')}
        handleConfirm={() => {
          if (target && canEdit) deletePreset.mutate(target.url, {onSuccess: () => setTarget(null)});
        }} />
    </>
  );
}
