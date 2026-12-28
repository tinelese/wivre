import { IconStack2, IconBox, IconHome, IconChartBar, IconArrowsExchange, IconKey } from '@tabler/icons-react';
import { ProjectSwitcher } from './project-switcher';
import { getBasePath } from '@/lib/app-path';
import { isDeviceSession } from '@/lib/device-language';
import { IconServer, IconFolder } from '@tabler/icons-react';
import { EmberVeil } from './ember-veil';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { Sidebar, SidebarContent, SidebarFooter, SidebarRail, useSidebar } from '@/components/ui/sidebar';
import { Link, useLocation } from '@tanstack/react-router';
import { NavUser } from '@/components/layout/nav-user';
import { MobileHeaderControls } from './mobile-header-controls';
import { useTranslation } from 'react-i18next';
import { SidebarData, type NavLink } from './types';

// The desktop rail follows the same tasks as the bottom navigation. The
// command directory keeps infrequent operations accessible at every width.
const personalSections = [
  { label: 'wivre.navigation.workspace', urls: ['/', '/project/playground', '/project/requests', '/analytics'] },
  { label: 'wivre.navigation.personal', urls: ['/channels', '/models', '/project/api-keys', '/plugins'] },
] as const;

const teamSections = [
  { label: 'wivre.navigation.teamSpace', urls: ['/', '/projects', '/project/users', '/project/roles'] },
  { label: 'wivre.navigation.gateway', urls: ['/project/requests', '/analytics', '/channels', '/project/api-keys'] },
] as const;

const taskIcons: Partial<Record<string, typeof IconHome>> = {
  '/': IconHome, '/channels': IconStack2, '/models': IconBox,
  '/project/api-keys': IconKey, '/project/requests': IconArrowsExchange, '/analytics': IconChartBar,
};

type IProps = React.ComponentProps<typeof Sidebar> & {
  sidebarData: SidebarData;
};

export function AppSidebar({ sidebarData, ...props }: IProps) {
  const { isMobile, state, setOpenMobile } = useSidebar();
  const { t } = useTranslation();
  const sections = useWorkspaceModeStore(state => state.mode === 'team' ? teamSections : personalSections);
  const path = useLocation({ select: location => location.pathname });
  const instance = location.host + getBasePath();
  const all = sidebarData.modules.flatMap(module => module.groups.flatMap(group => group.items));
  const settings = all.find((item): item is NavLink => item.url === '/system' && !item.isDisabled);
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

  const shortcut = (item: NavLink) => {
    const url = String(item.url);
    const active = path === url || (url !== '/' && path.startsWith(url + '/'));
    return (
      <Link key={url} to={item.url as never} params={item.params as never}
        aria-label={item.title} title={item.title} aria-current={active ? 'page' : undefined}
        className='wivre-task' onClick={() => setOpenMobile(false)}>
        {item.icon && <item.icon aria-hidden='true' />}
        <span>{item.title}</span>
      </Link>
    );
  };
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
          {groups.map(group => group.items.length > 0 && (
            <section className='wivre-task-set' key={group.title}>
              <h2>{group.title}</h2>
              <div>{group.items.map(shortcut)}</div>
            </section>
          ))}
          {settings && <div className='wivre-task-settings'>{shortcut(settings)}</div>}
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
