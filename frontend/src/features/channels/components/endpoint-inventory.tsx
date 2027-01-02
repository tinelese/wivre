import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { CHANNEL_CONFIGS } from '../data/config_channels';
import { displayEndpointBase, endpointPathHint, endpointInventory, type EndpointRow } from '../data/endpoint-inventory';
import type { Channel } from '../data/schema';
import './endpoint-inventory.css';

interface InventoryProps {
  channel: Channel;
  rows?: EndpointRow[];
  actions?: (row: EndpointRow) => ReactNode;
}

const sourceLabels = {
  builtin: 'channels.endpoints.defaultBadge',
  custom: 'channels.endpoints.inventory.custom',
  override: 'channels.endpoints.inventory.override',
};

export function EndpointInventory({ channel, rows = endpointInventory(channel), actions }: InventoryProps) {
  const { t } = useTranslation();
  const protocol = CHANNEL_CONFIGS[channel.type]?.apiFormat;
  const primaryFormat = protocol === 'openai/responses' && !rows.some(row => row.endpoint.apiFormat === protocol)
    ? 'openai/responses-ws' : protocol;
  const dedicated = channel.settings?.codexSearchOnly || channel.settings?.codexImageOnly || channel.policies?.codexMemory === 'only';
  if (!rows.length) return <p className='text-muted-foreground text-sm'>{t('channels.endpoints.noDefaultEndpoints')}</p>;
  return (
    <div className='endpoint-inventory' data-testid='endpoint-inventory'>
      {rows.map(row => {
        const { endpoint, source, inactive } = row;
        const { apiFormat } = endpoint;
        const primary = source === 'realtime' || !inactive && !dedicated && apiFormat === primaryFormat;
        const label = apiFormat === 'openai/search' ? t('channels.standaloneTools.search')
          : t('channels.dialogs.fields.apiFormat.formats.' + apiFormat, { defaultValue: apiFormat });
        const path = endpointPathHint(channel, endpoint);
        const action = actions?.(row);
        return (
          <div key={apiFormat} className='endpoint-entry' data-source={source} data-format={apiFormat} data-inactive={inactive}>
            <div className='endpoint-name'>
              {label !== apiFormat && <strong>{label}</strong>}
              <code>{apiFormat}</code>
            </div>
            <div className='endpoint-source'>
              {primary && <Badge variant='outline' data-testid='channel-primary-protocol'>{t('channels.endpoints.primaryBadge')}</Badge>}
              {source !== 'realtime' && <span>{t(sourceLabels[source])}</span>}
              {inactive && <span>{t('channels.endpoints.inventory.inactive')}</span>}
            </div>
            <div className='endpoint-route'>
              {endpoint.baseURL && <code>{displayEndpointBase(endpoint.baseURL)}</code>}
              {path ? <code>{path}</code> : <span>{t('channels.endpoints.inventory.defaultPath')}</span>}
              {endpoint.handshakeTimeoutMs != null && <span>{endpoint.handshakeTimeoutMs} ms</span>}
            </div>
            {action && <div className='endpoint-actions'>{action}</div>}
          </div>
        );
      })}
    </div>
  );
}
