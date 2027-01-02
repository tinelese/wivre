import { useEffect, useState } from 'react';
import { useNavigate, useParams, useRouter, useRouterState } from '@tanstack/react-router';
import { appPath } from '@/lib/app-path';
import { ensureFreshAccessToken } from '@/lib/auth-session';
import { extractNumberID } from '@/lib/utils';
import { useSelectedProjectId } from '@/stores/projectStore';
import { useStoragePolicy } from '@/features/system/data/system';
import { useRequest } from '../data';
import { RequestDetailView } from './request-detail-content';
import { RequestPageFrame } from './request-page-frame';

type PreviewEvent = { event: string; data: string };

function parsePreviewEvent(raw: string): PreviewEvent {
  let event = 'message';
  const lines: string[] = [];
  for (const line of raw.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    if (line.startsWith('data:')) lines.push(line.slice(5).replace(/^ /, ''));
  }
  return { event, data: lines.join('\n') };
}

function parsePreviewChunk(payload: string): unknown {
  try {
    return JSON.parse(payload);
  } catch {
    return payload;
  }
}

async function readPreviewStream(response: Response, onEvent: (event: PreviewEvent) => void) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Preview stream body is not readable');
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const events = buffer.replace(/\r\n/g, '\n').split('\n\n');
      buffer = done ? '' : events.pop() ?? '';
      for (const raw of events) if (raw) onEvent(parsePreviewEvent(raw));
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}

export default function RequestDetailPage() {
  const { requestId } = useParams({ from: '/_authenticated/project/requests/$requestId' });
  const projectId = useSelectedProjectId();
  // A fresh session isolates stream callbacks, page cursors and selected tabs.
  return <ProjectRequestDetail key={JSON.stringify([projectId, requestId])} requestId={requestId} projectId={projectId} />;
}

function ProjectRequestDetail({ requestId, projectId }: { requestId: string; projectId: string | null }) {
  const router = useRouter();
  const navigate = useNavigate();
  const currentSearch = useRouterState({
    select: (state) => (state.location.search ?? {}) as Record<string, unknown>,
  });
  const { data: policy } = useStoragePolicy();
  const [chunks, setChunks] = useState<unknown[]>([]);
  const [streaming, setStreaming] = useState(false);
  const query = useRequest(requestId, { projectId, disableAutoRefresh: streaming && !!policy?.livePreview });
  const { data: record, refetch } = query;
  const previewId = policy?.livePreview && record?.status === 'processing' && record.stream ? extractNumberID(record.id) : undefined;

  useEffect(() => {
    if (!previewId || !projectId) {
      setStreaming(false);
      return;
    }
    const owner = projectId;
    const url = appPath(`/admin/requests/${encodeURIComponent(previewId)}/preview`);
    const controller = new AbortController();
    const { signal } = controller;
    let completed = false;
    let received = 0;
    let attempts = 0;
    let reconnect: number | undefined;
    let renderTimer: number | undefined;
    let pending: unknown[] = [];

    // A replay can carry thousands of chunks in a single read. Commit in
    // batches so we only copy the accumulated array and re-parse once per batch.
    function flush() {
      window.clearTimeout(renderTimer);
      renderTimer = undefined;
      if (signal.aborted || !pending.length) return;
      const batch = pending;
      pending = [];
      setChunks((current) => current.concat(batch));
    }

    function finish() {
      if (signal.aborted || completed) return;
      completed = true;
      flush();
      setStreaming(false);
      void refetch();
    }

    async function connect() {
      try {
        const token = await ensureFreshAccessToken();
        if (signal.aborted) return;
        if (!token) {
          setStreaming(false);
          return;
        }
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}`, 'X-Project-ID': owner },
          signal,
        });
        if (signal.aborted) return;
        if (!response.ok) {
          if ([400, 401, 403, 404].includes(response.status)) {
            setStreaming(false);
            return;
          }
          throw new Error(`HTTP ${response.status}`);
        }

        if (!response.headers.get('content-type')?.includes('text/event-stream')) {
          const fallback = await response.json();
          if (signal.aborted) return;
          if (fallback?.mode === 'static-fetch' && Array.isArray(fallback.responseChunks) && fallback.responseChunks.length) {
            setChunks(fallback.responseChunks);
          }
          finish();
          return;
        }

        setStreaming(true);
        let skip = received;
        await readPreviewStream(response, ({ event, data }) => {
          if (signal.aborted || completed) return;
          if (event === 'preview.completed') {
            finish();
          } else if (event === 'preview.replay' && skip > 0) {
            skip--;
          } else if (event === 'preview.replay' || event === 'preview.chunk') {
            pending.push(parsePreviewChunk(data));
            received++;
            if (renderTimer === undefined) renderTimer = window.setTimeout(flush, 65);
          }
        });
      } catch {
        // An interrupted stream resumes with a replay. Normal detail polling
        // remains available between connections to catch a terminal status.
      }
      if (signal.aborted || completed) return;
      flush();
      setStreaming(false);
      attempts++;
      reconnect = window.setTimeout(() => void connect(), Math.min(5000, attempts * 500));
    }

    setChunks([]);
    void connect();
    return () => {
      controller.abort();
      window.clearTimeout(renderTimer);
      window.clearTimeout(reconnect);
    };
  }, [previewId, projectId, refetch]);

  const back = () => {
    if (router.history.canGoBack()) return router.history.back();
    void navigate({ to: '/project/requests', search: currentSearch });
  };

  // Prefer the final persisted response. Keep the in-memory preview for a
  // completed request when stream storage was disabled.
  const preview = record && policy?.livePreview && chunks.length && (previewId || !record.responseChunks?.length)
    ? { ...record, responseChunks: chunks }
    : null;
  return (
    <RequestPageFrame request={record} id={requestId} onBack={back}>
      <RequestDetailView query={query} requestId={requestId} projectId={projectId}
        previewRequest={preview} isPreviewStreaming={streaming} />
    </RequestPageFrame>
  );
}
