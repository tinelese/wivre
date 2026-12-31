import { isAndroidWebView } from './browser-renderer';

export const repository = 'https://github.com/tinelese/wivre';
export const releases = repository + '/releases';

// Construct links here, even for remote workspaces running an older gateway.
// The native shells ask for confirmation on user-initiated top-level links.
// Popups are reserved for OAuth. A regular browser should keep the app open.
export function releaseTarget(): '_self' | '_blank' {
  const native = window as Window & { __WIVRE_VIEW__?: boolean; __WIVRE_LOCALE__?: string };
  return native.__WIVRE_VIEW__ || native.__WIVRE_LOCALE__ || isAndroidWebView(navigator.userAgent) ? '_self' : '_blank';
}

export function releasePage(tag: string): string {
  return /^v\d+\.\d+\.\d+(?:-beta(?:\.?\d+)?)?$/i.test(tag) ? releases + '/tag/' + tag : releases;
}
