import { useTranslation } from 'react-i18next';
import { AlertCircle, ArrowDownLeft, ArrowUpRight, ChevronDown, Clock3, Copy, Radio, Timer, Zap } from 'lucide-react';
import { extractNumberID } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useRequestExecutions, type Request } from '../data';
import { useRequestBodyActions } from '../utils/request-conversation-export';
import { getTokensPerSecondValue } from '../utils/tokens-per-second';
import { summarizeRequestError } from './request-detail-diagnostics';

function elapsed(ms: number | null | undefined, language: string) {
  if (ms == null || ms < 0 || !Number.isFinite(ms)) return undefined;
  return ms < 1000 ? ms + ' ms' : (ms / 1000).toLocaleString(language, { maximumFractionDigits: 2 }) + ' s';
}

// Only failed requests need a lookup. Never load execution payloads here.
export function useInspectorFailure(request: Request | undefined, projectId?: string | null) {
  const failed = request?.status === 'failed';
  const quota = failed && request?.responseBody?.error?.type === 'quota_routing_error';
  const failure = useRequestExecutions(request?.id ?? '', {
    first: 1, orderBy: { field: 'CREATED_AT', direction: 'DESC' }, where: { status: 'failed' },
  }, { projectId, summaryOnly: true, enabled: failed && !quota });
  if (!failed) return;
  const attempt = quota ? undefined : failure.data?.edges[0]?.node;
  const { status, code, message } = summarizeRequestError(request?.responseBody, attempt);
  return { attempt, code, message, http: status ? 'HTTP ' + status : undefined, busy: failure.isLoading };
}

type Failure = ReturnType<typeof useInspectorFailure>;

export function InspectorError({ failure, openDetail }: { failure: NonNullable<Failure>; openDetail: () => void }) {
  const { t } = useTranslation();
  const { attempt, http, code, message, busy } = failure;
  return (
    <section className='wivre-inspector-error'>
      <strong>{t(attempt ? 'requests.detail.latestFailure' : 'requests.status.failed')}
        {attempt && ' #' + extractNumberID(attempt.id)}</strong>
      {http && <code>{http}</code>}
      {code && <code>{code}</code>}
      {message && <p>{message}</p>}
      <Button variant='outline' size='sm' onClick={openDetail}>
        {t(busy ? 'common.loading' : attempt ? 'requests.detail.locateFailure' : 'requests.detail.inspectResponse')}<ArrowUpRight aria-hidden />
      </Button>
    </section>
  );
}

export function RequestViewerSummary({ request, failure, permissions, openDetail }: {
  request: Request;
  failure: Failure;
  permissions: { canViewChannels: boolean; canViewApiKeys: boolean };
  openDetail: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { copyBody } = useRequestBodyActions();
  const usage = request.usageLogs?.edges?.[0]?.node;
  const channel = permissions.canViewChannels ? request.channel?.name ?? failure?.attempt?.channel?.name : undefined;
  const total = elapsed(request.metricsLatencyMs, i18n.language);
  const first = elapsed(request.metricsFirstTokenLatencyMs, i18n.language);
  const number = (value: number | null | undefined) => value?.toLocaleString(i18n.language, { maximumFractionDigits: 1 });
  const speed = getTokensPerSecondValue(request);
  const date = new Date(request.createdAt);
  const rows = [
    [t('requests.columns.model'), request.modelID],
    [t('requests.columns.reasoningEffort'), request.reasoningEffort],
    [t('requests.columns.apiFormat'), request.format],
    [t('requests.columns.channel'), channel],
    [t('requests.dialogs.requestDetail.fields.apiKeyName'), permissions.canViewApiKeys ? request.apiKey?.name : undefined],
    [t('requests.columns.source'), t('requests.source.' + request.source)],
    [t('requests.dialogs.requestDetail.fields.startTime'), date.toLocaleString(i18n.language)],
    [t('requests.columns.stream'), request.stream == null ? undefined : t(request.stream ? 'requests.stream.streaming' : 'requests.stream.nonStreaming')],
    [t('requests.columns.firstTokenLatency'), first],
    [t('requests.columns.duration'), total],
    [t('requests.columns.tokensPerSecond'), number(speed)],
    [t('requests.tooltips.inputTokens'), number(usage?.promptTokens)],
    [t('requests.tooltips.outputTokens'), number(usage?.completionTokens)],
    [t('requests.columns.readCache'), number(usage?.promptCachedTokens)],
    [t('requests.columns.writeCache'), number(usage?.promptWriteCachedTokens)],
    [t('requests.columns.reasoning'), number(usage?.completionReasoningTokens)],
    [t('requests.columns.tokens'), number(usage?.totalTokens)],
  ];
  return (
    <Popover modal>
      <PopoverTrigger asChild>
        <button type='button' className='wivre-inspector-summary' data-testid='request-inspector-summary'
          aria-label={t('requests.detail.overview')} title={t('requests.detail.overview')}>
          {failure && (
            <span className='wivre-inspector-failure' data-testid='request-inspector-failure'>
              <AlertCircle aria-hidden /><span>{failure.http || failure.code || t('requests.status.failed')}</span>
            </span>
          )}
          {channel && <span className='wivre-inspector-channel'><Radio aria-hidden /><span>{channel}</span></span>}
          {total && <span title={t('requests.columns.duration')}><Clock3 aria-hidden /><small>{t('requests.columns.duration')}</small>{total}</span>}
          {first && <span className='wivre-inspector-extra' title={t('requests.columns.firstTokenLatency')}><Timer aria-hidden />{first}</span>}
          {usage?.promptTokens != null && (
            <span title={t('requests.tooltips.inputTokens')}><ArrowUpRight aria-hidden /><small>{t('requests.columns.input')}</small>{number(usage.promptTokens)}</span>
          )}
          {usage?.completionTokens != null && (
            <span title={t('requests.tooltips.outputTokens')}><ArrowDownLeft aria-hidden /><small>{t('requests.columns.output')}</small>{number(usage.completionTokens)}</span>
          )}
          {speed != null && <span className='wivre-inspector-extra'><Zap aria-hidden />{number(speed)} tok/s</span>}
          {!channel && !failure && !total && usage == null && <span>{request.format || t('requests.detail.overview')}</span>}
          <ChevronDown className='ms-auto' aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align='start' className='wivre-inspector-details w-96' aria-label={t('requests.detail.overview')}>
        <div className='flex items-center justify-between gap-3'>
          <strong>#{extractNumberID(request.id)}</strong>
          <Button size='sm' variant='ghost' onClick={() => void copyBody(extractNumberID(request.id))}>
            <Copy aria-hidden />{t('requests.actions.copyRequestId')}
          </Button>
        </div>
        {failure && <InspectorError failure={failure} openDetail={openDetail} />}
        <dl>
          {rows.map(([label, value]) => value != null && value !== '' && (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}
