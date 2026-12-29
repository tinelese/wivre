import { Outlet, useLocation } from '@tanstack/react-router';
import { useIsMobile } from '@/hooks/use-mobile';
import { Main } from '@/components/layout/main';
import { SettingsFinder } from '../system/components/settings-finder';
import '../system/system.css';
import './settings.css';

export default function Settings() {
  const mobile = useIsMobile();
  const directory = useLocation({select: location => location.hash === 'directory'});
  const active = useLocation({select:l => l.pathname.split('/').filter(Boolean).pop() || 'profile'});
  return <Main className='wivre-system'>
    <div className='wivre-settings'>
      <SettingsFinder active={mobile && directory ? "" : active} />
      <div className='wivre-settings-pane'>{!(mobile && directory) && <Outlet />}</div>
    </div>
  </Main>;
}
