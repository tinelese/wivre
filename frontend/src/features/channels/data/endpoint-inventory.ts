import type { Channel, ChannelEndpoint } from './schema';
import { getRealtimeDefaultEndpoint, isRealtimeProtocol } from './channel-realtime.ts';
import { resolveResponsesFormat, toHttpBaseURL } from './protocol-options.ts';

type EndpointSource = Pick<Channel, 'baseURL' | 'settings' | 'defaultEndpoints' | 'endpoints'>;

export interface EndpointRow {
  endpoint: ChannelEndpoint;
  source: 'builtin' | 'override' | 'custom' | 'realtime';
  inactive: boolean;
}

// Mirror NormalizeEndpoints and mergeEndpoints. Provider defaults already
// reflect the channel's Responses transports, including Codex restrictions.
export function endpointInventory(channel: EndpointSource): EndpointRow[] {
  const realtime = channel.settings?.realtime;
  const active = getRealtimeDefaultEndpoint(realtime);
  const rows = new Map<string, EndpointRow>();
  if (active && realtime) {
    rows.set(active.apiFormat, {
      endpoint: {
        ...active, baseURL: realtime.baseURL, path: realtime.path,
        handshakeTimeoutMs: realtime.handshakeTimeoutMs,
      },
      source: 'realtime', inactive: false,
    });
  }
  const inactive = !!realtime?.enabled;
  for (const endpoint of channel.defaultEndpoints ?? []) {
    if (!isRealtimeProtocol(endpoint.apiFormat)) {
      rows.set(endpoint.apiFormat, { endpoint, source: 'builtin', inactive });
    }
  }
  for (const stored of channel.endpoints ?? []) {
    const apiFormat = resolveResponsesFormat(stored, channel.baseURL);
    if (isRealtimeProtocol(apiFormat)) continue;
    const endpoint = { ...stored, apiFormat };
    if (apiFormat === 'openai/responses' && stored.transport === 'http') {
      const base = stored.baseURL || channel.baseURL;
      if (/^wss?:\/\//i.test(base)) endpoint.baseURL = toHttpBaseURL(base);
    }
    rows.set(apiFormat, { endpoint, source: rows.has(apiFormat) ? 'override' : 'custom', inactive });
  }
  return Array.from(rows.values());
}

// Keep routing markers visible without reflecting credentials, query values
// or arbitrary URL fragments into the list or the verification panel.
export function displayEndpointBase(raw?: string) {
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (!['https:', 'http:', 'wss:', 'ws:'].includes(url.protocol)) return '…';
    const marker = raw.endsWith('##') ? '##' : raw.endsWith('#') ? '#' : '';
    const path = url.pathname === '/' ? '' : url.pathname;
    return url.origin + path + (url.search ? '?…' : '') + marker;
  } catch {
    return '…';
  }
}

export function displayEndpointPath(raw?: string) {
  if (!raw) return '';
  if (!raw.startsWith('/') || raw.startsWith('//')) return '…';
  return raw.replace(/[?#].*$/, '…');
}

// Show the transport suffix, not a guessed absolute URL. Custom provider
// transformers, raw URL markers and settings with query parameters can have
// different joining rules. Their effective address must not be guessed.
const openAIPaths: Readonly<Record<string, string>> = {
  'openai/chat_completions': '/chat/completions',
  'openai/completions': '/completions',
  'openai/responses': '/responses',
  'openai/responses-ws': '/responses',
  'openai/search': '/alpha/search',
  'openai/decisions': '/decisions',
  'openai/embeddings': '/embeddings',
  'openai/moderations': '/moderations',
  'openai/image_generation': '/images/generations',
  'openai/image_edit': '/images/edits',
  'openai/image_variation': '/images/variations',
  'openai/video': '/videos',
  'openai/audio_speech': '/audio/speech',
  'openai/audio_transcriptions': '/audio/transcriptions',
  'openai/audio_translations': '/audio/translations',
};

export function endpointPathHint(channel: Pick<Channel, 'type' | 'baseURL'>, endpoint: ChannelEndpoint) {
  if (endpoint.path) return displayEndpointPath(endpoint.path);
  const base = (endpoint.baseURL || channel.baseURL || '').trim();
  if (!base || base.endsWith('##') || base.includes('?')) return '';
  if (channel.type !== 'openai' && channel.type !== 'openai_responses') return '';
  return openAIPaths[endpoint.apiFormat] ?? '';
}
