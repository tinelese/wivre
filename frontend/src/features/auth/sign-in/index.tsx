// 职责: 渲染登录页并提供 API key 自助用量入口。
// 关联文件:
//   frontend/src/routes/(auth)/sign-in.tsx
//   frontend/src/features/apikeys/self-usage/index.tsx
//   frontend/src/locales/en/apikeys.json
//   frontend/src/locales/zh-CN/apikeys.json
// 遵循的 Rules:
//   .agents/rules/frontend-general.md
import { Link, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import AuthLayout from '../auth-layout';
import TwoColumnAuth from '../components/two-column-auth';
import AnimatedLineBackground from './components/animated-line-background';
import { UserAuthForm } from './components/user-auth-form';

export default function SignIn() {
  const { t } = useTranslation();
  const { redirect } = useSearch({ from: '/(auth)/sign-in' });

  return (
    <AuthLayout>
      <div data-testid='sign-in-animation-layer'>
        <AnimatedLineBackground key='optimized-layout' />
      </div>
      <TwoColumnAuth
        title={t('auth.signIn.title')}
        description={t('auth.signIn.subtitle')}
        rightFooter={<p className='text-xs leading-relaxed text-muted-foreground sm:text-sm'>{t('auth.signIn.footer.agreement')}</p>}
      >
        <div className='space-y-4'>
          <UserAuthForm redirect={redirect} />
          <p className='flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm'>
            <Link to='/forgot-password' className='inline-flex min-h-12 items-center text-muted-foreground underline-offset-4 hover:underline'>
              {t('wivre.recovery')}
            </Link>
            <Link to='/api-key-usage' className='inline-flex min-h-12 items-center text-primary underline-offset-4 hover:underline' data-testid='sign-in-api-key-usage-link'>
              {t('apiKeyUsage.form.submit')}
            </Link>
          </p>
        </div>
      </TwoColumnAuth>
    </AuthLayout>
  );
}
