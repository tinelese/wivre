import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Server } from 'lucide-react';
import { getBasePath } from '@/lib/app-path';
import { WivreLogo } from '@/components/wivre-logo';

type GatewayAccessProps = {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: string;
};

export default function GatewayAccess({ title, description, children, footer, maxWidth = 'max-w-[31rem]' }: GatewayAccessProps) {
  const { t } = useTranslation();
  return (
    <section id='auth-card-wrapper' data-testid='auth-card-wrapper' className={'wivre-auth-form ' + maxWidth}>
      <div className='wivre-access-title'>
        <WivreLogo aria-hidden='true' className='size-14 shrink-0' />
        <div className='min-w-0'>
          <h1>{title}</h1>
          <div className='wivre-access-host'>
            <Server aria-hidden='true' />
            <span className='sr-only'>{t('access.gateway')}</span>
            <bdi dir='ltr'>{location.host + getBasePath()}</bdi>
          </div>
        </div>
      </div>
      {description && <div className='wivre-access-description'>{description}</div>}
      {children}
      {footer && <div className='wivre-access-footer'>{footer}</div>}
    </section>
  );
}
