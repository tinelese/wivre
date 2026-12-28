import { useTranslation } from 'react-i18next';
import { SYSTEM_PAGES, type SystemPageKey, type SystemTabDef } from '../pages';

export type { SystemTabKey } from '../pages';

// Each URL mounts just one editor. Switching pages unmounts the old query
// subscriptions and resets local drafts, including on browser Back.
export function SettingsEditor({ page, active }: { page: SystemPageKey; active: SystemTabDef }) {
  const { t } = useTranslation();
  return (
    <section className='wivre-settings-pane' aria-labelledby='system-title' data-editor={active.key}>
      <header>
        <p>{page === 'general' ? t('home.gatewaySettings') : t(SYSTEM_PAGES[page].titleKey)}</p>
        <h1 id='system-title'>{t(active.labelKey)}</h1>
        <p>{t('system.lookup.' + active.key)}</p>
      </header>
      <div key={active.key} className='wivre-edit-body'><active.component /></div>
    </section>
  );
}
