import { useCallback, useMemo, useState, memo } from 'react';
import { format } from 'date-fns';
import { ColumnDef, Row, Table } from '@tanstack/react-table';
import {
  IconPlayerPlay,
  IconAlertTriangle,
  IconArchive,
  IconTrash,
  IconCheck,
  IconTransform,
  IconNetwork,
  IconAdjustments,
  IconRoute,
  IconCopy,
  IconCoin,
  IconKey,
  IconKeyOff,
  IconGauge,
  IconHistory,
  IconPlugConnected,
  IconClockPlay,
} from '@tabler/icons-react';
import { Google } from '@lobehub/icons';
import { Boxes, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { usePermissions } from '@/hooks/usePermissions';
import { ExecutionSpeed } from '@/features/requests/components/execution-speed';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { DataTableColumnHeader } from '@/components/data-table-column-header';
import { useChannels } from '../context/channels-context';
import { useTestChannel, useUpdateChannelStatus } from '../data/channels';
import { isOfficialCodexQuotaChannel } from '../data/codex';
import { CHANNEL_CONFIGS, getProvider } from '../data/config_channels';
import type { Channel, ChannelProbePoint } from '../data/schema';
import type { QuotaRoutingMode } from '../../system/data/system';
import { getChannelQuotaRoutingIndicator } from '../utils/quota-routing-status';
import { ChannelHealthCell } from './channel-health-cell';
import { ChannelLimiterCell } from './channel-limiter-cell';
import { CodexUsageCell } from './codex-usage-cell';
import { ChannelsStatusDialog } from './channels-status-dialog';
import { ChatProtocolIcon, MessagesProtocolIcon, ResponsesProtocolIcon } from './endpoint-protocol-icons';
import { RELAY_PROTOCOLS, RELAY_PROTOCOL_LABEL_KEYS, getChannelRelayProtocols, type RelayProtocol } from '../data/relay-protocols';
import { getRealtimeProviderBadgeClass } from '../data/channel-realtime';
import { ChannelInlineCell } from './channel-inline-cell';
import { ChannelToolsCell } from './channel-tools';

// Status Switch Cell Component to handle status toggle with confirmation dialog
const StatusSwitchCell = memo(({ row }: { row: Row<Channel> }) => {
  const { t } = useTranslation();
  const channel = row.original;
  const [dialogOpen, setDialogOpen] = useState(false);
  const { skipStatusConfirmation } = useChannels();
  const updateChannelStatus = useUpdateChannelStatus();
  const { channelPermissions } = usePermissions();
  const isEnabled = channel.status === 'enabled';
  const isArchived = channel.status === 'archived';

  const handleSwitchClick = useCallback(() => {
    if (isArchived || updateChannelStatus.isPending) return;
    if (skipStatusConfirmation) {
      updateChannelStatus.mutate({ id: channel.id, status: isEnabled ? 'disabled' : 'enabled' });
    } else {
      setDialogOpen(true);
    }
  }, [isArchived, isEnabled, skipStatusConfirmation, channel.id, updateChannelStatus]);

  if (!channelPermissions.canWrite) {
    return <Badge variant='outline'>{t('channels.status.' + channel.status)}</Badge>;
  }

  return (
    <div className='wivre-channel-state' data-status={channel.status}>
      <span className='wivre-state-label'>{t('channels.status.' + channel.status)}</span>
      <Switch
        checked={isEnabled}
        onCheckedChange={handleSwitchClick}
        disabled={isArchived || updateChannelStatus.isPending}
        aria-label={t('common.columns.status') + ' · ' + channel.name + ' · ' + t('channels.status.' + channel.status)}
        data-testid='channel-status-switch'
      />
      {dialogOpen && <ChannelsStatusDialog open={dialogOpen} onOpenChange={setDialogOpen} currentRow={channel} />}
    </div>
  );
});

StatusSwitchCell.displayName = 'StatusSwitchCell';

// Action Cell Component to handle hooks properly
const ActionCell = memo(({ row }: { row: Row<Channel> }) => {
  const { t } = useTranslation();
  const channel = row.original;
  const { setOpen, setCurrentRow } = useChannels();
  const { channelPermissions } = usePermissions();
  const testChannel = useTestChannel();
  const isArchived = channel.status === 'archived';
  const hasError = channel.errorMessage != null;
  const hasDisabledAPIKeys = (channel.disabledAPIKeys?.length ?? 0) > 0;

  const handleDefaultTest = () => {
    if (testChannel.isPending) return;
    testChannel.mutate({
      channelID: channel.id,
      modelID: channel.defaultTestModel || undefined,
    });
  };

  const handleOpenTestDialog = useCallback(() => {
    setCurrentRow(channel);
    setOpen('test');
  }, [channel, setCurrentRow, setOpen]);

  const handleEdit = useCallback(() => {
    setCurrentRow(channel);
    setOpen('edit');
  }, [channel, setCurrentRow, setOpen]);

  if (!channelPermissions.canWrite) return null;
  const testLabel = t(testChannel.isPending ? 'channels.dialogs.test.testingModel' : 'channels.actions.test');
  return (
    <>
      <button
        type='button'
        data-testid='channel-row-edit'
        aria-label={t('common.buttons.edit') + ' · ' + channel.name}
        onClick={handleEdit}
      >
        <span>{t('common.buttons.edit')}</span>
      </button>
      <button
        type='button'
        className='wivre-test-channel'
        data-testid='channel-row-test'
        aria-label={testLabel + ' · ' + channel.name}
        aria-busy={testChannel.isPending}
        title={channel.defaultTestModel ? t('channels.row.testModel', { model: channel.defaultTestModel }) : t('channels.dialogs.test.title')}
        onClick={handleDefaultTest}
        disabled={testChannel.isPending}
      >
        <span>{t('channels.actions.test')}</span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          type='button'
          aria-label={t('wivre.more') + ' · ' + channel.name}
          data-testid='row-actions'
        >
          <span>{t('wivre.more')}</span>
          <ChevronDown aria-hidden size={13} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-max max-w-[min(21rem,calc(100vw-1rem))]'>
          <DropdownMenuItem onClick={handleOpenTestDialog}>
            <IconPlayerPlay size={16} className='mr-2' />
            {t('channels.row.chooseModels')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setCurrentRow(channel);
              setOpen('testHistory');
            }}
          >
            <IconHistory size={16} className='mr-2' />
            {t('channels.actions.testHistory')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />

          <DropdownMenuItem
            onClick={() => {
              setCurrentRow(channel);
              setOpen('duplicate');
            }}
          >
            <IconCopy size={16} className='mr-2' />
            {t('common.actions.duplicate')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setCurrentRow(channel);
              setOpen('modelMapping');
            }}
          >
            <IconRoute size={16} className='mr-2' />
            {t('channels.dialogs.settings.modelMapping.title')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setCurrentRow(channel);
              setOpen('price');
            }}
          >
            <IconCoin size={16} className='mr-2' />
            {t('channels.actions.modelPrice')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setCurrentRow(channel);
              setOpen('overrides');
            }}
          >
            <IconAdjustments size={16} className='mr-2' />
            {t('channels.dialogs.settings.overrides.action')}
          </DropdownMenuItem>

          <DropdownMenuItem
            onClick={() => {
              setCurrentRow(channel);
              setOpen('proxy');
            }}
          >
            <IconNetwork size={16} className='mr-2' />
            {t('channels.dialogs.proxy.action')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setCurrentRow(channel);
              setOpen('transformOptions');
            }}
          >
            <IconTransform size={16} className='mr-2' />
            {t('channels.dialogs.transformOptions.action')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setCurrentRow(channel);
              setOpen('rateLimit');
            }}
          >
            <IconGauge size={16} className='mr-2' />
            {t('channels.dialogs.rateLimit.action')}
          </DropdownMenuItem>
          {channel.type !== 'xai_subscription' && (
            <DropdownMenuItem
              onClick={() => {
                setCurrentRow(channel);
                setOpen('endpoints');
              }}
            >
              <IconPlugConnected size={16} className='mr-2' />
              {t('channels.endpoints.title')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onClick={() => {
              setCurrentRow(channel);
              setOpen('keyManagement');
            }}
          >
            <IconKey size={16} className='mr-2' />
            {t('channels.actions.keyManagement')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setCurrentRow(channel);
              setOpen('availability');
            }}
          >
            <IconClockPlay size={16} className='mr-2' />
            {t('channels.dialogs.availability.action')}
          </DropdownMenuItem>
          {hasDisabledAPIKeys && (
            <DropdownMenuItem
              onClick={() => {
                setCurrentRow(channel);
                setOpen('disabledAPIKeys');
              }}
              className='text-orange-500!'
            >
              <IconKeyOff size={16} className='mr-2' />
              {t('channels.actions.disabledAPIKeys', { count: channel.disabledAPIKeys?.length ?? 0 })}
            </DropdownMenuItem>
          )}
          {hasError && (
            <DropdownMenuItem
              onClick={() => {
                setCurrentRow(channel);
                setOpen('errorResolved');
              }}
              className='text-green-600!'
            >
              <IconCheck size={16} className='mr-2' />
              {t('channels.actions.markErrorResolved')}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => {
              setCurrentRow(channel);
              setOpen('archive');
            }}
            className={isArchived ? 'text-green-600!' : 'text-orange-500!'}
          >
            {isArchived ? <IconCheck size={16} className='mr-2' /> : <IconArchive size={16} className='mr-2' />}
            {t(isArchived ? 'common.buttons.restore' : 'common.buttons.archive')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setCurrentRow(channel);
              setOpen('delete');
            }}
            className='text-red-500!'
          >
            <IconTrash size={16} className='mr-2' />
            {t('common.buttons.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
});

ActionCell.displayName = 'ActionCell';

function getChannelWebsiteURL(baseURL: string): string | null {
  try {
    const url = new URL(baseURL);
    return url.origin;
  } catch {
    return null;
  }
}

function getProxyURLSummary(proxyURL: string): { label: string; detail?: string } {
  try {
    const url = new URL(proxyURL);
    const pathname = url.pathname === '/' ? '' : url.pathname;
    return {
      label: url.host || proxyURL,
      detail: `${url.protocol}//${url.host}${pathname}`,
    };
  } catch {
    return { label: proxyURL };
  }
}

// Memoized cell components to avoid recreating on every render
const NameCell = memo(({ row, globalDefaultMode }: {
  row: Row<Channel>;
  globalDefaultMode?: QuotaRoutingMode;
}) => {
  const { t } = useTranslation();
  const channel = row.original;
  const hasError = channel.errorMessage != null;
  const disabledKeysCount = channel.disabledAPIKeys?.length ?? 0;
  const hasDisabledKeys = disabledKeysCount > 0;
  const websiteURL = getChannelWebsiteURL(channel.baseURL);
  const routingTier = channel.policies?.routingTier ?? 'standard';
  const quotaRoutingIndicator = getChannelQuotaRoutingIndicator(channel, globalDefaultMode);

  const ProviderIcon = CHANNEL_CONFIGS[channel.type]?.icon;
  const provider = getProvider(channel.type);
  const nameElement = websiteURL ? (
    <a
      href={websiteURL}
      title={channel.name}
      target='_blank'
      rel='noopener noreferrer'
      className={cn('line-clamp-2 font-medium hover:underline', hasError && 'text-destructive')}
      onClick={(e) => e.stopPropagation()}
    >
      {row.getValue('name')}
    </a>
  ) : (
    <div title={channel.name} className={cn('line-clamp-2 font-medium', hasError && 'text-destructive')}>{row.getValue('name')}</div>
  );

  const content = (
    <div className='wivre-channel-identity'>
      {ProviderIcon && (
        <span
          className={cn('shrink-0 rounded-md', getRealtimeProviderBadgeClass(channel.settings?.realtime))}
          title={t('channels.providers.' + provider, { defaultValue: provider })}
        >
          <ProviderIcon size={22} />
        </span>
      )}
      <div className='channel-name-line'>
        {nameElement}
        <ExecutionSpeed execution={channel.executions?.edges?.[0]?.node} latest />
        {hasError && <IconAlertTriangle className='text-destructive h-4 w-4 shrink-0' />}
        {hasDisabledKeys && <IconKeyOff className='h-4 w-4 shrink-0 text-amber-500' />}
        {quotaRoutingIndicator === 'exhausted' && (
          <>
            <IconCoin className='h-4 w-4 shrink-0 text-destructive' aria-hidden='true' />
            <span className='sr-only'>{t('quota.status.exhausted')}</span>
          </>
        )}
        {quotaRoutingIndicator === 'backpressure' && (
          <>
            <IconGauge className='h-4 w-4 shrink-0 text-amber-500' aria-hidden='true' />
            <span className='sr-only'>{t('quota.status.backpressure')}</span>
          </>
        )}
        {routingTier !== 'standard' && (
          <Badge
            variant='outline'
            className={cn(
              'h-5 shrink-0 px-1.5 text-[10px] font-medium',
              routingTier === 'preferred' ? 'border-primary/40 text-primary' : 'text-muted-foreground'
            )}
            data-testid={`routing-tier-badge-${routingTier}`}
          >
            {t(`channels.dialogs.fields.routingTier.options.${routingTier}.label`)}
          </Badge>
        )}
      </div>
    </div>
  );

  if (!hasError && !hasDisabledKeys && !quotaRoutingIndicator) {
    return content;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{content}</TooltipTrigger>
      <TooltipContent>
        <div className='space-y-1'>
          {hasError && (
            <p className='text-destructive text-sm'>
              {t(`channels.messages.${channel.errorMessage}`, {
                defaultValue: channel.errorMessage,
              })}
            </p>
          )}
          {hasDisabledKeys && (
            <p className='text-sm text-amber-500'>{t('channels.actions.disabledAPIKeys', { count: disabledKeysCount })}</p>
          )}
          {quotaRoutingIndicator === 'exhausted' && <p className='text-destructive text-sm'>{t('quota.status.exhausted')}</p>}
          {quotaRoutingIndicator === 'backpressure' && <p className='text-sm text-amber-500'>{t('quota.status.backpressure')}</p>}
        </div>
      </TooltipContent>
    </Tooltip>
  );
});

NameCell.displayName = 'NameCell';

const ProviderCell = memo(({ row }: { row: Row<Channel> }) => {
  const { t } = useTranslation();
  const type = row.original.type;
  const config = CHANNEL_CONFIGS[type];
  const provider = getProvider(type);
  const realtimeBadgeClass = getRealtimeProviderBadgeClass(row.original.settings?.realtime);
  return (
    <div className='flex justify-center'>
      <Badge variant='outline' title={t(`channels.providers.${provider}`)} className={cn('capitalize', realtimeBadgeClass ?? config?.color)}>
        <div className='flex items-center gap-2'>
          <span>{t(`channels.providers.${provider}`)}</span>
        </div>
      </Badge>
    </div>
  );
});

ProviderCell.displayName = 'ProviderCell';


const TagsCell = memo(({ row }: { row: Row<Channel> }) => {
  const tags = (row.getValue('tags') as string[]) || [];
  if (tags.length === 0) {
    return (
      <div className='flex justify-center'>
        <span className='text-muted-foreground text-xs'>-</span>
      </div>
    );
  }
  return (
    <div className='flex max-w-48 items-center justify-center gap-1' title={tags.join(', ')}>
      <Badge variant='outline' className='text-xs'>
        {tags[0]}
      </Badge>
      {tags.length > 1 && (
        <span className='shrink-0 text-xs text-muted-foreground'>
          +{tags.length - 1}
        </span>
      )}
    </div>
  );
});

TagsCell.displayName = 'TagsCell';

const ProxyCell = memo(({ row }: { row: Row<Channel> }) => {
  const { t } = useTranslation();
  const proxy = row.original.settings?.proxy;

  if (!proxy || proxy.type === 'disabled') {
    return (
      <div className='flex justify-center'>
        <span className='text-muted-foreground text-xs'>-</span>
      </div>
    );
  }

  if (proxy.type === 'environment') {
    return (
      <div className='flex justify-center'>
        <span className='text-muted-foreground text-xs' title={t('channels.dialogs.proxy.types.environment')}>
          {t('channels.columns.environmentProxy')}
        </span>
      </div>
    );
  }

  const proxyURL = proxy.url?.trim();
  if (!proxyURL) {
    return (
      <div className='flex justify-center'>
        <span className='text-muted-foreground text-xs'>-</span>
      </div>
    );
  }

  const { label, detail } = getProxyURLSummary(proxyURL);
  const content = (
    <div className='flex justify-center'>
      <span className='max-w-40 truncate font-mono text-xs'>{label}</span>
    </div>
  );

  if (detail && detail !== label) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{content}</TooltipTrigger>
        <TooltipContent>{detail}</TooltipContent>
      </Tooltip>
    );
  }

  return content;
});

