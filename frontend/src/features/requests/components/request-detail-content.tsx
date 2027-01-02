import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowDown, ChevronDown, CircleDollarSign, Database, FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useGeneralSettings } from '@/features/system/data/system';
import { useIsMobile } from '@/hooks/use-mobile';
import { extractNumberID } from '@/lib/utils';
import { type Request, type RequestExecution, type UsageLog, useRequest, useRequestExecutions, useUsageLogs } from '../data';
import { getRealtimeAuditRecordKind } from '../utils/realtime-record';
import { DetailLoadError, duration, ExecutionHistory, executionPage, LoadingDetail, StatusBadge } from './request-detail-executions';
import { DetailJson, RequestBodyPanel, ResponseBodyPanel } from './request-detail-payload';
import { ChannelReference, PayloadDisclosure } from './request-page-frame';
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

function UsageSummary({ usage }: { usage: UsageLog }) {
  const { t, i18n } = useTranslation();
  const { data: settings } = useGeneralSettings();
  const mobile = useIsMobile();
  const [showBreakdown, setShowBreakdown] = useState(false);
  const expanded = !mobile || showBreakdown;
  const locale = i18n.language === 'zh' ? 'zh-CN' : i18n.language === 'en' ? 'en-US' : i18n.language;
  const amount = (val: number | null | undefined) => val == null ? '—' : t('currencies.format', {
    val, currency: settings?.currencyCode ?? 'USD', locale, minimumFractionDigits: 6,
  });
  const subtotal = (...codes: string[]) => {
    const items = usage.costItems?.filter((item) => codes.includes(item.itemCode));
    return items?.length ? items.reduce((sum, item) => sum + item.subtotal, 0) : undefined;
  };
  const cached = usage.promptCachedTokens ?? 0;
  const written = usage.promptWriteCachedTokens ?? 0;
  const rate = (value: number) => (value * 100 / usage.promptTokens).toLocaleString(locale, { maximumFractionDigits: 1 });
  const libraryPrice = usage.costPriceReferenceID?.startsWith('model_library:');

  return (
    <section className='wivre-detail-usage' aria-label={t('requests.detail.tabs.usage')}>
      {mobile && (
        <button type='button' className='wivre-usage-toggle' data-testid='usage-breakdown'
          aria-expanded={showBreakdown} onClick={() => setShowBreakdown(!showBreakdown)}>
          <Database className='size-4 shrink-0' aria-hidden />
          <span>{t('requests.columns.tokens')} {usage.totalTokens.toLocaleString(locale)}</span>
          <span>{usage.totalCost == null ? t('usageCost.noPrice') : amount(usage.totalCost)}</span>
          <ChevronDown className='size-4 shrink-0' aria-hidden />
        </button>
      )}
      {expanded && <>
        <div className='flex min-w-0 flex-wrap items-center gap-2'>
          <Database className='text-muted-foreground size-4 shrink-0' aria-hidden />
          <h3 className='text-sm font-medium'>{t('requests.detail.tabs.usage')}</h3>
          <Badge variant='outline'>{t(`usageLogs.source.${usage.source}`)}</Badge>
          {libraryPrice && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className='text-amber-700 dark:text-amber-400' tabIndex={0} role='img' aria-label={t('usageLogs.modelLibraryPriceHint')}>
                  <CircleDollarSign className='size-4' />
                </span>
              </TooltipTrigger>
              <TooltipContent>{t('usageLogs.modelLibraryPriceHint')}</TooltipContent>
            </Tooltip>
          )}
        </div>
        <dl>
          <div>
            <dt>{t('usageLogs.columns.inputLabel')}</dt>
            <dd>{usage.promptTokens.toLocaleString(locale)}</dd>
            <dd>{amount(subtotal('prompt_tokens', 'decisions_input_tokens'))}</dd>
          </div>
          <div>
            <dt>{t('usageLogs.columns.outputLabel')}</dt>
            <dd>{usage.completionTokens.toLocaleString(locale)}</dd>
            <dd>{amount(subtotal('completion_tokens'))}</dd>
            {!!usage.completionReasoningTokens && <dd>{t('requests.columns.reasoning')} {usage.completionReasoningTokens.toLocaleString(locale)}</dd>}
          </div>
          <div>
            <dt>{t('usageLogs.columns.promptCachedTokens')}</dt>
            <dd>
              {cached.toLocaleString(locale)}
              {cached > 0 && usage.promptTokens > 0 && <small>{t('requests.columns.cacheHitRate', { rate: rate(cached) })}</small>}
            </dd>
            <dd>{amount(subtotal('prompt_cached_tokens', 'prompt_write_cached_tokens'))}</dd>
            {written > 0 && (
              <dd>
                {t('requests.columns.writeCache')} {written.toLocaleString(locale)}
                {usage.promptTokens > 0 && <span>{t('requests.columns.writeCacheRate', { rate: rate(written) })}</span>}
              </dd>
            )}
          </div>
          <div>
            <dt>{t('usageLogs.columns.totalTokens')}</dt>
            <dd>{usage.totalTokens.toLocaleString(locale)}</dd>
            <dd>{usage.totalCost == null ? t('usageCost.noPrice') : amount(usage.totalCost)}</dd>
          </div>
        </dl>
      </>}
    </section>
  );
}

