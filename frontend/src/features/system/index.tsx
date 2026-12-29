import { Main } from '@/components/layout/main';

import { SettingsFinder } from './components/settings-finder';
import { SettingsEditor } from './components/tabs';
import { SYSTEM_PAGES, type SystemPageKey, type SystemTabKey } from './pages';
import SystemProvider from './context/system-context';
import './system.css';

export default function SystemManagement({ page = 'general', initialTab }: {
  page?: SystemPageKey;
  initialTab?: SystemTabKey;
}) {

  const group = SYSTEM_PAGES[page];
  const active = Object.values(SYSTEM_PAGES).flatMap(section => section.tabs).find(item => item.key === initialTab) ?? group.tabs[0];

  return (
    <SystemProvider>
      <Main className='wivre-system'>
        <div className='wivre-settings'>
          <SettingsFinder active={active.key} />
          <SettingsEditor active={active} />
        </div>
      </Main>
    </SystemProvider>
  );
}
