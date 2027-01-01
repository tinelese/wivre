import { useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { graphqlRequest } from '@/gql/graphql';
import { UPDATE_ME_MUTATION } from '@/gql/users';
import { User, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { DraftGuard } from '@/features/system/components/draft-guard';
import { useMe } from '@/features/auth/data/auth';

type ProfileFormValues = {
  firstName: string;
  lastName: string;
  avatar?: string;
};

export default function ProfileForm() {
  const { t, i18n } = useTranslation();
  const fields = ['ko', 'ja', 'zh'].includes(i18n.language.split('-')[0]) ? (['lastName', 'firstName'] as const) : (['firstName', 'lastName'] as const);
  const [reading, setReading] = useState(false);
  const auth = useAuthStore((state) => state.auth);
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const avatarReaderRef = useRef<FileReader | null>(null);
  useEffect(() => () => {
    const reader = avatarReaderRef.current;
    avatarReaderRef.current = null;
    reader?.abort();
  }, []);

  const profileFormSchema = z.object({
    firstName: z
      .string()
      .trim()
      .min(1, {
        message: t('profile.form.validation.firstNameRequired'),
      })
      .max(50, {
        message: t('profile.form.validation.firstNameTooLong'),
      }),
    lastName: z
      .string()
      .trim()
      .min(1, {
        message: t('profile.form.validation.lastNameRequired'),
      })
      .max(50, {
        message: t('profile.form.validation.lastNameTooLong'),
      }),
    avatar: z.string().optional(),
  });

  // Get current user data
  const { data: currentUser, isLoading, refetch } = useMe();

  const saved = useMemo(() => ({
    firstName: currentUser?.firstName ?? '',
    lastName: currentUser?.lastName ?? '',
    avatar: currentUser?.avatar ?? '',
  }), [currentUser?.firstName, currentUser?.lastName, currentUser?.avatar]);

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: saved,
    mode: 'onChange',
  });
  const { reset } = form;
  useEffect(() => {
    // Preserve edits only on a background refresh. The Revert button and
    // successful saves must always replace the local values.
    reset(saved, { keepDirtyValues: true });
  }, [reset, saved]);

  // Mutation for updating user profile
  const updateProfileMutation = useMutation({
    mutationFn: async (data: ProfileFormValues) => {
      const response = (await graphqlRequest(UPDATE_ME_MUTATION, {
        input: {
          firstName: data.firstName,
          lastName: data.lastName,
          avatar: data.avatar,
        },
      })) as { updateMe: ProfileFormValues };
      return response.updateMe;
    },
    onSuccess: (updatedUser) => {
      // Update the auth store with new user data
      auth.setUser({
        ...auth.user!,
        firstName: updatedUser.firstName,
        lastName: updatedUser.lastName,
        avatar: updatedUser.avatar,
      });

      form.reset({
        firstName: updatedUser.firstName,
        lastName: updatedUser.lastName,
        avatar: updatedUser.avatar ?? '',
      });
      toast.success(t('profile.form.messages.updateSuccess'));
      return queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: () => {
      toast.error(t('common.errors.internalServerError'));
    },
  });

  const handleAvatarUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.currentTarget.value = '';
    avatarReaderRef.current?.abort();
    const reader = new FileReader();
    avatarReaderRef.current = reader;
    setReading(true);
    reader.onloadend = () => {
      if (avatarReaderRef.current !== reader) return;
      avatarReaderRef.current = null;
      setReading(false);
      if (typeof reader.result === 'string') {
        form.setValue('avatar', reader.result, { shouldDirty: true });
      } else {
        toast.error(t('common.errors.loadFailed'));
      }
    };
    reader.readAsDataURL(file);
  };

  if (isLoading) return <p role='status'>{t('common.loading')}</p>;
  if (!currentUser) return <Button variant='outline' onClick={() => void refetch()}>
    {t('common.errors.loadFailed')} · {t('common.buttons.retry')}
  </Button>;

  const changed = form.formState.isDirty;
  const saving = updateProfileMutation.isPending;
  return (
    <Form {...form}>
      <DraftGuard dirty={changed || reading} />
      <form onSubmit={form.handleSubmit(data => {
        if (changed && !reading && !saving) updateProfileMutation.mutate(data);
      })} className='wivre-profile'>
        <FormField control={form.control} name='avatar' render={({ field }) => (
          <div className='wivre-profile-summary'>
            <Avatar className='size-16 shrink-0'>
              <AvatarImage src={field.value} alt={t('profile.form.fields.avatar.label')} />
              <AvatarFallback><User className='size-8' aria-hidden /></AvatarFallback>
            </Avatar>
            <div className='min-w-0'>
              <p dir='ltr' className='select-text font-medium'>{currentUser.email}</p>
              <p className='text-muted-foreground'>{t('profile.form.fields.avatar.description')}</p>
            </div>
            <Button type='button' variant='outline' size='sm' onClick={() => fileInputRef.current?.click()} disabled={saving}>
              <Upload aria-hidden />
              {t('profile.form.fields.avatar.upload')}
            </Button>
            <input ref={fileInputRef} type='file' accept='image/*' onChange={handleAvatarUpload} hidden data-testid='avatar-upload'
              aria-label={t('profile.form.fields.avatar.upload')} />
          </div>
        )} />
        <div className='wivre-profile-names'>
          {fields.map(name => <FormField key={name} control={form.control} name={name} render={({ field }) => (
            <FormItem className='min-w-0'>
              <FormLabel>{t('profile.form.fields.' + name + '.label')}</FormLabel>
              <FormControl>
                <Input autoComplete={name === 'firstName' ? 'given-name' : 'family-name'}
                  placeholder={t('profile.form.fields.' + name + '.placeholder')} {...field} disabled={saving} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )} />)}
        </div>
        {(changed || reading) && <div className='wivre-settings-save flex flex-wrap justify-end'>
          <Button type='button' variant='outline' disabled={saving} onClick={() => {
            const reader = avatarReaderRef.current;
            avatarReaderRef.current = null;
            reader?.abort();
            setReading(false);
            reset(saved);
          }}>{t('system.general.revert')}</Button>
          <Button type='submit' disabled={saving || reading || !changed}>
            {t(saving ? 'system.buttons.saving' : 'common.buttons.save')}
          </Button>
        </div>}
      </form>
    </Form>
  );
}
