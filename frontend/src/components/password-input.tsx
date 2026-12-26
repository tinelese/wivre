import * as React from 'react';
import { IconEye, IconEyeOff } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Input } from './ui/input';
import { cn } from '@/lib/utils';
import { Button } from './ui/button';

type PasswordInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>;

const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(({ className, disabled, ...props }, ref) => {
  const { t } = useTranslation();
  const [showPassword, setShowPassword] = React.useState(false);
  return (
    <div className='relative min-w-0'>
      <Input
        type={showPassword ? 'text' : 'password'}
        className={cn('h-11 rounded-xl pe-12', className)}
        ref={ref}
        disabled={disabled}
        {...props}
      />
      <Button
        type='button'
        size='icon'
        variant='ghost'
        disabled={disabled}
        aria-label={t(showPassword ? 'wivre.hidePassword' : 'wivre.showPassword')}
        aria-pressed={showPassword}
        className='text-muted-foreground absolute top-1/2 right-0 size-11 -translate-y-1/2 rounded-full'
        onClick={() => setShowPassword((prev) => !prev)}
      >
        {showPassword ? <IconEye size={18} /> : <IconEyeOff size={18} />}
      </Button>
    </div>
  );
});
PasswordInput.displayName = 'PasswordInput';

export { PasswordInput };
