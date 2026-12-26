import { Link, Outlet } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Main } from '@/components/layout/main';

const destinations=[
  ['/settings/profile','profile.title'],
  ['/settings/appearance','settings.nav.appearance'],
  ['/settings/display','settings.nav.display'],
  ['/settings/notifications','settings.nav.notifications'],
] as const;

export default function Settings(){
  const {t}=useTranslation();
  return <Main fixed className='mx-auto w-full max-w-6xl gap-4'>
    <nav className='flex flex-wrap gap-2'>
      {destinations.map(([path,key])=>(
        <Link key={path} to={path} search={{oidc_link:undefined}} className='inline-flex min-h-11 items-center rounded-full border px-4 text-sm hover:bg-accent' activeProps={{className:'bg-accent text-accent-foreground font-medium'}}>{t(key)}</Link>
      ))}
    </nav>
    <div className='wivre-glass-card flex min-h-0 min-w-0 flex-1 p-4 sm:p-6'><Outlet/></div>
  </Main>;
}
