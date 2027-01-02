'use client';

import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, Copy, Download, ExternalLink, Layers, LoaderCircle, MessagesSquare, Terminal } from 'lucide-react';
import { toast } from 'sonner';
import { useSelectedProjectId } from '@/stores/projectStore';
import { extractNumberID } from '@/lib/utils';
import { usePaginationSearch } from '@/hooks/use-pagination-search';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { fetchAdjacentRequestPage, useDetailPermissions, useRequest, type Request, type RequestConnection } from '../data';
import { generateRequestCurl } from '../utils/curl-generator';
import { parseRequestConversation } from '../utils/request-conversation';
import { safeRequestHeaders, useRequestBodyActions } from '../utils/request-conversation-export';
import { ChunksDialog } from './chunks-dialog';
import { CurlPreviewDialog } from './curl-preview-dialog';
import { RequestConversationViewer } from './request-conversation-viewer';
import { RequestJsonBody } from './request-json-body';
import { useInspectorLayout } from './request-viewer-layout';
import { hasPayload } from './request-detail-diagnostics';
import { InspectorError, RequestViewerSummary, useInspectorFailure } from './request-viewer-summary';
import './request-viewer.css';

const ResponsePreview = lazy(() => import('./request-response-preview'));

interface RequestBodyDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialRequestId: string | null;
  initialIndex: number;
  initialRequests: Request[];
  pageInfo?: RequestConnection['pageInfo'];
  queryWhere?: Record<string, unknown>;
  queryHasRetries?: boolean;
  projectId?: string | null;
  onViewDetail?: (requestId: string) => void;
}

export function RequestBodyDrawer(props: RequestBodyDrawerProps) {
  const selectedProjectId = useSelectedProjectId();
  const projectId = props.projectId !== undefined ? props.projectId : selectedProjectId;
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      {props.open && <Preview key={projectId + '/' + props.initialRequestId} {...props} projectId={projectId} />}
    </Sheet>
  );
}