function FailureNotice({ request, failed, quota, locating, onLocate }: {
  request: Request;
  failed?: RequestExecution;
  quota: boolean;
  locating: boolean;
  onLocate: () => void;
}) {
  const { t } = useTranslation();
  const body = request.responseBody;
  const code = body?.error?.code ?? body?.error_code ?? body?.error?.type;
  const status = body?.status_code ?? body?.error?.status_code;
  const showCode = (typeof code === 'string' || typeof code === 'number') && /^[a-zA-Z0-9_.-]{1,128}$/.test(String(code));
  const useExecution = failed && !quota;

  return (
    <aside className='wivre-detail-failure' data-testid='request-failure' role='alert'>
      <div data-testid={quota ? 'request-quota-error' : undefined}>
        <div className='wivre-attempt-title'>
          <AlertCircle className='text-destructive size-5 shrink-0' aria-hidden />
          <h3>{t('common.messages.errorMessage')}</h3>
          {typeof status === 'number' && status > 0 && <Badge variant='outline'>HTTP {status}</Badge>}
          {showCode && <Badge variant='outline' className='font-mono'>{code}</Badge>}
        </div>
        {quota && typeof body.error.message === 'string' && <p>{body.error.message}</p>}
        {failed && !quota && (
          <p className='flex flex-wrap items-center gap-x-2'>
            <span>{t('requests.detail.latestFailure')}</span>
            <span>#{extractNumberID(failed.id)}</span>
            {failed.channel?.name && <span>{failed.channel.name}</span>}
            {failed.responseStatusCode != null && failed.responseStatusCode > 0 && <code>HTTP {failed.responseStatusCode}</code>}
          </p>
        )}
        {!locating && !quota && !failed && !showCode && <p>{t('requests.detail.failureInResponse')}</p>}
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
  const [locateVersion, setLocateVersion] = useState(0);
  const tabs = useRef<HTMLDivElement>(null);
  const previousStatus = useRef(request.status);
  const inProgress = request.status === 'pending' || request.status === 'processing';
  const executions = useRequestExecutions(requestId, executionPage, { projectId, summaryOnly: true });
  const usage = useUsageLogs({
    first: 1, where: { requestID: requestId }, orderBy: { field: 'CREATED_AT', direction: 'DESC' },
  }, { projectId, enabled: !inProgress });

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
  const usageLog = usage.data?.edges[0]?.node;
  const count = executions.data?.totalCount;

  const locate = () => {
    setManualTab(failed && !quota ? 'executions' : 'response');
    setLocateVersion((value) => value + 1);
    window.requestAnimationFrame(() => {
      tabs.current?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus({ preventScroll: true });
      tabs.current?.scrollIntoView({ block: 'start' });
    });
  };

  return (
    <div className='wivre-request-report'>
      <section className='wivre-record-overview wivre-glass-card' data-testid='request-overview' aria-label={t('requests.detail.overview')}>
        <div className='wivre-record-model'>
          <strong>{request.modelID || t('requests.columns.unknown')}</strong>
          <StatusBadge status={request.status} />
          {request.format && <code>{request.format}</code>}
          {request.stream != null && <span>{t(request.stream ? 'requests.stream.streaming' : 'requests.stream.nonStreaming')}</span>}
          <span>{t(`requests.source.${request.source}`)}</span>
        </div>
        <dl>
          <div><dt>{t('requests.columns.channel')}</dt><dd><ChannelReference channel={request.channel ?? latest?.channel} /></dd></div>
          <div><dt>{t('requests.dialogs.requestDetail.fields.apiKeyName')}</dt><dd>{request.apiKey?.name || '—'}</dd></div>
          <div><dt>{t('requests.columns.latency')}</dt><dd>{duration(request.metricsLatencyMs)}</dd></div>
          <div><dt>{t('requests.columns.firstTokenLatency')}</dt><dd>{duration(request.metricsFirstTokenLatencyMs)}</dd></div>
        </dl>
        {request.status === 'failed' && (
          <FailureNotice request={request} quota={quota} failed={failed} locating={locating} onLocate={locate} />
        )}
        {usageLog && <UsageSummary usage={usageLog} />}
        {usage.isError && <DetailLoadError retry={() => void usage.refetch()} busy={usage.isFetching} />}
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
          </div>
          <TabsContent value='request' className='wivre-record-panel'>
            <PayloadDisclosure key={requestId}>
              {realtimeSession && typeof realtimeSession === 'object' && (
                <section className='space-y-3'>
                  <h3 className='text-base font-semibold'>
                    {t(realtimeRecordKind === 'response' ? 'requests.detail.realtimeResponseRecord' : 'requests.detail.realtimeSession')}
                  </h3>
                  {request.userAgent && <p className='text-muted-foreground text-xs'>{t('requests.columns.userAgent')} {request.userAgent}</p>}
                  <DetailJson data={{ ...realtimeSession, error_code: request.responseBody?.error_code, error: request.responseBody?.error }} />
                </section>
              )}
              <RequestBodyPanel source={request} />
            </PayloadDisclosure>
          </TabsContent>
          <TabsContent value='response' className='wivre-record-panel'>
            <PayloadDisclosure key={requestId}>
              <ResponseBodyPanel source={request} projectId={projectId}
                isLive={!!isPreviewStreaming && request.status === 'processing'} />
            </PayloadDisclosure>
          </TabsContent>
          <TabsContent value='executions' className='wivre-record-panel'>
            <ExecutionHistory key={locateVersion} requestId={requestId} projectId={projectId} firstPage={executions}
              initialId={request.status === 'failed' ? failed?.id : undefined} />
          </TabsContent>
        </Tabs>
      </section>
    </div>
  );
}
