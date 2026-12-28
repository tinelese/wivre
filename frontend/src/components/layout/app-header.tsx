import { GlassEdge } from '@/components/layout/glass-edge';
import { getBasePath } from '@/lib/app-path';
import { useState, useCallback } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { isDeviceSession } from '@/lib/device-language';
import { IconSettings, IconServer, IconDeviceDesktop, IconFolder } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import { LanguageSwitch } from '@/components/language-switch';
import { ThemeSwitch } from '@/components/theme-switch';
import { PluginHeaderActions } from '@/features/plugins/components/plugin-header-actions';
import { QuotaBadges } from '@/components/quota-badges';
import { PermissionGuard } from '@/components/permission-guard';
import { checkProviderQuotas } from '@/features/system/data/quotas';
import { useBrandSettings } from '@/features/system/data/system';
import { BrandLogo } from './brand-logo';
import { useMyProjects } from '@/features/projects/data/projects';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { ProjectSwitcher } from './project-switcher';
import { FeatureNavigator } from './feature-navigator';
import { WorkspaceModeControl } from './workspace-mode-control';
import { type SidebarData } from './types';
import { toast } from 'sonner';

export function AppHeader({ sidebarData }: { sidebarData: SidebarData }) {
  const { pathname } = useLocation();
  const { data: brandSettings } = useBrandSettings();
  const { t } = useTranslation();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const queryClient = useQueryClient();
  const { isMobile } = useSidebar();
  const displayName = brandSettings?.brandName || 'Wivre';
  const { data: projects } = useMyProjects();
  const mode = useWorkspaceModeStore(state => state.mode);
  const local = isDeviceSession();
  const instance = location.host + getBasePath();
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
          <SidebarTrigger className='size-10 shrink-0 rounded-full' />
          <Link to='/' className='wivre-brand' aria-label={displayName + ' ' + t('wivre.home')}>
            <BrandLogo brandLogo={brandSettings?.brandLogo} className='size-9 shrink-0' />
            <span className={showProjectSwitcher ? 'hidden truncate min-[460px]:inline' : 'truncate'}>{displayName}</span>
          </Link>
        </div>
        {!isMobile && (
          <div className='wivre-instance' title={instance}>
            {local ? <IconDeviceDesktop aria-hidden='true' /> : <IconServer aria-hidden='true' />}
            <span className='truncate' dir='auto'>{local ? t('wivre.navigation.device') : instance}</span>
          </div>
        )}
        {showProjectSwitcher && (
          <div className='wivre-project'>
            <IconFolder aria-hidden='true' />
            <ProjectSwitcher />
          </div>
        )}
        <div aria-hidden='true' className='wivre-native-drag-zone' />
        <div className='wivre-actions flex shrink-0 items-center gap-0.5 lg:gap-1'>
          {!isMobile && <FeatureNavigator />}
          <WorkspaceModeControl />

          {/* Quota Badges - only visible to users with channel read permission */}
          <PermissionGuard requiredSystemScope='read_channels'>
            <QuotaBadges onRefresh={handleRefresh} isRefreshing={isRefreshing} />
          </PermissionGuard>

          <PluginHeaderActions isMobile={isMobile} />

          {/* Desktop-only controls - hidden on mobile */}
          {!isMobile && (
            <>
              <PermissionGuard requiredSystemScope='read_settings'>
                <Button asChild variant='ghost' size='icon' className='size-9'>
                  <Link to='/system' aria-label={t('system.title')} title={t('system.title')}>
                    <IconSettings className='h-4 w-4' aria-hidden='true' />
                  </Link>
                </Button>
              </PermissionGuard>
              <LanguageSwitch />
              <ThemeSwitch />
            </>
          )}
        </div>
      </div>
    </header>
  );
}
