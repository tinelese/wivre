import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { Sidebar, SidebarContent, SidebarFooter, SidebarRail, useSidebar } from '@/components/ui/sidebar';
import { NavGroup } from '@/components/layout/nav-group';
import { NavUser } from '@/components/layout/nav-user';
import { MobileHeaderControls } from './mobile-header-controls';
import { useTranslation } from 'react-i18next';
import { SidebarData, type NavLink } from './types';

// Use the same permission-filtered links as the command menu. Plugin pages
// retain their own parameters and never replace built-in destinations.
const personal = ['/', '/channels', '/models', '/project/api-keys', '/project/requests', '/analytics', '/project/playground', '/plugins', '/system'];

const team = ['/', '/projects', '/users', '/project/users', '/channels', '/models', '/project/api-keys', '/project/requests', '/analytics', '/system'];

type IProps = React.ComponentProps<typeof Sidebar> & {
  sidebarData: SidebarData;
};

export function AppSidebar({ sidebarData, ...props }: IProps) {
  const { isMobile } = useSidebar();
  const { t } = useTranslation();
  const pinned = useWorkspaceModeStore(state => state.mode === 'team' ? team : personal);
  const all = sidebarData.modules.flatMap(module => module.groups.flatMap(group => group.items));
  const quick = pinned.flatMap(url => {
    const link = all.find((item): item is NavLink => item.url === url && !item.isDisabled);
    return link ? [{...link, title: url === '/' ? t('wivre.home')
      : url === '/project/playground' ? t('wivre.workbench')
      : url === '/users' ? t('home.accounts')
      : url === '/analytics' ? t('home.usage') : link.title}] : [];
  });

  return (
    <Sidebar collapsible='icon' variant='floating' {...props}>
      <SidebarContent className='wivre-shortcuts'>
        <NavGroup items={quick} title='' />
      </SidebarContent>
      <SidebarFooter>
        {isMobile && <MobileHeaderControls />}
        <NavUser user={sidebarData.user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
