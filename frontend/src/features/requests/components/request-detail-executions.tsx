import { useId, useState } from 'react';
import { format } from 'date-fns';
import { AlertCircle, ChevronLeft, ChevronRight, Columns2, Copy, LoaderCircle, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { extractNumberID } from '@/lib/utils';
import { type Request, type RequestExecution, type RequestStatus, useRequestExecutions } from '../data';
import { getExecutionModelAuditVerdict, MODEL_AUDIT_VERDICT_CLASS } from '../utils/upstream-model-audit';
import { ExecutionSpeed } from './execution-speed';
import { getStatusColor } from './help';
import { ChannelReference } from './request-page-frame';
import { useRequestBodyActions } from '../utils/request-conversation-export';
import { endpointForDisplay, hasPayload, safeDiagnosticText } from './request-detail-diagnostics';
import { duration, recordedDuration, Timing } from './request-detail-overview';
import { RequestJsonBody } from './request-json-body';
import { DetailActions, RequestBodyPanel, ResponseBodyPanel } from './request-detail-payload';

export const executionPage = { first: 10, orderBy: { field: 'CREATED_AT', direction: 'DESC' } } as const;
type AttemptQuery = ReturnType<typeof useRequestExecutions>;
type QueryScope = { request: Request; projectId?: string | null };

export function StatusBadge({ status }: { status: RequestStatus }) {
  const { t } = useTranslation();
  return <Badge variant='secondary' data-status={status} className={getStatusColor(status)}>{t(`requests.status.${status}`)}</Badge>;
}

export function LoadingDetail() {
  const { t } = useTranslation();
  return (
    <div className='text-muted-foreground flex items-center justify-center gap-2 py-10 text-sm' role='status'>
      <LoaderCircle className='size-5 animate-spin' aria-hidden />{t('common.loading')}
    </div>
  );
}

export function DetailLoadError({ retry, busy }: { retry: () => void; busy?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className='flex flex-wrap items-center justify-center gap-3 py-5 text-sm' role='alert'>
      <AlertCircle className='text-destructive size-4 shrink-0' aria-hidden />
      {t('common.errors.loadFailed')}
      <Button variant='outline' size='sm' disabled={busy} onClick={retry}>
        <RefreshCw aria-hidden />{t('common.refresh')}
      </Button>
    </div>
  );
}

function Comparison({ request, source, kind }: { request: Request; source: RequestExecution; kind: string }) {
  const { t } = useTranslation();
  const side = (record: Request | RequestExecution) => {
    const data = kind === 'request' ? record.requestBody : hasPayload(record.responseBody) ? record.responseBody : record.responseChunks;
    return hasPayload(data) ? <RequestJsonBody data={data} /> :
      <p className='text-muted-foreground p-4 text-sm'>{t(kind === 'request' ? 'requests.drawer.noRequestBody' : 'requests.detail.noResponse')}</p>;
  };
  return (
    <div className='wivre-attempt-comparison' data-testid='request-upstream-comparison'>
      <section>
        <h4>{t(kind === 'request' ? 'requests.detail.clientRequest' : 'requests.detail.clientResponse')}</h4>
        {side(request)}
      </section>
      <section>
        <h4>{t(kind === 'request' ? 'requests.detail.upstreamRequest' : 'requests.detail.upstreamResponse')}</h4>
        {side(source)}
      </section>
    </div>
  );
}

function AttemptPayload({ request, projectId, executionId }: QueryScope & { executionId: string }) {
  const { t } = useTranslation();
  const { copyBody } = useRequestBodyActions();
  const [kind, setKind] = useState('response');
  const [compare, setCompare] = useState(false);
  const query = useRequestExecutions(request.id, { first: 1, where: { id: executionId } }, { projectId });
  const source = query.data?.edges.find(({ node }) => node.id === executionId)?.node;
  if (query.isLoading) return <LoadingDetail />;
  if (query.isError || !source) return <DetailLoadError retry={() => void query.refetch()} busy={query.isFetching} />;
  const upstream = endpointForDisplay(source.requestURL);
  const sent = typeof source.requestBody?.model === 'string' ? source.requestBody.model : undefined;
  const canCompare = kind === 'request'
    ? hasPayload(request.requestBody) && hasPayload(source.requestBody)
    : (hasPayload(request.responseBody) || hasPayload(request.responseChunks))
      && (hasPayload(source.responseBody) || hasPayload(source.responseChunks));
  const comparing = canCompare && compare;
  return (
    <div className='wivre-attempt-wire'>
      {(upstream || sent) && (
        <div className='wivre-endpoint'>
          {sent && <span>{t('requests.detail.sentModel')} <code>{safeDiagnosticText(sent)}</code></span>}
          {upstream && (
            <div>
              <code>{upstream}</code>
              <Button variant='ghost' size='icon' aria-label={t('requests.actions.copy') + ' URL'} onClick={() => void copyBody(upstream)}>
                <Copy aria-hidden />
              </Button>
            </div>
          )}
        </div>
      )}
      <Tabs value={kind} onValueChange={setKind} className='wivre-attempt-payload'>
        <div className='wivre-detail-toolbar'>
          <TabsList aria-label={t('requests.dialogs.requestDetail.execution', { index: extractNumberID(source.id) })}>
            <TabsTrigger value='request'>{t('requests.detail.upstreamRequest')}</TabsTrigger>
            <TabsTrigger value='response'>{t('requests.detail.upstreamResponse')}</TabsTrigger>
          </TabsList>
          {canCompare && (
            <Button size='sm' variant={comparing ? 'secondary' : 'outline'} aria-pressed={comparing}
              data-testid='request-compare-upstream' onClick={() => setCompare(!compare)}>
              <Columns2 aria-hidden />{t('requests.detail.compare')}
            </Button>
          )}
        </div>
        <TabsContent value='request'>
          {comparing ? <Comparison request={request} source={source} kind={kind} /> : <RequestBodyPanel source={source} />}
        </TabsContent>
        <TabsContent value='response'>
          {comparing ? <Comparison request={request} source={source} kind={kind} /> : <ResponseBodyPanel source={source} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function AttemptDetails({ request, projectId, attempt }: QueryScope & { attempt: RequestExecution }) {
  const { t } = useTranslation();
  const model = getExecutionModelAuditVerdict(attempt, t);
  const ended = attempt.status !== 'processing' && attempt.status !== 'pending';
  const id = extractNumberID(attempt.id);
  const error = attempt.errorMessage ? safeDiagnosticText(attempt.errorMessage) : undefined;
  const offset = attempt.createdAt.getTime() - request.createdAt.getTime();
  const tier = (value: string) => t('requests.speed.' + value, { defaultValue: value });
  return (
    <article className='wivre-attempt-detail' data-testid='request-execution' data-execution-id={attempt.id}>
      <div className='wivre-attempt-title'>
        <h3>{t('requests.dialogs.requestDetail.execution', { index: id })}</h3>
        <StatusBadge status={attempt.status} />
        {attempt.responseStatusCode != null && attempt.responseStatusCode > 0 && (
          <Badge variant='outline' className='font-mono'>HTTP {attempt.responseStatusCode}</Badge>
        )}
        <ExecutionSpeed execution={attempt} />
        {attempt.passThroughApplied && <Badge variant='outline'>{t('requests.tooltips.passThroughApplied')}</Badge>}
      </div>

      {error && (
        <section className='wivre-attempt-error'>
          <div className='wivre-detail-toolbar'>
            <h4 className='flex items-center gap-2 text-sm font-semibold'>
              <AlertCircle className='size-4 shrink-0' aria-hidden />{t('common.messages.errorMessage')}
            </h4>
            <DetailActions label={t('common.messages.errorMessage')} value={error} filename={`execution-${id}-error.json`} />
          </div>
          <p tabIndex={0}>{error}</p>
        </section>
      )}

      <dl className='wivre-attempt-fields'>
        {attempt.channel?.name && (
          <div>
            <dt>{t('requests.columns.channel')}</dt>
            <dd><ChannelReference channel={attempt.channel} /></dd>
            {(attempt.channelAPIKeySuffix || attempt.channelAPIKeyIndex != null) && (
              <dd className='flex flex-wrap items-center gap-1.5 text-xs'>
                <span>{t('requests.columns.upstreamApiKey')}</span>
                {attempt.channelAPIKeyIndex != null && <code>#{attempt.channelAPIKeyIndex}</code>}
                {attempt.channelAPIKeySuffix && <code>••••{attempt.channelAPIKeySuffix.slice(-4)}</code>}
              </dd>
            )}
          </div>
        )}
        {attempt.modelID && <div><dt>{t('requests.detail.routedModel')}</dt><dd><code>{attempt.modelID}</code></dd></div>}
        {attempt.upstreamModelID && (
          <div><dt>{t('requests.detail.upstreamModels')}</dt><dd><code>{attempt.upstreamModelID}</code></dd></div>
        )}
        {attempt.format && (
          <div><dt>{t('requests.columns.apiFormat')}</dt><dd>{attempt.format}</dd>
            {attempt.stream != null && <dd>{t(attempt.stream ? 'requests.stream.streaming' : 'requests.stream.nonStreaming')}</dd>}
          </div>
        )}
        <div><dt>{t('requests.dialogs.requestDetail.fields.startTime')}</dt>
          <dd>{format(attempt.createdAt, 'HH:mm:ss.SSS')} {offset >= 0 && <small>+{duration(offset)}</small>}</dd>
        </div>
        {ended && <div><dt>{t('requests.dialogs.requestDetail.fields.endTime')}</dt><dd>{format(attempt.updatedAt, 'HH:mm:ss.SSS')}</dd></div>}
        {attempt.reasoningEffort && <div><dt>{t('requests.columns.reasoningEffort')}</dt><dd>{attempt.reasoningEffort}</dd></div>}
        {attempt.externalID && <div><dt>{t('requests.detail.externalId')}</dt><dd>{safeDiagnosticText(attempt.externalID)}</dd></div>}
      </dl>
      <div className='wivre-model-evidence'>
        <p className={MODEL_AUDIT_VERDICT_CLASS[model.tone]}>{model.message}</p>
        {(attempt.requestedServiceTier || attempt.reportedServiceTier) && (
          <p>{t('requests.speed.evidence', {
            requested: tier(attempt.requestedServiceTier || 'unknown'),
            reported: tier(attempt.reportedServiceTier || 'unknown'),
          })}</p>
        )}
      </div>
      <Timing record={attempt} />
      <AttemptPayload request={request} projectId={projectId} executionId={attempt.id} />
    </article>
  );
}

export function ExecutionHistory({ request, projectId, firstPage, initialId }: QueryScope & {
  firstPage: AttemptQuery;
  initialId?: string;
}) {
  const { t } = useTranslation();
  const requestId = request.id;
  const [filter, setFilter] = useState<boolean>();
  const failedOnly = filter ?? (!!initialId && !firstPage.data?.edges.some(({ node }) => node.id === initialId));
  const [cursors, setCursors] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const panelId = useId();
  const otherPage = failedOnly || cursors.length > 0;
  const page = useRequestExecutions(requestId, {
    ...executionPage,
    after: cursors.at(-1),
    where: failedOnly ? { status: 'failed' } : undefined,
  }, { projectId, summaryOnly: true, enabled: otherPage });
  const query = otherPage ? page : firstPage;
  const attempts = query.data?.edges ?? [];
  const target = selectedId ?? (!cursors.length && filter == null ? initialId : undefined);
  const selected = attempts.find(({ node }) => node.id === target)?.node ?? attempts[0]?.node;
  const cursor = query.data?.pageInfo.endCursor;
  const next = query.data?.pageInfo.hasNextPage && cursor;
  const total = query.data?.totalCount;
  const showPager = cursors.length > 0 || !!next;
  const move = (history: string[]) => {
    setSelectedId(undefined);
    setCursors(history);
  };

  return (
    <div className='wivre-executions' data-testid='request-executions'>
      <div className='wivre-detail-toolbar'>
        <div className='wivre-detail-actions'>
          <Button size='sm' variant={failedOnly ? 'secondary' : 'outline'} aria-pressed={failedOnly}
            data-testid='request-failed-executions' onClick={() => { setFilter(!failedOnly); move([]); }}>
            <AlertCircle aria-hidden />{t('requests.detail.failedOnly')}
          </Button>
          <Button size='icon' variant='outline' aria-label={t('common.refresh')} title={t('common.refresh')}
            disabled={query.isFetching} onClick={() => void query.refetch()}>
            <RefreshCw aria-hidden className={query.isFetching ? 'animate-spin' : ''} />
          </Button>
        </div>
        <div className='wivre-execution-pages'>
          {total != null && total > 0 && (
            <span className='text-muted-foreground text-xs tabular-nums'>
              {t('pagination.showing', {
                start: cursors.length * executionPage.first + 1,
                end: cursors.length * executionPage.first + attempts.length,
                total,
              })}
            </span>
          )}
          {showPager && (
            <>
              <Button size='icon' variant='outline' aria-label={t('pagination.previousPage')}
                disabled={!cursors.length} onClick={() => move(cursors.slice(0, -1))}>
                <ChevronLeft aria-hidden />
              </Button>
              <Button size='icon' variant='outline' aria-label={t('pagination.nextPage')}
                disabled={!next || query.isFetching} onClick={() => { if (next) move([...cursors, next]); }}>
                <ChevronRight aria-hidden />
              </Button>
            </>
          )}
        </div>
      </div>
      {query.isLoading ? <LoadingDetail /> : query.isError ? (
        <DetailLoadError retry={() => void query.refetch()} busy={query.isFetching} />
      ) : !selected ? (
        <p role='status' className='text-muted-foreground py-6 text-center text-sm'>
          {t(failedOnly ? 'requests.detail.noFailures' : 'requests.dialogs.requestDetail.noExecutions')}
        </p>
      ) : (
        <div className='wivre-attempt-browser' data-multiple={attempts.length > 1}>
          {attempts.length > 1 && (
            <nav aria-label={t('requests.detail.tabs.executions')} className='wivre-attempt-list'>
              {attempts.map(({ node }) => (
                <button type='button' key={node.id} aria-pressed={node.id === selected.id} aria-controls={panelId}
                  onClick={() => setSelectedId(node.id)}>
                  <span className='wivre-attempt-summary'>
                    <code>#{extractNumberID(node.id)}</code>
                    <StatusBadge status={node.status} />
                  </span>
                  <strong>{node.channel?.name || node.modelID || t('requests.columns.unknown')}</strong>
                  <span className='wivre-attempt-summary'>
                    <span>{format(node.createdAt, 'HH:mm:ss')}</span>
                    {node.responseStatusCode != null && node.responseStatusCode > 0 && <span>HTTP {node.responseStatusCode}</span>}
                    <span>{duration(recordedDuration(node))}</span>
                  </span>
                </button>
              ))}
            </nav>
          )}
          <div id={panelId}>
            <AttemptDetails key={selected.id} attempt={selected} request={request} projectId={projectId} />
          </div>
        </div>
      )}
    </div>
  );
}
