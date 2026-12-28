import { IconStack2, IconBox, IconHome, IconChartBar, IconArrowsExchange, IconKey } from '@tabler/icons-react';
import { ProjectSwitcher } from './project-switcher';
import { getBasePath } from '@/lib/app-path';
import { isDeviceSession } from '@/lib/device-language';
import { IconServer, IconFolder } from '@tabler/icons-react';
import { EmberVeil } from './ember-veil';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { Sidebar, SidebarContent, SidebarFooter, SidebarRail, useSidebar } from '@/components/ui/sidebar';
import { NavGroup } from '@/components/layout/nav-group';
import { NavUser } from '@/components/layout/nav-user';
import { MobileHeaderControls } from './mobile-header-controls';
import { useTranslation } from 'react-i18next';
import { SidebarData, type NavLink } from './types';

const personalSections = [
  { label: 'wivre.navigation.gateway', urls: ['/', '/channels', '/models', '/project/api-keys', '/project/requests', '/analytics', '/project/playground'] },
  { label: 'wivre.navigation.settings', urls: ['/plugins', '/system'] },
] as const;

const teamSections = [
  { label: 'wivre.navigation.team', urls: ['/', '/projects', '/project/users', '/project/roles', '/users'] },
  { label: 'wivre.navigation.gateway', urls: ['/channels', '/models', '/project/api-keys', '/project/requests', '/analytics', '/system'] },
] as const;

const taskIcons: Partial<Record<string, typeof IconHome>> = {
  '/': IconHome, '/channels': IconStack2, '/models': IconBox,
  '/project/api-keys': IconKey, '/project/requests': IconArrowsExchange, '/analytics': IconChartBar,
};

type IProps = React.ComponentProps<typeof Sidebar> & {
  sidebarData: SidebarData;
};

export function AppSidebar({ sidebarData, ...props }: IProps) {
  const { isMobile, state } = useSidebar();
  const { t } = useTranslation();
  const sections = useWorkspaceModeStore(state => state.mode === 'team' ? teamSections : personalSections);
  const instance = location.host + getBasePath();
  const all = sidebarData.modules.flatMap(module => module.groups.flatMap(group => group.items));
  const groups = sections.map(section => ({
    title: t(section.label),
    items: section.urls.flatMap(url => {
      const link = all.find((item): item is NavLink => item.url === url && !item.isDisabled);
      if (!link) return [];
      const title = url === '/' ? t('wivre.home')
        : url === '/project/playground' ? t('wivre.workbench')
        : url === '/users' ? t('home.accounts')
        : url === '/analytics' ? t('home.usage')
        : link.title;
      return [{ ...link, title, icon: taskIcons[url] ?? link.icon }];
    }),
  }));

  return (
    <Sidebar collapsible='icon' variant='floating' {...props}>
      <EmberVeil />
      {!isMobile && <div className="wivre-scope">
        <div title={instance}><IconServer aria-hidden="true" /><span>{isDeviceSession() ? t('wivre.navigation.device') : instance}</span></div>
        {sidebarData.modules.some(m => m.id === 'project') && (
          <div className="wivre-scope-project" data-compact={state === 'collapsed'}>
            <IconFolder aria-hidden="true" /><ProjectSwitcher />
          </div>
        )}
      </div>}
      <SidebarContent className='wivre-shortcuts'>
        <nav aria-label={t('wivre.navigation.main')}>
          {groups.map(group => <NavGroup key={group.title} title={group.title} items={group.items} />)}
        </nav>
      </SidebarContent>
      <SidebarFooter>
        {isMobile && <MobileHeaderControls />}
        <NavUser user={sidebarData.user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
