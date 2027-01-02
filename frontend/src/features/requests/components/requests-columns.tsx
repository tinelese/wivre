'use client';

import { useMemo, useState, type MouseEvent } from 'react';
import { format } from 'date-fns';
import { Link } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
import {
  IconAlertTriangle,
  IconArrowsExchange,
  IconArrowsJoin2,
  IconCheck,
  IconCoin,
  IconInfoCircle,
  IconQuestionMark,
  IconRoute,
} from '@tabler/icons-react';
import { dateLocale } from '@/lib/date-locale';
import { ArrowDownLeft, ArrowUpRight, Ban, LoaderCircle, Shuffle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { cn, extractNumberID, formatUserName } from '@/lib/utils';
import { formatDuration } from '@/utils/format-duration';
import { usePaginationSearch } from '@/hooks/use-pagination-search';
import { usePermissions } from '@/hooks/usePermissions';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { ExecutionSpeed } from '@/features/requests/components/execution-speed';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useGeneralSettings, useSecuritySettings, useUpdateSecuritySettings } from '@/features/system/data/system';
import { useRequestPermissions } from '../../../hooks/useRequestPermissions';
import { useSwitchRequestChannel } from '../data';
import { Request } from '../data/schema';
import { type MetricColorKey, metricColorTextClass } from '../utils/metric-colors';
import { matchesRequestChannelFilter, matchesRequestStatusFilter } from '../utils/request-filters';
import {
  calculateTokensPerSecond,
  calculateTotalTimeTokensPerSecond,
  getEffectiveRequestLatencyMs,
  getTokensPerSecondValue,
  getTotalTimeTokensPerSecondValue,
} from '../utils/tokens-per-second';
import { getRealtimeRouteModel, getRequestModelAuditTooltip, getUpstreamModelAudit } from '../utils/upstream-model-audit';
import { useMetricColorSettings } from '../utils/use-metric-colors';
import { getStatusColor } from './help';

interface UseRequestsColumnsOptions {
  onBodyClick?: (requestId: string) => void;
  onViewDetail?: (requestId: string) => void;
}

