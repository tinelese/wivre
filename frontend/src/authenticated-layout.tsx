import { destinationId, useDestinations } from './components/layout/destinations';
import { WorkspaceMenu } from './components/layout/workspace-menu';
import { useAuthStore } from '@/stores/authStore';
import { instanceKey } from '@/lib/app-path';
import { useEffect, useRef } from 'react';
import './components/layout/workspace.css';
import './components/layout/navigation.css';
import './components/layout/welcome.css';
import './components/layout/lists.css';
import Cookies from 'js-cookie';
import { Outlet, useLocation } from '@tanstack/react-router';
import { resolveNavModule } from '@/config/nav-items';
import { useSidebarPrefsStore } from '@/stores/sidebarPrefsStore';
import { cn } from '@/lib/utils';
import { useVersionCheck } from '@/hooks/use-version-check';
import { SidebarProvider } from '@/components/ui/sidebar';
import { AppHeader } from '@/components/layout/app-header';
import { AppSidebar, TaskNavigation } from '@/components/layout/app-sidebar';
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav';
import { useEnsureSelectedProject } from '@/components/layout/project-switcher';
import SkipToMain from '@/components/skip-to-main';
import { OnboardingProvider } from '@/features/onboarding';
import { isDeviceSession } from '@/lib/device-language';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { useSidebarData } from './sidebar';

interface Props {
  children?: React.ReactNode;
}

export function AuthenticatedLayout({ children }: Props) {
  const mode = useWorkspaceModeStore(state => state.mode);
  const defaultOpen = Cookies.get('sidebar_state') !== 'false';
  const sidebarData = useSidebarData(true);
  const destinations = useDestinations(sidebarData);
  const location = useLocation();
  const recordModuleVisit = useSidebarPrefsStore((state) => state.recordModuleVisit);

  useEnsureSelectedProject();
  const historyUser = useAuthStore(state => state.auth.user?.id);
  const lastVisit = useRef('');
  useEffect(() => {
    const path = destinationId(location.pathname,location.search);
    const visit = historyUser + ':' + path;
    if (!historyUser || !mode || lastVisit.current === visit) return;
    if (!destinations.some(item => item.id===path)) {
      lastVisit.current = '';
      return;
    }
    lastVisit.current = visit;
    const key = instanceKey('frequent:' + historyUser);
    try {
      const scores = JSON.parse(localStorage.getItem(key) || '{}') || {};
      if (scores[path] === -1) return;
      scores[path] = Math.min(100, (Number(scores[path]) || 0) + 1);
      localStorage.setItem(key, JSON.stringify(scores));
    } catch { /* preferences are optional */ }
  }, [historyUser, location.pathname, location.search, mode, destinations]);

  // Remember the last page of each module so its header tab can return there.
  useEffect(() => {
    const moduleId = resolveNavModule(location.pathname);
    if (moduleId) {
      recordModuleVisit(moduleId, location.href.split('#wivre-import=')[0]);
    }
  }, [location.pathname, location.href, recordModuleVisit]);

  // Check for new version on mount (only for owners)
  useVersionCheck();

  return (
    <SidebarProvider defaultOpen={defaultOpen} className='wivre-shell fixed inset-0 min-h-0 flex-col overflow-hidden' data-mode={mode ?? 'welcome'}>
      <SkipToMain />
      <WorkspaceMenu />
      <AppHeader sidebarData={sidebarData} />
      <div className='flex flex-1 overflow-hidden'>
        <AppSidebar sidebarData={sidebarData} />
        <div
          id='content'
          tabIndex={-1}
          className={cn(
            'ml-auto w-full max-w-full',
            'peer-data-[state=collapsed]:w-[calc(100%-var(--sidebar-width-icon)-1rem)]',
            'peer-data-[state=expanded]:w-[calc(100%-var(--sidebar-width))]',
            'sm:transition-[width] sm:duration-200 sm:ease-linear',
            'flex min-h-0 min-w-0 flex-1 flex-col overflow-auto pt-14 has-[main.fixed-main]:overflow-hidden',
            'group-data-[scroll-locked=1]/body:h-full',
            'has-[main.fixed-main]:group-data-[scroll-locked=1]/body:h-svh'
          )}
        >
          {mode && <TaskNavigation sidebarData={sidebarData} />}
          {mode && <OnboardingProvider showOnboarding={!isDeviceSession()}>{children ?? <Outlet />}</OnboardingProvider>}
        </div>
      </div>
      <div className='wivre-phone-tools md:hidden'>
        <div id='wivre-selection' />
        <div id='wivre-mobile-actions' />
        <MobileBottomNav sidebarData={sidebarData} />
      </div>
    </SidebarProvider>
  );
}
