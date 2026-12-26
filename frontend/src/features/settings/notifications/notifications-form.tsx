import { useTranslation } from 'react-i18next';
import { Switch } from '@/components/ui/switch';
import { useExperience } from '@/stores/experience';
import { usePermissions } from '@/hooks/usePermissions';

export function NotificationsForm() {
  const prefs=useExperience();
  const {t}=useTranslation();
  const {isOwner}=usePermissions();
  return <div className='space-y-4'>
    {isOwner && <label className='flex min-h-14 items-center justify-between gap-3 border-b'>
      {t('wivre.checkUpdates')}<Switch checked={prefs.checkUpdates} onCheckedChange={checkUpdates=>prefs.update({checkUpdates})}/>
    </label>}
    <label className='flex min-h-14 items-center justify-between gap-3'>
      <span>{t('wivre.longMessages')}<small className='mt-1 block text-muted-foreground'>{t('wivre.messageHint')}</small></span>
      <Switch checked={prefs.longMessages} onCheckedChange={longMessages=>prefs.update({longMessages})}/>
    </label>
  </div>;
}
