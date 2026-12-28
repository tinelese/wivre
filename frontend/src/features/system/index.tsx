import { Main } from '@/components/layout/main';
import { usePermissions } from '@/hooks/usePermissions';
import { SettingsFinder } from './components/settings-finder';
import { SettingsEditor } from './components/tabs';
import { SYSTEM_PAGES, type SystemPageKey, type SystemTabKey } from './pages';
import SystemProvider from './context/system-context';
import './system.css';

export default function SystemManagement({ page = 'general', initialTab }: {
  page?: SystemPageKey;
  initialTab?: SystemTabKey;
}) {
  const { isOwner } = usePermissions();
  const group = SYSTEM_PAGES[page];
  const active = group.tabs.find(item => item.key === initialTab && (!item.ownerOnly || isOwner)) ?? group.tabs[0];

  return (
    <SystemProvider>
      <Main className='wivre-system'>
        <div className='wivre-settings'>
          <SettingsFinder active={active.key} />
          <SettingsEditor page={page} active={active} />
        </div>
      </Main>
    </SystemProvider>
  );
}
