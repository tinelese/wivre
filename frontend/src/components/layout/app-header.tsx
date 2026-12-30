import { Ellipsis } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { DestinationLink, useDestinations, usePlacement } from './destinations';
import { useExperience } from '@/stores/experience';
import { GlassEdge } from '@/components/layout/glass-edge';

import { useState, useCallback, useLayoutEffect, useRef } from 'react';
import { notifyDesktopLayout } from '@/lib/device-language';
import { Link, useLocation } from '@tanstack/react-router';

import { IconFolder } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import { PluginHeaderActions } from '@/features/plugins/components/plugin-header-actions';
import { QuotaBadges } from '@/components/quota-badges';
import { PermissionGuard } from '@/components/permission-guard';
import { checkProviderQuotas } from '@/features/system/data/quotas';
import { useBrandSettings } from '@/features/system/data/system';
import { BrandLogo } from './brand-logo';
import { useMyProjects } from '@/features/projects/data/projects';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { ProjectSwitcher } from './project-switcher';
import { NavUser } from './nav-user';
import { WorkspaceModeControl } from './workspace-mode-control';
import { type SidebarData } from './types';
import { toast } from 'sonner';

export function AppHeader({ sidebarData }: { sidebarData: SidebarData }) {
  const {selected} = usePlacement(useDestinations(sidebarData),'toolbar');
  const row = useRef<HTMLDivElement>(null);
  const grip = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(() => window.innerWidth / 2 - 36);
  useLayoutEffect(() => {
    const container = row.current;
    const target = grip.current;
    if (!container || !target) return;
    // Count only space beyond the centre, after the native caption buttons.
    // Titlebar insets can arrive after React renders, without a window resize.
    const measure = () => {
      const end = container.getBoundingClientRect().right;
      setAvailable(Math.floor(end - window.innerWidth / 2 - 24));
      notifyDesktopLayout();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(target);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  const { showQuota, showPlugins, showName } = useExperience();
  const compactPlugins = available < 448;
  const pinRoom = available - 52 - (showQuota ? 52 : 0) - (showPlugins ? (compactPlugins ? 52 : 156) : 0);
  const slots = Math.max(1, Math.min(6, Math.floor((pinRoom - 6) / 52)));
  const visible = selected.length > slots ? slots - 1 : slots;
  const showPinNames = selected.length <= 3 && pinRoom >= selected.length * 172 + 6;
  const { pathname } = useLocation();
  const { data: brandSettings } = useBrandSettings();
  const { t } = useTranslation();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const queryClient = useQueryClient();
  const { isMobile } = useSidebar();
  const displayName = brandSettings?.brandName || 'Wivre';
  const { data: projects } = useMyProjects();
  const mode = useWorkspaceModeStore(state => state.mode);
  const projectCount = projects?.length ?? 0;
  const showProjectSwitcher = projectCount > 0 && sidebarData.modules.some(module => module.id === 'project') &&
    (!isMobile || (projectCount > 1 && (pathname.startsWith('/project/') || pathname === '/' || mode === 'team')));

  const refreshMutation = useMutation({
    mutationFn: async () => {
      return checkProviderQuotas();
    },
    onSuccess: () => {
      void queryClient.refetchQueries({ queryKey: ['provider-quotas'] });
      void queryClient.invalidateQueries({ queryKey: ['channels'] });
      void queryClient.invalidateQueries({ queryKey: ['channelDisabledAPIKeys'] });
      toast.success(t('system.providerQuota.refresh.success'));
    },
    onError: (error: any) => {
      toast.error(error.message || t('system.providerQuota.refresh.failure'));
    },
  });

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    refreshMutation.mutate(undefined, {
      onSettled: () => setIsRefreshing(false),
    });
  }, [refreshMutation]);

  return (
    <header className='wivre-glass wivre-native-titlebar fixed top-0 z-50 w-full'>
      <GlassEdge />
      <div ref={row} className='wivre-command-row'>
        <div className='wivre-window-start'>
          {!isMobile && <SidebarTrigger className='size-10 shrink-0 rounded-full' />}
          <Link to='/' className='wivre-brand' aria-label={displayName + ' ' + t('wivre.home')}>
            <BrandLogo brandLogo={brandSettings?.brandLogo} className='size-9 shrink-0' />
            {showName && <span className={showProjectSwitcher ? 'hidden truncate min-[460px]:inline' : 'truncate'}>{displayName}</span>}
          </Link>
        </div>
        {isMobile && showProjectSwitcher && (
          <div className='wivre-project'>
            <IconFolder aria-hidden='true' />
            <ProjectSwitcher />
          </div>
        )}
        <div ref={grip} aria-hidden='true' className='wivre-native-drag-zone' />
        <div className='wivre-actions flex shrink-0 items-center gap-0.5 lg:gap-1'>

          {!isMobile && selected.length>0 && <nav className='header-pins' data-show-names={showPinNames} data-testid='header-pins' aria-label={t('wivre.topbar')}>
            {selected.slice(0,visible).map(item=><DestinationLink key={item.id} item={item}/>)}
            {selected.length>visible && <DropdownMenu>
              <DropdownMenuTrigger aria-label={t('wivre.nav.more')}><Ellipsis aria-hidden/></DropdownMenuTrigger>
              <DropdownMenuContent align='end' className='header-overflow'>
                {selected.slice(visible).map(item=><DropdownMenuItem key={item.id} asChild><DestinationLink item={item}/></DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu>}
          </nav>}
          {!mode && <WorkspaceModeControl />}

          {/* Quota Badges - only visible to users with channel read permission */}
          {showQuota && <PermissionGuard requiredSystemScope='read_channels'>
            <QuotaBadges onRefresh={handleRefresh} isRefreshing={isRefreshing} />
          </PermissionGuard>}

          {showPlugins && <PluginHeaderActions isMobile={isMobile || compactPlugins} />}

          {!isMobile && <NavUser user={sidebarData.user} />}
        </div>
      </div>
    </header>
  );
}
