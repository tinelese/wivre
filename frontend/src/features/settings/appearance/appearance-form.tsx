import { useTranslation } from 'react-i18next';
import { useExperience } from '@/stores/experience';
import { Switch } from '@/components/ui/switch';
import { MobileHeaderControls } from '@/components/layout/mobile-header-controls';
import { ThemeChoices } from '@/components/theme-switch';

export function AppearanceForm() {
  const { t } = useTranslation();
  const prefs = useExperience();

  return (
    <div className='space-y-5'>
      <div className='flex flex-wrap items-center justify-between border-b pb-2'>
        <span>{t('wivre.locale')}</span><MobileHeaderControls />
      </div>
      <ThemeChoices />
      <div className='divide-y rounded-2xl border px-4'>
        {(['opaque', 'reduce'] as const).map((key) => (
          <label key={key} className='flex min-h-14 cursor-pointer items-center justify-between gap-4 py-2 text-sm'>
            {t('wivre.' + key)}
            <Switch data-testid={'appearance-' + key} checked={prefs[key]} onCheckedChange={(value) => prefs.update({ [key]: value })} />
          </label>
        ))}
      </div>
      <label id='messages' className='flex min-h-14 cursor-pointer items-center justify-between gap-4 text-sm'>
        <span>{t('wivre.longMessages')}<small className='mt-1 block text-muted-foreground'>{t('wivre.messageHint')}</small></span>
        <Switch checked={prefs.longMessages} onCheckedChange={longMessages=>prefs.update({longMessages})}/>
      </label>
    </div>
  );
}
