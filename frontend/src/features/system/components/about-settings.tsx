'use client';

import { useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useExperience } from '@/stores/experience';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useSystemVersion, useCheckForUpdate } from '../data/system';

export function AboutSettings() {
  const { t, i18n } = useTranslation();
  const prefs = useExperience();
  const { isOwner } = usePermissions();
  const [includeBeta, setIncludeBeta] = useState(false);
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
  const repository = 'https://github.com/tinelese/wivre-recovery';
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
    <div role='status' aria-live='polite'>
      {update.isFetching ? <p className='pb-3'>{t('common.loading')}</p>
        : update.isError ? <p className='pb-3'>{t('system.about.unavailable')}</p>
        : update.data && <div className='pb-3'>
          {update.data.hasUpdate
            ? <a href={update.data.releaseUrl} target='_blank' rel='noopener noreferrer' className='text-primary underline'>
                {update.data.latestVersion} · {t('system.about.updateCheck.viewRelease')}
              </a>
            : <p>{t('system.about.updateCheck.upToDate')}</p>}
        </div>}
    </div>
    {isOwner && <label>
      {t('wivre.checkUpdates')}
      <Switch checked={prefs.checkUpdates} onCheckedChange={checkUpdates => prefs.update({checkUpdates})} />
    </label>}
    <label>
      {t('system.about.updateCheck.includeBeta')}
      <Switch id='include-beta-releases' checked={includeBeta} onCheckedChange={setIncludeBeta} />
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
      <a href={repository} target='_blank' rel='noopener noreferrer'>GitHub <ExternalLink /></a>
      <a href='https://github.com/tinelese/wivre/releases' target='_blank' rel='noopener noreferrer'>
        {t('system.about.links.releases')} <ExternalLink />
      </a>
      <a href={repository + '/issues'} target='_blank' rel='noopener noreferrer'>
        {t('system.about.links.issues')} <ExternalLink />
      </a>
    </div>
  </section>;
}
