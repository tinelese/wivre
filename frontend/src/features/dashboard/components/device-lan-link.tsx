import { useSyncExternalStore } from 'react';
import { ChevronRight, CircleAlert, LoaderCircle, Network } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { appPath } from '@/lib/app-path';
import { deviceLANStatus, observeDeviceLAN } from './device-lan';
import './device-lan.css';

function currentState() {
  return window.top === window ? deviceLANStatus(window) : undefined;
}

export function DeviceLANLink() {
  const { t } = useTranslation();
  const status = useSyncExternalStore(observeDeviceLAN, currentState);
  if (status === undefined) return null;

  const label = {
    on: t('home.lanOn'),
    off: t('home.lanOff'),
    starting: t('home.lanStarting'),
    failed: t('home.lanFailed'),
    interrupted: t('home.lanInterrupted'),
  }[status];
  const Icon = status === 'starting' ? LoaderCircle : status === 'failed' || status === 'interrupted' ? CircleAlert : Network;
  return (
    <a href={appPath('/device-lan')} data-testid='device-lan' data-lan={status} aria-haspopup='dialog' aria-label={label}
      className='device-lan-link inline-flex max-w-full items-center justify-center gap-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'>
      <Icon aria-hidden className={status === 'starting' ? 'motion-safe:animate-spin' : undefined} />
      <span aria-live='polite' aria-atomic='true'>{status === 'off' || status === 'on' ? t('home.lanAccess') : label}</span>
      <ChevronRight className='opacity-80' aria-hidden />
    </a>
  );
}
