import { Link } from '@tanstack/react-router';
import { Cable, Database, SlidersHorizontal, Waypoints } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Main } from '@/components/layout/main';
import { PageHeader } from '@/components/layout/page-header';
import { SettingsFinder } from './components/settings-finder';
import './system.css';
import { SystemSettingsTabs, type SystemTabKey } from './components/tabs';
import { SYSTEM_PAGES, type SystemPageKey } from './pages';
import SystemProvider from './context/system-context';

const categories = [
  ['general', SlidersHorizontal],
  ['requests', Waypoints],
  ['integrations', Cable],
  ['operations', Database],
] as const;

interface SystemManagementProps {
  page?: SystemPageKey;
  initialTab?: SystemTabKey;
}

export default function SystemManagement({ page = 'general', initialTab }: SystemManagementProps) {
  const { t } = useTranslation();
  const { titleKey, descriptionKey } = SYSTEM_PAGES[page];

  return (
    <SystemProvider>
      <PageHeader id='system-title' title={t(titleKey)} description={t(descriptionKey)} />
      <Main className='wivre-system pt-1'>
        <SettingsFinder />
        <div className='wivre-settings'>
          <nav aria-label={t('system.title')} data-testid='system-categories'>
            {categories.map(([id, Icon]) => {
              const label = id === 'general' ? t('home.gatewaySettings') : t(SYSTEM_PAGES[id].titleKey);
              const content = <><Icon aria-hidden='true' /><span>{label}</span></>;
              return id === 'general'
                ? <Link key={id} to='/system' aria-current={page === id ? 'page' : undefined} activeOptions={{ exact: true }}>{content}</Link>
                : <Link key={id} to='/system/$section' params={{ section: id }} aria-current={page === id ? 'page' : undefined}>{content}</Link>;
            })}
          </nav>
          <SystemSettingsTabs key={page} page={page} initialTab={initialTab} />
        </div>
      </Main>
    </SystemProvider>
  );
}
