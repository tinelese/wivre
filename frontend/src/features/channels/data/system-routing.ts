import type { SystemRoutingChanges } from '@/features/system/components/system-routing-fields';
import type { RetryPolicy } from '@/features/system/data/system';

const routingKeys = ['loadBalancerStrategy', 'traceStickyMode'] as const;

export interface RoutingDraft {
  original: SystemRoutingChanges;
  changes: SystemRoutingChanges;
}

export function editRouting(policy: RetryPolicy, draft: RoutingDraft | undefined, changes: SystemRoutingChanges): RoutingDraft | undefined {
  // An untouched field can refresh while the other is being edited. Record
  // each field's baseline when the user first changes that field.
  const original: SystemRoutingChanges = {
    loadBalancerStrategy: policy.loadBalancerStrategy,
    traceStickyMode: policy.traceStickyMode,
    ...draft?.original,
  };
  const next = { ...draft?.changes, ...changes };
  for (const key of routingKeys) {
    if (next[key] === undefined || next[key] === original[key] || next[key] === policy[key]) {
      delete next[key];
      delete original[key];
    }
  }
  return Object.keys(next).length ? { original, changes: next } : undefined;
}

// UpdateRetryPolicy replaces the entire policy. Carry forward the latest retry,
// timeout and failure settings, including any routing field the user left alone.
export function mergeRouting(latest: RetryPolicy, { original, changes }: RoutingDraft): RetryPolicy | 'conflict' | 'unchanged' {
  let dirty = false;
  for (const key of routingKeys) {
    if (changes[key] === undefined || latest[key] === changes[key]) continue;
    if (latest[key] !== original[key]) return 'conflict';
    dirty = true;
  }
  return dirty ? { ...latest, ...changes } : 'unchanged';
}
