import { useSyncExternalStore } from 'react';
import { ChevronRight, CircleAlert, LoaderCircle, Network } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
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
    <Button variant='outline' asChild className='device-lan-link h-auto max-w-full shrink whitespace-normal'>
      <a href={appPath('/device-lan')} data-testid='device-lan' data-lan={status} aria-haspopup='dialog'>
        <Icon aria-hidden className={status === 'starting' ? 'motion-safe:animate-spin' : undefined} />
        <span aria-live='polite' aria-atomic='true'>{label}</span>
        <ChevronRight className='size-4 opacity-80' aria-hidden />
      </a>
    </Button>
  );
}
