import { Ellipsis } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { DestinationLink, useDestinations, usePlacement } from './destinations';
import { useExperience } from '@/stores/experience';
import { GlassEdge } from '@/components/layout/glass-edge';

import { useState, useCallback, useEffect } from 'react';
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
  const [width,setWidth] = useState(window.innerWidth);
  useEffect(()=>{
    const resize = () => setWidth(window.innerWidth);
    window.addEventListener('resize',resize);
    return ()=>window.removeEventListener('resize',resize);
  },[]);
  const { showQuota, showPlugins, showName } = useExperience();
  const slots = Math.max(1,Math.min(6,Math.floor((width-570-(showQuota?180:0)-(showPlugins?150:0))/58)));
  const visible = selected.length>slots ? slots-1 : slots;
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
      <div className='wivre-command-row'>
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
        <div aria-hidden='true' className='wivre-native-drag-zone' />
        <div className='wivre-actions flex shrink-0 items-center gap-0.5 lg:gap-1'>

          {!isMobile && selected.length>0 && <nav className='header-pins' data-testid='header-pins' aria-label={t('wivre.topbar')}>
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

          {showPlugins && <PluginHeaderActions isMobile={isMobile} />}

          {!isMobile && <NavUser user={sidebarData.user} />}
        </div>
      </div>
    </header>
  );
}
