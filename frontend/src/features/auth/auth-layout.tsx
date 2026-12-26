import { WivreLogo } from '@/components/wivre-logo';
import { LanguageSwitch } from '@/components/language-switch';
import './sign-in/login-styles.css';

interface Props {
  children: React.ReactNode;
}

export default function AuthLayout({ children }: Props) {
  return (
    <div className='wivre-auth relative isolate min-h-dvh overflow-hidden text-foreground'>
      <nav className='absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-4 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-9'>
        <div className='flex items-center gap-2.5 lg:text-white'>
          <WivreLogo className='size-9' />
          <span className='text-2xl font-semibold tracking-tight'>Wivre</span>
        </div>
        <LanguageSwitch />
      </nav>
      <main className='relative min-h-dvh'>{children}</main>
    </div>
  );
}