ProxyCell.displayName = 'ProxyCell';

function SupportedModelsCell({ row }: { row: Row<Channel> }) {
  const { t } = useTranslation();
  const channel = row.original;
  const { channelPermissions } = usePermissions();
  const count = channel.supportedModels.length;
  const label = t('channels.filters.modelCount', { count });
  const { setOpen, setCurrentRow } = useChannels();

  function showModels() {
    // The full model dialog is part of the writable channel editor.
    if (!channelPermissions.canWrite) {
      row.toggleExpanded();
      return;
    }
    setCurrentRow(channel);
    setOpen('viewModels');
  }

  return (
    <div className='flex min-w-0 max-w-72 flex-wrap justify-center'>
      <button
        className='channel-model-count'
        type='button'
        data-testid='channel-model-count'
        title={t('channels.actions.viewModels')}
        aria-label={label + ' · ' + channel.name}
        aria-expanded={channelPermissions.canWrite ? undefined : row.getIsExpanded()}
        onClick={showModels}
      >
        <Boxes size={15} aria-hidden />
        <span className='channel-model-label'>{label}</span>
        <span className='channel-model-number'>{count}</span>
      </button>
    </div>
  );
}

const RELAY_PROTOCOL_ICONS: Record<RelayProtocol, React.ComponentType<{ size?: number | string; className?: string }>> = {
  'openai/chat_completions': ChatProtocolIcon,
  'openai/responses': ResponsesProtocolIcon,
  'anthropic/messages': MessagesProtocolIcon,
  'gemini/contents': Google,
};

