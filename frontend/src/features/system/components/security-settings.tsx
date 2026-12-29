'use client';

import { DraftGuard } from './draft-guard';

import { useEffect, useMemo, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from '@tanstack/react-router';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { TagsInput } from '@/components/ui/tags-input';
import { useSecuritySettings, useUpdateSecuritySettings } from '../data/system';

function normalizeEntries(entries: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const entry of entries) {
    const value = entry.trim();
    if (!value || seen.has(value)) {
      continue;
    }

    seen.add(value);
    result.push(value);
  }

  return result;
}

export function SecuritySettings() {
  const { t } = useTranslation();
  const { checkRouteAccess } = useRoutePermissions();
  const { data: settings, isLoading } = useSecuritySettings();
  const updateSettings = useUpdateSecuritySettings();
  const [blockedIPs, setBlockedIPs] = useState<string[]>([]);
  const [showRequestLogIPBanIcon, setShowRequestLogIPBanIcon] = useState(true);

  useEffect(() => {
    if (settings) {
      setBlockedIPs(settings.blockedIPs ?? []);
      setShowRequestLogIPBanIcon(settings.showRequestLogIPBanIcon ?? true);
    }
  }, [settings]);

  const normalizedBlockedIPs = useMemo(() => normalizeEntries(blockedIPs), [blockedIPs]);
  const hasChanges = settings
    ? normalizedBlockedIPs.join('\n') !== normalizeEntries(settings.blockedIPs ?? []).join('\n') ||
      showRequestLogIPBanIcon !== (settings.showRequestLogIPBanIcon ?? true)
    : false;

  const handleSave = async () => {
    await updateSettings.mutateAsync({
      blockedIPs: normalizedBlockedIPs,
      showRequestLogIPBanIcon,
    });
  };

  if (isLoading) {
    return (
      <div className='flex h-32 items-center justify-center'>
        <Loader2 className='h-6 w-6 animate-spin' />
        <span className='text-muted-foreground ml-2'>{t('common.loading')}</span>
      </div>
    );
  }
  if (!settings) return <p role='alert'>{t('common.errors.loadFailed')}</p>;

  return (
    <section className='wivre-access'>
      <div className='wivre-access-list'>
        <div className='wivre-access-heading'>
          <Label htmlFor='blocked-ips'>{t('system.security.blockedIPs.label')}</Label>
          <output htmlFor='blocked-ips'>{normalizedBlockedIPs.length}</output>
        </div>
        <p>{t('system.security.blockedIPs.description')}</p>
        <TagsInput
          id='blocked-ips'
          value={blockedIPs}
          onChange={setBlockedIPs}
          placeholder={t('system.security.blockedIPs.placeholder')}
          disabled={!settings || updateSettings.isPending}
        />
      </div>
      <div className='wivre-rule'>
        <Label htmlFor='show-request-log-ip-ban-icon'>{t('system.security.showRequestLogIPBanIcon.label')}</Label>
        <p id='ban-help'>{t('system.security.showRequestLogIPBanIcon.description')}</p>
        <Switch
          id='show-request-log-ip-ban-icon'
          aria-describedby='ban-help'
          checked={showRequestLogIPBanIcon}
          onCheckedChange={setShowRequestLogIPBanIcon}
          disabled={!settings || updateSettings.isPending}
        />
      </div>
      {checkRouteAccess('/prompt-protection-rules').hasAccess && (
        <Button asChild variant='outline' className='min-h-12 w-fit'>
          <Link to='/prompt-protection-rules'>{t('sidebar.items.promptProtectionRules')} →</Link>
        </Button>
      )}
      {hasChanges && settings && (
        <>
            <DraftGuard dirty={hasChanges}/>
            <div className='wivre-settings-save flex flex-wrap justify-end'>
          <Button variant='outline' disabled={updateSettings.isPending} onClick={() => {
            setBlockedIPs(settings.blockedIPs ?? []);
            setShowRequestLogIPBanIcon(settings.showRequestLogIPBanIcon ?? true);
          }}>{t('system.general.revert')}</Button>
          <Button onClick={handleSave} disabled={updateSettings.isPending}>
            {updateSettings.isPending
              ? <><Loader2 className='animate-spin' />{t('system.buttons.saving')}</>
              : <><Save />{t('system.buttons.save')}</>}
          </Button>
        </div>
          </>
      )}
    </section>
  );
}
