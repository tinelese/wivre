import { GlassEdge } from '@/components/layout/glass-edge';
import { getBasePath } from '@/lib/app-path';
import { useState, useCallback } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { IconChevronLeft, IconSettings } from '@tabler/icons-react';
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
  const inAndroidApp = typeof navigator !== 'undefined' && navigator.userAgent.includes('WivreLocal/1') &&
    location.origin === 'http://127.0.0.1:18090';
  const displayName = brandSettings?.brandName || 'Wivre';
  const { data: projects } = useMyProjects();
  const mode = useWorkspaceModeStore(state => state.mode);
  const projectCount = projects?.length ?? 0;
  const showProjectSwitcher = projectCount > 0 && (projectCount > 1 || (mode === 'team' && !isMobile)) &&
    (pathname.startsWith('/project/') || (pathname === '/' && sidebarData.modules.some(module => module.id === 'project')));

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
      <div className='flex h-14 items-center justify-between'>
        {/* Logo + Project Switcher - 左侧对齐 */}
        <div className='flex min-w-0 items-center gap-1 sm:gap-2'>
          {/* Sidebar Toggle - 与侧边栏图标垂直对齐 */}
          {inAndroidApp && (
            <Button asChild variant='ghost' size='icon' className='size-10 shrink-0 rounded-full'>
              <a href='/device-home' aria-label={t('workspaceMode.deviceHome')} title={t('workspaceMode.deviceHome')}>
                <IconChevronLeft className='size-5' aria-hidden='true' />
              </a>
            </Button>
          )}
          <SidebarTrigger className='size-10 shrink-0 rounded-full' />

          {/* Logo */}
          <div className='flex min-w-0 items-center gap-2'>
            <div className='flex size-10 shrink-0 items-center justify-center'>
              <BrandLogo brandLogo={brandSettings?.brandLogo} />
            </div>
            <span className={showProjectSwitcher ? 'text-foreground hidden max-w-40 truncate text-lg font-semibold min-[425px]:inline' : 'text-foreground max-w-[34vw] truncate text-lg font-semibold md:max-w-40'}>{displayName}</span>
          </div>

          {!isMobile && (
            <span className='text-muted-foreground ml-4 hidden max-w-[14vw] truncate text-xs min-[1360px]:block' dir='ltr'>
              {location.host + getBasePath()}
            </span>
          )}
          {showProjectSwitcher && (
            <>
              <span aria-hidden='true' className='text-muted-foreground mx-0.5 text-sm select-none'>/</span>
              <ProjectSwitcher />
            </>
          )}
        </div>

        {/* 右侧控件 */}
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
