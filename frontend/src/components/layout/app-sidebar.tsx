import { DestinationLink, useDestinations, usePlacement } from './destinations';
import { IconSettings } from '@tabler/icons-react';
import { ProjectSwitcher } from './project-switcher';
import { getBasePath } from '@/lib/app-path';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { Check, Copy } from 'lucide-react';
import { FeatureNavigator } from './feature-navigator';
import { IconFolder } from '@tabler/icons-react';
import { EmberVeil } from './ember-veil';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { Sidebar, SidebarContent, SidebarFooter, SidebarRail, useSidebar } from '@/components/ui/sidebar';
import { Link, useLocation } from '@tanstack/react-router';
import { NavUser } from './nav-user';
import { MobileHeaderControls } from './mobile-header-controls';
import { useTranslation } from 'react-i18next';
import { SidebarData, type NavLink } from './types';

import { destinationLabels, families, matchesRoute, teamTasks } from './task-map';

function links(data: SidebarData) {
  return data.modules.flatMap(m => m.groups.flatMap(g => g.items))
    .filter((item): item is NavLink => !!item.url && !item.isDisabled);
}

export function TaskNavigation({ sidebarData }: { sidebarData: SidebarData }) {
  const { t } = useTranslation();
  const path = useLocation({ select: l => l.pathname });
  const team = useWorkspaceModeStore(s => s.mode === 'team');
  const group = Object.keys(families).find(key => families[key].some(url => matchesRoute(path, url)));
  // The gateway pages link to one another beside their headings. Usage
  // reports also carry their own navigation next to the request log.
  if (!group || group === 'connect' || path === '/analytics' || (!team && teamTasks.includes(group))) return null;
  const allowed = links(sidebarData);
  const items = families[group].flatMap(url => allowed.filter(item => item.url === url).slice(0, 1));
  if (items.length < 2) return null;
  return <nav className='wivre-context' aria-label={t('wivre.flow.' + group)} data-testid='task-navigation'>
    {items.map(item => <Link key={String(item.url)} to={item.url as never} params={item.params as never}
      aria-current={matchesRoute(path, String(item.url)) ? 'page' : undefined}>{destinationLabels[String(item.url)] ? t(destinationLabels[String(item.url)]) : item.title}</Link>)}
  </nav>;
}

type IProps = React.ComponentProps<typeof Sidebar> & {
  sidebarData: SidebarData;
};

export function AppSidebar({ sidebarData, ...props }: IProps) {
  const { isMobile, state, setOpenMobile } = useSidebar();
  const { t } = useTranslation();
  const path = useLocation({ select: location => location.pathname });
  const instance = location.origin + getBasePath() + '/v1';
  const { handleCopy, isCopied } = useCopyToClipboard({ text: instance });
  const {selected} = usePlacement(useDestinations(sidebarData),'sidebar');
  const inSettings = /^\/(settings|system)(\/|$)/.test(path);
  return (
    <Sidebar collapsible='icon' variant='floating' {...props}>
      <EmberVeil />
      {!isMobile && <div className="wivre-scope">
        <FeatureNavigator />
        {sidebarData.modules.some(m => m.id === 'project') && (
          <div className="wivre-scope-project" data-compact={state === 'collapsed'}>
            <IconFolder aria-hidden="true" /><ProjectSwitcher />
          </div>
        )}
      </div>}
      <SidebarContent className='wivre-shortcuts'>
        <nav aria-label={t('wivre.navigation.main')}>
          <div className='wivre-task-set'><div>
            {selected.map(item=><DestinationLink key={item.id} item={item} className='wivre-task' onClick={()=>setOpenMobile(false)}/>)}
          </div></div>
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <button type="button" className="wivre-address" title={instance} aria-label={t('wivre.copy') + ' ' + instance} onClick={handleCopy}>
          {isCopied ? <Check aria-hidden /> : <Copy aria-hidden />}<code>{location.host}</code>
        </button>
        <Link to='/settings/profile' hash='directory' search={{oidc_link:undefined}}
          aria-current={inSettings ? 'location' : undefined} className='wivre-task' title={t('wivre.settingsHub')}>
          <IconSettings aria-hidden/><span>{t('wivre.settingsHub')}</span>
        </Link>
        {isMobile && <><MobileHeaderControls /><NavUser user={sidebarData.user} /></>}
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
