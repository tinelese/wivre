import { HTMLAttributes } from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/password-input';
import { useInitializeSystem, useSystemStatus } from '@/features/auth/data/initialization';
import i18n from '@/lib/i18n';

type InitializationFormProps = HTMLAttributes<HTMLFormElement>;

// Create form schema factory to support i18n
const createFormSchema = (t: (key: string) => string, guarded: boolean) =>
  z.object({
    setupCode: guarded ? z.string().trim().min(1, t('initialization.form.setupCodeRequired')) : z.string().optional(),
    ownerEmail: z
      .string()
      .trim()
      .min(1, { message: t('initialization.form.validation.ownerEmailRequired') })
      .email({ message: t('initialization.form.validation.ownerEmailInvalid') }),
    ownerPassword: z
      .string()
      .min(1, {
        message: t('initialization.form.validation.ownerPasswordRequired'),
      })
      .min(8, {
        message: t('initialization.form.validation.ownerPasswordMinLength'),
      }),
    ownerFirstName: z.string().min(1, { message: t('initialization.form.validation.ownerFirstNameRequired') }),
    ownerLastName: z.string().min(1, { message: t('initialization.form.validation.ownerLastNameRequired') }),
    brandName: z.string().min(1, { message: t('initialization.form.validation.brandNameRequired') }),
  });

export function InitializationForm({ className, ...props }: InitializationFormProps) {
  const { t } = useTranslation();
  const initializeSystemMutation = useInitializeSystem();

  const { data: status } = useSystemStatus();
  const guarded = status?.setupCodeRequired === true;
  const formSchema = createFormSchema(t, guarded);
  type FormData = z.infer<typeof formSchema>;

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      setupCode: '',
      ownerEmail: '',
      ownerPassword: '',
      ownerFirstName: '',
      ownerLastName: '',
      brandName: 'Wivre',
    },
  });

  function onSubmit(data: FormData) {
    const input = {
      setupCode: guarded ? data.setupCode : undefined,
      ownerEmail: data.ownerEmail,
      ownerPassword: data.ownerPassword,
      ownerFirstName: data.ownerFirstName,
      ownerLastName: data.ownerLastName,
      brandName: data.brandName,
      preferLanguage: i18n.language,
    };
    initializeSystemMutation.mutate(input);
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className={cn('grid grid-cols-2 gap-4 [&>*:nth-child(n+3)]:col-span-2 max-[380px]:[&>*]:col-span-2', className)} {...props}>
        <FormField
          control={form.control}
          name='ownerFirstName'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('initialization.form.ownerFirstName')}</FormLabel>
              <FormControl>
                <Input placeholder={t('initialization.form.placeholders.ownerFirstName')} className='bg-background/75 h-12 rounded-xl text-base md:text-sm' {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name='ownerLastName'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('initialization.form.ownerLastName')}</FormLabel>
              <FormControl>
                <Input placeholder={t('initialization.form.placeholders.ownerLastName')} className='bg-background/75 h-12 rounded-xl text-base md:text-sm' {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name='ownerEmail'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('initialization.form.ownerEmail')}</FormLabel>
              <FormControl>
                <Input autoComplete="username" type="email" placeholder={t('initialization.form.placeholders.ownerEmail')} className='bg-background/75 h-12 rounded-xl text-base md:text-sm' {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name='ownerPassword'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('initialization.form.ownerPassword')}</FormLabel>
              <FormControl>
                <PasswordInput autoComplete="new-password" placeholder={t('initialization.form.placeholders.ownerPassword')} className='bg-background/75 h-12 rounded-xl text-base md:text-sm' {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name='brandName'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('initialization.form.brandName')}</FormLabel>
              <FormControl>
                <Input placeholder={t('initialization.form.placeholders.brandName')} className='bg-background/75 h-12 rounded-xl text-base md:text-sm' {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {guarded && (
          <FormField
            control={form.control}
            name='setupCode'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('initialization.form.setupCode')}</FormLabel>
                <FormControl>
                  <Input type='password' autoComplete='off' spellCheck={false} className='bg-background/75 h-12 rounded-xl text-base md:text-sm' {...field} />
                </FormControl>
                <p className='text-muted-foreground text-sm'>{t('initialization.form.setupCodeHelp')}</p>
                <FormMessage />
              </FormItem>
            )}
          />
        )}
        <Button
          type='submit'
          className='mt-2 h-12 w-full rounded-xl font-semibold'
          disabled={initializeSystemMutation.isPending}
        >
          {initializeSystemMutation.isPending ? t('initialization.form.submitting') : t('initialization.form.submit')}
        </Button>
      </form>
    </Form>
  );
}