function Preview({
  onOpenChange, initialRequestId, initialIndex, initialRequests, pageInfo: initialPage, queryWhere, queryHasRetries, projectId, onViewDetail,
}: RequestBodyDrawerProps) {
  const { t, i18n } = useTranslation();
  const layout = useInspectorLayout();
  const navigate = useNavigate();
  const { navigateWithSearch } = usePaginationSearch({ defaultPageSize: 20 });
  const permissions = useDetailPermissions(projectId);
  // Snapshot the page when opened. Background list refreshes must not switch
  // the selected request or replace the page under the user's cursor.
  const [rows, setRows] = useState(initialRequests);
  const [pageInfo, setPageInfo] = useState(initialPage);
  const [index, setIndex] = useState(() =>
    initialRequestId && rows[initialIndex]?.id !== initialRequestId ? rows.findIndex((r) => r.id === initialRequestId) : initialIndex
  );
  const [paging, setPaging] = useState(false);
  const [tab, setTab] = useState('request');
  const [ready, setReady] = useState(false);
  const currentId = rows[index]?.id ?? initialRequestId;
  const canOlder = index >= 0 && (index < rows.length - 1 || !!(pageInfo?.hasNextPage && pageInfo.endCursor));
  const canNewer = index >= 0 && (index > 0 || !!(pageInfo?.hasPreviousPage && pageInfo.startCursor));

  useEffect(() => {
    const still = document.documentElement.classList.contains('wivre-still') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setReady(true), still ? 0 : 180);
    return () => clearTimeout(timer);
  }, []);

  // Fetch during the entrance transition. Delay only the heavy body layout.
  const { data, isLoading, isFetching, refetch } = useRequest(currentId ?? '', { projectId, enabled: !!currentId });
  const request = ready && data?.id === currentId ? data : undefined;
  const summary = request ?? rows[index];
  const failure = useInspectorFailure(summary, projectId);

  async function move(direction: 'older' | 'newer') {
    const older = direction === 'older';
    if (paging || !(older ? canOlder : canNewer)) return;
    const next = index + (older ? 1 : -1);
    if (rows[next]) {
      setIndex(next);
      return;
    }
    const cursor = older ? pageInfo?.endCursor : pageInfo?.startCursor;
    if (!cursor || !pageInfo) return;
    setPaging(true);
    try {
      const result = await fetchAdjacentRequestPage({
        cursor, direction, pageSize: initialRequests.length || 20, where: queryWhere, hasRetries: queryHasRetries, permissions, projectId,
      });
      const known = new Set(rows.map((r) => r.id));
      const incoming = result.requests.filter((r) => !known.has(r.id));
      const page = result.pageInfo;
      setPageInfo(older
        ? { ...pageInfo, hasNextPage: page.hasNextPage, endCursor: page.endCursor }
        : { ...pageInfo, hasPreviousPage: page.hasPreviousPage, startCursor: page.startCursor });
      if (incoming.length) {
        setRows(older ? [...rows, ...incoming] : [...incoming, ...rows]);
        setIndex(older ? rows.length : incoming.length - 1);
      }
    } catch {
      toast.error(t('common.errors.loadFailed'));
    } finally {
      setPaging(false);
    }
  }

  function openDetail() {
    if (!currentId) return;
    if (onViewDetail) onViewDetail(currentId);
    else if (projectId) navigateWithSearch({ to: '/project/requests/$requestId', params: { requestId: currentId } });
    else void navigate({ to: '/requests/$requestId', params: { requestId: currentId } });
    onOpenChange(false);
  }

  return (
    <SheetContent
      side='right'
      ref={layout.root}
      style={layout.style}
      data-split={layout.split}
      data-testid='request-quick-preview'
      data-native-titlebar={(window as Window & { __WIVRE_VIEW__?: boolean }).__WIVRE_VIEW__ || undefined}
      data-request-id={currentId}
      data-body-id={request?.id}
      className='wivre-request-peek'
      onKeyDown={(event) => {
        if (event.defaultPrevented || event.altKey || event.shiftKey || event.nativeEvent.isComposing ||
          !(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return;
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
          const pane = event.target.closest('[role=tabpanel]') ??
            event.currentTarget.querySelector('[role=tabpanel][data-state=active]');
          const input = pane?.querySelector<HTMLInputElement>('input[type=search]');
          if (input) {
            event.preventDefault();
            input.focus();
            input.select();
            return;
          }
        }
        if (event.ctrlKey || event.metaKey || paging ||
          event.target.closest('input,textarea,select,[contenteditable],[role=tablist],[role=tabpanel],[role=menu],[role=combobox],[role=separator]')) return;
        if (event.key === 'ArrowDown' && canOlder) {
          event.preventDefault();
          void move('older');
        } else if (event.key === 'ArrowUp' && canNewer) {
          event.preventDefault();
          void move('newer');
        }
      }}
    >
      <SheetHeader>
        <div className='min-w-0 flex-1'>
          <SheetTitle aria-live='polite'>
            <span className='truncate' title={summary?.modelID}>{summary?.modelID || t('requests.detail.title')}</span>
          </SheetTitle>
          <SheetDescription className='wivre-peek-identity'>
            <span className='truncate tabular-nums'>#{currentId && extractNumberID(currentId)}</span>
            {summary && <span className='wivre-peek-status' data-status={summary.status}>{t('requests.status.' + summary.status)}</span>}
            {summary && <time>{new Date(summary.createdAt).toLocaleTimeString(i18n.language)}</time>}
            {summary?.format && <code>{summary.format}</code>}
          </SheetDescription>
        </div>
        <Button variant='ghost' size='icon' onClick={() => void move('older')} disabled={!canOlder || paging}
          aria-keyshortcuts='ArrowDown' title={t('requests.drawer.previous')} aria-label={t('requests.drawer.previous')}>
          <ChevronDown aria-hidden />
        </Button>
        <Button variant='ghost' size='icon' onClick={() => void move('newer')} disabled={!canNewer || paging}
          aria-keyshortcuts='ArrowUp' title={t('requests.drawer.next')} aria-label={t('requests.drawer.next')}>
          <ChevronUp aria-hidden />
        </Button>
        {layout.controls}
        <Button variant='ghost' size='sm' onClick={openDetail} data-testid='open-full-request' disabled={!currentId}
          title={t('requests.drawer.viewDetail')} aria-label={t('requests.drawer.viewDetail')}>
          <ExternalLink aria-hidden /><span>{t('requests.drawer.viewDetail')}</span>
        </Button>
      </SheetHeader>
      {layout.handle}
      {summary && <RequestViewerSummary key={summary.id} request={summary} failure={failure} permissions={permissions} openDetail={openDetail} />}
      <div className='wivre-peek-panel' aria-busy={isFetching || paging || !ready}>
        {(isFetching || paging) && <div className='bg-primary/50 absolute inset-x-0 top-0 h-0.5 animate-pulse' />}
        {request ? (
          <PreviewPayload key={request.id} request={request} tab={tab} setTab={setTab} split={layout.split}
            failure={failure} openDetail={openDetail} />
        ) : isLoading || !ready ? (
          <PreviewSkeleton />
        ) : (
          <div className='space-y-3 p-5' role='alert'>
            <p>{t('common.errors.loadFailed')}</p>
            <Button variant='outline' onClick={() => void refetch()}>{t('common.buttons.retry')}</Button>
          </div>
        )}
      </div>
    </SheetContent>
  );
}

