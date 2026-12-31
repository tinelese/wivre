// Credentials may follow a path change on the same service, never another
// account, host, port, protocol or channel type. Do not retain a raw URL
// (which may contain an access token) in the binding.
export function credentialTarget(type: string, mode: string, address?: string | null): string | null {
  if (!address || !type) return null;
  try {
    const url = new URL(address);
    if (!['https:', 'http:', 'wss:', 'ws:'].includes(url.protocol) || url.username || url.password) return null;
    return JSON.stringify([type, mode, url.origin]);
  } catch {
    return null;
  }
}

// The quota readers require an OAuth account. A key-backed Codex or
// Claude Code relay has the same channel type, but no account usage API.
export function supportsQuotaReserve(type: string, mode: string, savedOAuth: boolean, draft?: string | null) {
  if ((type !== 'codex' && type !== 'claudecode') || mode === 'third-party') return false;
  if (!draft) return savedOAuth;
  try {
    const parsed = JSON.parse(draft);
    const token = parsed?.access_token ?? parsed?.tokens?.access_token;
    return typeof token === 'string' && token.trim().length > 0;
  } catch {
    return false;
  }
}

// Search visible labels and aliases with the same rules for plugins and
// built-in providers. Multiple terms may match different parts of a label.
export function matchesProvider(query: string, fields: readonly (string | undefined)[]) {
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase();
  const terms = normalize(query).trim().split(/\s+/);
  if (!terms[0]) return true;
  const label = normalize(fields.filter(Boolean).join(' '));
  return terms.every((term) => label.includes(term));
}

export type ModelChange = { add: string[]; remove: string[] };

// Removal is always explicit. Selecting an existing entry, even in a mixed
// selection or an old catalog, must never invert membership by accident.
export function modelChange(
  supported: readonly string[],
  additions: readonly string[],
  removals: readonly string[] = [],
  fallback = false
): ModelChange {
  const existing = new Set(supported);
  const requested = new Set(additions);
  return {
    add: [...requested].filter((id) => !existing.has(id)),
    remove: fallback ? [] : [...new Set(removals)].filter((id) => existing.has(id) && !requested.has(id)),
  };
}

export function applyModelChange(supported: readonly string[], manual: readonly string[], change: ModelChange) {
  const removed = new Set(change.remove);
  const next = new Set(supported.filter((model) => !removed.has(model)));
  for (const model of change.add) next.add(model);
  return {
    supported: [...next],
    manual: manual.filter((model) => next.has(model)),
  };
}
