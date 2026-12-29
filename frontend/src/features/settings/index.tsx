import { Outlet, useLocation } from '@tanstack/react-router';
import { Main } from '@/components/layout/main';
import { SettingsFinder } from '../system/components/settings-finder';
import '../system/system.css';
import './settings.css';

export default function Settings() {
  const active = useLocation({select:l => l.pathname.split('/').filter(Boolean).pop() || 'profile'});
  return <Main className='wivre-system'>
    <div className='wivre-settings'>
      <SettingsFinder active={active} />
      <div className='wivre-settings-pane'><Outlet /></div>
    </div>
  </Main>;
}
