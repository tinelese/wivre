import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { queryOptions, useQueries } from '@tanstack/react-query';
import { Ban, Check, CircleHelp, Globe, Image as ImageIcon, ImagePlus, RefreshCw, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { GraphQLRequestError, graphqlRequest } from '@/gql/graphql';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  CHANNEL_TOOL_HISTORY_QUERY,
  TOOL_HISTORY_DAYS,
  channelToolBatches,
  collectToolObservations,
  describeChannelTools,
  toolHistoryVariables,
  type ChannelTool,
  type ChannelToolInfo,
  type Observations,
  type ToolHistoryResponse,
  type UnknownReason,
} from '../data/channel-tools';
import type { Channel } from '../data/schema';
import './channel-tools.css';

const icons = { search: Globe, alpha_search: Search, image_generation: ImageIcon, image_edit: ImagePlus };
const toolNames: Record<ChannelTool, string> = {
  search: 'channels.standaloneTools.search',
  alpha_search: 'channels.standaloneTools.alphaSearch',
  image_generation: 'channels.standaloneTools.generate',
  image_edit: 'channels.standaloneTools.edit',
};
const statusNames = {
  confirmed: 'channels.standaloneTools.confirmed',
  failed: 'channels.standaloneTools.failed',
  disabled: 'channels.standaloneTools.disabled',
  unknown: 'channels.standaloneTools.unknown',
};
const reasonNames = {
  channelDisabled: 'channels.standaloneTools.channelDisabled',
  realtime: 'channels.standaloneTools.realtime',
  memoryOnly: 'channels.standaloneTools.memoryOnly',
  routedElsewhere: 'channels.standaloneTools.routedElsewhere',
  mcpOnly: 'channels.standaloneTools.mcpOnly',
  dedicated: 'channels.standaloneTools.dedicated',
  unverified: 'channels.standaloneTools.unverified',
  noPermission: 'channels.standaloneTools.noPermission',
  loading: 'channels.standaloneTools.loading',
  historyUnavailable: 'channels.standaloneTools.historyUnavailable',
  configChanged: 'channels.standaloneTools.configChanged',
};

interface ToolHistory {
  row?: Observations;
  asOf: number;
  reason: UnknownReason;
  refresh?: () => void;
  refreshing?: boolean;
}
const ToolHistoryContext = createContext<ReadonlyMap<string, ToolHistory>>(new Map());
const refreshMs = 2 * 60_000;

// Do not inherit project-scoped permissions on the admin page. An empty query
// set unsubscribes from the cache when access is revoked or the column hidden.
export function ChannelToolsProvider({
  channels,
  enabled = true,
  children,
}: {
  channels: readonly Channel[];
  enabled?: boolean;
  children: ReactNode;
}) {
  const { user, hasSystemScope } = usePermissions();
  const canRead = Boolean(user?.id) && hasSystemScope('read_channels') && hasSystemScope('read_requests');
  const batches = useMemo(() => (enabled && canRead ? channelToolBatches(channels) : []), [channels, enabled, canRead]);
  const queries = useQueries({
    queries: batches.map(({ ids, revisions }) =>
      queryOptions<Map<string, Observations>>({
        queryKey: ['channel-tool-history', user?.id, ids, revisions],
        gcTime: 0,
        staleTime: refreshMs,
        retry: false,
        refetchInterval: (query) => (query.state.status === 'error' ? false : refreshMs),
        refetchIntervalInBackground: false,
        refetchOnWindowFocus: true,
        queryFn: async ({ signal }) => {
          const result = await graphqlRequest<ToolHistoryResponse>(
            CHANNEL_TOOL_HISTORY_QUERY,
            toolHistoryVariables(ids, Date.now()),
            undefined,
            { signal }
          );
          return collectToolObservations(result, Date.now());
        },
      })
    ),
  });

  const history = new Map<string, ToolHistory>();
  batches.forEach(({ ids }, index) => {
    const query = queries[index];
    const forbidden = query.error instanceof GraphQLRequestError && query.error.status === 403;
    const refresh = () => {
      if (!query.isFetching) void query.refetch({ cancelRefetch: false });
    };
    for (const id of ids) {
      // Never re-display retained successes on a failed or paused refetch.
      const row = query.isSuccess && !query.isPaused && !query.isStale ? query.data.get(id) : undefined;
      const reason = forbidden ? 'noPermission' : row ? 'unverified' : query.isFetching ? 'loading' : 'historyUnavailable';
      history.set(id, {
        row,
        reason,
        asOf: query.dataUpdatedAt,
        refreshing: query.isFetching,
        refresh: forbidden ? undefined : refresh,
      });
    }
  });
  return <ToolHistoryContext.Provider value={history}>{children}</ToolHistoryContext.Provider>;
}