function PreviewSkeleton() {
  return (
    <div className='space-y-5 overflow-hidden p-5' aria-hidden>
      <Skeleton className='h-9 w-full' />
      <Skeleton className='h-4 w-32' />
      <Skeleton className='h-20 w-5/6' />
      <Skeleton className='h-4 w-28' />
      <Skeleton className='h-16 w-full' />
    </div>
  );
}

function PreviewPayload({ request, tab, setTab, split, failure, openDetail }: {
  request: Request;
  tab: string;
  setTab: (tab: string) => void;
  split: boolean;
  failure: ReturnType<typeof useInspectorFailure>;
  openDetail: () => void;
}) {
  const { t } = useTranslation();
  const { copyBody, downloadBody } = useRequestBodyActions();
  const [curl, setCurl] = useState<string | null | undefined>();
  const [chunksOpen, setChunksOpen] = useState(false);
  const [raw, setRaw] = useState(false);
  const { format, responseBody, responseChunks } = request;
  const requestBody = hasPayload(request.requestBody) ? request.requestBody : undefined;
  const conversation = useMemo(() => parseRequestConversation(requestBody, format), [requestBody, format]);
  const hasChunks = !!responseChunks?.length;
  const hasResponse = hasPayload(responseBody);
  const chunksOnly = hasChunks && !hasResponse;
  const response = hasResponse ? responseBody : chunksOnly ? responseChunks : undefined;
  const prefix = 'request-' + extractNumberID(request.id);
  const waiting = request.status === 'pending' || request.status === 'processing';
  const isLive = waiting && !!request.stream;
  const websocket = format === 'openai/responses-ws';
  const commandLabel = websocket ? 'WebSocket · wscat' : t('requests.dialogs.curlPreview.title');

  function previewCurl() {
    const headers = safeRequestHeaders(request.requestHeaders);
    setCurl(generateRequestCurl(headers, requestBody, format as Parameters<typeof generateRequestCurl>[2]));
  }

  function actions(isRequest: boolean) {
    const payload = isRequest ? requestBody : response;
    const kind = isRequest ? 'request-body' : chunksOnly ? 'response-chunks' : 'response-body';
    const label = t(isRequest ? 'requests.columns.requestBody' : chunksOnly ? 'requests.columns.responseChunks' : 'requests.columns.responseBody');
    const filename = prefix + (isRequest ? '-body' : '-' + kind) + '.json';
    const copyLabel = t('requests.actions.copy') + ' · ' + label;
    const downloadLabel = t('requests.actions.download') + ' · ' + label;
    return (
        <div className='flex items-center' role='group' aria-label={label}>
          {isRequest ? (
            <Button variant='ghost' size='sm' aria-label={commandLabel}
              title={commandLabel} onClick={previewCurl} disabled={payload == null}>
              <Terminal aria-hidden /><span>{websocket ? 'wscat' : t('requests.actions.copyCurl')}</span>
            </Button>
          ) : hasChunks && (
            <Button variant='ghost' size='sm' aria-label={t('requests.columns.responseChunks')}
              title={t('requests.columns.responseChunks')} onClick={() => setChunksOpen(true)}>
              <Layers aria-hidden /><span>{responseChunks.length}</span>
            </Button>
          )}
          <Button variant='ghost' size='sm' aria-label={copyLabel} title={copyLabel}
            onClick={() => void copyBody(payload)} disabled={payload == null}>
            <Copy aria-hidden /><span>{t('requests.actions.copy')}</span>
          </Button>
          <Button variant='outline' size='sm' data-testid={'download-' + kind} title={downloadLabel} aria-label={downloadLabel}
            onClick={() => void downloadBody(payload, filename)} disabled={payload == null}>
            <Download aria-hidden /><span>{t('requests.actions.download')}</span>
          </Button>
        </div>
    );
  }

  return (
    <Tabs value={tab} onValueChange={setTab} className='wivre-peek-tabs'>
      {split ? (
        <div className='wivre-inspector-split-tools'>
          <div className='wivre-peek-actions'><strong>{t('requests.detail.tabs.request')}</strong>{actions(true)}</div>
          <div className='wivre-peek-actions'><strong>{t('requests.detail.tabs.response')}</strong>{actions(false)}</div>
        </div>
      ) : (
        <div className='wivre-peek-actions'>
          <TabsList aria-label={t('requests.detail.title')}>
            <TabsTrigger value='request'>{t('requests.detail.tabs.request')}</TabsTrigger>
            <TabsTrigger value='response'>{t('requests.detail.tabs.response')}</TabsTrigger>
          </TabsList>
          {actions(tab === 'request')}
        </div>
      )}
      {/* Preserve filters, the selected turn and JSON folds while checking the response. */}
      <TabsContent value='request' forceMount aria-label={t('requests.detail.tabs.request')}>
        {requestBody == null ? (
          <p className='text-muted-foreground p-5 text-sm'>{t('requests.drawer.noRequestBody')}</p>
        ) : conversation && !raw ? (
          <RequestConversationViewer data={conversation} filenamePrefix={prefix} viewAction={
            <Button variant='ghost' size='sm' className='font-mono' onClick={() => setRaw(true)}
              aria-label={t('requests.detail.tabs.json')} title={t('requests.detail.tabs.json')}>JSON</Button>
          } />
        ) : (
          <RequestJsonBody data={requestBody} viewAction={conversation && (
            <Button variant='ghost' size='sm' onClick={() => setRaw(false)}>
              <MessagesSquare aria-hidden />{t('requests.detail.tabs.conversation')}
            </Button>
          )} />
        )}
      </TabsContent>
      <TabsContent value='response' forceMount={split || undefined} aria-label={t('requests.detail.tabs.response')}>
        {response == null && failure ? (
          <div className='wivre-inspector-failed-response'><InspectorError failure={failure} openDetail={openDetail} /></div>
        ) : response == null ? (
          <div className='text-muted-foreground flex items-center justify-center gap-2 p-6 text-sm' role='status'>
            {waiting && <LoaderCircle className='size-4 animate-spin' aria-hidden />}
            {t(waiting ? 'common.loading' : 'requests.detail.noResponse')}
          </div>
        ) : (
          <Suspense fallback={<PreviewSkeleton />}>
            <ResponsePreview request={request} json={response} isLive={isLive} chunksOnly={chunksOnly} />
          </Suspense>
        )}
      </TabsContent>
      {curl !== undefined && <CurlPreviewDialog open title={commandLabel} onOpenChange={(open) => { if (!open) setCurl(undefined); }} curlCommand={curl} />}
      {hasChunks && chunksOpen && (
        <ChunksDialog open onOpenChange={setChunksOpen} chunks={responseChunks} isLive={isLive} filenamePrefix={prefix + '-response'} />
      )}
    </Tabs>
  );
}
