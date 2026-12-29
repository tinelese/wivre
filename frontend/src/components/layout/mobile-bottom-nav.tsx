import { GlassEdge } from '@/components/layout/glass-edge';
import { useMemo } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { IconActivity, IconAi, IconFlask, IconLayoutDashboard, IconUsers, IconFolders } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { useIsMobile } from '@/hooks/use-mobile';
import { FeatureNavigator } from './feature-navigator';
import { sameTask } from './task-map';
import type { NavItem, SidebarData } from './types';

interface Props { sidebarData: SidebarData }

const personalTargets = [
  { url: '/', icon: IconLayoutDashboard, label: 'wivre.home' },
  { url: '/project/playground', icon: IconFlask, label: 'wivre.workbench' },
  { url: '/project/requests', icon: IconActivity, label: 'wivre.requests' },
  { url: '/channels', icon: IconAi, label: 'wivre.channels' },
];

const teamTargets = [
  personalTargets[0],
  { url: '/projects', icon: IconFolders, label: 'sidebar.items.projects' },
  personalTargets[2],
  { url: '/project/users', icon: IconUsers, label: 'home.members' },
  personalTargets[1],
  personalTargets[3],
];

function routeItems(data: SidebarData): NavItem[] {
  return data.modules.flatMap((module) => module.groups.flatMap((group) => group.items));
}

export function MobileBottomNav({ sidebarData }: Props) {
  const isMobile = useIsMobile();
  const team = useWorkspaceModeStore(state => state.mode === 'team');
  const primaryTargets = team ? teamTargets : [personalTargets[0], personalTargets[3], personalTargets[2], personalTargets[1]];
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const items = useMemo(() => routeItems(sidebarData).filter((item) => 'url' in item && item.url && !item.isDisabled), [sidebarData]);
  if (!isMobile) return null;

  const accessible = new Map(items.filter((item): item is Extract<NavItem, { url: unknown }> => 'url' in item).map((item) => [String(item.url), item]));
  const primary = primaryTargets.filter((target, index) => accessible.has(target.url) && !primaryTargets.slice(0, index).some(other => accessible.has(other.url) && sameTask(other.url, target.url))).slice(0, 3).map((target) => ({ ...target, item: accessible.get(target.url)! }));

  return (
    <nav
      aria-label={t('sidebar.mobileNavigation')}
      style={{ gridTemplateColumns: 'repeat(' + (primary.length + 1) + ', minmax(0,1fr))' }}
      className='wivre-glass relative z-40 grid rounded-[1.6rem] border border-white/10 p-1.5 shadow-[0_12px_40px_-14px_rgba(0,0,0,.55)] md:hidden'
    >
      <GlassEdge />
      {primary.map(({ url, icon: Icon, label, item }) => {
        const active = sameTask(pathname, url);
        const title = t(label);
        return (
          <Link
            key={url}
            to={item.url as never}
            params={'params' in item && item.params ? item.params as never : undefined}
            aria-current={active ? 'page' : undefined}
            aria-label={title}
            className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[11px] font-medium transition-colors ${active ? 'bg-primary/15 text-accent-foreground shadow-inner' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <Icon className='size-5' aria-hidden='true' />
            <span className='max-w-full truncate px-0.5'>{title}</span>
          </Link>
        );
      })}
      <FeatureNavigator mobile />
    </nav>
  );
}
