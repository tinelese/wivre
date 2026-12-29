import { daily, families, resources, teamTasks, shortcutLimit } from './task-map';
import { useShortcuts } from '@/stores/sidebarPrefsStore';
import { useSidebarData } from '@/sidebar';
import { useTranslation } from 'react-i18next';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';

export function NavigationChoices() {
  const { t } = useTranslation();
  const team = useWorkspaceModeStore(s => s.mode === 'team');
  const saved = useShortcuts(s => team ? s.team : s.personal);
  const save = useShortcuts(s => s.save);
  const links = useSidebarData(true).modules.flatMap(m => m.groups.flatMap(g => g.items)).filter(i => i.url && !i.isDisabled);
  const options = [...daily, ...resources, ...(team ? teamTasks : [])].flatMap(key => {
    const item = links.find(i => (families[key] ?? [key]).includes(String(i.url)));
    return item ? [{ key, item }] : [];
  });
  const chosen = options.filter(({ key }) => saved.includes(key)).map(({ key }) => key);
  return <fieldset data-testid='navigation-choices'>
    <legend className='mb-3 font-semibold'>{t('wivre.shortcutLimit')} · {chosen.length}/{shortcutLimit}</legend>
    <div className='grid gap-2 sm:grid-cols-2 lg:grid-cols-3'>
      {options.map(({ key, item }) => {
        const checked = chosen.includes(key);
        return <label key={key} className='flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 has-checked:bg-accent has-disabled:opacity-60'>
          <input type='checkbox' className='size-5 accent-primary' checked={checked} disabled={!checked && chosen.length >= shortcutLimit}
            onChange={() => save(team, checked ? chosen.filter(i => i !== key) : [...chosen,key])} />
          {families[key] ? t('wivre.flow.' + key) : key === '/' ? t('wivre.home') : item.title}
        </label>;
      })}
    </div>
  </fieldset>;
}
