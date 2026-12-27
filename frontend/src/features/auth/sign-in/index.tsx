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
import { Monitor } from 'lucide-react';
import { useSystemStatus } from '../data/initialization';
import { UserAuthForm } from './components/user-auth-form';

export default function SignIn() {
  const { t } = useTranslation();
  const { data: status } = useSystemStatus();
  const { redirect } = useSearch({ from: '/(auth)/sign-in' });

  return (
    <AuthLayout>
      <TwoColumnAuth
        title={t('access.login')}
        description={status?.desktopBrowser ? undefined : t('access.account')}
        rightFooter={<p className='text-xs leading-relaxed text-muted-foreground sm:text-sm'>{t('auth.signIn.footer.agreement')}</p>}
      >
        <div className='space-y-4'>
          {status?.desktopBrowser && (
            <section data-testid='browser-login-guide' className='rounded-2xl border border-primary/25 bg-accent/60 p-4'>
              <h2 className='flex items-center gap-2 text-sm font-semibold'>
                <Monitor className='size-4' aria-hidden='true' />{t('access.desktop')}
              </h2>
              <p className='mt-1.5 text-sm leading-relaxed'>{t('access.openBrowser')}</p>
            </section>
          )}
          <UserAuthForm redirect={redirect} />
          <p className='flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm'>
            <Link to='/forgot-password' className='inline-flex min-h-12 items-center text-foreground underline underline-offset-4 hover:underline'>
              {t('wivre.recovery')}
            </Link>
            <Link to='/api-key-usage' className='inline-flex min-h-12 items-center text-foreground underline underline-offset-4 hover:underline' data-testid='sign-in-api-key-usage-link'>
              {t('apiKeyUsage.form.submit')}
            </Link>
          </p>
        </div>
      </TwoColumnAuth>
    </AuthLayout>
  );
}
