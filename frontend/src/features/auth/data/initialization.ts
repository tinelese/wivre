import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { toast } from 'sonner';
import { systemApi } from '@/lib/api-client';
import i18n from '@/lib/i18n';

export interface SystemStatus {
  isInitialized: boolean;
  desktopBrowser?: boolean;
  setupCodeRequired?: boolean;
}

export interface InitializeSystemInput {
  setupCode?: string;
  ownerEmail: string;
  ownerPassword: string;
  ownerFirstName: string;
  ownerLastName: string;
  brandName: string;
  preferLanguage?: string;
}

export interface InitializeSystemPayload {
  success: boolean;
  message: string;
}

export function useSystemStatus() {
  return useQuery({
    queryKey: ['systemStatus'],
    queryFn: async (): Promise<SystemStatus> => {
      return await systemApi.getStatus();
    },
    retry: 1, // Allow one retry to handle network hiccups on first load
    retryDelay: 500, // Wait 500ms before retry
    refetchOnWindowFocus: false,
    staleTime: 5 * 60 * 1000, // Consider data fresh for 5 minutes
  });
}

export function useInitializeSystem() {
  const router = useRouter();
  const cache = useQueryClient();

  return useMutation({
    mutationFn: async (input: InitializeSystemInput): Promise<InitializeSystemPayload> => {
      return await systemApi.initialize(input);
    },
    onSuccess: (data) => {
      if (data.success) {
        toast.success(data.message);

        // 初始化成功后跳转到登录页面
        cache.setQueryData<SystemStatus>(['systemStatus'], { isInitialized: true });
        void router.navigate({ to: '/sign-in', replace: true });
      } else {
        toast.error(data.message);
      }
    },
    onError: (error: any) => {
      if (error.status === 403 && error.message === 'Invalid setup code') {
        toast.error(i18n.t('initialization.form.invalidSetupCode'));
        return;
      }
      const errorMessage = error.message || i18n.t('common.errors.initializationFailed');
      toast.error(errorMessage);
    },
  });
}
