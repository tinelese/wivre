'use client';

import { Download, ExternalLink, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useExperience } from '@/stores/experience';
import { desktopUpdateLink, repository, releases, releasePage, releaseTarget } from '@/lib/releases';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useSystemVersion, useCheckForUpdate } from '../data/system';

export function AboutSettings() {
  const { t, i18n } = useTranslation();
  const prefs = useExperience();
  const { isOwner } = usePermissions();
  const { includeBeta } = prefs;
  const { data: version, isLoading, refetch } = useSystemVersion();
  const update = useCheckForUpdate(includeBeta);

  if (isLoading) return <p role='status'>{t('common.loading')}</p>;
  if (!version) return <Button variant='outline' onClick={() => void refetch()}>
    {t('common.errors.loadFailed')} · {t('common.buttons.retry')}
  </Button>;

  const built = Date.parse(version.buildTime || '');
  const details = [
    ['commit', version.commit?.slice(0, 10)],
    ['buildTime', Number.isFinite(built) ? new Date(built).toLocaleString(i18n.language) : version.buildTime],
    ['platform', version.platform],
    ['goVersion', version.goVersion],
    ['uptime', version.uptime?.replace(/\.\d+s$/, 's')],
  ];
  const target = releaseTarget();
  const lang = i18n.language.split('-')[0];
  const latest = update.data?.latestVersion;
  const nativeLink = isOwner && update.data?.hasUpdate ? desktopUpdateLink(includeBeta) : undefined;
  const links = [
    ['GitHub', repository],
    [t('system.about.links.releases'), releases],
    [t('system.about.links.docs'), repository + '/blob/main/docs/' + lang + '/index.md'],
    [t('system.about.links.issues'), repository + '/issues/new/choose'],
  ] as const;
  return <section className='wivre-about'>
    <div className='flex flex-wrap items-center justify-between gap-3 pb-4'>
      <div>
        <p className='text-muted-foreground'>{t('system.about.updateCheck.currentVersion')}</p>
        <strong className='text-xl font-semibold'>{version.version}</strong>
      </div>
      <Button variant='outline' onClick={() => void update.refetch()} disabled={update.isFetching} data-testid='check-update'>
        <RefreshCw className={update.isFetching ? 'animate-spin' : undefined} />
        {t('system.about.updateCheck.button')}
      </Button>
    </div>
    <div role='status' aria-live='polite' data-testid='update-result'>
      {update.isFetching ? <p className='pb-3'>{t('common.loading')}</p>
        : update.isError ? <p className='pb-3'>{t('system.about.unavailable')}</p>
        : update.data && <div className='pb-3'>
          {!latest
            ? <p>{t(includeBeta ? 'system.about.updateCheck.empty' : 'system.about.updateCheck.noStable')}</p>
            : <>
              <p>{t(update.data.hasUpdate ? 'system.about.updateCheck.newVersionAvailable' : 'system.about.updateCheck.upToDate')}</p>
              <a href={nativeLink ?? releasePage(latest)} target={target} rel='noopener noreferrer'
                className='inline-flex min-h-11 flex-wrap items-center gap-1 text-primary underline underline-offset-4'>
                {latest} · {nativeLink
                  ? <>{t('system.about.updateCheck.updateDesktop')} <Download className='size-4' /></>
                  : <>{t('system.about.updateCheck.viewRelease')} <ExternalLink className='size-4' /></>}
              </a>
            </>}
        </div>}
    </div>
    {isOwner && <label>
      {t('wivre.checkUpdates')}
      <Switch checked={prefs.checkUpdates} onCheckedChange={checkUpdates => prefs.update({checkUpdates})} />
    </label>}
    <label>
      {t('system.about.updateCheck.includeBeta')}
      <Switch id='include-beta-releases' checked={includeBeta} onCheckedChange={value => prefs.update({ includeBeta: value })} />
    </label>
    <details className='wivre-disclosure'>
      <summary>{t('system.about.runtime')}</summary>
      <dl className='wivre-about-list text-sm'>
        {details.map(([name, value]) => value && <div key={name}>
          <dt>{t('system.about.' + name)}</dt>
          <dd>{value}</dd>
        </div>)}
      </dl>
    </details>
    <div className='wivre-setting-links text-sm'>
      {links.map(([label, href]) => (
        <a key={href} href={href} target={target} rel='noopener noreferrer'>{label} <ExternalLink /></a>
      ))}
    </div>
  </section>;
}
