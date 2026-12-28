import { IconStack2, IconBox, IconHome, IconChartBar, IconArrowsExchange, IconKey } from '@tabler/icons-react';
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

const families: Record<string, string[]> = {
  connect: ['/channels', '/models'],
  team: ['/projects', '/project/users', '/project/roles'],
  accounts: ['/users', '/roles'],
};
const daily = ['/', '/project/playground', '/project/requests', '/analytics'];
const resources = ['connect', '/project/api-keys', '/plugins'];

function links(data: SidebarData) {
  return data.modules.flatMap(m => m.groups.flatMap(g => g.items))
    .filter((item): item is NavLink => !!item.url && !item.isDisabled);
}

export function TaskNavigation({ sidebarData }: { sidebarData: SidebarData }) {
  const { t } = useTranslation();
  const path = useLocation({ select: l => l.pathname });
  const team = useWorkspaceModeStore(s => s.mode === 'team');
  const group = Object.keys(families).find(key => families[key].includes(path));
  if (!group || (!team && group !== 'connect')) return null;
  const allowed = links(sidebarData);
  const items = families[group].flatMap(url => allowed.filter(item => item.url === url).slice(0, 1));
  if (items.length < 2) return null;
  return <nav className='wivre-context' aria-label={t('wivre.flow.' + group)} data-testid='task-navigation'>
    {items.map(item => <Link key={String(item.url)} to={item.url as never} params={item.params as never}
      aria-current={path === item.url ? 'page' : undefined}>{item.title}</Link>)}
  </nav>;
}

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
  const team = useWorkspaceModeStore(s => s.mode === 'team');
  const path = useLocation({ select: location => location.pathname });
  const instance = location.origin + getBasePath() + '/v1';
  const { handleCopy, isCopied } = useCopyToClipboard({ text: instance });
  const all = links(sidebarData);
  const groups = [
    { title: t('wivre.navigation.workspace'), items: daily },
    { title: t('wivre.navigation.gateway'), items: resources },
    ...(team ? [{ title: t('wivre.navigation.teamSpace'), items: ['team', 'accounts'] }] : []),
  ];
  const shortcut = (key: string) => {
    const urls = families[key] ?? [key];
    const url = urls.find(u => all.some(item => item.url === u));
    const source = all.find(item => item.url === url);
    if (!source || !url) return null;
    const title = families[key] ? t('wivre.flow.' + key) : url === '/' ? t('wivre.home')
      : url === '/project/playground' ? t('wivre.workbench')
      : url === '/analytics' ? t('home.usage') : source.title;
    const item = { ...source, title, icon: taskIcons[url] ?? source.icon };
    const active = urls.some(u => path === u || (u !== '/' && path.startsWith(u + '/')));
    return (
      <Link key={key} to={item.url as never} params={item.params as never}
        activeProps={{ 'aria-current': active ? 'page' : undefined }} aria-label={item.title} title={item.title} aria-current={active ? 'page' : undefined}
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
        <FeatureNavigator />
        {sidebarData.modules.some(m => m.id === 'project') && (
          <div className="wivre-scope-project" data-compact={state === 'collapsed'}>
            <IconFolder aria-hidden="true" /><ProjectSwitcher />
          </div>
        )}
      </div>}
      <SidebarContent className='wivre-shortcuts'>
        <nav aria-label={t('wivre.navigation.main')}>
          {groups.map(group => group.items.some(key => (families[key] ?? [key]).some(url => all.some(item => item.url === url))) && (
            <section className='wivre-task-set' key={group.title}>
              <h2>{group.title}</h2>
              <div>{group.items.map(shortcut)}</div>
            </section>
          ))}

        </nav>
      </SidebarContent>
      <SidebarFooter>
        <button type="button" className="wivre-address" title={instance} aria-label={t('wivre.copy') + ' ' + instance} onClick={handleCopy}>
          {isCopied ? <Check aria-hidden /> : <Copy aria-hidden />}<code>{location.host}</code>
        </button>
        {shortcut('/system')}
        {isMobile && <><MobileHeaderControls /><NavUser user={sidebarData.user} /></>}
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
