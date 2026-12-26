import type { ReactNode } from 'react';
import { Link, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { WivreLogo } from '@/components/wivre-logo';

type Code = 401 | 403 | 404 | 500 | 503;

export function StatusPage({ code, minimal, className, children }: { code: Code; minimal?: boolean; className?: string; children?: ReactNode }) {
  const { t } = useTranslation();
  const router = useRouter();
  const retry = code >= 500;
  return (
    <div className={cn('grid w-full place-items-center p-4', !minimal && 'min-h-dvh py-14', className)} data-testid={'status-' + code}>
      <section className='w-full min-w-0 max-w-xl space-y-5 rounded-[2rem] border bg-card/85 p-5 text-center shadow-md sm:p-8'>
        {!minimal && (
          <div className='flex items-center justify-center gap-2 text-xl font-semibold tracking-tight'>
            <WivreLogo className='size-9' /> Wivre
            <span className='ms-1 rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary'>{code}</span>
          </div>
        )}
        <div role='alert' className='space-y-2'>
          <h1 className='text-2xl font-semibold tracking-tight'>{t('wivre.status.' + code)}</h1>
          <p className='text-muted-foreground text-sm leading-relaxed'>{t('wivre.status.' + code + '.body')}</p>
        </div>
        {!minimal && (
          <div className='flex flex-wrap justify-center gap-3'>
            {retry ? (
              <Button variant='outline' className='min-h-12' onClick={() => window.location.reload()}>{t('wivre.status.retry')}</Button>
            ) : router.history.canGoBack() ? (
              <Button variant='outline' className='min-h-12' onClick={() => router.history.back()}>{t('wivre.status.back')}</Button>
            ) : null}
            <Button asChild className='min-h-12'>
              {code === 401 ? <Link to='/sign-in'>{t('wivre.status.signIn')}</Link> : <Link to='/'>{t('wivre.status.home')}</Link>}
            </Button>
          </div>
        )}
        {children}
      </section>
    </div>
  );
}
