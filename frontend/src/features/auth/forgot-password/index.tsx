import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import AuthLayout from '../auth-layout';
import GatewayAccess from '../components/gateway-access';

export default function ForgotPassword() {
  const { t } = useTranslation();
  return (
    <AuthLayout>
      <GatewayAccess title={t('wivre.recovery')} description={t('wivre.recoveryHint')}>
        <div className='space-y-4' data-testid='account-help'>
          <p className='rounded-2xl border bg-muted/60 p-4 text-sm leading-relaxed'>{t('wivre.localRecovery')}</p>
          <p className='rounded-2xl border bg-muted/60 p-4 text-sm leading-relaxed'>{t('wivre.oidcRecovery')}</p>
          <Button asChild className='h-12 w-full rounded-xl'>
            <Link to='/sign-in'>{t('wivre.backSignIn')}</Link>
          </Button>
        </div>
      </GatewayAccess>
    </AuthLayout>
  );
}
