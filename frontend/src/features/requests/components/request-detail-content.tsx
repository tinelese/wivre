import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowDown, FileText, Maximize2, Minimize2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { extractNumberID } from '@/lib/utils';
import { type Request, type RequestExecution, useRequest, useRequestExecutions } from '../data';
import { getRealtimeAuditRecordKind } from '../utils/realtime-record';
import { DetailLoadError, ExecutionHistory, executionPage, LoadingDetail, StatusBadge } from './request-detail-executions';
import { DetailJson, RequestBodyPanel, ResponseBodyPanel } from './request-detail-payload';
import { summarizeRequestError } from './request-detail-diagnostics';
import { UsageSummary, useDetailUsage } from './request-detail-usage';
import { Metadata, RouteSummary, Timing } from './request-detail-overview';
import './request-detail.css';

interface RequestDetailContentProps {
  requestId: string;
  projectId?: string | null;
  previewRequest?: Request | null;
  isPreviewStreaming?: boolean;
}

export function RequestDetailContent(props: RequestDetailContentProps) {
  const query = useRequest(props.requestId, { projectId: props.projectId, disableAutoRefresh: props.isPreviewStreaming });
  return <RequestDetailView {...props} query={query} />;
}

// Page frames need the same request for their heading. Share that observer so
// an in-progress request is polled only once, including on the global page.
export function RequestDetailView({
  requestId, projectId, query, previewRequest, isPreviewStreaming,
}: RequestDetailContentProps & { query: ReturnType<typeof useRequest> }) {
  const { t } = useTranslation();
  const record = query.data;
  if (query.isLoading) return <LoadingDetail />;
  if (query.isError && !record) return <DetailLoadError retry={() => void query.refetch()} busy={query.isFetching} />;
  if (!record || extractNumberID(record.id) !== extractNumberID(requestId)) {
    return (
      <div className='text-muted-foreground flex flex-wrap items-center justify-center gap-2 py-10'>
        <FileText className='size-6' aria-hidden />{t('requests.dialogs.requestDetail.notFound')}
      </div>
    );
  }

  const request = previewRequest?.id === record.id ? previewRequest : record;
  return (
    <RequestReport key={JSON.stringify([projectId, request.id])} request={request}
      projectId={projectId} isPreviewStreaming={isPreviewStreaming} />
  );
}

function failureHint(status?: number, code?: string) {
  if (code === 'quota_reserve_unavailable') return 'requests.detail.quotaUnknown';
  if (code === 'quota_reserve_reached') return 'requests.detail.quotaExceeded';
  if (status === 401 || status === 403) return 'requests.detail.checkAccess';
  if (status === 400 || status === 422) return 'requests.detail.checkInput';
  if (status === 429) return 'requests.detail.checkLimits';
  if (status === 408 || status === 504) return 'requests.detail.checkTimeout';
  if (status && status >= 500) return 'requests.detail.checkProvider';
  return undefined;
}

function FailureNotice({ request, failed, quota, locating, onLocate }: {
  request: Request;
  failed?: RequestExecution;
  quota: boolean;
  locating: boolean;
  onLocate: () => void;
}) {
  const { t } = useTranslation();
  const { code, status, message } = summarizeRequestError(request.responseBody, failed);
  const hint = failureHint(status, code);
  const useExecution = failed && !quota;

  return (
    <aside className='wivre-detail-failure' data-testid='request-failure' role='alert'>
      <div data-testid={quota ? 'request-quota-error' : undefined}>
        <div className='wivre-attempt-title'>
          <AlertCircle className='text-destructive size-5 shrink-0' aria-hidden />
          <h3>{t('common.messages.errorMessage')}</h3>
          {typeof status === 'number' && status > 0 && <Badge variant='outline'>HTTP {status}</Badge>}
          {code && <Badge variant='outline' className='font-mono'>{code}</Badge>}
        </div>
        {message && <p className='wivre-failure-message'>{message}</p>}
        {hint && <p className='wivre-failure-hint'>{t(hint)}</p>}
        {failed && !quota && (
          <p className='flex flex-wrap items-center gap-x-2'>
            <span>{t('requests.detail.latestFailure')}</span>
            <span>#{extractNumberID(failed.id)}</span>
            {failed.channel?.name && <span>{failed.channel.name}</span>}
            {failed.responseStatusCode != null && failed.responseStatusCode !== status && failed.responseStatusCode > 0 && <code>HTTP {failed.responseStatusCode}</code>}
          </p>
        )}
        {!locating && !quota && !failed && !code && !message && <p>{t('requests.detail.failureInResponse')}</p>}
      </div>
      <Button variant='outline' size='sm' disabled={locating} onClick={onLocate}>
        <ArrowDown aria-hidden />{t(locating ? 'common.loading' : useExecution ? 'requests.detail.locateFailure' : 'requests.detail.inspectResponse')}
      </Button>
    </aside>
  );
}

