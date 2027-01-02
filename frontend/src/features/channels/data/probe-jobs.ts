import type { BillingProvider } from './active-probes';
import type { ChannelTool, ProbeScope } from './channel-tools';

export type ProbeJob =
  | { kind: 'tools'; slot?: number; scope: ProbeScope; model: string; current: ChannelTool; total: number; completed: number }
  | { kind: 'concurrency'; model: string; slot: number; apiFormat?: string; target: number }
  | { kind: 'billing'; model: string; slot: number; apiFormat?: string; provider: BillingProvider }
  | { kind: 'protocols'; slot?: number; scope: ProbeScope; model: string };
type Task = {
  revision: string;
  state: ProbeJob;
  controller: AbortController;
  onCancel: () => void;
};

export type JobControl = {
  signal: AbortSignal;
  update: (next: ProbeJob) => void;
};

// The tab owns a running check. A popover, editor or row is only an observer.
// Remove the task synchronously on explicit cancellation so that late callbacks
// cannot replace a new run. Never store a Channel, credential or provider body.
export class ProbeJobs {
  private running = new Map<string, Task>();
  private subscriptions = new Map<string, Set<() => void>>();

  subscribe(scope: string, notify: () => void) {
    const set = this.subscriptions.get(scope) ?? new Set<() => void>();
    this.subscriptions.set(scope, set);
    set.add(notify);
    return () => {
      set.delete(notify);
      if (set.size === 0) this.subscriptions.delete(scope);
    };
  }

  private publish(scope: string) {
    this.subscriptions.get(scope)?.forEach(notify => notify());
  }

  snapshot(scope: string, revision: string) {
    const task = this.running.get(scope);
    return task?.revision === revision ? task.state : undefined;
  }

  // A stale table row must not stop a check launched from a newer editor.
  invalidate(scope: string, revision?: string) {
    const task = this.running.get(scope);
    if (task && (revision === undefined || revision !== task.revision &&
      Date.parse(revision) >= Date.parse(task.revision))) this.cancel(scope, task.revision, false);
  }

  cancel(scope: string, revision: string, explicit = true) {
    const task = this.running.get(scope);
    if (!task || task.revision !== revision) return;
    this.running.delete(scope);
    task.controller.abort();
    if (explicit) task.onCancel();
    this.publish(scope);
  }

  async start(scope: string, revision: string, state: ProbeJob, run: (control: JobControl) => Promise<void>, onCancel: () => void) {
    this.invalidate(scope, revision);
    if (this.running.has(scope)) return false;
    const task = { revision, state, controller: new AbortController(), onCancel };
    this.running.set(scope, task);
    this.publish(scope);
    try {
      await run({
        signal: task.controller.signal,
        update: next => {
          if (this.running.get(scope) !== task) return;
          task.state = next;
          this.publish(scope);
        },
      });
      return !task.controller.signal.aborted;
    } finally {
      if (this.running.get(scope) === task) {
        this.running.delete(scope);
        this.publish(scope);
      }
    }
  }
}