function useChannelTools(channel: Channel) {
  const history = useContext(ToolHistoryContext).get(channel.id);
  const tools = describeChannelTools(channel, history?.row, history?.reason ?? 'noPermission', history?.asOf ?? 0);
  return { tools, history };
}

function ToolIcon({ info }: { info: ChannelToolInfo }) {
  const Icon = icons[info.tool];
  const Mark = info.state === 'confirmed' ? Check : info.state === 'failed' ? X : info.state === 'disabled' ? Ban : null;
  return (
    <span aria-hidden className='channel-tool-icon' data-tool={info.tool} data-tool-state={info.state}>
      <Icon size={16} />
      {Mark && <span><Mark size={10} /></span>}
    </span>
  );
}

function ChannelToolDetails({ channel }: { channel: Channel }) {
  const { t, i18n } = useTranslation();
  const { tools, history } = useChannelTools(channel);
  const first = tools[0];
  const sharedReason =
    first.source !== 'execution' && tools.every((info) => info.source !== 'execution' && info.reason === first.reason)
      ? first.reason
      : undefined;
  return (
    <section className='channel-tool-details' data-testid='channel-tool-details' aria-label={t('channels.standaloneTools.title')}>
      <div className='channel-tool-heading'>
        <h3>{t('channels.standaloneTools.title')}</h3>
        {history?.refresh && (
          <Button type='button' variant='ghost' size='sm' onClick={history.refresh} disabled={history.refreshing}>
            <RefreshCw className={history.refreshing ? 'animate-spin' : undefined} aria-hidden />
            {t('channels.standaloneTools.refresh')}
          </Button>
        )}
      </div>
      <p>{t('channels.standaloneTools.description', { days: TOOL_HISTORY_DAYS })}</p>
      {sharedReason && <p role='status'>{t(reasonNames[sharedReason])}</p>}
      <ul aria-live='polite' aria-busy={history?.refreshing}>
        {tools.map((info) => (
          <li key={info.tool} data-tool={info.tool} data-tool-state={info.state} data-source={info.source}>
            <ToolIcon info={info} />
            <div>
              <div className='channel-tool-heading'>
                <span>{t(toolNames[info.tool])}</span>
                <strong>{t(statusNames[info.state])}</strong>
              </div>
              {info.source === 'execution' ? (
                <p>
                  {t('channels.standaloneTools.observed', { model: info.modelID })}
                  {' · '}
                  <time dateTime={info.observedAt}>
                    {new Date(info.observedAt).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' })}
                  </time>
                  {!info.configuredFormats.includes(info.format) && !info.customFormats.includes(info.format) && <code> · {info.format}</code>}
                  {info.statusCode !== null && <code> · HTTP {info.statusCode}</code>}
                </p>
              ) : !sharedReason ? (
                <p>{t(reasonNames[info.reason])}</p>
              ) : null}
              {info.configuredFormats.length > 0 && (
                <p className='channel-tool-formats'>
                  <span>{t('channels.standaloneTools.configuredFormats')}</span>
                  {info.configuredFormats.map((format) => <code key={format}>{format}</code>)}
                </p>
              )}
              {info.customFormats.length > 0 && (
                <p className='channel-tool-formats'>
                  <span>{t('channels.standaloneTools.customFormats')}</span>
                  {info.customFormats.map((format) => <code key={format}>{format}</code>)}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ChannelToolsPanel({ channel }: { channel: Channel }) {
  return (
    <ChannelToolsProvider channels={[channel]}>
      <ChannelToolDetails channel={channel} />
    </ChannelToolsProvider>
  );
}

export function ChannelToolsCell({ channel }: { channel: Channel }) {
  const { t } = useTranslation();
  const { tools } = useChannelTools(channel);
  const uniform = tools.every((tool) => tool.state === tools[0].state) ? tools[0].state : undefined;
  const label = [channel.name, ...tools.map((info) => t(toolNames[info.tool]) + ' · ' + t(statusNames[info.state]))].join(' / ');
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type='button' className='channel-tool-trigger' data-testid='channel-row-tools' aria-label={label} title={label}>
          {uniform === 'unknown' || uniform === 'disabled' ? (
            <span data-tool-summary={uniform} className='inline-flex items-center gap-1.5 text-xs text-muted-foreground'>
              {uniform === 'unknown' ? <CircleHelp size={15} aria-hidden /> : <Ban size={15} aria-hidden />}
              {t(statusNames[uniform])}
            </span>
          ) : tools.map((info) => <ToolIcon key={info.tool} info={info} />)}
        </button>
      </PopoverTrigger>
      <PopoverContent className='channel-tool-popover' aria-label={t('channels.standaloneTools.title')}>
        <h2>{channel.name}</h2>
        <ChannelToolDetails channel={channel} />
      </PopoverContent>
    </Popover>
  );
}