function RequestReport({ request, projectId, isPreviewStreaming }: {
  request: Request;
  projectId?: string | null;
  isPreviewStreaming?: boolean;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const requestId = request.id;
  const [manualTab, setManualTab] = useState<string>();
  const [reading, setReading] = useState(false);
  const [locateVersion, setLocateVersion] = useState(0);
  const tabs = useRef<HTMLDivElement>(null);
  const previousStatus = useRef(request.status);
  const inProgress = request.status === 'pending' || request.status === 'processing';
  const executions = useRequestExecutions(requestId, executionPage, { projectId, summaryOnly: true });
  const usage = useDetailUsage(requestId, projectId, !inProgress);
  const output = usage.total && usage.rows.length === usage.total
    ? usage.rows.reduce((sum, row) => sum + row.completionTokens, 0) : undefined;

  useEffect(() => {
    if (previousStatus.current !== request.status) {
      previousStatus.current = request.status;
      void queryClient.invalidateQueries({ queryKey: ['request-executions', requestId] });
    }
  }, [request.status, requestId, queryClient]);

  const latest = executions.data?.edges[0]?.node;
  const recentFailure = executions.data?.edges.find(({ node }) => node.status === 'failed')?.node;
  const quota = request.status === 'failed' && request.responseBody?.error?.type === 'quota_routing_error';
  // A late cancellation can push the last failed attempt off the newest page.
  // Ask for a filtered page only when that first page cannot answer the question.
  const searchOlder = request.status === 'failed' && !quota && !recentFailure && !!executions.data?.pageInfo.hasNextPage;
  const older = useRequestExecutions(requestId, { ...executionPage, where: { status: 'failed' } }, {
    projectId, summaryOnly: true, enabled: searchOlder,
  });
  const failed = recentFailure ?? (searchOlder ? older.data?.edges[0]?.node : undefined);
  const locating = !quota && (executions.isLoading || (searchOlder && older.isLoading));
  const failureTab = quota || (!latest && !executions.isLoading) ? 'response' : 'executions';
  const defaultTab = request.status === 'failed' ? failureTab : 'request';
  const active = manualTab ?? defaultTab;
  const realtimeRecordKind = getRealtimeAuditRecordKind(request.format, request.responseBody);
  const realtimeSession = request.format === 'openai/realtime' ? request.requestBody?.realtime : undefined;
  const count = executions.data?.totalCount;

  const locate = (target: 'executions' | 'response') => {
    setManualTab(target);
    setLocateVersion((value) => value + 1);
    window.requestAnimationFrame(() => {
      tabs.current?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus({ preventScroll: true });
      tabs.current?.scrollIntoView({ block: 'start' });
    });
  };

  return (
    <div className='wivre-request-report' data-reading={reading}>
      <section hidden={reading} className='wivre-record-overview wivre-glass-card' data-testid='request-overview' aria-label={t('requests.detail.overview')}>
        <div className='wivre-record-model'>
          <strong>{request.modelID || t('requests.columns.unknown')}</strong>
          <StatusBadge status={request.status} />
          {request.format && <code>{request.format}</code>}
          {request.stream != null && <span>{t(request.stream ? 'requests.stream.streaming' : 'requests.stream.nonStreaming')}</span>}
          <span>{t(`requests.source.${request.source}`)}</span>
          {request.apiKey?.name && <span className='wivre-api-name'>{request.apiKey.name}</span>}
        </div>
        {request.status === 'failed' && (
          <FailureNotice request={request} quota={quota} failed={failed} locating={locating}
            onLocate={() => locate(failed && !quota ? 'executions' : 'response')} />
        )}
        <RouteSummary request={request} latest={latest} count={count} inspect={() => locate('executions')} />
        <Timing record={request} output={output} />
        <div className='wivre-detail-folds'>
          <UsageSummary requestId={requestId} usage={usage} />
          <Metadata request={request} projectId={projectId} />
        </div>
      </section>

      <section className='wivre-record-inspector wivre-glass-card'>
        <Tabs value={active} onValueChange={setManualTab}>
          <div className='wivre-record-tabs' ref={tabs}>
            <TabsList aria-label={t('requests.detail.title')} className='grid w-full grid-cols-3'>
              <TabsTrigger value='request'>{t('requests.detail.tabs.request')}</TabsTrigger>
              <TabsTrigger value='response'>{t('requests.detail.tabs.response')}</TabsTrigger>
              <TabsTrigger value='executions'>
                <span>{t('requests.detail.tabs.executions')}</span>
                {count != null && count > 0 && <span aria-hidden className='wivre-execution-count'>{count.toLocaleString()}</span>}
              </TabsTrigger>
            </TabsList>
            <Button size='icon' variant='ghost' aria-pressed={reading} data-testid='request-reading-mode'
              title={t(reading ? 'requests.detail.restore' : 'requests.detail.focus')}
              aria-label={t(reading ? 'requests.detail.restore' : 'requests.detail.focus')}
              onClick={() => {
                setReading(!reading);
                window.requestAnimationFrame(() => tabs.current?.scrollIntoView({ block: 'start' }));
              }}>
              {reading ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
            </Button>
          </div>
          <TabsContent value='request' className='wivre-record-panel'>
            <div className='wivre-payload-body'>
              {realtimeSession && typeof realtimeSession === 'object' && (
                <section className='space-y-3'>
                  <h3 className='text-base font-semibold'>
                    {t(realtimeRecordKind === 'response' ? 'requests.detail.realtimeResponseRecord' : 'requests.detail.realtimeSession')}
                  </h3>
                  <DetailJson data={{ ...realtimeSession, error_code: request.responseBody?.error_code, error: request.responseBody?.error }} />
                </section>
              )}
              <RequestBodyPanel source={request} />
            </div>
          </TabsContent>
          <TabsContent value='response' className='wivre-record-panel'>
            <div className='wivre-payload-body'>
              <ResponseBodyPanel source={request} projectId={projectId}
                isLive={!!isPreviewStreaming && request.status === 'processing'} />
            </div>
          </TabsContent>
          <TabsContent value='executions' className='wivre-record-panel'>
            <ExecutionHistory key={locateVersion} request={request} projectId={projectId} firstPage={executions}
              initialId={request.status === 'failed' ? failed?.id : undefined} />
          </TabsContent>
        </Tabs>
      </section>
    </div>
  );
}
