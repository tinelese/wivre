import { useTranslation } from 'react-i18next';
import { WorkspaceModeControl } from '@/components/layout/workspace-mode-control';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { NavigationChoices } from '@/components/layout/menu-customize-dialog';

export function DisplayForm() {
  const { t } = useTranslation();
  const mode = useWorkspaceModeStore(state => state.mode);
  return <div className='space-y-4'>
    <section className='border-b pb-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='font-semibold'>{t('wivre.nav.mode')}</h2>
        {mode && <WorkspaceModeControl />}
      </div>
      <p className='text-muted-foreground mt-1 text-sm'>{t('wivre.nav.modeHint')}</p>
    </section>
    <NavigationChoices />
  </div>;
}
