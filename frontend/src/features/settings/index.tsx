import { Link, Outlet } from '@tanstack/react-router';
import { Bell, CircleUserRound, LayoutDashboard, Palette } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Main } from '@/components/layout/main';
import './settings.css';

const destinations = [
  ['/settings/profile', 'profile.title', CircleUserRound],
  ['/settings/appearance', 'settings.nav.appearance', Palette],
  ['/settings/display', 'settings.nav.display', LayoutDashboard],
  ['/settings/notifications', 'settings.nav.notifications', Bell],
] as const;

export default function Settings() {
  const { t } = useTranslation();
  return (
    <Main className='wivre-preferences'>
      <h1>{t('wivre.personalPreferences')}</h1>
      <div className='wivre-preferences-layout'>
        <nav aria-label={t('wivre.personalPreferences')}>
          {destinations.map(([path, key, Icon]) => (
            <Link key={path} to={path} search={{ oidc_link: undefined }} activeProps={{ 'aria-current': 'page' }}>
              <Icon aria-hidden />{t(key)}
            </Link>
          ))}
        </nav>
        <Outlet />
      </div>
    </Main>
  );
}
