import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearch } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import ContentSection from '../components/content-section';
import ProfileForm from './profile-form';
import SecurityForm from '../security/security-form';
import OidcManagement from '../security/oidc-management';
import { useOIDCProviders } from '@/features/auth/data/auth';

export default function SettingsProfile() {
  const { t } = useTranslation();
  const { data: providers = [] } = useOIDCProviders();
  const search = useSearch({ from: '/_authenticated/settings/profile' });
  const queryClient = useQueryClient();

  useEffect(() => {
    if ((search as any).oidc_link === 'success') {
      toast.success(t('security.oidc.linkSuccess'));
      queryClient.invalidateQueries({ queryKey: ['oidc-providers'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
    }
  }, [search, queryClient, t]);

  return (
    <ContentSection title={t('wivre.setting.profile')} desc={t('profile.description')}>
      <div className='grid min-w-0 grid-cols-1 gap-4'>
        <ProfileForm />
        <details className='wivre-disclosure'>
          <summary>{t('security.title')}</summary>
          <SecurityForm />
        </details>
        {providers.length > 0 && (
          <details className='wivre-disclosure' open={search.oidc_link === 'success' || undefined}>
            <summary>{t('security.oidc.tab')}</summary>
            <OidcManagement providers={providers} />
          </details>
        )}
      </div>
    </ContentSection>
  );
}
