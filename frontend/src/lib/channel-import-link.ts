import { appRoutePath } from './app-path';

// Read the encrypted packet before the router, auth redirect and visit history
// can copy it. Only keep it long enough for the current page to become ready.
const prefix = '#wivre-import=';
let pending: string | undefined;
let deadline: ReturnType<typeof setTimeout> | undefined;
const observers = new Set<() => void>();

export function decodeImportLink(value: string): string {
  if (!value || value.length > 24 * 1024 || !/^[\w-]+$/.test(value)) return '';
  try {
    const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    if (btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== value) return '';
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(raw, ch => ch.charCodeAt(0)));
    const doc = JSON.parse(text);
    // Unlike file import, a URL must carry the current format and no transfer code.
    if (!doc || doc.format !== 'wivre.channels' || Object.keys(doc).some(k => !['format', 'nonce', 'sealed', 'wrappedKey'].includes(k))) return '';
    for (const key of ['nonce', 'sealed', 'wrappedKey']) {
      if (key === 'wrappedKey' && !Object.hasOwn(doc, key)) continue;
      const part = doc[key];
      if (typeof part !== 'string' || !/^[\w-]+$/.test(part)) return '';
      const canonical = btoa(atob(part.replace(/-/g, '+').replace(/_/g, '/'))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      if (canonical !== part) return '';
    }
    return text;
  } catch {
    return '';
  }
}

function receiveImport() {
  const { pathname, search, hash, href } = window.location;
  if (!hash.startsWith(prefix) || !/^\/channels\/?$/.test(appRoutePath(pathname) ?? '')) return;
  window.history.replaceState(window.history.state, '', pathname + search);
  clearTimeout(deadline);
  pending = href.length <= 24 * 1024 && window.top === window && window.isSecureContext
    ? decodeImportLink(hash.slice(prefix.length)) : '';
  deadline = setTimeout(() => { pending = undefined; }, 120_000);
  observers.forEach(notify => notify());
}

export function listenForChannelImport(open: (text: string) => void) {
  const notify = () => {
    if (pending === undefined) return;
    const once = pending;
    pending = undefined;
    clearTimeout(deadline);
    open(once);
  };
  observers.add(notify);
  notify();
  return () => { observers.delete(notify); };
}

if (typeof window !== 'undefined') {
  receiveImport();
  window.addEventListener('hashchange', receiveImport);
  window.addEventListener('pagehide', () => { pending = undefined; clearTimeout(deadline); });
}
