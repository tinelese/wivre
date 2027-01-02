import { useId, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { format } from 'date-fns';
import { ArrowRight, ArrowUpRight, ChevronDown, Clock3, Copy, GitBranch, SlidersHorizontal, Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { extractNumberID, formatUserName } from '@/lib/utils';
import type { Request, RequestExecution } from '../data';
import { useRequestBodyActions } from '../utils/request-conversation-export';
import { getRealtimeRouteModel } from '../utils/upstream-model-audit';
import { safeDiagnosticText } from './request-detail-diagnostics';
import { ChannelReference } from './request-page-frame';

export function duration(ms?: number | null) {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—';
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
}

export function recordedDuration(record: Request | RequestExecution) {
  if (record.metricsLatencyMs != null && record.metricsLatencyMs >= 0) return record.metricsLatencyMs;
  if (record.status === 'processing' || record.status === 'pending') return undefined;
  const elapsed = record.updatedAt.getTime() - record.createdAt.getTime();
  return elapsed >= 0 ? elapsed : undefined;
}

export function Timing({ record, output }: { record: Request | RequestExecution; output?: number }) {
  const { t, i18n } = useTranslation();
  const elapsed = recordedDuration(record);
  const first = record.metricsFirstTokenLatencyMs;
  const reasoning = record.metricsReasoningDurationMs;
  const streaming = !!record.stream;
  const hasDuration = record.metricsLatencyMs != null && record.metricsLatencyMs >= 0;
  const split = streaming && hasDuration && elapsed != null && elapsed > 0 && first != null && first >= 0 && first <= elapsed;
  const after = split ? elapsed - first : undefined;
  const measured = streaming ? after : record.metricsLatencyMs;
  const rate = output != null && output > 0 && measured && measured > 0 ? output * 1000 / measured : undefined;
  if (elapsed == null && (first == null || first < 0) && (reasoning == null || reasoning <= 0)) return null;
  return (
    <section className='wivre-request-time' data-testid={'errorMessage' in record ? 'execution-timing' : 'request-timing'}
      aria-label={t('requests.columns.duration')}>
      <div>
        <Clock3 aria-hidden />
        {elapsed != null && (
          <span>
            {t(hasDuration ? 'requests.columns.duration' : 'requests.detail.wallTime')}
            <strong>{duration(elapsed)}</strong>
          </span>
        )}
        {first != null && first >= 0 && <span>{t('requests.columns.firstTokenLatency')}<strong>{duration(first)}</strong></span>}
        {after != null && <span>{t('requests.detail.afterFirst')}<strong>{duration(after)}</strong></span>}
        {reasoning != null && reasoning > 0 && <span>{t('requests.columns.reasoning')}<strong>{duration(reasoning)}</strong></span>}
        {rate != null && (
          <span title={t(streaming ? 'requests.metricColors.metrics.throughput' : 'requests.metricColors.metrics.throughputIncludingFirstToken')}>
            <Zap aria-hidden /><strong>{rate.toLocaleString(i18n.language, { maximumFractionDigits: 1 })}</strong>
            {t('requests.columns.tokensPerSecond')}
          </span>
        )}
      </div>
      {split && (
        <div className='wivre-time-track' aria-hidden>
          <span style={{ width: 100 * first / elapsed + '%' }} />
        </div>
      )}
    </section>
  );
}

export function RouteSummary({ request, latest, count, inspect }: {
  request: Request; latest?: RequestExecution; count?: number; inspect: () => void;
}) {
  const { t } = useTranslation();
  const channel = latest?.channel ?? request.channel;
  const routed = latest?.modelID || getRealtimeRouteModel(request.format, request.usageLogs?.edges?.[0]?.node?.modelID);
  const reported = latest?.upstreamModelID;
  const mismatch = !!reported && !!routed && reported !== routed;
  const fields: [string, ReactNode][] = [];
  if (channel?.name) fields.push([t('requests.columns.channel'), <ChannelReference channel={channel} />]);
  if (routed) fields.push([t('requests.detail.routedModel'), routed]);
  if (reported) fields.push([t('requests.detail.upstreamModels'), <span data-mismatch={mismatch}>{reported}</span>]);
  if (!fields.length && !count) return null;
  return (
    <div className='wivre-request-route' data-testid='request-routing'>
      {fields.map(([label, value], index) => (
        <div key={label}>
          {index > 0 && <ArrowRight aria-hidden />}
          <div><span>{label}</span><strong>{value}</strong></div>
        </div>
      ))}
      {!!count && (
        <Button variant='ghost' size='sm' onClick={inspect} data-testid='request-route-history'>
          <GitBranch aria-hidden />
          {count > 1 ? t('requests.detail.retries', { retries: count - 1 }) : t('requests.tooltips.executionChain')}
          <ArrowRight aria-hidden />
        </Button>
      )}
    </div>
  );
}

export function Metadata({ request, projectId }: { request: Request; projectId?: string | null }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const id = useId();
  const { copyBody } = useRequestBodyActions();
  const trace = request.trace;
  const thread = trace?.thread;
  const canOpen = !!projectId && (!request.projectID || projectId === request.projectID);
  const caller = formatUserName(request.apiKey?.user?.firstName, request.apiKey?.user?.lastName);
  const ended = request.status !== 'processing' && request.status !== 'pending';
  const rows: [string, string | null | undefined][] = [
    [t('requests.dialogs.requestDetail.fields.startTime'), format(request.createdAt, 'yyyy-MM-dd HH:mm:ss.SSS')],
    [t('requests.dialogs.requestDetail.fields.endTime'), ended ? format(request.updatedAt, 'yyyy-MM-dd HH:mm:ss.SSS') : null],
    [t('traces.columns.project'), request.projectID && '#' + extractNumberID(request.projectID)],
    [t('requests.columns.caller'), caller],
    [t('requests.dialogs.requestDetail.fields.apiKeyName'), request.apiKey?.name],
    [t('requests.columns.clientIP'), request.clientIP],
    [t('requests.columns.userAgent'), request.userAgent],
    [t('requests.detail.externalId'), request.externalID],
    [t('requests.columns.reasoningEffort'), request.reasoningEffort],
    [t('requests.columns.responseChunks'), request.responseChunks?.length ? String(request.responseChunks.length) : null],
  ];

  return (
    <section className='wivre-request-meta'>
      <div className='wivre-request-meta-links'>
        <button type='button' aria-controls={id} aria-expanded={open} data-testid='request-metadata' onClick={() => setOpen(!open)}>
          <SlidersHorizontal aria-hidden />{t('requests.detail.metadata')}<ChevronDown aria-hidden />
        </button>
        {trace && canOpen && (
          <Link to='/project/traces/$traceId' params={{ traceId: trace.id }} data-testid='request-trace'>
            {t('traces.common.badges.trace')} #{extractNumberID(trace.id)}<ArrowUpRight aria-hidden />
          </Link>
        )}
        {thread && canOpen && (
          <Link to='/project/threads/$threadId' params={{ threadId: thread.id }} data-testid='request-thread'>
            {t('traces.columns.thread')} #{extractNumberID(thread.id)}<ArrowUpRight aria-hidden />
          </Link>
        )}
      </div>
      <div id={id} hidden={!open}>
        {open && (
          <dl data-testid='request-metadata-content'>
            {rows.map(([label, value]) => value && (
              <div key={label}>
                <dt>{label}</dt><dd>{safeDiagnosticText(value)}</dd>
              </div>
            ))}
            {[[t('traces.columns.traceId'), trace?.traceID], [t('threads.columns.threadId'), thread?.threadID]]
              .map(([label, value]) => value && (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    <code>{safeDiagnosticText(value)}</code>
                    <Button size='icon' variant='ghost' aria-label={t('requests.actions.copy') + ' · ' + label}
                      onClick={() => void copyBody(safeDiagnosticText(value))}><Copy aria-hidden /></Button>
                  </dd>
                </div>
              ))}
          </dl>
        )}
      </div>
    </section>
  );
}
