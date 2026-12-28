import { useEffect, useState } from 'react';
import { IconArrowLeft, IconDeviceMobile, IconDeviceDesktop, IconUser, IconUsers } from '@tabler/icons-react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { NAV_GROUP_DEFS } from '@/config/nav-items';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { useAuthStore } from '@/stores/authStore';
import { isDeviceSession } from '@/lib/device-language';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { WivreLogo } from '@/components/wivre-logo';
import { ArrowUpRight, ArrowLeftRight } from 'lucide-react';
import { VolcanicFlow } from '@/components/volcanic-flow';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useWorkspaceModeStore, type WorkspaceMode } from '@/stores/workspaceModeStore';

export function WorkspaceModeControl() {
  const { t } = useTranslation();
  const mode = useWorkspaceModeStore((state) => state.mode);
  const setMode = useWorkspaceModeStore((state) => state.setMode);
  const [open, setOpen] = useState(() => mode === null);
  const [pending, setPending] = useState<WorkspaceMode | null>(null);
  const user = useAuthStore(state => state.auth.user);
  const navigate = useNavigate();
  const path = useLocation({ select: location => location.pathname });
  const { checkRouteAccess } = useRoutePermissions();
  const local = isDeviceSession();
  const DeviceIcon = typeof navigator !== 'undefined' && navigator.userAgent.includes('WivreLocal/1')
    ? IconDeviceMobile : IconDeviceDesktop;
  const nextMode: WorkspaceMode = mode === 'team' ? 'personal' : 'team';

  useEffect(() => {
    if (mode === null) setOpen(true);
  }, [mode]);

  const chooseMode = (next: WorkspaceMode) => {
    if (local && mode === null && !pending) {
      setPending(next);
      return;
    }
    setMode(next);
    if (next === 'personal' && NAV_GROUP_DEFS.some(group =>
      group.items.some(item => item.teamOnly && (path === item.url || path.startsWith(item.url + '/')))
    )) {
      const target = (['/', '/project/playground', '/project/requests', '/settings/profile'] as const)
        .find(url => checkRouteAccess(url).hasAccess);
      if (target) void navigate({ to: target });
    }
    setPending(null);
    setOpen(false);
  };

  return (
    <>
      <Button
        type='button'
        variant='ghost'
        size='icon'
        className='wivre-switch-mode h-9 w-auto shrink-0 gap-1.5 rounded-full px-2 text-muted-foreground hover:text-foreground'
        data-testid='workspace-mode'
        aria-label={mode ? t('workspaceMode.current', { mode: t('workspaceMode.' + mode) }) : t('workspaceMode.choose')}
        title={mode ? t('workspaceMode.switchTo', { mode: t('workspaceMode.' + nextMode) }) : t('workspaceMode.choose')}
        data-current-mode={mode ?? undefined}
        data-next-mode={mode ? nextMode : undefined}
        onClick={() => mode ? chooseMode(nextMode) : setOpen(true)}
      >
        {mode === 'team' ? <IconUsers className='size-4' aria-hidden='true' /> : <IconUser className='size-4' aria-hidden='true' />}
        {mode && <span className='hidden text-xs font-medium min-[360px]:max-md:inline min-[980px]:inline'>{t('workspaceMode.' + mode)}</span>}
        {mode && <ArrowLeftRight className='wivre-change-icon size-3.5 opacity-80' aria-hidden='true' />}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (mode !== null) setOpen(next);
        }}
      >
        <DialogContent data-testid='workspace-choice' className='max-h-[92dvh] w-[calc(100%-1rem)] overflow-y-auto rounded-3xl p-5 sm:max-w-2xl sm:p-7' showCloseButton={mode !== null}>
          {pending ? (
            <>
              <DialogHeader className='text-left'>
                <DeviceIcon className='text-primary mb-2 size-8' aria-hidden='true' />
                <DialogTitle>{t('workspaceMode.identityTitle')}</DialogTitle>
                <DialogDescription>{t('workspaceMode.desktopSecurity')}</DialogDescription>
              </DialogHeader>
              <div className='rounded-2xl border bg-muted/40 p-4 text-sm'>
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <span className='font-semibold'>{t('workspaceMode.deviceOwner')}</span>
                  <span className='text-muted-foreground'>{t('workspaceMode.' + pending)}</span>
                </div>
                {user?.email && <p className='mt-1 break-all' dir='ltr'>{user.email}</p>}
                <p className='mt-3 leading-relaxed text-muted-foreground'>{t('workspaceMode.deviceScope')}</p>
              </div>
              {DeviceIcon === IconDeviceDesktop && <p className='text-muted-foreground text-sm leading-relaxed'>{t('access.openBrowser')}</p>}
              {pending === 'team' && <p className='text-muted-foreground text-sm leading-relaxed'>{t('workspaceMode.memberHelp')}</p>}
              <div className='flex flex-col-reverse gap-2 sm:flex-row sm:items-center'>
                <Button variant='ghost' className='sm:mr-auto' onClick={() => setPending(null)}>
                  <IconArrowLeft className='size-4' aria-hidden='true' />{t('workspaceMode.choose')}
                </Button>
                {pending === 'team' && user?.isOwner && (
                  <Button variant='outline' onClick={() => {
                    chooseMode(pending);
                    void navigate({ to: '/users', hash: 'new-member' });
                  }}>{t('workspaceMode.newMember')}</Button>
                )}
                <Button data-testid='device-continue' onClick={() => chooseMode(pending)}>{t('workspaceMode.continue')}</Button>
              </div>
            </>
          ) : (
            <>
              <DialogHeader className='items-start pr-8 text-left'>
                <div className='wivre-mode-brand'>
                  <VolcanicFlow />
                  <WivreLogo aria-hidden='true' className='size-10' />
                  <span>Wivre</span>
                </div>
                <DialogTitle>{mode === null ? t('workspaceMode.title') : t('workspaceMode.choose')}</DialogTitle>
                <DialogDescription>{t('workspaceMode.description')}</DialogDescription>
              </DialogHeader>
              <div className='wivre-choices'>
                {(['personal', 'team'] as const).map(option => {
                  const Icon = option === 'personal' ? IconUser : IconUsers;
                  return (
                    <button
                      key={option}
                      type='button'
                      data-testid={'mode-' + option}
                      onClick={() => chooseMode(option)}
                      aria-pressed={mode === option}
                      className='wivre-mode-option'
                    >
                      <span className='wivre-choice-icon'><Icon aria-hidden='true' /></span>
                      <strong>{t('workspaceMode.' + option)}</strong>
                      <ArrowUpRight className='wivre-choice-arrow' aria-hidden='true' />
                      <span className='wivre-choice-details'>{t('workspaceMode.' + option + 'Description')}</span>
                    </button>
                  );
                })}
              </div>
              <p className='text-xs leading-relaxed text-muted-foreground'>{t('workspaceMode.note')}</p>
              {mode !== null && <p className='sr-only'>{t('workspaceMode.current', { mode: t('workspaceMode.' + mode) })}</p>}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
