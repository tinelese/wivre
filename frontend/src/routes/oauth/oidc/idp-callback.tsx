import { useEffect, useRef } from 'react';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { consumeOIDCRedirect } from '@/lib/auth-redirect';
import AuthLayout from '@/features/auth/auth-layout';
import TwoColumnAuth from '@/features/auth/components/two-column-auth';
import { useOIDCExchange } from '@/features/auth/data/auth';

export const Route = createFileRoute('/oauth/oidc/idp-callback')({
  component: OIDCCallback,
  validateSearch: (search: Record<string, unknown>) => {
    return {
      code: (search.code as string) || '',
      error: search.error as string | undefined,
    };
  },
});

function OIDCCallback() {
  const { t } = useTranslation();
  const { code, error } = Route.useSearch();
  const navigate = useNavigate();
  const exchangeMutation = useOIDCExchange();
  const hasAttemptedRef = useRef(false);

  useEffect(() => {
    // Prevent strict mode double-firing
    if (hasAttemptedRef.current) return;
    hasAttemptedRef.current = true;

    if (error || !code) {
      toast.error(t(error ? 'wivre.signInCancelled' : 'wivre.signInMissing'));
      navigate({ to: '/sign-in', search: { redirect: consumeOIDCRedirect() }, replace: true });
      return;
    }
    exchangeMutation.mutate(code);
  }, [code, error, navigate, exchangeMutation, t]);

  return (
    <AuthLayout>
      <TwoColumnAuth title={t('wivre.signInFinishing')}>
        <div role='status' className='text-muted-foreground flex items-center justify-center gap-3 text-sm'>
          <Loader2 aria-hidden className='text-primary size-6 shrink-0 animate-spin motion-reduce:animate-none' />
          <span>{t('wivre.signInVerifying')}</span>
        </div>
      </TwoColumnAuth>
    </AuthLayout>
  );
}
