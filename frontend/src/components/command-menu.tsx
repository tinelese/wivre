// 职责: 提供全局命令菜单，并从侧边栏数据列出可跳转的页面。
// 关联文件:
//   frontend/src/sidebar.ts
//   frontend/src/features/plugins/data/plugin-ui.ts
//   frontend/src/lib/auth-redirect.ts
//   frontend/src/routes/__root.tsx
//   frontend/src/locales/en.json
//   frontend/src/locales/zh.json
// 遵循的 Rules:
//   .agents/rules/frontend-ui.md
// 注意事项:
//   /oauth/ 不能挂载本组件。挂载后会请求 PluginUIEntries，401 会把 OIDC 回调页带走。
//   /api-key-usage 是无用户会话页面，不能挂载需要用户身份的 GraphQL 查询。
import React from 'react';
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { IconArrowUpRight, IconLayoutGrid } from '@tabler/icons-react';
import { useIsMobile } from '@/hooks/use-mobile';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTranslation } from 'react-i18next';
import { isAuthExchangePath } from '@/lib/auth-redirect';
import { useSearch } from '@/context/search-context';
import { instanceKey } from '@/lib/app-path';
import { useSignOut } from '@/features/auth/data/auth';
import { MobileHeaderControls } from './layout/mobile-header-controls';
import { Star } from 'lucide-react';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { destinationLabels, taskOrder, taskSection } from './layout/task-map';
import { useSidebarData } from '../sidebar';

