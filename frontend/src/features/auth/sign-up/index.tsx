import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import AuthLayout from '../auth-layout';
import TwoColumnAuth from '../components/two-column-auth';
import AnimatedLineBackground from '../sign-in/components/animated-line-background';
import { SignUpForm } from './components/sign-up-form';

export default function SignUp() {
  const { t } = useTranslation();

  return (
    <AuthLayout>
      <AnimatedLineBackground key='invitation-registration' />
      <TwoColumnAuth
        title={t('users.invitation.registrationTitle')}
        description={
          <>
            {t('users.invitation.registrationDescription')}{' '}
            <Link to='/sign-in' className='font-medium text-foreground underline underline-offset-4 hover:text-foreground'>
              {t('users.invitation.signIn')}
            </Link>
          </>
        }
        rightFooter={<p className='text-sm text-muted-foreground'>{t('auth.signIn.footer.agreement')}</p>}
        rightMaxWidthClassName='max-w-xl'
      >
        <SignUpForm />
      </TwoColumnAuth>
    </AuthLayout>
  );
}
