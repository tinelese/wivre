import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { usePermissions } from '@/hooks/usePermissions';
import { settingRoute, useSettingsDirectory } from '@/features/settings/directory';
import { type SystemTabDef } from '../pages';

export type { SystemTabKey } from '../pages';

export function SettingsEditor({ active }: { active: SystemTabDef }) {
  const { t } = useTranslation();
  const { hasSystemScope } = usePermissions();
  const screen = useSettingsDirectory().find(entry => entry.key === active.key || entry.secondary === active.key);
  if (!screen) return <p role='alert'>{t('wivre.setting.denied')}</p>;
  const editable = hasSystemScope('write_settings') || active.key === 'about' || active.ownerOnly;
  return (
    <section className='wivre-settings-pane' aria-labelledby='system-title' data-editor={active.key}>
      <header>
        <h1 id='system-title'>{screen.title}</h1>
        {screen.secondary && <nav className='setting-subpages' aria-label={screen.title}>
          {[screen.key,screen.secondary].map(key => {
            const {url,params,search} = settingRoute(key);
            return <Link key={key} resetScroll={false} to={url as never} params={params as never} search={search as never}
              aria-current={key === active.key ? 'page' : undefined}
              activeProps={{'aria-current':key === active.key ? 'page' : undefined}}>
              {t('wivre.part.' + key)}
            </Link>;
          })}
        </nav>}
      </header>
      {!editable && <p role='status' className='settings-notice'>{t('wivre.setting.readOnly')}</p>}
      <fieldset disabled={!editable && active.key !== 'storage'} key={active.key} className='wivre-edit-body min-w-0' aria-label={screen.title}>
        <active.component />
      </fieldset>
    </section>
  );
}
