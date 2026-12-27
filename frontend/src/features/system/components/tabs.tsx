import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { usePermissions } from '@/hooks/usePermissions';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { SYSTEM_PAGES, type SystemPageKey, type SystemTabKey } from '../pages';

export type { SystemTabKey };

interface SystemSettingsTabsProps {
  page: SystemPageKey;
  initialTab?: string;
}

export function SystemSettingsTabs({ page, initialTab }: SystemSettingsTabsProps) {
  const { t } = useTranslation();
  const { isOwner } = usePermissions();
  const navigate = useNavigate();
  const tabs = SYSTEM_PAGES[page].tabs.filter(tab => isOwner || !tab.ownerOnly);
  // The URL is the single source of truth, including history and deep links.
  const active = tabs.find(tab => tab.key === initialTab) ?? tabs[0];

  function select(value: string) {
    const next = tabs.find(tab => tab.key === value);
    if (!next || next === active) return;
    const search = { tab: next.key };
    if (page === 'general') void navigate({ to: '/system', search, resetScroll: false });
    else void navigate({ to: '/system/$section', params: { section: page }, search, resetScroll: false });
  }

  return (
    <Tabs value={active.key} onValueChange={select} className='min-w-0 gap-4'>
      <TabsList className='h-auto w-full flex-wrap justify-start gap-1 rounded-2xl p-1' aria-label={t(SYSTEM_PAGES[page].titleKey)}>
        {tabs.map(tab => (
          <TabsTrigger key={tab.key} value={tab.key} data-value={tab.key} className='min-h-12 flex-auto rounded-xl px-3 py-2 whitespace-normal md:min-h-10'>
            {t(tab.labelKey)}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map(tab => (
        <TabsContent key={tab.key} value={tab.key} className='mt-0 min-w-0 rounded-2xl border bg-card p-4 sm:p-6'>
          <tab.component />
        </TabsContent>
      ))}
    </Tabs>
  );
}
