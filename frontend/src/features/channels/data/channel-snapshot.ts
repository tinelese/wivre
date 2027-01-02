import { channelStatusSchema, channelTypeSchema } from './schema.ts';

export const backupMaxBytes = 32 * 1024 * 1024;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function visible(value: unknown): value is string {
  return typeof value === 'string' && value.trim() === value && !!value &&
    !/[\p{Cc}\u202a-\u202e\u2066-\u2069<>]/u.test(value);
}

function countKeys(value: unknown) {
  if (value === undefined || value === null) return 0;
  if (!Array.isArray(value)) throw new Error('keys');
  for (const key of value) {
    const s = record(key) ? key.apiKey : key;
    if (typeof s !== 'string' || !s.trim() || /[*•]{4}/.test(s)) throw new Error('masked');
  }
  return value.length;
}

// Read the owner's native JSON locally. Only a reduced file, without projects,
// request history or system configuration, may reach the restore operation.
export function channelSnapshot(text: string) {
  if (text.length > backupMaxBytes) throw new Error('size');
  const data: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!record(data) || typeof data.version !== 'string' || !/^1\.[0-4]$/.test(data.version) ||
      typeof data.timestamp !== 'string' || !Number.isFinite(Date.parse(data.timestamp)) ||
      !Array.isArray(data.channels) || !data.channels.length) throw new Error('backup');
  const names = new Set<string>();
  const normalized = new Set<string>();
  const rows = data.channels.map((channel: unknown, i) => {
    if (!record(channel) || !record(channel.credentials) || !visible(channel.name) ||
      (channel.edges != null && (!record(channel.edges) || Object.keys(channel.edges).length))) throw new Error('channel');
    const type = channelTypeSchema.parse(channel.type);
    const status = channelStatusSchema.parse(channel.status);
    const name = channel.name;
    const id = name.normalize('NFKC').toLowerCase();
    if (normalized.has(id)) throw new Error('duplicate');
    normalized.add(id);
    names.add(name);
    let host = '';
    if (channel.base_url) {
      if (typeof channel.base_url !== 'string') throw new Error('address');
      const url = new URL(channel.base_url);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('address');
      host = url.origin;
    }
    const c = channel.credentials;
    const count = countKeys(c.apiKeys) + countKeys(c.vertexApiKeys) + (c.apiKey ? countKeys([c.apiKey]) : 0);
    const oauth = record(c.oauth) && !!c.oauth.access_token;
    const account = !!c.gcp || (Array.isArray(c.vertexServiceAccounts) && c.vertexServiceAccounts.length > 0);
    const missing = !count && !oauth && !account;
    const unknownDisabled = count > 1 && !Array.isArray(channel.disabled_api_keys);
    return { line: i + 1, name, type, status, host, count, oauth, account, missing, unknownDisabled };
  });
  const prices = data.channel_model_prices ?? [];
  if (!Array.isArray(prices) || prices.some(p => !record(p) || typeof p.channel_name !== 'string' || !names.has(p.channel_name))) {
    throw new Error('prices');
  }
  const file = new File([JSON.stringify({
    version: data.version, timestamp: data.timestamp, channels: data.channels, channel_model_prices: prices,
  })], 'channels.json', { type: 'application/json' });
  if (file.size > backupMaxBytes) throw new Error('size');
  return { rows, prices: prices.length, file };
}

export const restoreOnlyChannels = {
  includeChannels: true, includeModelPrices: true,
  includeModels: false, includeAPIKeys: false, includeSystemConfigs: false, includeUsageStats: false, includeRequestLogs: false,
  channelConflictStrategy: 'error', modelPriceConflictStrategy: 'error', modelConflictStrategy: 'error', apiKeyConflictStrategy: 'error',
} as const;
