'use client';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Download, Eraser, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useClearCache, useExportCacheDiagnostics } from '../data/system';

export function DiagnosticsSettings() {
  const { t } = useTranslation();
  const { mutate: exportDiagnostics, isPending: isExportingDiagnostics } = useExportCacheDiagnostics();
  const { mutate: clearCache, isPending: isClearingCache } = useClearCache();

  return (
    <section className='space-y-4'>
      <p className='text-muted-foreground'>{t('system.diagnostics.cache.description')}</p>
      <div className='flex flex-wrap gap-2'>
        <Button variant='outline' onClick={() => exportDiagnostics()} disabled={isExportingDiagnostics || isClearingCache}>
          {isExportingDiagnostics ? <Loader2 className='animate-spin'/> : <Download/>}
          {t('system.diagnostics.cache.export')}
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant='ghost' disabled={isClearingCache || isExportingDiagnostics}>
              {isClearingCache ? <Loader2 className='animate-spin'/> : <Eraser/>}
              {t('system.diagnostics.cache.clear')}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent className='sm:max-w-md'>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('system.diagnostics.cache.clearConfirmTitle')}</AlertDialogTitle>
              <AlertDialogDescription>{t('system.diagnostics.cache.clearConfirmDescription')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className='w-full sm:w-auto mt-0'>{t('system.diagnostics.cache.clearCancel')}</AlertDialogCancel>
              <AlertDialogAction onClick={() => clearCache()} className='w-full sm:w-auto'>{t('system.diagnostics.cache.clearConfirm')}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </section>
  );
}
