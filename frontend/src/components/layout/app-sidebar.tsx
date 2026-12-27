import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarRail, useSidebar } from '@/components/ui/sidebar';
import { NavGroup } from '@/components/layout/nav-group';
import { NavUser } from '@/components/layout/nav-user';
import { MobileHeaderControls } from './mobile-header-controls';
import { NavModuleTabs } from './nav-module-tabs';
import { SidebarData, type NavLink } from './types';
import { useTranslation } from 'react-i18next';

// Use the same permission-filtered links as the command menu. Plugin pages
// retain their own parameters and never replace built-in destinations.
const pinned = ['/', '/channels', '/models', '/project/api-keys', '/project/requests', '/analytics', '/project/playground', '/plugins', '/system'];

type IProps = React.ComponentProps<typeof Sidebar> & {
  sidebarData: SidebarData;
};

export function AppSidebar({ sidebarData, ...props }: IProps) {
  const { isMobile } = useSidebar();
  const { t } = useTranslation();
  const all = sidebarData.modules.flatMap(module => module.groups.flatMap(group => group.items));
  const quick = pinned.flatMap(url => {
    const link = all.find((item): item is NavLink => item.url === url && !item.isDisabled);
    return link ? [{...link, title: url === '/project/playground' ? t('wivre.workbench') : link.title}] : [];
  });
  const secondary = sidebarData.modules.flatMap(module => module.groups.map(group => ({
    ...group,
    id: module.id + '-' + group.id,
    title: group.title || module.title,
    items: group.items.filter(item => !pinned.includes(String(item.url))),
  })));

  return (
    <Sidebar collapsible='icon' variant='floating' {...props}>
      {isMobile && sidebarData.modules.length > 1 && (
        <SidebarHeader>
          <NavModuleTabs modules={sidebarData.modules} activeModuleId={sidebarData.activeModuleId} variant='sidebar' />
        </SidebarHeader>
      )}
      <SidebarContent className='pt-[var(--mygo-titlebar-controls-bottom,0px)]'>
        {!isMobile && <NavGroup items={quick} title='' />}
        {(isMobile ? sidebarData.navGroups : secondary).map((props) => (
          <NavGroup key={props.id ?? props.title} {...props} />
        ))}
      </SidebarContent>
      <SidebarFooter>
        {isMobile && <MobileHeaderControls />}
        <NavUser user={sidebarData.user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
