import { useId, useState } from 'react';
import { format } from 'date-fns';
import { AlertCircle, ChevronLeft, ChevronRight, LoaderCircle, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { extractNumberID } from '@/lib/utils';
import { type RequestExecution, type RequestStatus, useRequestExecutions } from '../data';
import { getExecutionModelAuditVerdict, MODEL_AUDIT_VERDICT_CLASS } from '../utils/upstream-model-audit';
import { ExecutionSpeed } from './execution-speed';
import { getStatusColor } from './help';
import { ChannelReference, PayloadDisclosure } from './request-page-frame';
import { DetailActions, RequestBodyPanel, ResponseBodyPanel } from './request-detail-payload';

export const executionPage = { first: 10, orderBy: { field: 'CREATED_AT', direction: 'DESC' } } as const;
type AttemptQuery = ReturnType<typeof useRequestExecutions>;
type QueryScope = { requestId: string; projectId?: string | null };

export function duration(ms?: number | null) {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—';
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
}

export function StatusBadge({ status }: { status: RequestStatus }) {
  const { t } = useTranslation();
  return <Badge variant='secondary' data-status={status} className={getStatusColor(status)}>{t(`requests.status.${status}`)}</Badge>;
}

function attemptLatency(attempt: RequestExecution) {
  if (attempt.metricsLatencyMs != null) return duration(attempt.metricsLatencyMs);
  if (attempt.status === 'processing' || attempt.status === 'pending') return '—';
  return duration(attempt.updatedAt.getTime() - attempt.createdAt.getTime());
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

function AttemptPayload({ requestId, projectId, executionId }: QueryScope & { executionId: string }) {
  const { t } = useTranslation();
  const query = useRequestExecutions(requestId, { first: 1, where: { id: executionId } }, { projectId });
  const source = query.data?.edges.find(({ node }) => node.id === executionId)?.node;
  if (query.isLoading) return <LoadingDetail />;
  if (query.isError || !source) return <DetailLoadError retry={() => void query.refetch()} busy={query.isFetching} />;

  return (
    <Tabs defaultValue='response' className='wivre-attempt-payload'>
      <TabsList aria-label={t('requests.dialogs.requestDetail.execution', { index: extractNumberID(source.id) })}>
        <TabsTrigger value='request'>{t('requests.detail.upstreamRequest')}</TabsTrigger>
        <TabsTrigger value='response'>{t('requests.detail.upstreamResponse')}</TabsTrigger>
      </TabsList>
      <TabsContent value='request'><RequestBodyPanel source={source} /></TabsContent>
      <TabsContent value='response'><ResponseBodyPanel source={source} /></TabsContent>
    </Tabs>
  );
}

function AttemptDetails({ requestId, projectId, attempt }: QueryScope & { attempt: RequestExecution }) {
  const { t } = useTranslation();
  const model = getExecutionModelAuditVerdict(attempt, t);
  const ended = attempt.status !== 'processing' && attempt.status !== 'pending';
  const id = extractNumberID(attempt.id);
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

      {attempt.errorMessage && (
        <section className='wivre-attempt-error'>
          <div className='wivre-detail-toolbar'>
            <h4 className='flex items-center gap-2 text-sm font-semibold'>
              <AlertCircle className='size-4 shrink-0' aria-hidden />{t('common.messages.errorMessage')}
            </h4>
            <DetailActions label={t('common.messages.errorMessage')} value={attempt.errorMessage} filename={`execution-${id}-error.json`} />
          </div>
          <p tabIndex={0}>{attempt.errorMessage}</p>
        </section>
      )}

      <dl className='wivre-attempt-fields'>
        <div>
          <dt>{t('requests.columns.channel')}</dt>
          <dd><ChannelReference channel={attempt.channel} /></dd>
          {(attempt.channelAPIKeySuffix || attempt.channelAPIKeyIndex != null) && (
            <dd className='flex flex-wrap items-center gap-1.5 text-xs'>
              <span>{t('requests.columns.upstreamApiKey')}</span>
              {attempt.channelAPIKeyIndex != null && <code>#{attempt.channelAPIKeyIndex}</code>}
              {attempt.channelAPIKeySuffix && <code>••••{attempt.channelAPIKeySuffix}</code>}
            </dd>
          )}
        </div>
        <div>
          <dt>{t('requests.detail.routedModel')}</dt>
          <dd><code>{attempt.modelID || t('requests.columns.unknown')}</code></dd>
        </div>
        <div>
          <dt>{t('requests.detail.upstreamModels')}</dt>
          <dd><code>{attempt.upstreamModelID || t('requests.columns.unknown')}</code></dd>
        </div>
        <div>
          <dt>{t('requests.columns.apiFormat')}</dt>
          <dd>{attempt.format || '—'}</dd>
        </div>
      </dl>
      <p className={MODEL_AUDIT_VERDICT_CLASS[model.tone]}>{model.message}</p>
      <dl className='wivre-attempt-fields'>
        <div><dt>{t('requests.dialogs.requestDetail.fields.startTime')}</dt><dd>{format(attempt.createdAt, 'yyyy-MM-dd HH:mm:ss')}</dd></div>
        <div><dt>{t('requests.dialogs.requestDetail.fields.endTime')}</dt><dd>{ended ? format(attempt.updatedAt, 'yyyy-MM-dd HH:mm:ss') : '—'}</dd></div>
        <div><dt>{t('requests.columns.latency')}</dt><dd>{attemptLatency(attempt)}</dd></div>
        <div><dt>{t('requests.columns.firstTokenLatency')}</dt><dd>{duration(attempt.metricsFirstTokenLatencyMs)}</dd></div>
      </dl>
      <PayloadDisclosure key={attempt.id}>
        <AttemptPayload requestId={requestId} projectId={projectId} executionId={attempt.id} />
      </PayloadDisclosure>
    </article>
  );
}

export function ExecutionHistory({ requestId, projectId, firstPage, initialId }: QueryScope & {
  firstPage: AttemptQuery;
  initialId?: string;
}) {
  const { t } = useTranslation();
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
                    <span>{attemptLatency(node)}</span>
                  </span>
                </button>
              ))}
            </nav>
          )}
          <div id={panelId}>
            <AttemptDetails key={selected.id} attempt={selected} requestId={requestId} projectId={projectId} />
          </div>
        </div>
      )}
    </div>
  );
}
