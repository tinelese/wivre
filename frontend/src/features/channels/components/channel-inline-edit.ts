import type { Channel } from '../data/schema';
import { parseOrderingWeightInput } from '../utils/ordering-weight';

export type InlineField = 'remark' | 'orderingWeight';
export type InlineDraft = {
  original: string;
  value: string;
  saving?: boolean;
  error?: 'invalid' | 'failed';
};

export function planInlineEdit(
  channel: Pick<Channel, 'id' | 'updatedAt' | InlineField>,
  field: InlineField,
  draft: InlineDraft,
  confirmReplacement = false
) {
  // Missing data in a previous page/column placeholder cannot safely be
  // interpreted as a blank remark. A null remark, however, is loaded.
  if (channel[field] === undefined || !channel.updatedAt) return { kind: 'unavailable' } as const;
  const current = String(channel[field] ?? '');
  if (draft.value === draft.original) return { kind: 'unchanged' } as const;
  const value = field === 'remark' ? draft.value : parseOrderingWeightInput(draft.value, 0, 100);
  if (value === null) return { kind: 'invalid' } as const;
  if (String(value) === current || String(value) === draft.original) return { kind: 'unchanged' } as const;
  if (current !== draft.original && !confirmReplacement) return { kind: 'conflict' } as const;
  // A poll may advance the version for an unrelated setting. Only write the
  // field just reviewed and let the server check for a race after that read.
  return {
    kind: 'write',
    variables: {
      id: channel.id,
      expectedUpdatedAt: channel.updatedAt,
      input: typeof value === 'string' ? { remark: value } : { orderingWeight: value },
    },
  } as const;
}

// Only advance snapshots which describe the exact revision just edited.
// Never copy credentials, settings, or any other mutation fields into a list.
export function withSavedField(channel: Channel, field: InlineField, expectedUpdatedAt: string, saved: Channel): Channel {
  if (channel.id !== saved.id || channel.updatedAt !== expectedUpdatedAt || saved[field] === undefined) return channel;
  return { ...channel, [field]: saved[field], updatedAt: saved.updatedAt };
}
