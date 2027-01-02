import { Link, useLocation } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { CircleHelp, LayoutGrid, ShoppingBag } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { instanceKey } from '@/lib/app-path';
import { settingRoute, useSettingsDirectory } from '@/features/settings/directory';
import { destinationLabels, families, taskOrder, taskSection } from './task-map';
import type { SidebarData } from './types';

export interface Destination {
  id: string;
  title: string;
  icon: React.ElementType;
  section: string;
  url: string;
  params?: Record<string,string>;
  search?: {tab:string};
  keywords?: string[];
}

export const sections = ['workspace', 'gateway', 'teamSpace', 'preferences'] as const;
export type Area = 'sidebar'|'toolbar'|'mobile';
export const mobileSlots = 3;

export function useDestinations(data: SidebarData) {
  const { t } = useTranslation();
  const settings = useSettingsDirectory();
  const entries: Destination[] = [];
  for (const mod of data.modules) for (const group of mod.groups) for (const item of group.items) {
    if (!item.url || item.isDisabled || item.url.startsWith('/system')) continue;
    const url = String(item.url);
    const id = item.matchPath ?? url;
    const title = destinationLabels[url] ? t(destinationLabels[url]) : item.title;
    entries.push({id, url, title, params:item.params, section:taskSection(url), icon:item.icon ?? LayoutGrid,
      keywords:[item.title,group.title,mod.title]});
    if (url==='/plugins') entries.push({id:url+'?tab=market',url,search:{tab:'market'},title:t('wivre.nav.market'),icon:ShoppingBag,section:'gateway'});
  }
  entries.sort((a,b)=>taskOrder(a.url)-taskOrder(b.url));
  for (const item of settings) {
    const keys = item.secondary && item.secondary !== 'notifications' ? [item.key,item.secondary] : [item.key];
    for (const key of keys) {
      const {url,params,search} = settingRoute(key);
      const id = url.replace('$section',params?.section ?? '') + (search ? '?tab='+key : '');
      const title = keys.length===1 ? item.title : t('wivre.part.'+key);
      entries.push({id,url,params,search,title,section:'preferences',icon:item.icon,
        keywords:[item.title,t('system.lookup.'+key,{defaultValue:''}),t('wivre.find.'+key,{defaultValue:''})]});
    }
  }
  entries.push({id:'/help-center',url:'/help-center',title:t('wivre.help'),section:'preferences',icon:CircleHelp});
  return entries;
}

export function destinationId(path: string, search: Record<string,unknown>) {
  if (path === '/settings/notifications') return '/settings/appearance';
  if (path === '/plugins' && search.tab === 'market') return path+'?tab=market';
  const defaults: Record<string,string> = {'/system':'general','/system/requests':'retry','/system/operations':'storage','/system/integrations':'webhook'};
  return defaults[path] ? path+'?tab='+(typeof search.tab==='string' ? search.tab : defaults[path]) : path;
}

const defaults = (team:boolean, area:Area) => {
  if (area==='mobile') return ['/',team ? '/projects' : '/channels','/project/requests'];
  if (area==='toolbar') return team ? ['/channels','/project/playground'] : ['/project/playground'];
  return team ? ['/','/projects','/project/users','/project/requests','/project/usage-stats','/project/api-keys'] :
    ['/','/channels','/models','/project/api-keys','/project/requests','/analytics'];
};

const useChoices = create<{ byKey: Record<string,string[]|null>; write:(key:string,value:string[]|null)=>void }>(set=>({
  byKey:{},
  write(key,value) {
    try {localStorage.setItem(key,JSON.stringify(value));} catch { /* persist in memory */ }
    set(state=>({byKey:{...state.byKey,[key]:value}}));
  },
}));

function read(key:string, team:boolean, area:Area) {
  try {
    const raw = localStorage.getItem(key) ?? (area==='sidebar' ? localStorage.getItem(instanceKey('shortcuts-'+team)) : null);
    const ids: unknown = JSON.parse(raw ?? 'null');
    if (Array.isArray(ids)) return ids.filter((item):item is string=>typeof item==='string');
  } catch { /* use defaults */ }
  return null;
}

export function usePlacement(entries:Destination[], area:Area) {
  const team = useWorkspaceModeStore(s=>s.mode==='team');
  const user = useAuthStore(s=>s.auth.user?.id);
  const key = instanceKey('navigation-v2:'+user+':'+team+':'+area);
  const cached = useChoices(s=>s.byKey[key]);
  const write = useChoices(s=>s.write);
  const saved = cached === undefined ? read(key,team,area) : cached;
  const available = new Map(entries.map(item=>[item.id,item]));
  const original = defaults(team,area);
  if (saved === null && area !== 'toolbar') {
    for (const item of entries) {
      if (original.filter(id=>available.has(id)).length >= (area==='mobile'?mobileSlots:6)) break;
      if (item.section!=='preferences' && !original.includes(item.id)) original.push(item.id);
    }
  }
  // Resolve older group IDs once the permitted routes are known. Keep choices
  // from other projects intact, even while those routes are inaccessible.
  const ids = [...new Set((saved ?? original).map(id=>families[id]?.find(path=>available.has(path)) ?? id))];
  const permitted = ids.flatMap(id => available.get(id) ?? []);
  const mobile = area === 'mobile';
  // The editor and dock must agree even if an old profile regains access to
  // hidden plugin pages. Reading a different project never writes preferences.
  const selected = mobile ? permitted.slice(0, mobileSlots) : permitted;
  const active = selected.map(item => item.id);
  const editable = mobile && ids.length > mobileSlots ? active : ids;

  function toggle(id: string) {
    if (!available.has(id)) return;
    if (active.includes(id)) {
      write(key, editable.filter(value => value !== id));
    } else if (!mobile || selected.length < mobileSlots) {
      // A user explicitly filling a vacant position takes priority over an
      // unavailable destination. Preserve other hidden choices where possible.
      const base = mobile && editable.length === mobileSlots ? active : editable;
      write(key, [...base, id]);
    }
  }

  function replaceMobile(previous: string, next: string) {
    if (!mobile || !active.includes(previous) || !available.has(next) || active.includes(next)) return;
    write(key, editable.map(id => id === previous ? next : id));
  }

  function move(id: string, delta: number) {
    const index = active.indexOf(id);
    const other = active[index + delta];
    if (index >= 0 && other) {
      write(key, editable.map(value => value === id ? other : value === other ? id : value));
    }
  }
  return { selected, toggle, replaceMobile, move, reset: () => write(key, null) };
}

export function DestinationLink({item, className, ...props}: {item:Destination;className?:string;onClick?:()=>void;ref?:React.Ref<HTMLAnchorElement>}) {
  const active = useLocation({select:l=>destinationId(l.pathname,l.search)===item.id});
  const Icon=item.icon;
  return <Link {...props} className={className} to={item.url as never} params={item.params as never} search={item.search as never}
    aria-label={item.title} title={item.title} aria-current={active?'page':undefined}
    activeProps={{'aria-current':active?'page':undefined}} data-destination={item.id}>
    <Icon aria-hidden/><span>{item.title}</span>
  </Link>;
}
