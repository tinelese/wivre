import { isAndroidWebView } from '../../../lib/browser-renderer.ts';
import { saveAndroidBackup } from '../../../lib/save-backup.ts';
import { escapeShellValue } from './curl-shell.ts';

const protocolHeaders = new Set(['accept', 'content-type', 'anthropic-version', 'anthropic-beta', 'openai-beta']);

// Logged headers can include arbitrary provider credentials, cookies or
// signed metadata. A replay preview needs only protocol negotiation headers.
export function safeRequestHeaders(headers: unknown): Record<string, string> {
  const safe: Record<string, string> = {};
  if (!headers || typeof headers !== 'object') return safe;
  for (const [name, raw] of Object.entries(headers)) {
    if (!protocolHeaders.has(name.toLowerCase())) continue;
    const value = Array.isArray(raw) ? raw.join(', ') : raw;
    if (typeof value === 'string' && value && !/[\r\n]/.test(value)) safe[name] = value;
  }
  return safe;
}

// Work only on the generator's final, shell-quoted JSON data argument.
// Never rewrite a nested stream option or text inside the conversation.
export function nonStreamingCurl(command: string): string | null {
  const marker = "  -d '";
  const start = command.indexOf(marker);
  if (start < 0 || !command.endsWith("'")) return null;
  const prefix = command.slice(0, start + marker.length);
  try {
    const payload = JSON.parse(command.slice(prefix.length, -1).replaceAll("'\\''", "'"));
    if (payload?.stream !== true) return null;
    delete payload.stream;
    return prefix + escapeShellValue(JSON.stringify(payload)) + "'";
  } catch {
    return null;
  }
}

type LogPort = Parameters<typeof saveAndroidBackup>[0];
type SaveResult = Awaited<ReturnType<typeof saveAndroidBackup>> | 'tooLarge';
const androidLimit = 64 * 1024 * 1024;

// Serialize the original GraphQL field on demand. Search, collapsed text,
// pagination and other display settings must never affect file contents.
export async function saveRequestJson(body: unknown, filename: string): Promise<SaveResult> {
  const text = JSON.stringify(body);
  if (text === undefined) throw new Error('Missing request log data');
  if (isAndroidWebView(navigator.userAgent)) {
    const port = (window as Window & { WivreRequestLog?: LogPort }).WivreRequestLog;
    if (!port?.postMessage) return 'unavailable';
    if (text.length > androidLimit) return 'tooLarge';
    // The native log port is separate from the backup port. Both use the
    // same acknowledged, surrogate-safe chunk protocol and readback check.
    return saveAndroidBackup(port, text);
  }

  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
  try {
    link.href = url;
    link.download = filename.replace(/\.json$/i, '').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 128) + '.json';
    document.body.appendChild(link);
    link.click();
    return 'requested';
  } finally {
    link.remove();
    // Immediate revocation can cancel a browser's pending large-file save.
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
