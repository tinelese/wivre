import { useTranslation } from 'react-i18next';
import { NavigationChoices } from '@/components/layout/menu-customize-dialog';
import { Button } from '@/components/ui/button';
import { useSidebarPrefsStore } from '@/stores/sidebarPrefsStore';

export function DisplayForm() {
  const { t } = useTranslation();
  const reset = useSidebarPrefsStore(state => state.reset);
  const disabled = useSidebarPrefsStore(state => !state.hiddenItems.length);
  return <div className='space-y-4'>
    <NavigationChoices />
    <Button type='button' className='min-h-12' variant='outline' disabled={disabled} onClick={reset}>
      {t('sidebar.menuCustomize.reset')}
    </Button>
  </div>;
}
