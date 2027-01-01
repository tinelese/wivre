import { useSyncExternalStore } from 'react';
import { ChevronRight, Network } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { appPath } from '@/lib/app-path';
import { deviceLANState, observeDeviceLAN } from './device-lan';

function currentState() {
  return window.top === window ? deviceLANState(window) : undefined;
}

export function DeviceLANLink() {
  const { t } = useTranslation();
  const shared = useSyncExternalStore(observeDeviceLAN, currentState);
  if (shared === undefined) return null;

  return (
    <Button variant='outline' asChild className='h-auto max-w-full shrink whitespace-normal'>
      <a href={appPath('/device-lan')} data-testid='device-lan' aria-haspopup='dialog'>
        <Network aria-hidden />
        <span aria-live='polite'>{shared ? t('home.lanOn') : t('home.lanOff')}</span>
        <ChevronRight className='size-4 text-muted-foreground' aria-hidden />
      </a>
    </Button>
  );
}
