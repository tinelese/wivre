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
