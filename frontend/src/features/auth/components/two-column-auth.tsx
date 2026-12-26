import type React from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import AutoRouterDiagram from '../sign-in/components/auto-router-diagram';

export interface TwoColumnAuthProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  rightFooter?: React.ReactNode;
  rightMaxWidthClassName?: string; // e.g. 'max-w-md'
}

/**
 * TwoColumnAuth
 * Reusable left/right layout used by Sign-In and Initialization pages.
 * Left panel: shared Wivre brand section and diagram.
 * Right panel: gradient background with a Card shell for page-specific forms.
 */
export default function TwoColumnAuth({
  title,
  description,
  children,
  rightFooter,
  rightMaxWidthClassName = 'max-w-md',
}: TwoColumnAuthProps) {
  const { t } = useTranslation();
  return (
    <div className='relative grid min-h-dvh lg:grid-cols-2'>
      <section className='wivre-auth-brand relative hidden items-center justify-center overflow-hidden px-12 pt-24 pb-12 text-white lg:flex'>
        <div className='relative z-10 w-full max-w-lg'>
          <p className='mb-4 text-lg font-medium text-red-100'>{t('auth.brand.title')}</p>
          <h2 className='text-6xl font-semibold tracking-tight'>Wivre</h2>
          <p className='mt-5 max-w-md text-lg leading-relaxed text-stone-200'>{t('auth.brand.description')}</p>
          <div className='mt-6'><AutoRouterDiagram /></div>
        </div>
      </section>
      <section className='relative flex items-center justify-center pt-[max(5rem,calc(4.5rem+env(safe-area-inset-top)))] pb-[max(2rem,env(safe-area-inset-bottom))]'>
        <div id='auth-card-wrapper' data-testid='auth-card-wrapper' className={'relative w-full px-4 sm:px-8 ' + rightMaxWidthClassName}>
          <Card className='animate-fade-in-up gap-5 py-7 sm:py-9'>
            <CardHeader className='px-5 text-center sm:px-8'>
              <CardTitle className='text-2xl font-semibold tracking-tight sm:text-3xl'>{title}</CardTitle>
              {description && <CardDescription className='text-sm leading-relaxed'>{description}</CardDescription>}
            </CardHeader>
            <CardContent className='px-5 sm:px-8'>{children}</CardContent>
          </Card>
          {rightFooter && <div className='mt-6 px-4 text-center'>{rightFooter}</div>}
        </div>
      </section>
    </div>
  );
}
