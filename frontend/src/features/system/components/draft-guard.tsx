import { createContext, useCallback, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import { useBlocker } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

// Storage has independently saved editors on the same route. Ask once, even
// when the user has drafts in multiple tasks, including a hidden task.
const DraftScope = createContext<((id: string, dirty: boolean) => void) | null>(null);

export function SharedDraftGuard({ children }: { children: ReactNode }) {
  const [drafts, setDrafts] = useState<Set<string>>(() => new Set());
  const register = useCallback((id: string, dirty: boolean) => {
    setDrafts(before => {
      if (before.has(id) === dirty) return before;
      const after = new Set(before);
      if (dirty) after.add(id);
      else after.delete(id);
      return after;
    });
  }, []);
  return <DraftScope.Provider value={register}>
    <LeavePrompt dirty={drafts.size > 0} />
    {children}
  </DraftScope.Provider>;
}

export function DraftGuard({ dirty }: { dirty:boolean }) {
  const register = useContext(DraftScope);
  const id = useId();
  useEffect(() => {
    if (!register || !dirty) return;
    register(id, true);
    return () => register(id, false);
  }, [dirty, id, register]);
  return register ? null : <LeavePrompt dirty={dirty} />;
}

function LeavePrompt({ dirty }: { dirty:boolean }) {
  const { t } = useTranslation();
  const blocker = useBlocker({
    shouldBlockFn: ({current,next}) => dirty && (current.pathname !== next.pathname ||
      JSON.stringify(current.search) !== JSON.stringify(next.search)),
    enableBeforeUnload:dirty, withResolver:true,
  });
  if (blocker.status !== 'blocked') return null;
  return <AlertDialog open onOpenChange={open=>{if (!open) blocker.reset();}}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('wivre.setting.unsaved')}</AlertDialogTitle>
        <AlertDialogDescription>{t('wivre.setting.warning')}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{t('wivre.setting.stay')}</AlertDialogCancel>
        <AlertDialogAction onClick={event=>{event.preventDefault(); blocker.proceed();}}>{t('wivre.setting.leave')}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
