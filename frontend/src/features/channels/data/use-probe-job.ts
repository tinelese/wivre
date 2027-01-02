import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePermissions } from '@/hooks/usePermissions';
import { instanceKey } from '@/lib/app-path';
import { useAuthStore } from '@/stores/authStore';
import { runChannelProbe, type ProbeResult, type ProbeTarget } from './active-probes';
import { ProbeJobs, type JobControl, type ProbeJob } from './probe-jobs';

const jobs = new ProbeJobs();

export function useProbeJob({ id, updatedAt }: ProbeTarget) {
  const { user, hasSystemScope } = usePermissions();
  const owner = user?.id;
  const permitted = !!owner && hasSystemScope('read_channels') && hasSystemScope('write_channels');
  const scope = instanceKey('channel-check:' + owner + ':' + id);
  const subscribe = useCallback((notify: () => void) => jobs.subscribe(scope, notify), [scope]);
  const job = useSyncExternalStore(subscribe, () => jobs.snapshot(scope, updatedAt));
  useEffect(() => {
    jobs.invalidate(scope, permitted ? updatedAt : undefined);
  }, [scope, updatedAt, permitted]);

  function start(state: ProbeJob, work: (control: JobControl) => Promise<void>, onCancel: () => void = () => {}) {
    if (!permitted || useAuthStore.getState().auth.user?.id !== owner) return;
    void jobs.start(scope, updatedAt, state, async control => {
      const unsubscribe = useAuthStore.subscribe(({ auth }) => {
        if (auth.user?.id !== owner || !auth.accessToken) jobs.cancel(scope, updatedAt, false);
      });
      try {
        await work(control);
      } finally {
        unsubscribe();
      }
    }, onCancel);
  }

  return { scope, permitted, job, start, cancel: () => jobs.cancel(scope, updatedAt) };
}

type Measurement = Extract<ProbeJob, { kind: 'billing' | 'concurrency' }>;
type Evidence = { input: Measurement; result: ProbeResult; measuredAt: string };

export function useMeasurement(channel: ProbeTarget, kind: Measurement['kind']) {
  const { id, updatedAt } = channel;
  const task = useProbeJob(channel);
  const client = useQueryClient();
  // Only the latest aggregate for the displayed revision lives in memory.
  const queryKey = [task.scope, updatedAt, kind];
  const { data } = useQuery<Evidence | null>({ queryKey, enabled: false, initialData: null });
  const active = task.job?.kind === kind ? task.job : undefined;
  function run(input: Measurement) {
    if (input.kind !== kind || task.job) return;
    const store = (result: ProbeResult) => client.setQueryData<Evidence>(queryKey,
      { input, result, measuredAt: new Date().toISOString() });
    task.start(input, async ({ signal }) => {
      client.setQueryData(queryKey, null);
      try {
        const options = input.kind === 'billing'
          ? { provider: input.provider, apiFormat: input.apiFormat }
          : { target: input.target, apiFormat: input.apiFormat };
        const response = await runChannelProbe({ id, updatedAt }, kind, input.model, input.slot, signal, options);
        if (!signal.aborted) store(response);
      } catch (error) {
        if (signal.aborted) return;
        const status = error instanceof Error && 'status' in error ? error.status : 0;
        const reason = status === 429 ? 'busy' : status === 409 ? 'changed' : status === 403 || status === 401 ? 'denied' : 'error';
        store({ success: false, reason });
      }
    }, () => store({ success: false, reason: 'cancelled' }));
  }
  return { ...task, active, evidence: task.permitted ? data : undefined, run };
}
