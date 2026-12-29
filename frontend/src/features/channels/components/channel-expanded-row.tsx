import { memo } from 'react';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { useChannelDetails } from '../data/channels';
import { CHANNEL_CONFIGS } from '../data/config_channels';
import { getEffectiveResponsesFormats } from '../data/protocol-options';
import { Channel } from '../data/schema';

interface ChannelExpandedRowProps {
  channel: Channel;
  columnsLength: number;
  getApiFormatLabel: (apiFormat?: string) => string;
}

export const ChannelExpandedRow = memo(({ channel: listChannel, getApiFormatLabel }: ChannelExpandedRowProps) => {
  const { t } = useTranslation();
  const { data: detailedChannel } = useChannelDetails(listChannel.id);
  const channel = detailedChannel ?? listChannel;
  const config = CHANNEL_CONFIGS[channel.type];
  const responsesFormats = config?.apiFormat === 'openai/responses' ? getEffectiveResponsesFormats(channel) : [];

  const fields = [
    [t('channels.columns.baseURL'),channel.baseURL],
    [t('channels.columns.type'),t('channels.types.'+channel.type,{defaultValue:channel.type})],
    [t('channels.expandedRow.apiFormat'),responsesFormats.length ? responsesFormats.map(getApiFormatLabel).join(', ') : getApiFormatLabel(config?.apiFormat)],
    [t('channels.columns.orderingWeight'),channel.orderingWeight],
    [t('channels.expandedRow.tags'),channel.tags?.join(', ')],
    [t('common.columns.createdAt'),format(channel.createdAt,'yyyy-MM-dd HH:mm')],
    [t('channels.expandedRow.remark'),channel.remark],
  ];
  return <div className='channel-inspector' data-testid='channel-details'>
    <dl>{fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}</dl>
    {channel.supportedModels.length>0 && <section>
      <h4>{t('channels.expandedRow.supportedModels')}</h4>
      <ul>{channel.supportedModels.map(id=><li key={id}><code>{id}</code></li>)}</ul>
    </section>}
  </div>;
});

ChannelExpandedRow.displayName = 'ChannelExpandedRow';
