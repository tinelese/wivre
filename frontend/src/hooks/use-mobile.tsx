import { useCallback, useSyncExternalStore } from 'react';

export const MOBILE_BREAKPOINT = 768;

const desktopOnServer = () => false;

// Subscribe to CSS pixels. Rotation, browser zoom and split-screen can change
// the usable width without changing the hardware or the device pixel ratio.
export function useMediaMatch(query: string) {
  const subscribe = useCallback((update: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, desktopOnServer);
}

export function useIsMobile() {
  return useMediaMatch(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
}
