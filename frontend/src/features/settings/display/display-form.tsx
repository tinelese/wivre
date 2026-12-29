import { useTranslation } from 'react-i18next';
import { WorkspaceModeControl } from '@/components/layout/workspace-mode-control';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { useExperience } from '@/stores/experience';
import { Switch } from '@/components/ui/switch';
import { NavigationChoices } from '@/components/layout/menu-customize-dialog';
import { Button } from '@/components/ui/button';
import { initialShortcuts } from '@/components/layout/task-map';
import { useShortcuts } from '@/stores/sidebarPrefsStore';

export function DisplayForm() {
  const { t } = useTranslation();
  const prefs = useExperience();
  const mode = useWorkspaceModeStore(state => state.mode);
  const save = useShortcuts(state => state.save);
  return <div className='space-y-4'>
    <section className='flex flex-wrap items-center justify-between gap-3 border-b pb-4'>
      <div className='min-w-0 flex-1 basis-56'>
        <h3 className='font-semibold'>{t('workspaceMode.choose')}</h3>
        <p className='text-sm text-muted-foreground'>{t('workspaceMode.note')}</p>
      </div>
      {mode && <WorkspaceModeControl />}
    </section>
    <fieldset className='divide-y border-b pb-2'>
      <legend className='font-semibold'>{t('wivre.topbar')}</legend>
      {(['showName','showQuota','showPlugins'] as const).map(key =>
        <label key={key} className='flex min-h-12 cursor-pointer items-center justify-between gap-3'>
          {t('wivre.' + key)}
          <Switch data-testid={'toolbar-' + key} checked={prefs[key]} onCheckedChange={value => prefs.update({ [key]: value })} />
        </label>
      )}
    </fieldset>
    <NavigationChoices />
    <Button type='button' className='min-h-12' variant='outline' onClick={() => save(mode === 'team', initialShortcuts(mode === 'team'))}>
      {t('sidebar.menuCustomize.reset')}
    </Button>
  </div>;
}
