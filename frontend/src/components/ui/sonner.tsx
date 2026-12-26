import { useExperience } from '@/stores/experience';
'use client';

import { useTheme } from '@/context/theme-context';
import { Toaster as Sonner, ToasterProps } from 'sonner';

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = 'system' } = useTheme();
  const longMessages = useExperience(state => state.longMessages);

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      className='toaster group pointer-events-auto'
      closeButton
      position='bottom-center'
      mobileOffset={{bottom:'calc(5.25rem + env(safe-area-inset-bottom))'}}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
        } as React.CSSProperties
      }
      {...props}
      duration={longMessages ? 8000 : props.duration}
    />
  );
};

export { Toaster };
