import { useBlocker } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

export function DraftGuard({ dirty }: { dirty:boolean }) {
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
