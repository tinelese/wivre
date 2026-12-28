import { useId, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Moon, SlidersHorizontal, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/context/theme-context';
import { useAuthStore } from '@/stores/authStore';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import './theme-switch.css';

const modes = ['light', 'dark', 'system'] as const;

export function ThemeChoices() {
  const { t } = useTranslation();
  const group = useId();
  const { theme, setTheme } = useTheme();
  return (
    <fieldset className='wivre-theme-choices'>
      <legend className='sr-only'>{t('theme.toggle')}</legend>
      {modes.map((mode) => (
        <label key={mode} data-sample={mode}>
          <span className='wivre-theme-sample' aria-hidden>
            <i /><i /><i />
          </span>
          <span>
            <input type='radio' checked={theme === mode} value={mode} name={'appearance-' + group} onChange={() => setTheme(mode)} />
            {t('theme.' + mode)}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function ThemeSwitch() {
  const { t } = useTranslation();
  const signedIn = useAuthStore((state) => Boolean(state.auth.accessToken));
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant='ghost' size='icon' className='rounded-full' aria-label={t('theme.toggle')} title={t('theme.toggle')}>
          <Sun className='dark:hidden' aria-hidden />
          <Moon className='hidden dark:block' aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className='wivre-theme-picker' align='end' aria-label={t('theme.toggle')} collisionPadding={10}>
        <ThemeChoices />
        {signedIn && (
          <Button variant='ghost' className='mt-2 min-h-11 w-full' asChild>
            <Link to='/settings/appearance' onClick={() => setOpen(false)}><SlidersHorizontal aria-hidden />{t('wivre.theme')}</Link>
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
