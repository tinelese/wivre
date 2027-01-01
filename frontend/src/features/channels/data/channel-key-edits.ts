import type { Channel } from './schema';

type KeySource = Pick<Channel, 'type' | 'credentials'>;
export type KeyDestination = Pick<Channel, 'id' | 'type' | 'baseURL' | 'endpoints'> & {
  realtime: NonNullable<Channel['settings']>['realtime'];
};

export function keyDestination(row: Channel): KeyDestination {
  return { id: row.id, type: row.type, baseURL: row.baseURL, endpoints: row.endpoints, realtime: row.settings?.realtime };
}

// Only the ordinary, unbound API key list can be edited as lines of text.
// Some older rows predate the isOAuth flag or store a single key in apiKey.
export function isAccountChannel(row?: KeySource | null) {
  if (!row) return false;
  if (row.credentials?.isOAuth || row.credentials?.oauth?.accessToken) return true;
  if (['antigravity', 'github_copilot', 'xai_subscription'].includes(row.type)) return true;
  if (row.type !== 'claudecode' && row.type !== 'codex') return false;
  return [row.credentials?.apiKey, ...(row.credentials?.apiKeys ?? [])].some((key) =>
    key?.trimStart().startsWith('{') || (row.type === 'claudecode' && key?.trimStart().startsWith('sk-ant-oat'))
  );
}

export function channelKeys(row?: KeySource | null) {
  if (!row || isAccountChannel(row) || row.type === 'anthropic_gcp') return [];
  const { apiKey, apiKeys } = row.credentials ?? {};
  const bound = new Set(row.credentials?.vertexApiKeys?.map((entry) => entry.apiKey));
  return [...new Set([apiKey ?? '', ...(apiKeys ?? [])].filter((key) => key.trim() && !bound.has(key)))];
}

// Removal indices refer to the displayed, deduplicated list. The API
// expects the original slot before disabled or duplicate keys were filtered.
export function catalogKeySlot(row: KeySource, retained: readonly string[], disabled: ReadonlySet<string>) {
  const key = retained.find(value => !!value.trim() && !disabled.has(value));
  if (!key || isAccountChannel(row) || row.type === 'gemini_vertex') return;
  const { apiKey, apiKeys } = row.credentials ?? {};
  const index = [...(apiKey ? [apiKey] : []), ...(apiKeys ?? [])].indexOf(key);
  return index < 0 ? undefined : index;
}

export function maskChannelKey(key: string) {
  if (key.length <= 8) return '••••';
  const visible = key.length < 14 ? 2 : 4;
  return key.slice(0, visible) + '••••' + key.slice(-visible);
}

// Only indices are stored in the editor's removal state. The original list
// stays in the authorized detail snapshot, separate from the editable draft.
export function planChannelKeys(
  saved: readonly string[],
  draft: readonly string[],
  removed: ReadonlySet<number> = new Set(),
  replace = false
) {
  const retained = replace ? [] : saved.filter((_, index) => !removed.has(index));
  const seen = new Set(replace ? [] : saved);
  const added: string[] = [];
  let skipped = 0;
  let invalid = false;
  for (const line of draft) {
    const key = line.trim();
    if (!key) continue;
    // A copied mask or an account export is never a usable ordinary key.
    if (key.includes('••••') || key.includes('****') || key.startsWith('{') || key.startsWith('sk-ant-oat') ||
      key === '__oauth__' || key.startsWith('vertex-sa:') || /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(key)) {
      invalid = true;
      continue;
    }
    if (seen.has(key)) {
      skipped++;
      continue;
    }
    seen.add(key);
    added.push(key);
  }
  const keys = [...retained, ...added];
  const changed = keys.length !== saved.length || keys.some((key, index) => key !== saved[index]);
  return { keys, retained, added, skipped, invalid, changed };
}

export function hasEnabledCredential(
  keys: readonly string[],
  disabled: ReadonlySet<string>,
  accounts: readonly { credentialRef?: string | null }[] = []
) {
  return keys.some((key) => !disabled.has(key)) ||
    accounts.some(({ credentialRef }) => !!credentialRef && !disabled.has(credentialRef));
}

// Enabling, disabling or testing can advance the channel version while the
// manager is open. A changed key, binding or destination requires a new review.
export function sameKeySource(
  latest: Channel,
  source: KeyDestination | undefined,
  keys: readonly string[],
  bindings: NonNullable<NonNullable<Channel['credentials']>['vertexApiKeys']>,
  accounts: NonNullable<NonNullable<Channel['credentials']>['vertexServiceAccounts']>
) {
  if (!source || !latest.credentials || latest.id !== source.id || latest.type !== source.type ||
      latest.baseURL !== source.baseURL || isAccountChannel(latest) || latest.type === 'anthropic_gcp' ||
      JSON.stringify(latest.endpoints ?? []) !== JSON.stringify(source.endpoints ?? []) ||
      JSON.stringify(latest.settings?.realtime ?? null) !== JSON.stringify(source.realtime ?? null)) return false;
  const currentBindings = latest.credentials.vertexApiKeys ?? [];
  const currentAccounts = latest.credentials.vertexServiceAccounts ?? [];
  const current = [...channelKeys(latest), ...currentBindings.map(({ apiKey }) => apiKey)];
  return keys.length === current.length && keys.every((key, index) => key === current[index])
    && currentBindings.length === bindings.length && currentBindings.every((item, index) =>
      item.projectID === bindings[index].projectID && item.region === bindings[index].region && item.apiKey === bindings[index].apiKey)
    && currentAccounts.length === accounts.length && currentAccounts.every((item, index) =>
      item.credentialRef === accounts[index].credentialRef && item.projectID === accounts[index].projectID &&
      item.region === accounts[index].region && item.jsonData === accounts[index].jsonData);
}
