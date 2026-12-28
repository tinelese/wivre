import { VolcanicFlow } from '@/components/volcanic-flow';
import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from '@/components/language-switch';
import { ThemeSwitch } from '@/components/theme-switch';
import { GlassEdge } from '@/components/layout/glass-edge';
import './sign-in/login-styles.css';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className='wivre-auth'>
      <div className='wivre-entry-ridge'><VolcanicFlow /></div>
      <header className='wivre-auth-header wivre-glass'>
        <GlassEdge />
        <div className='flex items-center gap-2 font-semibold tracking-tight'>
          <span className='wivre-wordmark'>Wivre</span>
          <span className='wivre-gateway-label'>{t('access.brand')}</span>
        </div>
        <div className='wivre-native-drag-zone h-14 flex-1' aria-hidden='true' />
        <nav className='flex items-center gap-1'>
          <LanguageSwitch />
          <ThemeSwitch />
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}