const RELAY_PROTOCOL_ACTIVE_CLASSES: Record<RelayProtocol, string> = {
  'openai/chat_completions': 'border-sky-500/30 bg-sky-500/15 text-sky-600 dark:text-sky-400',
  'openai/responses': 'border-violet-500/30 bg-violet-500/15 text-violet-600 dark:text-violet-400',
  'anthropic/messages': 'border-amber-500/30 bg-amber-500/15 text-amber-600 dark:text-amber-400',
  'gemini/contents': 'border-emerald-500/30 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
};

/**
 * Renders the relay protocols as icons. Configured protocols are colored,
 * the rest are dimmed, so a channel that speaks all of them is recognizable at a
 * glance.
 */
const EndpointProtocolsCell = memo(({ channel }: { channel: Channel }) => {
  const { t } = useTranslation();
  const { channelPermissions } = usePermissions();
  const { setCurrentRow, setOpen } = useChannels();
  const protocols = useMemo(
    () => getChannelRelayProtocols(channel.defaultEndpoints, channel.endpoints, channel.settings?.realtime?.enabled),
    [channel.defaultEndpoints, channel.endpoints, channel.settings?.realtime?.enabled]
  );

  const icons = (
    <span className='channel-protocols flex items-center justify-center gap-1.5'>
      {RELAY_PROTOCOLS.map((protocol) => {
        const active = protocols.has(protocol);
        const Icon = RELAY_PROTOCOL_ICONS[protocol];
        const label = t(RELAY_PROTOCOL_LABEL_KEYS[protocol]);

        return (
          <Tooltip key={protocol}>
            <TooltipTrigger asChild>
              <span
                className={cn(
                  'flex size-6 items-center justify-center rounded-md border transition-colors',
                  active ? RELAY_PROTOCOL_ACTIVE_CLASSES[protocol] : 'border-border/60 bg-muted/40 text-muted-foreground/35'
                )}
                role='img'
                aria-label={label + ' · ' + t(active ? 'channels.endpoints.detect.configured' : 'channels.endpoints.detect.notConfigured')}
                data-testid={`endpoint-protocol-${protocol}`}
              >
                <Icon size={14} />
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <span className='font-medium'>{label}</span>
              <span className='text-muted-foreground'>
                {' \u00b7 '}
                {t(active ? 'channels.endpoints.detect.configured' : 'channels.endpoints.detect.notConfigured')}
              </span>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </span>
  );
  if (channel.type === 'xai_subscription' || !channelPermissions.canWrite) return icons;
  return (
    <button type='button' data-testid='channel-endpoints'
      className='hover:bg-accent flex min-h-11 items-center rounded-md px-1'
      aria-label={t('channels.endpoints.title') + ' · ' + channel.name}
      onClick={() => { setCurrentRow(channel); setOpen('endpoints'); }}>
      {icons}
    </button>
  );
});

EndpointProtocolsCell.displayName = 'EndpointProtocolsCell';

const CreatedAtCell = memo(({ row }: { row: Row<Channel> }) => {
  const raw = row.getValue('createdAt') as unknown;
  const date = raw instanceof Date ? raw : new Date(raw as string);

  if (Number.isNaN(date.getTime())) {
    return (
      <div className='flex justify-center'>
        <span className='text-muted-foreground text-xs'>-</span>
      </div>
    );
  }

  return (
    <div className='flex justify-center'>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className='text-muted-foreground cursor-help text-sm'>{format(date, 'yyyy-MM-dd')}</div>
        </TooltipTrigger>
        <TooltipContent>{format(date, 'yyyy-MM-dd HH:mm:ss')}</TooltipContent>
      </Tooltip>
    </div>
  );
});

CreatedAtCell.displayName = 'CreatedAtCell';

export const createColumns = (
  t: ReturnType<typeof useTranslation>['t'],
  canWrite: boolean = true,
  globalDefaultMode?: QuotaRoutingMode
): ColumnDef<Channel>[] => {
  return [
    ...(canWrite
      ? [
          {
            id: 'select',
            header: ({ table }: { table: Table<Channel> }) => (
              <div className='flex justify-center'>
                <Checkbox
                  checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && 'indeterminate')}
                  onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
                  aria-label={t('common.columns.selectAll')}
                  className='size-6'
                />
              </div>
            ),
            cell: ({ row }: { row: Row<Channel> }) => (
              <div className='flex justify-center'>
                <Checkbox
                  checked={row.getIsSelected()}
                  onCheckedChange={(value) => row.toggleSelected(!!value)}
                  aria-label={t('common.columns.selectRow') + ' · ' + row.original.name}
                  className='size-6'
                />
              </div>
            ),
            meta: {
              className: 'w-11 min-w-11 text-center',
            },
            enableSorting: false,
            enableHiding: false,
          },
        ]
      : []),
    {
      accessorKey: 'name',
      header: ({ column }) => <DataTableColumnHeader column={column} title={t('common.columns.name')} />,
      cell: ({ row }) => <NameCell row={row} globalDefaultMode={globalDefaultMode} />,
      meta: {
        className: 'w-[13%] min-w-40 text-left',
      },
      enableHiding: false,
      enableSorting: true,
    },
    {
      id: 'provider',
      accessorKey: 'type',
      header: ({ column }) => <DataTableColumnHeader column={column} title={t('channels.columns.provider')} className='justify-center' />,
      cell: ProviderCell,
      meta: {
        className: 'w-[9%] min-w-28 text-center',
      },
      filterFn: (row, _id, value) => {
        return value.includes(row.original.type);
      },
      enableSorting: true,
      enableHiding: true,
    },
    {
      accessorKey: 'status',
      header: ({ column }) => <DataTableColumnHeader column={column} title={t('common.columns.status')} className='justify-center' />,
      cell: StatusSwitchCell,
      meta: {
        className: 'w-[8%] min-w-24 text-center',
      },
      enableSorting: true,
      enableHiding: false,
    },

    {
      accessorKey: 'tags',
      header: ({ column }) => <DataTableColumnHeader column={column} title={t('channels.columns.tags')} className='justify-center' />,
      cell: TagsCell,
      meta: {
        className: 'min-w-28 text-center',
      },
      filterFn: (row, id, value) => {
        const tags = (row.getValue(id) as string[]) || [];
        // Single select: value is a string, not an array
        return tags.includes(value as string);
      },
      enableSorting: false,
      enableHiding: true,
    },
    {
      id: 'model',
      accessorFn: () => '', // Virtual column for filtering only
      header: () => null,
      cell: () => null,
      filterFn: () => true, // Server-side filtering, always return true
      enableSorting: false,
      enableHiding: true,
      enableColumnFilter: false,
      enableGlobalFilter: false,
    },
    {
      accessorKey: 'supportedModels',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('channels.columns.supportedModels')} className='justify-center' />
      ),
      cell: SupportedModelsCell,
      meta: {
        className: 'w-[20%] min-w-36 max-w-none text-center',
      },
      enableSorting: false,
    },
    {
      id: 'endpointProtocols',
      accessorFn: (row) => Array.from(getChannelRelayProtocols(row.defaultEndpoints, row.endpoints, row.settings?.realtime?.enabled)).join(','),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('channels.columns.endpointProtocols')} className='justify-center' />
      ),
      cell: ({ row }: { row: Row<Channel> }) => <EndpointProtocolsCell channel={row.original} />,
      meta: {
        className: 'w-32 min-w-32 text-center',
      },
      enableSorting: false,
      enableHiding: true,
    },
    {
      id: 'tools',
      accessorFn: (row) => row.id,
      header: () => t('channels.columns.tools'),
      cell: ({ row }) => <ChannelToolsCell channel={row.original} />,
      meta: { className: 'min-w-32 text-center' },
      enableSorting: false,
      enableHiding: true,
    },
    {
      accessorKey: 'remark',
      header: () => t('channels.columns.remark'),
      cell: ({ row }) => <ChannelInlineCell channel={row.original} field='remark' />,
      meta: { className: 'min-w-36 text-left' },
      enableSorting: false,
      enableHiding: true,
    },
    {
      id: 'proxy',
      accessorFn: (row) => row.settings?.proxy?.url ?? row.settings?.proxy?.type ?? '',
      header: ({ column }) => <DataTableColumnHeader column={column} title={t('channels.columns.proxy')} className='justify-center' />,
      cell: ProxyCell,
      meta: {
        className: 'min-w-28 text-center',
      },
      enableSorting: false,
      enableHiding: true,
    },
    {
      id: 'health',
      accessorKey: 'health',
      header: ({ column }) => <DataTableColumnHeader column={column} title={t('channels.columns.health')} className='justify-center' />,
      cell: ({ row }: { row: Row<Channel> }) => {
        if (isOfficialCodexQuotaChannel(row.original)) {
          return (
            <div className='flex justify-center'>
              <CodexUsageCell channel={row.original} />
            </div>
          );
        }

        const probePoints = (row.original as Channel & { probePoints?: ChannelProbePoint[] }).probePoints ?? [];
        const limiterStats = row.original.liveLimiterStats;
        return (
          <div className='flex flex-col items-center gap-1'>
            <ChannelHealthCell points={probePoints} />
            {limiterStats ? <ChannelLimiterCell stats={limiterStats} /> : null}
          </div>
        );
      },
      meta: {
        className: 'w-40 min-w-40 text-center',
      },
      enableSorting: false,
      enableHiding: true,
    },
    {
      accessorKey: 'orderingWeight',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('channels.columns.orderingWeight')} className='justify-center' />
      ),
      cell: ({ row }) => <ChannelInlineCell channel={row.original} field='orderingWeight' />,
      meta: {
        className: 'w-28 min-w-28 text-center',
      },
      sortingFn: 'alphanumeric',
      enableSorting: true,
      enableHiding: true,
    },
    {
      accessorKey: 'createdAt',
      header: ({ column }) => <DataTableColumnHeader column={column} title={t('common.columns.createdAt')} className='justify-center' />,
      cell: CreatedAtCell,
      meta: {
        className: 'w-28 min-w-28 text-center',
      },
      enableSorting: true,
      enableHiding: true,
    },
    ...(canWrite
      ? [
          {
            id: 'action',
            header: ({ column }: { column: any }) => (
              <DataTableColumnHeader column={column} title={t('common.columns.actions')} className='justify-center' />
            ),
            cell: ActionCell,
            meta: {
              className: 'w-44 min-w-44 text-center',
            },
            enableSorting: false,
            enableHiding: false,
          },
        ]
      : []),
  ];
};
