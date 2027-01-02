// A presentation hint from the embedded window. It grants no privileges.
// The host intercepts a user click and owns every control in the resulting panel.
type EmbeddedWindow = Pick<Window, 'location' | 'navigator'> & {
  __WIVRE_VIEW__?: boolean;
  __WIVRE_LOCALE__?: string;
  __WIVRE_LAN__?: boolean;
  __WIVRE_LAN_STATE__?: string;
};

export function deviceLANState(host: EmbeddedWindow) {
  const { hostname, origin, protocol } = host.location;
  if (protocol !== 'http:' || typeof host.__WIVRE_LAN__ !== 'boolean') return;
  const desktop = host.__WIVRE_VIEW__ && host.__WIVRE_LOCALE__ &&
    (hostname === 'localhost' || hostname === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(hostname));
  const android = origin === 'http://127.0.0.1:18090' && /\bWivreLocal\/1\b/.test(host.navigator.userAgent);
  if (desktop || android) return host.__WIVRE_LAN__;
}

export function deviceLANStatus(host: EmbeddedWindow) {
  const shared = deviceLANState(host);
  if (shared === undefined) return;
  const status = host.__WIVRE_LAN_STATE__;
  if (status === 'starting' || status === 'failed' || status === 'interrupted') return status;
  return shared ? 'on' : 'off';
}

export function observeDeviceLAN(notify: () => void) {
  window.addEventListener('wivre:lan', notify);
  return () => window.removeEventListener('wivre:lan', notify);
}
