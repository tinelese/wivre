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
import { useAuthStore } from '@/stores/authStore';
import { Star } from 'lucide-react';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { destinationLabels, taskOrder, taskSection } from './layout/task-map';
import { useSidebarData } from '../sidebar';

function CommandMenuContent({ open, setOpen }: { open: boolean; setOpen: React.Dispatch<React.SetStateAction<boolean>> }) {
  const navigate = useNavigate();
  const signOut = useSignOut();
  const user = useAuthStore(state => state.auth.user?.id);
  const key = instanceKey('frequent:' + user);
  const [scores, setScores] = React.useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { return {}; }
  });
  function dismiss(path: string) {
    const next = {...scores, [path]: -1};
    setScores(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* memory only */ }
  }
  const { modules } = useSidebarData(true);
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [section, setSection] = React.useState('all');
  const [query, setQuery] = React.useState('');
  const display = query ? 'all' : section;
  const entries = modules.flatMap(m => m.groups.flatMap(group =>
    group.items.flatMap(item => item.url && !String(item.url).startsWith('/system') && !item.isDisabled ? [{
      item, section: taskSection(String(item.url)), group: group.title, sectionTitle: m.title,
    }] : []))).sort((a, b) => taskOrder(String(a.item.url)) - taskOrder(String(b.item.url)));
  const sections = ['workspace', 'gateway', 'teamSpace'].filter(id => entries.some(entry => entry.section === id)).map(id => ({ id, title: t('wivre.navigation.' + id) }));

  const pinned = entries.filter(({item}) => scores[String(item.url)] >= 2)
    .sort((a,b) => scores[String(b.item.url)] - scores[String(a.item.url)]).slice(0,4);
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
          {!query && display === 'all' && pinned.length > 0 && (
            <section data-testid='favorite-routes' className='mt-2 max-h-[22dvh] shrink-0 overflow-auto'>
              <h3 className='mb-1 text-sm font-medium'>{t('wivre.favorites')}</h3>
              <div className='grid grid-cols-2 gap-2 sm:grid-cols-4'>
                {pinned.map(({item}) => {
                  const url = String(item.url);
                  const title = destinationLabels[url] ? t(destinationLabels[url]) : item.title;
                  return <div key={url} data-frequent-route={url} className='group flex min-w-0 items-center rounded-xl bg-accent'>
                    <button className='flex min-h-12 min-w-0 flex-1 items-center gap-1 px-2 text-sm' onClick={() => openRoute(url,item.params)}>
                      <Star aria-hidden className='size-4 shrink-0 text-primary' /><span className='truncate'>{title}</span>
                    </button>
                    <button aria-label={t('wivre.unpin') + ' ' + title} className='min-h-12 min-w-11 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100' onClick={() => dismiss(url)}>×</button>
                  </div>;
                })}
              </div>
            </section>
          )}
          {!query && (
            <div className='flex min-w-0 shrink-0 gap-1 overflow-x-auto py-2' role='group' aria-label={t('sidebar.modulesLabel')}>
              {[{ id: 'all', title: t('common.all') }, ...sections].map(m => (
                <button type='button' key={m.id} aria-pressed={section === m.id}
                  className='hover:bg-accent aria-pressed:bg-primary aria-pressed:text-primary-foreground min-h-12 flex-auto shrink-0 whitespace-nowrap rounded-xl px-2 text-sm font-medium'
                  onClick={() => setSection(m.id)}>{m.title}</button>
              ))}
            </div>
          )}
          <CommandList className='min-h-0 max-h-none flex-1 overscroll-contain py-1'>
            <CommandEmpty>{t('sidebar.featureNoResults')}</CommandEmpty>
            {/* cmdk reorders matching items inside its own group as the user types. */}
            {sections.filter(group => display === 'all' || display === group.id).map(category => (
            <CommandGroup key={category.id} value={category.id} heading={category.title} className='py-1 [&_[cmdk-group-items]]:grid [&_[cmdk-group-items]]:grid-cols-2 [&_[cmdk-group-items]]:gap-1 sm:[&_[cmdk-group-items]]:grid-cols-3 lg:[&_[cmdk-group-items]]:grid-cols-4'>
              {entries.filter(entry => entry.section === category.id).map(({ item, sectionTitle, group }) => {
                const Icon = item.icon ?? IconLayoutGrid;
                const path = item.matchPath || String(item.url);
                const title = destinationLabels[String(item.url)] ? t(destinationLabels[String(item.url)]) : item.title;
                return (
                  <CommandItem key={path} data-route={path} value={path} keywords={[title, item.title, group, sectionTitle, category.title]}
                    onSelect={() => openRoute(String(item.url), item.params)}
                    className='wivre-tool min-h-12 cursor-pointer rounded-xl px-2'>
                    <Icon aria-hidden='true' className='size-[1.1rem] shrink-0' />
                    <span className='min-w-0 text-[13px] leading-tight break-words'>{title}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
            ))}
            {display === 'all' && (
              <CommandGroup className='mt-1 border-t [&_[cmdk-group-items]]:grid [&_[cmdk-group-items]]:grid-cols-2 sm:[&_[cmdk-group-items]]:grid-cols-3'>
                {[
                  ...(isMobile ? [] : [['/settings/profile', t('wivre.settingsHub')]]),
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
        {isMobile && <div className='flex shrink-0 justify-between gap-1 border-t pt-1'>
          <button data-route={display === 'all' ? '/settings/profile' : undefined} className='min-h-12 px-3' onClick={() => openRoute('/settings/profile')}>{t('wivre.settingsHub')}</button>
          <button className='min-h-12 px-3' onClick={() => { setOpen(false); signOut(); }}>{t('sidebar.userMenu.logOut')}</button>
        </div>}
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
