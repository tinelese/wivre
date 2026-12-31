import { nanoid } from 'nanoid';
import { isAndroidWebView } from './browser-renderer.ts';

type SaveResult = 'cancelled' | 'saved' | 'requested' | 'unavailable' | 'unverified';
type BackupPort = {
  postMessage(value: string): void;
  onmessage: ((event: { data: string }) => void) | null;
};

const chunkSize = 32 * 1024;
const running = new WeakSet<BackupPort>();

// Acknowledge each chunk before sending another one. A successful response is
// valid only after the document provider has closed the file and read it back.
export function saveAndroidBackup(port: BackupPort, data: string): Promise<SaveResult> {
  if (running.has(port) || !data) return Promise.resolve('unverified');
  const id = nanoid(21) + ':';
  running.add(port);
  return new Promise(resolve => {
    let offset = 0;
    let finishing = false;
    let timer: ReturnType<typeof setTimeout>;
    function done(result: SaveResult) {
      clearTimeout(timer);
      port.onmessage = null;
      running.delete(port);
      if (result === 'unverified') {
        try {
          port.postMessage(id + 'X');
        } catch {
          // The native document or its page may already be gone.
        }
      }
      resolve(result);
    }
    function send(value: string, timeout = 90_000) {
      clearTimeout(timer);
      timer = setTimeout(() => done('unverified'), timeout);
      try {
        port.postMessage(id + value);
      } catch {
        done('unverified');
      }
    }
    port.onmessage = ({ data: reply }) => {
      if (typeof reply !== 'string' || !reply.startsWith(id)) return;
      const status = reply.slice(id.length);
      if (status === 'cancelled') return done('cancelled');
      if (finishing) return done(status === 'saved' ? 'saved' : 'unverified');
      if (status !== 'next') return done('unverified');
      if (offset === data.length) {
        finishing = true;
        return send('E');
      }
      let end = Math.min(offset + chunkSize, data.length);
      // The WebView serializes each string independently.
      const last = data.charCodeAt(end - 1);
      if (end < data.length && last >= 0xd800 && last <= 0xdbff) end--;
      const chunk = data.slice(offset, end);
      offset = end;
      send('D' + chunk);
    };
    send('B' + data.length, 300_000);
  });
}

export async function saveBackup(data: string): Promise<SaveResult> {
  if (isAndroidWebView(navigator.userAgent)) {
    const port = (window as Window & { WivreBackup?: BackupPort }).WivreBackup;
    if (!port?.postMessage) return 'unavailable';
    return saveAndroidBackup(port, data);
  }

  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = `wivre-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    document.body.appendChild(link);
    link.click();
    return 'requested';
  } finally {
    link.remove();
    // Give the browser time to resolve the Blob before revoking its URL.
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
