import type { TraceStickyMode } from '@/features/system/data/system';
import type { ChannelRateLimit, ChannelSettings } from './schema';

export const limitFields = ['rpm', 'tpm', 'maxConcurrent', 'queueSize', 'queueTimeoutMs'] as const;
export type LimitField = (typeof limitFields)[number];
type LimitValues = Record<LimitField, string>;

export interface LimitsDraft {
  readonly initial: Readonly<LimitValues>;
  readonly values: Readonly<LimitValues>;
}

export function createLimits(settings?: ChannelSettings | null): LimitsDraft {
  const original = settings?.rateLimit;
  const initial: LimitValues = {
    rpm: String(original?.rpm ?? ''),
    tpm: String(original?.tpm ?? ''),
    maxConcurrent: String(original?.maxConcurrent ?? ''),
    queueSize: String(original?.queueSize ?? ''),
    queueTimeoutMs: String(original?.queueTimeoutMs ?? ''),
  };
  return { initial, values: { ...initial } };
}

export function withMaxConcurrent(draft: LimitsDraft, count: number): LimitsDraft {
  if (!Number.isSafeInteger(count) || count <= 0 || draft.values.maxConcurrent === String(count)) return draft;
  return { ...draft, values: { ...draft.values, maxConcurrent: String(count) } };
}

interface LimitsResult {
  patch: Partial<ChannelSettings>;
  error?: { id: string; message: string };
}

// The API replaces rateLimit as a unit. Omit untouched settings and retain all
// configured siblings on an edit. Only clearing the last field removes the group.
export function limitsPatch({ initial, values }: LimitsDraft): LimitsResult {
  if (limitFields.every((name) => values[name] === initial[name])) return { patch: {} };

  const rateLimit: ChannelRateLimit = {};
  let changed = false;
  let populated = false;
  for (const name of limitFields) {
    const raw = values[name];
    if (raw === '') {
      if (initial[name] !== '') {
        rateLimit[name] = null;
        changed = true;
      }
      continue;
    }
    const value = Number(raw);
    // The backend multiplies milliseconds by 1,000,000 to build a Go duration.
    if (!/^\d+$/.test(raw.trim()) || !Number.isSafeInteger(value) || (name === 'queueTimeoutMs' && value > 9_223_372_036_854)) {
      return { patch: {}, error: { id: 'channel-limit-' + name, message: 'channels.editor.limits.invalid' } };
    }
    rateLimit[name] = value;
    populated = true;
    if (String(value) !== initial[name]) changed = true;
  }
  if (!changed) return { patch: {} };
  if ((rateLimit.queueSize ?? 0) > 0 && !(rateLimit.maxConcurrent ?? 0)) {
    return { patch: {}, error: { id: 'channel-limit-maxConcurrent', message: 'channels.editor.limits.needsConcurrency' } };
  }
  return { patch: { rateLimit: populated ? rateLimit : null } };
}

export interface AffinityStatus {
  canRead: boolean;
  mode?: TraceStickyMode | null;
  loading?: boolean;
  failed?: boolean;
}

// A disabled query can still expose cached data from a previous permission set.
export function affinityStatusKey({ canRead, mode, loading, failed }: AffinityStatus): string {
  if (!canRead) return 'channels.editor.affinity.restricted';
  if (failed) return 'common.errors.loadFailed';
  if (loading) return 'common.loading';
  if (mode === 'PREFER_PREVIOUS_CHANNEL') return 'channels.editor.affinity.reuse';
  if (mode === 'DISABLED') return 'channels.editor.affinity.choose';
  return 'channels.editor.affinity.unavailable';
}
