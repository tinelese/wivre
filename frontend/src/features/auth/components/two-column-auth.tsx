import type React from 'react';
import { useTranslation } from 'react-i18next';
import { Server } from 'lucide-react';
import { getBasePath } from '@/lib/app-path';
import { WivreLogo } from '@/components/wivre-logo';
import { VolcanicFlow } from '@/components/volcanic-flow';

export interface TwoColumnAuthProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  rightFooter?: React.ReactNode;
  rightMaxWidthClassName?: string;
}

export default function TwoColumnAuth({ title, description, children, rightFooter, rightMaxWidthClassName = 'max-w-md' }: TwoColumnAuthProps) {
  const { t } = useTranslation();
  return (
    <div className='wivre-auth-panel'>
      <aside className='wivre-auth-brand' aria-hidden='true'>
        <VolcanicFlow />
        <div className='relative wivre-access-copy'>
          <WivreLogo className='size-28' />
          <p className='mt-5 text-5xl font-semibold tracking-tight'>Wivre</p>
          <p className='mt-5 text-xl font-medium text-red-100'>{t('access.brand')}</p>
          <p className='mt-2 max-w-xs text-base leading-relaxed text-stone-200'>{t('access.caption')}</p>
        </div>
      </aside>
      <section id='auth-card-wrapper' data-testid='auth-card-wrapper' className={'wivre-auth-form ' + rightMaxWidthClassName}>
        <div className='mb-6'>
          <div className='mb-4 flex min-w-0 items-center gap-2 text-sm text-muted-foreground'>
            <Server className='size-4 shrink-0' aria-hidden='true' />
            <span className='sr-only'>{t('access.gateway')}</span>
            <bdi dir='ltr' className='break-all'>{location.host + getBasePath()}</bdi>
          </div>
          <h1 className='text-2xl font-semibold tracking-tight sm:text-3xl'>{title}</h1>
          {description && <div className='mt-2 text-sm leading-relaxed text-muted-foreground'>{description}</div>}
        </div>
        {children}
        {rightFooter && <div className='mt-3 border-t pt-4'>{rightFooter}</div>}
      </section>
    </div>
  );
}
