import { WivreLogo } from '@/components/wivre-logo';
import { LanguageSwitch } from '@/components/language-switch';
import { ThemeSwitch } from '@/components/theme-switch';
import { GlassEdge } from '@/components/layout/glass-edge';
import './sign-in/login-styles.css';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className='wivre-auth'>
      <header className='wivre-auth-header wivre-glass'>
        <GlassEdge />
        <div className='flex items-center gap-2 font-semibold tracking-tight'>
          <WivreLogo className='size-9' aria-hidden='true' />
          <span className='text-xl'>Wivre</span>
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
