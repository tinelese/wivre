import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import AuthLayout from '../auth-layout';
import GatewayAccess from '../components/gateway-access';
import { SignUpForm } from './components/sign-up-form';

export default function SignUp() {
  const { t } = useTranslation();

  return (
    <AuthLayout>
      <GatewayAccess
        title={t('users.invitation.registrationTitle')}
        description={
          <>
            {t('users.invitation.registrationDescription')}{' '}
            <Link to='/sign-in' className='font-medium text-foreground underline underline-offset-4 hover:text-foreground'>
              {t('users.invitation.signIn')}
            </Link>
          </>
        }
        footer={<p className='text-sm text-muted-foreground'>{t('auth.signIn.footer.agreement')}</p>}
        maxWidth='max-w-xl'
      >
        <SignUpForm />
      </GatewayAccess>
    </AuthLayout>
  );
}