function CommandMenuContent({ open, setOpen }: { open: boolean; setOpen: React.Dispatch<React.SetStateAction<boolean>> }) {
  const navigate = useNavigate();
  const signOut = useSignOut();
  const key = instanceKey('favorite_routes');
  const [editing, setEditing] = React.useState(false);
  const [favorites, setFavorites] = React.useState<string[]>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(stored)) return stored.filter(value => typeof value === 'string');
    } catch { /* optional device preferences */ }
    return [];
  });
  function toggle(path: string) {
    const next = favorites.includes(path) ? favorites.filter(value => value !== path) : [...favorites, path];
    setFavorites(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* session only */ }
  }
  const { modules } = useSidebarData();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [section, setSection] = React.useState('all');
  const [query, setQuery] = React.useState('');
  const display = query ? 'all' : section;
  const entries = modules.flatMap(m => m.groups.flatMap(group =>
    group.items.flatMap(item => item.url && !item.isDisabled ? [{
      item, section: taskSection(String(item.url)), group: group.title, sectionTitle: m.title,
    }] : []))).sort((a, b) => taskOrder(String(a.item.url)) - taskOrder(String(b.item.url)));
  const sections = ['workspace', 'gateway', 'teamSpace'].filter(id => entries.some(entry => entry.section === id)).map(id => ({ id, title: t('wivre.navigation.' + id) }));

  const pinned = entries.filter(({item}) => favorites.includes(item.matchPath || String(item.url)));
  const openRoute = (to: string, params?: Record<string, string>) => {
    setOpen(false);
    void navigate({ to, ...(params ? { params } : {}) } as never);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className='wivre-directory flex max-h-[min(90dvh,46rem)] flex-col gap-3 overflow-hidden p-3 sm:max-w-[52rem] sm:p-5'
        onOpenAutoFocus={(event) => {
          // Keep the mobile keyboard closed until the user chooses search.
          if (isMobile) { event.preventDefault(); (event.target as HTMLElement).focus(); }
        }}
      >
        <DialogHeader className='pr-8 text-left'>
          <DialogTitle>{t('sidebar.allFeatures')}</DialogTitle>
          <DialogDescription className='sr-only'>{t('sidebar.featureSearch')}</DialogDescription>
        </DialogHeader>
        <Command className='min-h-0 flex-1 bg-transparent' label={t('sidebar.allFeatures')}>
          <div className='bg-muted/60 shrink-0 rounded-2xl'>
            <CommandInput aria-label={t('sidebar.openNavigator')} value={query} onValueChange={setQuery}
              placeholder={t('sidebar.featureSearch')} className='h-11 text-base' />
          </div>
          {!query && !editing && (
            <div className='grid shrink-0 grid-flow-col auto-cols-fr gap-1 py-2' role='group' aria-label={t('sidebar.modulesLabel')}>
              {[{ id: 'all', title: t('common.all') }, ...sections].map(m => (
                <button type='button' key={m.id} aria-pressed={section === m.id}
                  className='hover:bg-accent aria-pressed:bg-primary aria-pressed:text-primary-foreground min-h-12 wrap-anywhere rounded-xl px-1 text-sm font-medium'
                  onClick={() => setSection(m.id)}>{m.title}</button>
              ))}
            </div>
          )}
          <CommandList className='min-h-0 max-h-none flex-1 overscroll-contain py-1'>
            <CommandEmpty>{t('sidebar.featureNoResults')}</CommandEmpty>
            {!query && !editing && display === 'all' && pinned.length > 0 && (
              <CommandGroup heading={t('wivre.favorites')} data-testid='favorite-routes' className='[&_[cmdk-group-items]]:grid [&_[cmdk-group-items]]:grid-cols-2 sm:[&_[cmdk-group-items]]:grid-cols-3'>
                {pinned.map(({item}) => {
                  const url = String(item.url);
                  return <CommandItem key={item.matchPath || url} value={'favorite:' + (item.matchPath || url)}
                    className='min-h-12 cursor-pointer gap-2 rounded-xl bg-accent' onSelect={() => openRoute(url, item.params)}>
                    <Star className='size-4 text-primary' aria-hidden />{destinationLabels[url] ? t(destinationLabels[url]) : item.title}
                  </CommandItem>;
                })}
              </CommandGroup>
            )}
            {/* cmdk reorders matching items inside its own group as the user types. */}
            {sections.filter(group => display === 'all' || display === group.id).map(category => (
            <CommandGroup key={category.id} value={category.id} heading={category.title} className='py-1 [&_[cmdk-group-items]]:grid [&_[cmdk-group-items]]:grid-cols-2 [&_[cmdk-group-items]]:gap-1 sm:[&_[cmdk-group-items]]:grid-cols-3 lg:[&_[cmdk-group-items]]:grid-cols-4'>
              {entries.filter(entry => entry.section === category.id).map(({ item, sectionTitle, group }) => {
                const Icon = item.icon ?? IconLayoutGrid;
                const path = item.matchPath || String(item.url);
                const title = destinationLabels[String(item.url)] ? t(destinationLabels[String(item.url)]) : item.title;
                return (
                  <CommandItem key={path} data-route={path} aria-label={editing ? title + (favorites.includes(path) ? ' ★' : ' ☆') : undefined} value={path} keywords={[title, item.title, group, sectionTitle, category.title]}
                    onSelect={() => editing ? toggle(path) : openRoute(String(item.url), item.params)}
                    className='wivre-tool min-h-12 cursor-pointer rounded-xl px-2'>
                    {editing ? <Star aria-hidden className='size-4 shrink-0 text-primary' fill={favorites.includes(path) ? 'currentColor' : 'none'} /> : <Icon aria-hidden='true' className='size-[1.1rem] shrink-0' />}
                    <span className='min-w-0 text-[13px] leading-tight break-words'>{title}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
            ))}
            {!editing && display === 'all' && (
              <CommandGroup heading={t('sidebar.groups.settings')} className='mt-1 border-t [&_[cmdk-group-items]]:grid [&_[cmdk-group-items]]:grid-cols-2 sm:[&_[cmdk-group-items]]:grid-cols-3'>
                {[
                  ['/settings/profile', t('sidebar.userMenu.account')],
                  ['/settings/appearance', t('settings.nav.appearance')],
                  ['/settings/display', t('wivre.customize')],
                  ['/settings/notifications', t('settings.nav.notifications')],
                  ['/help-center', t('wivre.help')],
                ].map(([path, label]) => (
                  <CommandItem key={path} value={path} data-route={path} keywords={[label]} onSelect={() => openRoute(path)} className='min-h-12 cursor-pointer rounded-xl'>
                    <IconArrowUpRight aria-hidden='true' />{label}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
        <div className='flex shrink-0 flex-wrap items-center justify-between gap-1 border-t pt-1'>
          <button type='button' data-testid='edit-favorites' aria-pressed={editing} className='flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm hover:bg-muted'
            onClick={() => { setSection('all'); setQuery(''); setEditing(!editing); }}>
            <Star className='size-4 text-primary' aria-hidden />{t(editing ? 'wivre.doneFavorites' : 'wivre.editFavorites')}
          </button>
          {isMobile && !editing && <>
            <MobileHeaderControls />
            <button type='button' className='min-h-12 rounded-xl px-2 text-sm hover:bg-muted' onClick={() => { setOpen(false); signOut(); }}>{t('sidebar.userMenu.logOut')}</button>
          </>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CommandMenu() {
  const router = useRouter();
  const currentPath = useLocation({ select: (location) => location.pathname });
  const { open, setOpen } = useSearch();

  const mode = useWorkspaceModeStore(state => state.mode);

  // Don't render if router is not available
  if (!router || !mode || !open) {
    return null;
  }

  // Don't render on auth pages. The command menu loads plugin navigation
  // from /admin/graphql, and a 401 there would leave the OIDC callback
  // before /oauth/oidc/exchange runs.
  if (
    currentPath.startsWith('/sign-in') ||
    currentPath.startsWith('/sign-up') ||
    currentPath.startsWith('/initialization') ||
    currentPath.startsWith('/forgot-password') ||
    currentPath.startsWith('/otp') ||
    currentPath.startsWith('/api-key-usage') ||
    isAuthExchangePath(currentPath)
  ) {
    return null;
  }

  return <CommandMenuContent open={open} setOpen={setOpen} />;
}
