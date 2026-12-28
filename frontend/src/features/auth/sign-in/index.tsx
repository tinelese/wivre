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
import GatewayAccess from '../components/gateway-access';
import { Monitor, ChartNoAxesColumn, CircleHelp } from 'lucide-react';
import { useSystemStatus } from '../data/initialization';
import { UserAuthForm } from './components/user-auth-form';

export default function SignIn() {
  const { t } = useTranslation();
  const { data: status } = useSystemStatus();
  const { redirect } = useSearch({ from: '/(auth)/sign-in' });

  return (
    <AuthLayout>
      <GatewayAccess
        title={t('access.login')}
        description={status?.desktopBrowser ? undefined : t('access.account')}
        footer={<p className='text-xs leading-relaxed text-muted-foreground sm:text-sm'>{t('auth.signIn.footer.agreement')}</p>}
      >
        <div className='space-y-4'>
          {status?.desktopBrowser && (
            <section data-testid='browser-login-guide' className='wivre-local-signin'>
              <h2 className='flex items-center gap-2 text-sm font-semibold'>
                <Monitor className='size-4' aria-hidden='true' />{t('access.desktop')}
              </h2>
              <ol>
                <li>{t('access.tray')}</li>
                <li>{t('access.trayLogin')}</li>
              </ol>
            </section>
          )}
          {status?.desktopBrowser && <p className='wivre-member-signin'>{t('access.members')}</p>}
          <UserAuthForm redirect={redirect} />
          <div className='wivre-access-links'>
            <Link to='/forgot-password'>
              <CircleHelp aria-hidden='true' />{t('wivre.recovery')}
            </Link>
            <Link to='/api-key-usage' data-testid='sign-in-api-key-usage-link'>
              <ChartNoAxesColumn aria-hidden='true' />{t('apiKeyUsage.form.submit')}
            </Link>
          </div>
        </div>
      </GatewayAccess>
    </AuthLayout>
  );
}
