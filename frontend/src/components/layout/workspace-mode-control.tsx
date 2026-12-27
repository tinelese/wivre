import { useEffect, useState } from 'react';
import { IconDeviceDesktop, IconUser, IconUsers } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useWorkspaceModeStore, type WorkspaceMode } from '@/stores/workspaceModeStore';

export function WorkspaceModeControl() {
  const { t } = useTranslation();
  const mode = useWorkspaceModeStore((state) => state.mode);
  const setMode = useWorkspaceModeStore((state) => state.setMode);
  const [open, setOpen] = useState(() => mode === null);
  const isDesktopApp = typeof window !== 'undefined' && (window as Window & { __WIVRE_DESKTOP__?: boolean }).__WIVRE_DESKTOP__ === true;

  useEffect(() => {
    if (mode === null) setOpen(true);
  }, [mode]);

  const chooseMode = (next: WorkspaceMode) => {
    setMode(next);
    setOpen(false);
  };

  return (
    <>
      <Button
        type='button'
        variant='ghost'
        size='icon'
        className='h-9 w-auto shrink-0 gap-1.5 rounded-full px-2 text-muted-foreground hover:text-foreground'
        aria-label={mode ? t('workspaceMode.current', { mode: t('workspaceMode.' + mode) }) : t('workspaceMode.choose')}
        title={mode ? t('workspaceMode.current', { mode: t('workspaceMode.' + mode) }) : t('workspaceMode.choose')}
        onClick={() => setOpen(true)}
      >
        {mode === 'team' ? <IconUsers className='size-4' aria-hidden='true' /> : <IconUser className='size-4' aria-hidden='true' />}
        {mode && <span className='hidden text-xs font-medium min-[1200px]:inline'>{t('workspaceMode.' + mode)}</span>}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (mode !== null) setOpen(next);
        }}
      >
        <DialogContent className='w-[calc(100%-1rem)] max-w-2xl overflow-hidden rounded-3xl p-5 sm:p-7' showCloseButton={mode !== null}>
          <DialogHeader className='pr-8'>
            <DialogTitle>{mode === null ? t('workspaceMode.title') : t('workspaceMode.choose')}</DialogTitle>
            <DialogDescription>{t('workspaceMode.description')}</DialogDescription>
          </DialogHeader>
          <div className='grid gap-3 sm:grid-cols-2'>
            <button
              type='button'
              onClick={() => chooseMode('personal')}
              aria-pressed={mode === 'personal'}
              className={`group flex min-h-32 flex-col items-start gap-3 rounded-2xl border p-4 text-left transition-colors ${mode === 'personal' ? 'border-primary bg-primary/10' : 'border-border bg-card/70 hover:bg-accent/60'}`}
            >
              <span className='flex items-center gap-2 font-semibold text-foreground'><IconUser className='size-5' aria-hidden='true' />{t('workspaceMode.personal')}</span>
              <span className='text-sm leading-relaxed text-muted-foreground'>{t('workspaceMode.personalDescription')}</span>
            </button>
            <button
              type='button'
              onClick={() => chooseMode('team')}
              aria-pressed={mode === 'team'}
              className={`group flex min-h-32 flex-col items-start gap-3 rounded-2xl border p-4 text-left transition-colors ${mode === 'team' ? 'border-primary bg-primary/10' : 'border-border bg-card/70 hover:bg-accent/60'}`}
            >
              <span className='flex items-center gap-2 font-semibold text-foreground'><IconUsers className='size-5' aria-hidden='true' />{t('workspaceMode.team')}</span>
              <span className='text-sm leading-relaxed text-muted-foreground'>{t('workspaceMode.teamDescription')}</span>
            </button>
          </div>
          {isDesktopApp && (
            <div className='bg-muted/60 flex gap-3 rounded-2xl p-4'>
              <IconDeviceDesktop className='mt-0.5 size-5 shrink-0 text-muted-foreground' aria-hidden='true' />
              <p className='text-sm leading-relaxed text-muted-foreground'>{t('workspaceMode.desktopSecurity')}</p>
            </div>
          )}
          <p className='text-xs leading-relaxed text-muted-foreground'>{t('workspaceMode.note')}</p>
          {mode !== null && <p className='sr-only'>{t('workspaceMode.current', { mode: t('workspaceMode.' + mode) })}</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}