function SwitchChannelAction({ requestId, channelName }: { requestId: string; channelName: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const switchChannel = useSwitchRequestChannel();

  const handleConfirm = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();

    try {
      await switchChannel.mutateAsync(requestId);
      setOpen(false);
      toast.success(t('requests.actions.switchChannelAccepted'));
    } catch (error) {
      const message = error instanceof Error ? error.message : t('requests.actions.switchChannelFailed');
      toast.error(message);
    }
  };

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            className='text-muted-foreground h-6 w-6 shrink-0 rounded-md border border-dashed border-transparent hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 dark:hover:border-amber-700/60 dark:hover:bg-amber-950/30 dark:hover:text-amber-300'
            disabled={switchChannel.isPending}
            onClick={(event) => {
              event.stopPropagation();
              setOpen(true);
            }}
            aria-label={t('requests.actions.switchChannel')}
          >
            {switchChannel.isPending ? <LoaderCircle className='h-3.5 w-3.5 animate-spin' /> : <Shuffle className='h-3.5 w-3.5' />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t('requests.actions.switchChannel')}</TooltipContent>
      </Tooltip>

      <AlertDialog open={open} onOpenChange={(nextOpen) => !switchChannel.isPending && setOpen(nextOpen)}>
        <AlertDialogContent onClick={(event) => event.stopPropagation()}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('requests.dialogs.switchChannel.title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('requests.dialogs.switchChannel.description', { channel: channelName })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={switchChannel.isPending}>{t('common.buttons.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirm} disabled={switchChannel.isPending}>
              {switchChannel.isPending && <LoaderCircle className='mr-2 h-4 w-4 animate-spin' />}
              {t('requests.actions.switchChannel')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export const MODEL_ID_COLUMN = 'modelID' as const;

// Cache-rate display for the tokens column. The input line carries the cache
// hit rate and the output line carries the reasoning count, so each metric
// sits on the line of the tokens it qualifies; each renders only when its own
// tokens are non-zero, and the rate is the cached share of the prompt (0
// without prompt tokens). Top-level so tests can execute the display logic
// without React.
export interface TokensColumnCacheDisplay {
  showReasoning: boolean;
  showCacheRate: boolean;
  cacheRate: string;
}

export function tokensColumnCacheDisplay(promptTokens: number, cachedTokens: number, reasoningTokens: number): TokensColumnCacheDisplay {
  return {
    showReasoning: reasoningTokens > 0,
    showCacheRate: cachedTokens > 0,
    cacheRate: (promptTokens > 0 ? (cachedTokens / promptTokens) * 100 : 0).toFixed(1),
  };
}

export function useRequestsColumns(options?: UseRequestsColumnsOptions): ColumnDef<Request>[] {
  const { t, i18n } = useTranslation();
  const metricColors = useMetricColorSettings();
  const locale = dateLocale(i18n.language);
  const { canViewChannels } = useRequestPermissions();
  const { hasScope, hasSystemScope } = usePermissions();
  const { data: settings } = useGeneralSettings();
  const { data: securitySettings } = useSecuritySettings();
  const { mutateAsync: updateSecuritySettings, isPending: updatingSecurity } = useUpdateSecuritySettings();
  const { navigateWithSearch } = usePaginationSearch({ defaultPageSize: 20 });
  const canManageSecuritySettings = hasSystemScope('write_settings');
  const canSwitchChannels = hasScope('write_requests');

  const { onBodyClick, onViewDetail } = options ?? {};
  // TanStack mounts cell renderers as components. Keep them stable during
  // polling so a focused row or a pending channel change stays in place.
  return useMemo(() => {
    // Colour class for a metric value. `base` keeps the caller's own classes
    // (font weight / mono) while the tier only contributes the tone, so a
    // switched-off metric or the neutral tier keeps the default look.
    const metricTone = (key: MetricColorKey, value: number | null | undefined, base?: string) => {
      const tone = metricColorTextClass(metricColors, key, value);

      return base ? cn(base, tone) : tone;
    };
    const blockedIPs = securitySettings?.blockedIPs ?? [];
    const showIPBanIcon = securitySettings?.showRequestLogIPBanIcon === true;

    const normalizeBlockedIPs = (ips: string[]) => Array.from(new Set(ips.map((ip) => ip.trim()).filter((ip) => ip.length > 0)));

    const handleBlockIP = async (clientIP: string) => {
      const normalizedIP = clientIP.trim();
      if (!normalizedIP) return;

      const nextBlockedIPs = normalizeBlockedIPs([...blockedIPs, normalizedIP]);
      if (nextBlockedIPs.length === blockedIPs.length && blockedIPs.includes(normalizedIP)) {
        toast.info(t('requests.actions.ipAlreadyBlocked'));
        return;
      }

      await updateSecuritySettings({ blockedIPs: nextBlockedIPs });
    };

    const handleUnblockIP = async (clientIP: string) => {
      const normalizedIP = clientIP.trim();
      if (!normalizedIP) return;

      await updateSecuritySettings({ blockedIPs: blockedIPs.filter((ip) => ip.trim() !== normalizedIP) });
    };

    const openDetail = (requestId: string) => {
      if (onViewDetail) {
        onViewDetail(requestId);
        return;
      }

      navigateWithSearch({
        to: '/project/requests/$requestId',
        params: { requestId },
      });
    };

    const columns: ColumnDef<Request>[] = [
      {
        id: 'id',
        accessorFn: (row) => extractNumberID(row.id),
        sortingFn: 'alphanumeric',
        header: t('requests.columns.request'),
        size: 124,
        enableSorting: true,
        enableHiding: false,
        cell: ({ row }) => {
          const request = row.original;
          const id = extractNumberID(request.id) || request.id;
          const status = t('requests.status.' + request.status);
          const action = t('requests.peek', { id });

          return (
            <div className='request-log-identity'>
              <button
                type='button'
                className='request-log-preview'
                onClick={() => onBodyClick?.(request.id)}
                aria-keyshortcuts='ArrowDown ArrowUp Home End'
                title={action}
                data-record={request.id}
                data-testid='request-preview'
              >
                <span className='request-log-state' data-status={request.status}>{status}</span>
                <span className='sr-only'> · {request.modelID} · {action}</span>
              </button>
              <Link
                className='request-log-detail'
                data-testid='request-details'
                to='/project/requests/$requestId'
                params={{ requestId: request.id }}
                search={(previous) => previous}
                preload={false}
                aria-keyshortcuts='ArrowDown ArrowUp Home End'
                aria-label={[t('requests.actions.viewDetails'), '#' + id].join(' ')}
                title={t('requests.actions.viewDetails')}
                onClick={(event) => {
                  // Keep normal browser link actions, including opening a new tab.
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented) return;
                  event.preventDefault();
                  openDetail(request.id);
                }}
              >
                <span>#{id}</span>
                <span className='request-log-detail-label'>{t('requests.columns.details')}</span>
                <ArrowUpRight aria-hidden />
              </Link>
            </div>
          );
        },
      },
      {
        id: 'status',
        accessorKey: 'status',
        enableHiding: false,
        filterFn: (row, _id, value) => matchesRequestStatusFilter(row.original, Array.isArray(value) ? value : []),
        cell: () => null,
      },
      {
        id: 'modelID',
        accessorFn: (row) => row.modelID,
        header: t('requests.columns.model'),
        size: 180,
        enableSorting: true,
        enableHiding: true,
        cell: ({ row }) => {
          const request = row.original;
          const originalModelId = request.modelID || t('requests.columns.unknown');
          const executions = request.executions?.edges?.flatMap((edge) => (edge.node ? [edge.node] : [])) ?? [];
          const realtimeRouteModel = getRealtimeRouteModel(request.format, request.usageLogs?.edges?.[0]?.node?.modelID);
          const executionModelIds = Array.from(new Set(executions.map((exe) => exe.modelID || ''))).filter(
            (id) => id && id !== originalModelId
          );
          // The list query is executions(first: 10). Executions outside that window are not judged.
          const modelAudit = getUpstreamModelAudit(executions);
          const upstreamModelMatches = modelAudit.status === 'matched';
          const requestIsProcessing = request.status === 'pending' || request.status === 'processing';
          const requestFailed = request.status === 'failed' || request.status === 'canceled';
          const upstreamModelAuditIconClass = requestIsProcessing
            ? 'text-sky-600 dark:text-sky-400 motion-safe:animate-pulse'
            : requestFailed
              ? 'text-red-600 dark:text-red-400'
              : realtimeRouteModel
                ? 'text-sky-600 dark:text-sky-400'
                : modelAudit.status === 'unknown'
                  ? 'text-amber-600 dark:text-amber-400'
                  : upstreamModelMatches
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-red-700 dark:text-red-400';
          const upstreamModelAuditTooltip = realtimeRouteModel
            ? t('requests.tooltips.realtimeRoutedModel', { model: realtimeRouteModel })
            : getRequestModelAuditTooltip(modelAudit, request.status, t);

          const reasoningEffort = executions[0]?.reasoningEffort ?? request.reasoningEffort;
          const inboundFormat = request.format;
          const outboundFormat = executions[0]?.format;
          const passThroughApplied = executions.some((execution) => execution.passThroughApplied);
          // Orange is reserved for a confirmed mismatch: a missing format on either
          // side is "unknown" and stays muted.
          const formatsComparable = Boolean(inboundFormat && outboundFormat);
          const outboundProtocolMatches = formatsComparable && outboundFormat === inboundFormat;
          const outboundProtocolTooltip = !formatsComparable
            ? t('requests.tooltips.outboundProtocolUnknown')
            : outboundProtocolMatches
              ? t('requests.tooltips.outboundProtocolMatching', { protocol: outboundFormat })
              : t('requests.tooltips.outboundProtocolConverted', { protocol: outboundFormat });

          const modelLabel =
            executionModelIds.length > 0 ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type='button'
                    className='request-log-model-name flex min-w-0 max-w-full items-center gap-1 text-amber-700 dark:text-amber-300'
                    title={originalModelId}
                    onClick={() => onBodyClick?.(request.id)}
                  >
                    <span className='truncate'>{originalModelId}</span>
                    <IconRoute className='h-3.5 w-3.5 shrink-0 opacity-80' />
                  </button>
                </TooltipTrigger>
                <TooltipContent side='right' className='max-w-[min(26rem,90vw)] border-amber-200 bg-white dark:bg-zinc-900'>
                  <div className='flex flex-wrap items-center gap-2 p-2'>
                    <span className='text-muted-foreground text-xs'>{t('requests.columns.executedModelId')}</span>
                    <span className='rounded bg-amber-100 px-2 py-0.5 text-xs font-medium break-all text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'>
                      {executionModelIds[0]}
                    </span>
                  </div>
                </TooltipContent>
              </Tooltip>
            ) : (
              <span className='request-log-model-name block truncate' title={originalModelId}>{originalModelId}</span>
            );

          return (
            <div className='request-log-model'>
              {modelLabel}
              <div className='request-log-evidence flex flex-wrap items-center gap-1'>
                <ExecutionSpeed execution={executions[0]} />
                {reasoningEffort && (
                  <Badge className='border-sky-200 bg-sky-100 text-sky-800 dark:border-sky-800 dark:bg-sky-900/20 dark:text-sky-300'>
                    {reasoningEffort}
                  </Badge>
                )}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center ${
                        !formatsComparable
                          ? 'text-muted-foreground/45'
                          : outboundProtocolMatches
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-orange-700 dark:text-orange-300'
                      }`}
                      tabIndex={0}
                      role='img'
                      aria-label={outboundProtocolTooltip}
                    >
                      <IconArrowsExchange className='h-3.5 w-3.5' />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{outboundProtocolTooltip}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center ${
                        passThroughApplied ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground/45'
                      }`}
                      tabIndex={0}
                      role='img'
                      aria-label={t(passThroughApplied ? 'requests.tooltips.passThroughApplied' : 'requests.tooltips.passThroughNotApplied')}
                    >
                      <IconRoute className='h-3.5 w-3.5' />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    {t(passThroughApplied ? 'requests.tooltips.passThroughApplied' : 'requests.tooltips.passThroughNotApplied')}
                  </TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center ${upstreamModelAuditIconClass}`}
                      data-testid='upstream-model-audit'
                      tabIndex={0}
                      role='img'
                      aria-label={upstreamModelAuditTooltip}
                    >
                      {requestIsProcessing ? (
                        <IconQuestionMark className='h-3.5 w-3.5' />
                      ) : requestFailed ? (
                        <IconAlertTriangle className='h-3.5 w-3.5' />
                      ) : realtimeRouteModel ? (
                        <IconInfoCircle className='h-3.5 w-3.5' />
                      ) : modelAudit.status === 'unknown' ? (
                        <IconQuestionMark className='h-3.5 w-3.5' />
                      ) : upstreamModelMatches ? (
                        <IconCheck className='h-3.5 w-3.5' />
                      ) : (
                        <IconAlertTriangle className='h-3.5 w-3.5' />
                      )}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{upstreamModelAuditTooltip}</TooltipContent>
                </Tooltip>
              </div>
            </div>
          );
        },
      },
      {
        id: 'apiFormat',
        accessorFn: (row) => row.format,
        header: t('requests.columns.apiFormat'),
        size: 146,
        enableSorting: false,
        enableHiding: true,
        cell: ({ row }) => {
          const format = row.original.format;
          return format ? (
            <span className='inline-flex items-center rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-300'>
              {format}
            </span>
          ) : (
            <span className='text-muted-foreground text-xs'>-</span>
          );
        },
      },
      {
        id: 'source',
        accessorKey: 'source',
        header: t('requests.columns.source'),
        size: 100,
        filterFn: (row, id, value) => value.includes(row.getValue(id)),
        cell: ({ row }) => t('requests.source.' + row.original.source),
      },
      {
        id: 'stream',
        accessorKey: 'stream',
        header: t('requests.columns.stream'),
        size: 126,
        cell: ({ row }) => row.original.stream == null ? '—' : t(row.original.stream ? 'requests.stream.streaming' : 'requests.stream.nonStreaming'),
      },
      {
        id: 'reasoningEffort',
        accessorFn: (row) => row.executions?.edges[0]?.node?.reasoningEffort ?? row.reasoningEffort ?? undefined,
        header: t('requests.columns.reasoningEffort'),
        size: 132,
        sortUndefined: 'last',
        cell: ({ row }) => <span>{row.original.executions?.edges[0]?.node?.reasoningEffort ?? row.original.reasoningEffort ?? '—'}</span>,
      },
      {
        id: 'firstTokenLatency',
        accessorFn: (row) => row.metricsFirstTokenLatencyMs ?? undefined,
        header: t('requests.columns.firstTokenLatency'),
        size: 124,
        sortingFn: 'basic',
        sortUndefined: 'last',
        cell: ({ row }) => {
          const ms = row.original.metricsFirstTokenLatencyMs;
          return ms == null ? '—' : <span className={metricTone('firstTokenLatency', ms / 1000)}>{formatDuration(ms)}</span>;
        },
      },
      {
        id: 'input',
        accessorFn: (row) => row.usageLogs?.edges?.[0]?.node?.promptTokens,
        header: t('requests.tooltips.inputTokens'),
        size: 118,
        sortingFn: 'basic',
        sortUndefined: 'last',
        cell: ({ row }) => <span>{row.original.usageLogs?.edges?.[0]?.node?.promptTokens?.toLocaleString(i18n.language) ?? '—'}</span>,
      },
      {
        id: 'output',
        accessorFn: (row) => row.usageLogs?.edges?.[0]?.node?.completionTokens,
        header: t('requests.tooltips.outputTokens'),
        size: 118,
        sortingFn: 'basic',
        sortUndefined: 'last',
        cell: ({ row }) => <span>{row.original.usageLogs?.edges?.[0]?.node?.completionTokens?.toLocaleString(i18n.language) ?? '—'}</span>,
      },
      {
        id: 'clientIP',
        accessorKey: 'clientIP',
        header: t('requests.columns.clientIP'),
        size: 144,
        enableSorting: false,
        enableHiding: true,
        cell: ({ row }) => {
          const normalizedIP = row.original.clientIP?.trim() ?? '';
          if (!normalizedIP) return <span className='text-muted-foreground text-xs'>-</span>;

          const isBlocked = blockedIPs.includes(normalizedIP);
          return (
            <div className='flex items-center gap-2'>
              <span className='font-mono text-xs'>{normalizedIP}</span>
              {canManageSecuritySettings &&
                showIPBanIcon &&
                (isBlocked ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type='button'
                        variant='ghost'
                        size='icon-sm'
                        className='h-6 w-6 shrink-0 text-red-500/80 hover:bg-red-50 hover:text-red-600 dark:text-red-300/80 dark:hover:bg-red-950/30 dark:hover:text-red-300'
                        disabled={updatingSecurity}
                        onClick={() => void handleUnblockIP(normalizedIP)}
                        aria-label={t('requests.actions.unblockIP')}
                      >
                        <Ban className='h-3.5 w-3.5' />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t('requests.actions.unblockIP')}</TooltipContent>
                  </Tooltip>
                ) : (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type='button'
                        variant='ghost'
                        size='icon-sm'
                        className='text-muted-foreground h-6 w-6 shrink-0 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-300'
                        disabled={updatingSecurity}
                        onClick={() => void handleBlockIP(normalizedIP)}
                        aria-label={t('requests.actions.blockIP')}
                      >
                        <Ban className='h-3.5 w-3.5' />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t('requests.actions.blockIP')}</TooltipContent>
                  </Tooltip>
                ))}
            </div>
          );
        },
      },
      {
        id: 'userAgent',
        accessorKey: 'userAgent',
        header: t('requests.columns.userAgent'),
        size: 196,
        enableSorting: false,
        enableHiding: true,
        cell: ({ row }) => {
          const userAgent = row.original.userAgent?.trim() ?? '';
          if (!userAgent) return <span className='text-muted-foreground text-xs'>-</span>;

          return (
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0} className='block max-w-full cursor-help truncate font-mono text-xs'>{userAgent}</span>
              </TooltipTrigger>
              <TooltipContent className='max-w-[420px] break-all'>{userAgent}</TooltipContent>
            </Tooltip>
          );
        },
      },
      ...(canViewChannels
        ? ([
            {
              id: 'channel',
              accessorFn: (row) => row.executions?.edges?.[0]?.node?.channel?.id ?? row.channel?.id ?? '',
              header: t('requests.columns.channel'),
              size: 106,
              enableSorting: false,
              enableHiding: true,
              cell: ({ row }) => {
                const request = row.original;
                const executions = request.executions?.edges?.flatMap((edge) => (edge.node ? [edge.node] : [])) ?? [];
                const finalExecution = executions[0];
                const channel = finalExecution?.channel ?? request.channel;

                if (!channel) {
                  return <span className='text-muted-foreground text-xs'>{t('requests.source.' + request.source)}</span>;
                }

                const hasMultipleChannels = executions.some((exe) => exe.channel?.id && exe.channel.id !== channel.id);
                const showExecutionPath = executions.length > 1 || hasMultipleChannels;
                const sortedExecutions = showExecutionPath
                  ? [...executions].sort((a, b) => {
                      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
                      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
                      return dateB - dateA;
                    })
                  : [];

                return (
                  <div className='request-log-channel'>
                    {showExecutionPath ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type='button'
                            className='flex min-w-0 items-center gap-1 text-rose-700 dark:text-rose-300'
                            title={channel.name}
                            aria-label={[channel.name, t('requests.tooltips.executionChain')].join(' · ')}
                            onClick={() => openDetail(request.id)}
                          >
                            <span className='truncate'>{channel.name}</span>
                            <IconArrowsJoin2 className='h-3.5 w-3.5 shrink-0 opacity-80' />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side='right' className='max-h-[70dvh] max-w-[90vw] overflow-y-auto border-rose-200 bg-white p-0 dark:bg-zinc-900'>
                          <div className='flex min-w-[240px] flex-col'>
                            <div className='flex flex-col gap-1 border-b bg-rose-50/50 p-3 dark:bg-rose-900/10'>
                              <div className='flex items-center gap-2 text-xs font-bold tracking-wider text-rose-900 uppercase dark:text-rose-300'>
                                <IconArrowsJoin2 className='h-3.5 w-3.5' />
                                {t('requests.columns.retryProcess')}
                              </div>
                            </div>
                            <div className='flex flex-col gap-1 p-2'>
                              {sortedExecutions.map((exe, idx) => (
                                <div
                                  key={exe.id || idx}
                                  className='hover:bg-muted/50 flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors'
                                >
                                  <Badge
                                    className={`${getStatusColor(exe.status || '')} h-5 shrink-0 px-1.5 text-[10px] font-bold uppercase`}
                                  >
                                    {exe.status ? t(`requests.status.${exe.status}`) : t('requests.columns.unknown')}
                                  </Badge>
                                  <div className='flex min-w-0 flex-col'>
                                    <span className='text-foreground truncate text-xs font-semibold'>
                                      {exe.channel?.name || t('requests.columns.unknown')}
                                    </span>
                                    {exe.createdAt && (
                                      <span className='text-muted-foreground text-[10px]'>
                                        {format(new Date(exe.createdAt), 'HH:mm:ss', { locale })}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      <span className='truncate' title={channel.name}>{channel.name}</span>
                    )}
                    {request.status === 'processing' && canSwitchChannels && (
                      <SwitchChannelAction requestId={request.id} channelName={channel.name || t('requests.columns.unknown')} />
                    )}
                  </div>
                );
              },
              filterFn: (row, _id, value) => matchesRequestChannelFilter(row.original, Array.isArray(value) ? value : []),
            },
            {
              id: 'channelAPIKeyIndex',
              accessorFn: (row) => row.executions?.edges?.[0]?.node?.channelAPIKeyIndex ?? '',
              header: t('requests.columns.channelAPIKeyIndex'),
              size: 88,
              enableSorting: false,
              enableHiding: true,
              cell: ({ row }) => {
                const index = row.original.executions?.edges?.[0]?.node?.channelAPIKeyIndex;

                if (index == null) return <span className='text-muted-foreground font-mono text-xs'>-</span>;

                return <span className='font-mono text-xs'>key{index}</span>;
              },
            },
          ] as ColumnDef<Request>[])
        : []),
      {
        id: 'tokens',
        accessorFn: (row) => {
          const usageLog = row.usageLogs?.edges?.[0]?.node;
          return usageLog?.totalTokens ?? (usageLog ? (usageLog.promptTokens ?? 0) + (usageLog.completionTokens ?? 0) : undefined);
        },
        header: t('requests.columns.tokens'),
        size: 118,
        sortUndefined: 'last',
        cell: ({ row }) => {
          const usageLog = row.original.usageLogs?.edges?.[0]?.node;

          if (!usageLog) {
            return <div className='text-muted-foreground text-xs'>-</div>;
          }

          const promptTokens = usageLog.promptTokens || 0;
          const completionTokens = usageLog.completionTokens || 0;
          const reasoningTokens = usageLog.completionReasoningTokens || 0;
          const totalTokens = usageLog.totalTokens ?? (promptTokens + completionTokens);
          const cachedTokens = usageLog.promptCachedTokens || 0;
          const cacheDisplay = tokensColumnCacheDisplay(promptTokens, cachedTokens, reasoningTokens);
          // Colour from the unrounded share so this column and read-cache agree;
          // the label keeps rendering the rounded string above.
          const cacheRateValue = promptTokens > 0 ? (cachedTokens / promptTokens) * 100 : 0;

          const input = t('requests.columns.input');
          const cache = t('requests.columns.cacheRate', { rate: cacheDisplay.cacheRate });
          const output = t('requests.columns.output');
          const reasoning = t('requests.columns.reasoning');
          return (
            <div className='request-log-usage'>
              <strong>{totalTokens.toLocaleString(i18n.language)}</strong>
              <div className='request-log-token-parts'>
                <span title={input}>
                  <ArrowDownLeft aria-hidden /><span className='sr-only'>{input} </span>
                  {promptTokens.toLocaleString(i18n.language)}
                  {cacheDisplay.showCacheRate && (
                    <span className={metricTone('cacheHitRate', cacheRateValue, 'font-medium')} title={cache}>
                      <span className='sr-only'>{cache}</span>
                      <span aria-hidden>{cacheDisplay.cacheRate}%</span>
                    </span>
                  )}
                </span>
                <span title={output}>
                  <ArrowUpRight aria-hidden /><span className='sr-only'>{output} </span>
                  {completionTokens.toLocaleString(i18n.language)}
                  {cacheDisplay.showReasoning && (
                    <span title={reasoning}>{reasoning} {reasoningTokens.toLocaleString(i18n.language)}</span>
                  )}
                </span>
              </div>
            </div>
          );
        },
        enableSorting: true,
        enableHiding: true,
        sortingFn: 'basic',
      },
      {
        id: 'readCache',
        accessorFn: (row) => row.usageLogs?.edges?.[0]?.node?.promptCachedTokens || 0,
        header: t('requests.columns.readCache'),
        size: 122,
        cell: ({ row }) => {
          const usageLog = row.original.usageLogs?.edges?.[0]?.node;

          if (!usageLog) {
            return <div className='text-muted-foreground text-xs'>-</div>;
          }

          const cachedTokens = usageLog.promptCachedTokens || 0;
          const promptTokens = usageLog.promptTokens || 0;

          if (cachedTokens === 0) {
            return <div className='text-muted-foreground text-xs'>-</div>;
          }

          const hitRate = promptTokens > 0 ? (cachedTokens / promptTokens) * 100 : 0;
          // Same unrounded share as the tokens column, so one row never shows two
          // different colours for the same rate.
          const hitRateColor = metricTone('cacheHitRate', hitRate, 'font-medium');

          return (
            <div className='text-xs'>
              <div className='text-sm font-medium'>{cachedTokens.toLocaleString(i18n.language)}</div>
              <div className={hitRateColor}>
                {t('requests.columns.cacheHitRate', {
                  rate: hitRate.toFixed(1),
                })}
              </div>
            </div>
          );
        },
        enableSorting: true,
        enableHiding: true,
        sortingFn: (rowA, rowB) => {
          const a = rowA.original.usageLogs?.edges?.[0]?.node?.promptCachedTokens || 0;
          const b = rowB.original.usageLogs?.edges?.[0]?.node?.promptCachedTokens || 0;
          return a - b;
        },
      },
      {
        id: 'writeCache',
        accessorFn: (row) => row.usageLogs?.edges?.[0]?.node?.promptWriteCachedTokens || 0,
        header: t('requests.columns.writeCache'),
        size: 122,
        cell: ({ row }) => {
          const usageLog = row.original.usageLogs?.edges?.[0]?.node;

          if (!usageLog) {
            return <div className='text-muted-foreground text-xs'>-</div>;
          }

          const writeCachedTokens = usageLog.promptWriteCachedTokens || 0;
          const promptTokens = usageLog.promptTokens || 0;

          if (writeCachedTokens === 0) {
            return <div className='text-muted-foreground text-xs'>-</div>;
          }

          return (
            <div className='text-xs'>
              <div className='text-sm font-medium'>{writeCachedTokens.toLocaleString(i18n.language)}</div>
              <div className='text-muted-foreground'>
                {t('requests.columns.writeCacheRate', {
                  rate: promptTokens > 0 ? ((writeCachedTokens / promptTokens) * 100).toFixed(1) : '0.0',
                })}
              </div>
            </div>
          );
        },
        enableSorting: true,
        enableHiding: true,
        sortingFn: (rowA, rowB) => {
          const a = rowA.original.usageLogs?.edges?.[0]?.node?.promptWriteCachedTokens || 0;
          const b = rowB.original.usageLogs?.edges?.[0]?.node?.promptWriteCachedTokens || 0;
          return a - b;
        },
      },
      {
        id: 'cost',
        accessorFn: (row) => row.usageLogs?.edges?.[0]?.node?.totalCost ?? undefined,
        header: t('requests.columns.cost'),
        size: 100,
        enableSorting: true,
        sortingFn: 'basic',
        sortUndefined: 'last',
        enableHiding: true,
        cell: ({ row }) => {
          const usageLog = row.original.usageLogs?.edges?.[0]?.node;
          const cost = usageLog?.totalCost;
          if (cost == null) return <span className='text-muted-foreground text-xs'>{usageLog ? t('usageCost.noPrice') : '—'}</span>;

          const isModelLibraryPrice = (usageLog?.costPriceReferenceID ?? '').startsWith('model_library:');

          return (
            <span className='request-log-cost'>
              {t('currencies.format', {
                val: cost,
                currency: settings?.currencyCode ?? 'USD',
                locale: i18n.language === 'zh' ? 'zh-CN' : i18n.language === 'en' ? 'en-US' : i18n.language,
                minimumFractionDigits: 6,
              })}
              {isModelLibraryPrice && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      className='inline-flex h-3.5 w-3.5 items-center justify-center text-amber-600 dark:text-amber-400'
                      tabIndex={0}
                      role='img'
                      aria-label={t('usageLogs.modelLibraryPriceHint')}
                    >
                      <IconCoin className='h-3.5 w-3.5' />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{t('usageLogs.modelLibraryPriceHint')}</TooltipContent>
                </Tooltip>
              )}
            </span>
          );
        },
      },
      {
        id: 'duration',
        accessorFn: (row) => ['completed', 'failed'].includes(row.status) ? getEffectiveRequestLatencyMs(row) ?? undefined : undefined,
        header: t('requests.columns.duration'),
        size: 116,
        sortUndefined: 'last',
        enableSorting: true,
        enableHiding: true,
        cell: ({ row }) => {
          const request = row.original;
          const requestLatencyMs = getEffectiveRequestLatencyMs(request);
          if (!['completed', 'failed'].includes(request.status) || requestLatencyMs == null) {
            return <span className='text-muted-foreground text-xs'>-</span>;
          }

          const firstTokenMs = request.metricsFirstTokenLatencyMs;
          const firstTokenColor = metricTone('firstTokenLatency', firstTokenMs == null ? null : firstTokenMs / 1000);
          const mode = request.stream == null ? undefined : t(request.stream ? 'requests.stream.streaming' : 'requests.stream.nonStreaming');
          return (
            <div className='request-log-latency' title={mode}>
              <strong>{formatDuration(requestLatencyMs)}</strong>
              {request.stream && firstTokenMs != null ? (
                <small className={firstTokenColor || 'text-muted-foreground'}>{t('requests.duration.firstToken', { duration: formatDuration(firstTokenMs) })}</small>
              ) : mode && <small className='text-muted-foreground'>{mode}</small>}
            </div>
          );
        },
        sortingFn: 'basic',
      },
      {
        id: 'tokensPerSecond',
        accessorFn: (row) => getTokensPerSecondValue(row) ?? 0,
        header: t('requests.columns.tokensPerSecond'),
        size: 130,
        enableSorting: true,
        enableHiding: true,
        cell: ({ row }) => {
          const tps = getTokensPerSecondValue(row.original);
          // Missing data renders "-" — keep it uncoloured instead of reading as red.
          // Rates above 500 are measurement artifacts (tiny effective latency from
          // TTFT subtraction can inflate the rate) — also uncoloured.
          const tpsColor = tps !== null && tps > 500 ? '' : metricTone('throughput', tps, 'font-mono text-xs');
          const totalTpsValue = getTotalTimeTokensPerSecondValue(row.original);
          const totalTps = calculateTotalTimeTokensPerSecond(row.original);
          // The total rate keeps the muted tone when the metric is off or neutral, and
          // stays uncoloured above the same 500 tok/s artefact threshold as the
          // generation-rate line above.
          const totalTpsColor =
            totalTpsValue !== null && totalTpsValue > 500
              ? ''
              : metricTone('throughputIncludingFirstToken', totalTpsValue) || 'text-muted-foreground';

          return (
            <div className='font-mono text-xs'>
              <div className={tpsColor}>{calculateTokensPerSecond(row.original)}</div>
              {totalTps !== '-' && <div className={totalTpsColor}>{t('requests.columns.tokensPerSecondTotal', { value: totalTps })}</div>}
            </div>
          );
        },
        sortingFn: (rowA, rowB) => (getTokensPerSecondValue(rowA.original) ?? 0) - (getTokensPerSecondValue(rowB.original) ?? 0),
      },
      {
        id: 'caller',
        accessorFn: (row) => row.apiKey?.id ?? '',
        header: t('requests.columns.caller'),
        size: 130,
        enableSorting: false,
        enableHiding: true,
        cell: ({ row }) => {
          const request = row.original;
          if (request.source !== 'api') {
            return <Badge variant='secondary'>{t(`requests.source.${request.source}`)}</Badge>;
          }

          const callerName = formatUserName(request.apiKey?.user?.firstName, request.apiKey?.user?.lastName);

          return (
            <div className='flex min-w-0 flex-col gap-0.5'>
              <span className='font-mono text-xs'>{request.apiKey?.name || '-'}</span>
              {callerName && <span className='text-muted-foreground text-xs'>{callerName}</span>}
            </div>
          );
        },
        filterFn: (row, _id, value) => value.length === 0 || value.includes(row.original.apiKey?.id ?? ''),
      },
      {
        id: 'createdAt',
        accessorKey: 'createdAt',
        header: t('common.columns.createdAt'),
        size: 118,
        enableSorting: true,
        enableHiding: true,
        cell: ({ row }) => (
          <time className='request-log-time' dateTime={row.original.createdAt.toISOString()}>
            <strong>{format(row.original.createdAt, 'HH:mm:ss', { locale })}</strong>
            <small>{format(row.original.createdAt, 'yyyy-MM-dd', { locale })}</small>
          </time>
        ),
      },
    ];

    return columns;
  }, [
    t, i18n.language, locale, metricColors, settings, securitySettings, updateSecuritySettings, updatingSecurity,
    canManageSecuritySettings, canSwitchChannels, canViewChannels, onBodyClick, onViewDetail, navigateWithSearch,
  ]);
}
