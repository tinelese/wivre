import { useMemo, useState } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { IconActivity, IconAi, IconDots, IconLayoutDashboard, IconPuzzle } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useIsMobile } from '@/hooks/use-mobile';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import type { NavItem, SidebarData } from './types';

interface Props { sidebarData: SidebarData }

const primaryTargets = [
  { url: '/', icon: IconLayoutDashboard, label: 'sidebar.items.dashboard' },
  { url: '/channels', icon: IconAi, label: 'sidebar.items.channels' },
  { url: '/project/requests', icon: IconActivity, label: 'sidebar.items.requests' },
  { url: '/plugins', icon: IconPuzzle, label: 'plugins.nav.manage' },
];

function routeItems(data: SidebarData): NavItem[] {
  return data.modules.flatMap((module) => module.groups.flatMap((group) => group.items));
}

export function MobileBottomNav({ sidebarData }: Props) {
  const isMobile = useIsMobile();
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const items = useMemo(() => routeItems(sidebarData).filter((item) => 'url' in item && item.url), [sidebarData]);
  if (!isMobile) return null;

  const accessible = new Map(items.filter((item): item is Extract<NavItem, { url: unknown }> => 'url' in item).map((item) => [String(item.url), item]));
  const primary = primaryTargets.map((target) => ({ ...target, item: accessible.get(target.url) }));
  const direct = new Set(primaryTargets.map((item) => item.url));
  const more = items.filter((item) => 'url' in item && item.url && !direct.has(String(item.url)));

  return (
    <nav aria-label={t('sidebar.mobileNavigation')} className='wivre-glass fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-40 grid grid-cols-5 rounded-3xl p-1.5 shadow-lg md:hidden'>
      {primary.map(({ url, icon: Icon, label, item }) => {
        const active = pathname === url || (url !== '/' && pathname.startsWith(url + '/'));
        const title = item?.title ?? t(label);
        return item ? (
          <Link
            key={url}
            to={item.url as never}
            params={'params' in item && item.params ? item.params as never : undefined}
            aria-current={active ? 'page' : undefined}
            aria-label={title}
            className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-medium transition-colors ${active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <Icon className='size-5' aria-hidden='true' />
            <span className='max-w-full truncate px-1'>{title}</span>
          </Link>
        ) : (
          <span key={url} className='text-muted-foreground flex min-h-12 flex-col items-center justify-center gap-0.5 text-[11px] opacity-50'>
            <Icon className='size-5' aria-hidden='true' />
            <span>{t(label)}</span>
          </span>
        );
      })}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant='ghost' className={`flex h-auto min-h-12 flex-col gap-0.5 rounded-2xl px-1 text-[11px] ${more.some((item) => 'url' in item && (pathname === item.url || pathname.startsWith(String(item.url) + '/'))) ? 'text-primary' : 'text-muted-foreground'}`} aria-label={t('sidebar.moreNavigation')}>
            <IconDots className='size-5' aria-hidden='true' />
            <span>{t('sidebar.moreNavigation')}</span>
          </Button>
        </SheetTrigger>
        <SheetContent side='bottom' className='wivre-glass max-h-[82svh] overflow-y-auto rounded-t-3xl pb-[max(1.25rem,env(safe-area-inset-bottom))]'>
          <SheetHeader>
            <SheetTitle>{t('sidebar.moreNavigation')}</SheetTitle>
            <SheetDescription>{t('sidebar.mobileNavigationDescription')}</SheetDescription>
          </SheetHeader>
          <div className='grid grid-cols-2 gap-2 px-4 pb-2 sm:grid-cols-3'>
            {more.map((item, index) => {
              if (!('url' in item) || !item.url) return null;
              const ItemIcon = item.icon;
              const active = pathname === item.url || pathname.startsWith(String(item.url) + '/');
              return (
                <Link key={String(item.url) + index} to={item.url as never} params={item.params as never}
                  onClick={() => setOpen(false)}
                  className={`border-border flex min-h-12 items-center gap-2 rounded-2xl border px-3 py-2 text-sm ${active ? 'bg-primary/10 text-primary' : 'hover:bg-accent'}`}>
                  {ItemIcon && <ItemIcon className='size-4 shrink-0' aria-hidden='true' />}
                  <span className='min-w-0 truncate'>{item.title}</span>
                </Link>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </nav>
  );
}
