'use client';

import { IconChevronRight, IconShieldLock, IconTrash, IconWorld, IconKey } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import type { Plugin } from '../data/plugins';
import { examplePluginText, PluginAvatar, PluginStatus } from './plugin-visuals';

interface PluginCardProps {
  plugin: Plugin;
  canManage: boolean;
  togglePending: boolean;
  onOpen: (plugin: Plugin) => void;
  onEnable: (plugin: Plugin) => void;
  onDisable: (plugin: Plugin) => void;
  onEditPermissions: (plugin: Plugin) => void;
  onDelete: (plugin: Plugin) => void;
}

export function PluginCard({
  plugin,
  canManage,
  togglePending,
  onOpen,
  onEnable,
  onDisable,
  onEditPermissions,
  onDelete,
}: PluginCardProps) {
  const { t } = useTranslation();
  const { name, description } = examplePluginText(t, plugin.pluginID, plugin.name, plugin.description);
  const overloaded = plugin.overloaded ?? 0;
  const protectedDrops = plugin.protectedDrops ?? 0;
  const overridden = plugin.overriddenByPassThrough ?? 0;

  return (
    <article
      data-testid='plugin-row'
      className={cn(
        'wivre-plugin wivre-glass-card',
        plugin.runtimeStatus === 'error' && 'border-destructive/40'
      )}
    >
      <button
        type='button'
        onClick={() => onOpen(plugin)}
        className='wivre-plugin-body cursor-pointer text-left'
      >
        <div className='wivre-plugin-title'>
          <PluginAvatar id={plugin.pluginID} name={plugin.name} className={cn(!plugin.enabled && 'grayscale')} />
          <div className='min-w-0 flex-1'>
            <div className='flex flex-wrap items-center gap-2'>
              <span className='wrap-anywhere font-semibold' title={plugin.name}>{name}</span>
              {plugin.builtin && (
                <Badge variant='outline' className='h-5'>
                  {t('plugins.builtin')}
                </Badge>
              )}
            </div>
            <div className='text-muted-foreground mt-1 font-mono text-xs wrap-anywhere'>{plugin.pluginID}</div>
          </div>
          <PluginStatus status={plugin.runtimeStatus} />
        </div>
        <p className='text-muted-foreground line-clamp-3 text-sm leading-relaxed wrap-anywhere'>{description}</p>
        {plugin.runtimeError && (
          <p className='text-destructive bg-destructive/10 line-clamp-2 rounded-md px-2 py-1 text-xs' title={plugin.runtimeError}>
            {plugin.runtimeError}
          </p>
        )}
        {(overloaded > 0 || overridden > 0 || protectedDrops > 0) && (
          <div className='flex flex-wrap gap-1.5'>
            {overloaded > 0 && (
              <Badge variant='secondary' className='font-normal'>
                {t('plugins.fields.overloaded')} {overloaded}
              </Badge>
            )}
            {protectedDrops > 0 && (
              <Badge variant='secondary' className='font-normal'>
                {t('plugins.fields.protectedDrops')} {protectedDrops}
              </Badge>
            )}
            {overridden > 0 && (
              <Badge variant='secondary' className='font-normal'>
                {t('plugins.fields.overriddenByPassThrough')} {overridden}
              </Badge>
            )}
          </div>
        )}
        <div className='text-muted-foreground mt-auto flex flex-wrap items-center gap-2.5 text-xs'>
          <span className='wrap-anywhere font-mono'>v{plugin.version}</span>
          {plugin.grantedPermissions.length > 0 && (
            <span className='inline-flex items-center gap-1' title={t('plugins.fields.grantedPermissions')}>
              <IconKey className='size-3.5' />
              {plugin.grantedPermissions.length}
            </span>
          )}
          {plugin.grantedNetwork.length > 0 && (
            <span className='inline-flex items-center gap-1' title={t('plugins.fields.grantedNetwork')}>
              <IconWorld className='size-3.5' />
              {plugin.grantedNetwork.length}
            </span>
          )}
          <span className='ml-auto inline-flex items-center gap-1 text-sm font-medium text-primary'>
            {t('plugins.details')}<IconChevronRight className='size-4' />
          </span>
        </div>
      </button>
      {canManage && (
        <div className='wivre-plugin-footer'>
          <label className='flex min-h-11 cursor-pointer items-center gap-2 text-sm'>
            <Switch checked={plugin.enabled} disabled={togglePending} aria-label={t('plugins.toggle', { name })}
              onCheckedChange={(checked) => (checked ? onEnable(plugin) : onDisable(plugin))} />
            {t('plugins.enable')}
          </label>
          <div className='ml-auto flex items-center gap-1'>
            {plugin.enabled && (
              <Button type='button' variant='ghost' onClick={() => onEditPermissions(plugin)}>
                <IconShieldLock aria-hidden />{t('plugins.grant.permissions')}
              </Button>
            )}
            {!plugin.builtin && (
              <Button type='button' variant='ghost' size='icon' aria-label={t('plugins.delete') + ' ' + name}
                title={t('plugins.delete')} onClick={() => onDelete(plugin)}>
                <IconTrash aria-hidden />
              </Button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
