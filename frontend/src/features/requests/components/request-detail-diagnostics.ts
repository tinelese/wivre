import type { RequestExecution } from '../data';

const secretHeader = /authorization|(?:^|[-_])auth(?:$|[-_])|cookie|secret|credential|session|signature|token|password|(?:^|[-_])key(?:$|[-_])|api[-_]?key/i;

export function safeDiagnosticText(text: string): string {
  return text
    .replace(/\b(Bearer|Basic)\s+[\w+./~=-]+/gi, '$1 ••••')
    .replace(/\b(?:sk|rk|wk|wvr)-[a-z0-9_-]{8,}/gi, '••••')
    .replace(/(https?:\/\/)[^\s/@"']+@/gi, '$1••••@')
    .replace(/(https?:\/\/[^\s?"'#]+)[?#][^\s"']+/gi, '$1')
    .replace(/((?:api[_-]?key|password|secret|credential|token|authorization|cookie|signature)["']?\s*[:=]\s*["']?)[^'"&\s,;]+/gi, '$1••••');
}

function field(value: unknown, key: string): unknown {
  return value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined;
}

function statusCode(value: unknown) {
  const numeric = typeof value === 'string' && /^\d{3}$/.test(value) ? Number(value) : value;
  return typeof numeric === 'number' && Number.isInteger(numeric) && numeric >= 100 && numeric < 600 ? numeric : undefined;
}

export function summarizeRequestError(body: unknown, execution?: Partial<RequestExecution> | null) {
  const error = field(body, 'error') ?? field(field(body, 'response'), 'error');
  const kind = field(error, 'type');
  const quota = kind === 'quota_routing_error';
  const raw = field(error, 'code') ?? field(body, 'error_code') ?? kind;
  const code = (typeof raw === 'string' || typeof raw === 'number') && /^[a-zA-Z0-9_.-]{1,128}$/.test(String(raw))
    ? safeDiagnosticText(String(raw)) : undefined;
  const status = statusCode(field(body, 'status_code')) ?? statusCode(field(error, 'status_code'))
    ?? statusCode(field(body, 'status')) ?? (!quota ? statusCode(execution?.responseStatusCode) : undefined);
  const message = [field(error, 'message'), field(error, 'detail'), error, field(body, 'message'),
    field(body, 'detail'), !quota && execution?.errorMessage].find((value): value is string => typeof value === 'string' && !!value.trim());
  return { status, code, message: message ? safeDiagnosticText(message.slice(0, 1800).trim()) : undefined, quota };
}

export function displayHeaders(headers: unknown) {
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) return undefined;
  const entries = Object.entries(headers);
  if (!entries.length) return undefined;
  const safeValue = (value: unknown) => typeof value === 'string' ? safeDiagnosticText(value) : '••••';
  return Object.fromEntries(entries.map(([key, value]) => [
    key,
    secretHeader.test(key) ? '••••' : Array.isArray(value) ? value.map(safeValue) : safeValue(value),
  ]));
}

// The storage layer uses an empty object when a payload was not retained.
// A JSON scalar such as zero or false can be a valid recorded response.
export function hasPayload(value: unknown) {
  if (Array.isArray(value)) return value.length > 0;
  return value != null && value !== '' && (typeof value !== 'object' || Object.keys(value).length > 0);
}

export function endpointForDisplay(value?: string | null, base = false) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (!['https:', 'http:', 'ws:', 'wss:'].includes(url.protocol)) return undefined;
    const marker = base && value.endsWith('##') ? '##' : base && value.endsWith('#') ? '#' : '';
    const params = new URLSearchParams();
    if (!base) {
      for (const key of ['api-version', 'alt']) {
        const param = url.searchParams.get(key);
        if (param && /^[a-z0-9.-]+$/i.test(param)) params.set(key, param);
      }
    }
    return safeDiagnosticText(url.origin + url.pathname) + (params.size ? '?' + params.toString() : '') + marker;
  } catch {
    return undefined;
  }
}
