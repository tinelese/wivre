import { memo, useEffect, type ReactNode } from 'react';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { useChannels } from '../context/channels-context';
import { displayEndpointBase, endpointInventory } from '../data/endpoint-inventory';
import { EndpointInventory } from './endpoint-inventory';
import { useChannelDetails } from '../data/channels';
import { CHANNEL_CONFIGS } from '../data/config_channels';
import { getEffectiveResponsesFormats } from '../data/protocol-options';
import { Channel } from '../data/schema';
import { ChannelInlineCell } from './channel-inline-cell';

interface ChannelExpandedRowProps {
  channel: Channel;
  getApiFormatLabel: (apiFormat?: string) => string;
}

export const ChannelExpandedRow = memo(({ channel: listChannel, getApiFormatLabel }: ChannelExpandedRowProps) => {
  const { t } = useTranslation();
  const { channelPermissions } = usePermissions();
  const { setOpen, setCurrentRow } = useChannels();
  const { data: detailedChannel, isError, isFetching, refetch } = useChannelDetails(listChannel.id);
  const channel = detailedChannel ?? listChannel;
  // The lightweight row is polled, the full detail query is not. Refresh
  // hidden fields only when that row changes, not on every list poll.
  const listIsNewer = Date.parse(listChannel.updatedAt) > Date.parse(channel.updatedAt);
  useEffect(() => {
    if (listIsNewer) void refetch({ cancelRefetch: false });
  }, [listIsNewer, listChannel.updatedAt, refetch]);
  const editable = listIsNewer ? listChannel : channel;
  const rows = endpointInventory(channel);
  const config = CHANNEL_CONFIGS[channel.type];
  const responsesFormats = config?.apiFormat === 'openai/responses' ? getEffectiveResponsesFormats(channel) : [];

  const fields: [string, ReactNode][] = [
    [t('common.columns.name'), editable.name],
    [t('channels.columns.baseURL'), displayEndpointBase(channel.baseURL)],
    [t('channels.columns.type'), t('channels.types.' + channel.type, { defaultValue: channel.type })],
    [t('channels.expandedRow.apiFormat'),
      responsesFormats.length ? responsesFormats.map(getApiFormatLabel).join(', ') : getApiFormatLabel(config?.apiFormat)],
    [t('channels.columns.orderingWeight'), <ChannelInlineCell channel={editable} field='orderingWeight' detail />],
    [t('channels.expandedRow.tags'), channel.tags?.join(', ')],
    [t('common.columns.createdAt'), format(channel.createdAt, 'yyyy-MM-dd HH:mm')],
    [t('channels.expandedRow.remark'), <ChannelInlineCell channel={editable} field='remark' detail />],
  ];
  return (
    <div className='channel-inspector' data-testid='channel-details' aria-busy={isFetching}>
      {isError && (
        <div role='alert' className='flex flex-wrap items-center gap-2 text-sm'>
          {t('channels.editor.detailsUnavailable')}
          <button type='button' className='min-h-12 underline' disabled={isFetching} onClick={() => void refetch()}>
            {t('channels.editor.reload')}
          </button>
        </div>
      )}
      <dl>
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || '—'}</dd>
          </div>
        ))}
      </dl>
      {detailedChannel && !listIsNewer && (
        <section className='min-w-0 space-y-2' data-testid='channel-detail-endpoints'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h4>{t('channels.columns.endpointProtocols')} · {rows.length}</h4>
            {channel.type !== 'xai_subscription' && channelPermissions.canWrite && (
              <Button type='button' size='sm' variant='outline' className='min-h-10' data-testid='open-detail-endpoints'
                onClick={() => { setCurrentRow(channel); setOpen('endpoints'); }}>
                {t('channels.endpoints.title')}
              </Button>
            )}
          </div>
          {channel.settings?.realtime?.enabled && <p className='text-muted-foreground text-xs'>{t('channels.realtime.endpointsInactive')}</p>}
          <EndpointInventory channel={channel} rows={rows} />
        </section>
      )}
      {channel.supportedModels.length > 0 && (
        <section>
          <h4>{t('channels.expandedRow.supportedModels')}</h4>
          <ul>{channel.supportedModels.map((id) => <li key={id}><code>{id}</code></li>)}</ul>
        </section>
      )}
    </div>
  );
});

ChannelExpandedRow.displayName = 'ChannelExpandedRow';
