import { appPath } from './app-path';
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

type DesktopUpdateHost = Pick<Window, 'location'> & {
  __WIVRE_VIEW__?: boolean;
  __WIVRE_LOCALE__?: string;
  __WIVRE_UPDATE__?: boolean;
};

// These are navigation signals intercepted by the signed-in local shell.
// The native updater chooses the release independently. No path, version,
// process command or download address is accepted from the web interface.
export function desktopUpdateLink(includeBeta: boolean, host: DesktopUpdateHost = window): string | undefined {
  if (host.__WIVRE_UPDATE__ !== true || !host.__WIVRE_VIEW__ || !host.__WIVRE_LOCALE__) return;
  const { hostname, protocol } = host.location;
  if (protocol !== 'http:' || !(hostname === 'localhost' || hostname === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(hostname))) return;
  return appPath(includeBeta ? '/device-update-beta' : '/device-update');
}
