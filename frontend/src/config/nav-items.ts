import {
  IconAB2,
  IconActivity,
  IconAi,
  IconBaselineDensityMedium,
  IconChartBar,
  IconDatabase,
  IconDatabaseCog,
  IconFlask,
  IconKey,
  IconLayoutDashboard,
  IconNote,
  IconPackages,
  IconPlugConnected,
  IconPuzzle,
  IconRefresh,
  IconRobot,
  IconSettings,
  IconShield,
  IconUserShield,
  IconUsers,
} from '@tabler/icons-react';

export interface NavItemDef {
  titleKey: string;
  url: string;
  icon: React.ElementType;
  mobileOnly?: boolean;
  teamOnly?: boolean;
}
export interface NavGroupDef {
  id: string;
  titleKey?: string;
  items: NavItemDef[];
}
export type NavModuleId = 'admin' | 'project' | 'plugins';
export interface NavModuleDef {
  id: NavModuleId;
  titleKey: string;
  icon: React.ElementType;
  groups: NavGroupDef[];
}
export const PLUGINS_NAV_GROUP_ID = 'plugins';

export const NAV_MODULE_DEFS: NavModuleDef[] = [
  {
    id: 'admin',
    titleKey: 'sidebar.modules.admin',
    icon: IconLayoutDashboard,
    groups: [
      { id: 'overview', items: [
        { titleKey: 'sidebar.items.dashboard', url: '/', icon: IconLayoutDashboard },
        { titleKey: 'sidebar.items.projects', url: '/projects', icon: IconPackages, teamOnly: true },
      ] },
      { id: 'gateway', titleKey: 'sidebar.groups.gateway', items: [
        { titleKey: 'sidebar.items.channels', url: '/channels', icon: IconAi },
        { titleKey: 'sidebar.items.models', url: '/models', icon: IconRobot },
        { titleKey: 'sidebar.items.promptProtectionRules', url: '/prompt-protection-rules', icon: IconShield },
        { titleKey: 'sidebar.items.dataStorages', url: '/data-storages', icon: IconDatabase },
      ] },
      { id: 'observability', titleKey: 'sidebar.groups.observability', items: [
        { titleKey: 'wivre.nav.success', url: '/dashboard/channel-success-rates', icon: IconActivity },
        { titleKey: 'sidebar.items.usageLogs', url: '/analytics', icon: IconChartBar },
      ] },
      { id: 'access-control', titleKey: 'sidebar.groups.accessControl', items: [
        { titleKey: 'sidebar.items.users', url: '/users', icon: IconUsers, teamOnly: true },
        { titleKey: 'sidebar.items.roles', url: '/roles', icon: IconUserShield, teamOnly: true },
      ] },
      { id: 'settings', titleKey: 'sidebar.groups.settings', items: [
        { titleKey: 'sidebar.items.system', url: '/system', icon: IconSettings },
        { titleKey: 'system.pages.requests.title', url: '/system/requests', icon: IconRefresh },
        { titleKey: 'system.pages.integrations.title', url: '/system/integrations', icon: IconPlugConnected },
        { titleKey: 'system.pages.operations.title', url: '/system/operations', icon: IconDatabaseCog },
      ] },
    ],
  },
  {
    id: 'project',
    titleKey: 'sidebar.modules.project',
    icon: IconActivity,
    groups: [
      { id: 'develop', titleKey: 'sidebar.groups.develop', items: [
        { titleKey: 'sidebar.items.apiKeys', url: '/project/api-keys', icon: IconKey },
        { titleKey: 'sidebar.items.prompts', url: '/project/prompts', icon: IconNote },
        { titleKey: 'sidebar.items.playground', url: '/project/playground', icon: IconFlask },
      ] },
      { id: 'observability', titleKey: 'sidebar.groups.observability', items: [
        { titleKey: 'sidebar.items.requests', url: '/project/requests', icon: IconActivity },
        { titleKey: 'sidebar.items.traces', url: '/project/traces', icon: IconAB2 },
        { titleKey: 'sidebar.items.threads', url: '/project/threads', icon: IconBaselineDensityMedium },
        { titleKey: 'sidebar.items.usageStats', url: '/project/usage-stats', icon: IconChartBar },
      ] },
      { id: 'access-control', titleKey: 'sidebar.groups.members', items: [
        { titleKey: 'sidebar.items.projectUsers', url: '/project/users', icon: IconUsers, teamOnly: true },
        { titleKey: 'sidebar.items.projectRoles', url: '/project/roles', icon: IconUserShield, teamOnly: true },
      ] },
    ],
  },
  {
    id: 'plugins',
    titleKey: 'sidebar.modules.plugins',
    icon: IconPuzzle,
    groups: [{ id: PLUGINS_NAV_GROUP_ID, titleKey: 'plugins.nav.group',
      items: [{ titleKey: 'plugins.nav.manage', url: '/plugins', icon: IconPuzzle }] }],
  },
];

export const NAV_GROUP_DEFS: NavGroupDef[] = NAV_MODULE_DEFS.flatMap((module) => module.groups);
export const NAV_ITEM_URLS: string[] = NAV_GROUP_DEFS.flatMap((group) => group.items.map((item) => item.url));
function moduleItemUrls(id: NavModuleId): string[] {
  return (NAV_MODULE_DEFS.find((module) => module.id === id)?.groups ?? []).flatMap((group) => group.items.map((item) => item.url));
}
export const PROJECT_NAV_ITEM_URLS: string[] = moduleItemUrls('project');

export function visibleNavItems<T extends { teamOnly?: boolean }>(items: T[], mode: 'personal' | 'team' | null): T[] {
  return mode === 'personal' ? items.filter((item) => !item.teamOnly) : items;
}
const EXTRA_ADMIN_PATHS = ['/dashboard', '/api-keys'];
const ADMIN_PATHS: string[] = [...moduleItemUrls('admin'), ...EXTRA_ADMIN_PATHS];
const PROJECT_PATHS: string[] = moduleItemUrls('project');
function matchesPath(path: string, prefix: string): boolean {
  if (prefix === '/') return path === '/';
  return path === prefix || path.startsWith(`${prefix}/`);
}
export function resolveNavModule(pathname: string): NavModuleId | null {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (matchesPath(path, '/plugins')) return 'plugins';
  if (PROJECT_PATHS.some((prefix) => matchesPath(path, prefix)) || matchesPath(path, '/project')) return 'project';
  if (ADMIN_PATHS.some((prefix) => matchesPath(path, prefix))) return 'admin';
  return null;
}
export function pickFallbackNavUrl(preferred: string, hiddenItems: string[], isOwner: boolean): string {
  if (!hiddenItems.includes(preferred)) return preferred;
  const candidates = isOwner ? NAV_ITEM_URLS : PROJECT_NAV_ITEM_URLS;
  return candidates.find((url) => !hiddenItems.includes(url)) ?? preferred;
}
