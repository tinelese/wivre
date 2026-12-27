import { HTMLAttributes } from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/password-input';
import { useSignIn, useOIDCProviders, useOIDCAuthorize } from '@/features/auth/data/auth';
import { LogIn } from 'lucide-react';

type UserAuthFormProps = HTMLAttributes<HTMLFormElement> & {
  redirect?: string;
};

// Create form schema with dynamic validation messages
const createFormSchema = (t: (key: string) => string) =>
  z.object({
    email: z
      .string()
      .trim()
      .min(1, { message: t('auth.signIn.validation.emailRequired') })
      .pipe(z.email({ message: t('auth.signIn.validation.emailInvalid') })),
    // Creation requirements must not lock out an existing account.
    password: z.string().min(1, { message: t('auth.signIn.validation.passwordRequired') }),
  });

export function UserAuthForm({ className, redirect, ...props }: UserAuthFormProps) {
  const { t } = useTranslation();
  const signInMutation = useSignIn(redirect);
  const { data: oidcProviders } = useOIDCProviders();
  const oidcAuthorizeMutation = useOIDCAuthorize(redirect);

  const formSchema = createFormSchema(t);
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  function onSubmit(data: z.infer<typeof formSchema>) {
    signInMutation.mutate(data);
  }

  const status = (signInMutation.error as { status?: number } | null)?.status;
  const failureKey = status === 401 ? 'access.credentials' : status === 0 ? 'access.offline' :
    status === 429 ? 'access.retry' : 'access.unavailable';
  const isPasswordLoginDisabled = oidcProviders?.some((p) => p.active && p.oidc_login_only);
  
  return (
    <Form {...form}>
      {!isPasswordLoginDisabled && (
        <form noValidate onSubmit={form.handleSubmit(onSubmit)} className={cn('grid gap-4', className)} {...props}>
          <FormField
            control={form.control}
            name='email'
            render={({ field }) => (
              <FormItem>
                <FormLabel className='text-sm font-medium text-foreground'>{t('auth.signIn.form.email.label')}</FormLabel>
                <FormControl>
                  <Input
                    type='email'
                    autoComplete='username'
                    placeholder={t('auth.signIn.form.email.placeholder')}
                    className='bg-background/75 h-12 rounded-xl text-base md:text-sm'
                    data-testid='sign-in-email'
                    {...field}
                  />
                </FormControl>
                <FormMessage className='text-red-600' />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name='password'
            render={({ field }) => (
              <FormItem className='relative'>
                <FormLabel className='text-sm font-medium text-foreground'>{t('auth.signIn.form.password.label')}</FormLabel>
                <FormControl>
                  <PasswordInput
                    autoComplete='current-password'
                    placeholder={t('auth.signIn.form.password.placeholder')}
                    className='bg-background/75 h-12 rounded-xl text-base md:text-sm'
                    data-testid='sign-in-password'
                    {...field}
                  />
                </FormControl>
                <FormMessage className='text-red-600' />
              </FormItem>
            )}
          />

          {signInMutation.isError && (
            <div role='alert' data-testid='sign-in-error' className='flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm leading-relaxed'>
              <AlertCircle className='mt-0.5 size-4 shrink-0 text-destructive' aria-hidden='true' />
              {t(failureKey)}
            </div>
          )}
          <Button
            type='submit'
            className='mt-1 h-12 w-full rounded-xl font-semibold'
            disabled={signInMutation.isPending}
            data-testid='sign-in-submit'
          >
            {signInMutation.isPending ? (
              <div className='flex items-center justify-center gap-2'>
                <div className='h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white'></div>
                {t('auth.signIn.form.signingIn')}
              </div>
            ) : (
              t('auth.signIn.form.signInButton')
            )}
          </Button>
        </form>
      )}
        
        {oidcProviders && oidcProviders.length > 0 && (
          <div className={cn(!isPasswordLoginDisabled && 'mt-6')}>
            {!isPasswordLoginDisabled && (
              <div className='relative'>
                <div className='absolute inset-0 flex items-center'>
                  <span className='w-full border-t border-border' />
                </div>
                <div className='relative flex justify-center text-xs uppercase'>
                  <span className='bg-card px-2 text-muted-foreground'>{t('auth.signIn.oidc.divider')}</span>
                </div>
              </div>
            )}

            <div className={cn(oidcProviders.length > 0 && !isPasswordLoginDisabled && 'mt-6', 'grid gap-2')}>
              {oidcProviders.map((provider) => {
                const isInactive = provider.active === false;
                const providerId = provider.id || provider.name;
                const providerLabel = provider.display_name || provider.name;

                return (
                  <Button
                    key={providerId}
                    type='button'
                    variant='outline'
                    className={cn(
                      'h-auto w-full border-border py-3 disabled:opacity-50',
                      isInactive && 'border-2 border-destructive'
                    )}
                    style={
                      provider.button_color
                        ? {
                            backgroundColor: provider.button_color,
                            color: '#ffffff',
                            borderColor: isInactive ? 'var(--destructive)' : provider.button_color,
                          }
                        : undefined
                    }
                    disabled={oidcAuthorizeMutation.isPending}
                    onClick={() => oidcAuthorizeMutation.mutate(providerId)}
                    title={isInactive ? t('common.status.inactiveRetry') : undefined}
                  >
                    {oidcAuthorizeMutation.isPending && oidcAuthorizeMutation.variables === providerId ? (
                      <div className='mr-2 h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current'></div>
                    ) : provider.icon_url ? (
                      <img src={provider.icon_url} alt={providerLabel} className='mr-2 h-4 w-4 object-contain' />
                    ) : (
                      <LogIn className='mr-2 h-4 w-4' />
                    )}
                    <span className='flex min-w-0 flex-col items-center'>
                      <span className='truncate'>{providerLabel}</span>
                      {isInactive && <span className='text-xs font-medium text-current/85'>{t('common.status.inactiveRetry')}</span>}
                    </span>
                  </Button>
                );
              })}
            </div>
          </div>
        )}

    </Form>
  );
}
