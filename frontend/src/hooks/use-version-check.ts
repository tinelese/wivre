import { createElement, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { graphqlRequest } from '@/gql/graphql';
import { useAuthStore } from '@/stores/authStore';
import { useExperience } from '@/stores/experience';
import { instanceKey } from '@/lib/app-path';
import { desktopUpdateLink, releasePage, releaseTarget } from '@/lib/releases';
import i18n from '@/lib/i18n';
import { CHECK_FOR_UPDATE_QUERY, type VersionCheck } from '@/features/system/data/system';

const day = 24 * 60 * 60 * 1000;

function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* private session */ }
}

// A passive check belongs to the signed-in owner and the track selected on
// entry. Changing the filter in Settings must not make a network request.
export function useVersionCheck() {
  const user = useAuthStore(state => state.auth.user);
  const automatic = useExperience(state => state.checkUpdates);
  const includeBeta = useExperience(state => state.includeBeta);
  const [entryTrack] = useState(includeBeta);
  const active = !!user?.isOwner && automatic && entryTrack === includeBeta;
  const key = instanceKey(`updates:${user?.id}:${entryTrack ? 'beta' : 'stable'}`);
  const timestamp = key + ':checked';
  const dismissed = key + ':shown';

  const { data } = useQuery({
    queryKey: [key],
    enabled: active,
    queryFn: async () => {
      const elapsed = Date.now() - Number(read(timestamp));
      if (elapsed >= 0 && elapsed < day) return null;
      const response = await graphqlRequest<{ checkForUpdate: VersionCheck }>(CHECK_FOR_UPDATE_QUERY, { includeBeta: entryTrack });
      remember(timestamp, String(Date.now()));
      return response.checkForUpdate;
    },
    retry: false,
    staleTime: day,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    if (!active || !data?.hasUpdate || !data.latestVersion || read(dismissed) === data.latestVersion) return;
    const tag = data.latestVersion;
    const nativeLink = desktopUpdateLink(entryTrack);
    toast.info(i18n.t('system.about.updateCheck.newVersionAvailable'), {
      id: key + ':' + tag,
      description: tag,
      duration: 10000,
      action: createElement('a', {
        href: nativeLink ?? releasePage(tag),
        target: releaseTarget(),
        rel: 'noopener noreferrer',
        className: 'inline-flex min-h-11 items-center underline underline-offset-4',
      }, i18n.t(nativeLink ? 'system.about.updateCheck.updateDesktop' : 'system.about.updateCheck.viewRelease')),
    });
    remember(dismissed, tag);
  }, [active, data, dismissed, entryTrack, key]);
}
