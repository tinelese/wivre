import { useTranslation } from 'react-i18next';
import { WorkspaceModeControl } from '@/components/layout/workspace-mode-control';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { NavigationChoices } from '@/components/layout/menu-customize-dialog';

export function DisplayForm() {
  const { t } = useTranslation();
  const mode = useWorkspaceModeStore(state => state.mode);
  return <div className='space-y-4'>
    <section className='flex flex-wrap items-center justify-between gap-3 border-b pb-4'>
      <div className='min-w-0 flex-1 basis-56'>
        <h3 className='font-semibold'>{t('workspaceMode.choose')}</h3>
        <p className='text-sm text-muted-foreground'>{t('workspaceMode.note')}</p>
      </div>
      {mode && <WorkspaceModeControl />}
    </section>
    <NavigationChoices />
  </div>;
}
