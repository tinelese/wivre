import type { Channel, ChannelType, ModelProtocol } from './schema';

const chat = 'openai/chat_completions';
const responses = 'openai/responses';
const socket = 'openai/responses-ws';
const conversations = [chat, responses, socket, 'anthropic/messages', 'gemini/contents', 'gemini/interactions', 'ollama/chat'];
const images = ['openai/image_generation', 'openai/image_edit', 'openai/image_variation', 'modelscope/image_generation', 'gemini/interactions'];

// Match channel_endpoint.go while a draft has no persisted defaults. A saved
// channel's actual endpoint list always takes precedence over these hints.
const withImages = new Set<ChannelType>([
  'openai', 'zenmux', 'atlascloud', 'vercel', 'deepinfra', 'ppio', 'siliconflow', 'minimax',
  'aihubmix', 'burncloud', 'github', 'nanogpt', 'evolink', 'codex',
]);

function draftFormats(type: ChannelType, primary: string) {
  const result = new Set([primary]);
  if (withImages.has(type)) result.add('openai/image_generation');
  if (type === 'modelscope') result.add('modelscope/image_generation');
  if (type === 'codex' || type === 'openai_responses') result.add('openai/search');
  if (type === 'mistral_studio' || type === 'xai') result.add(responses);
  return result;
}

interface Source {
  type: ChannelType;
  primary: string;
  realtime: boolean;
  account: boolean;
  saved?: Pick<Channel, 'defaultEndpoints' | 'endpoints'>;
  models: readonly string[];
  protocols?: readonly ModelProtocol[] | null;
}

export function editorCapabilities({ type, primary, realtime, saved, account, models, protocols }: Source) {
  const defaults = saved?.defaultEndpoints;
  const formats = defaults?.length ? new Set(defaults.map(entry => entry.apiFormat)) : draftFormats(type, primary);
  for (const endpoint of saved?.endpoints ?? []) formats.add(endpoint.apiFormat);
  const active = (protocols ?? []).filter(rule => rule.enabled !== false);
  const forced = new Set(active.map(rule => rule.model));
  const allPinned = models.length > 0 && models.every(model => forced.has(model));
  const has = (format: string) => !realtime && formats.has(format);
  const codex = type === 'codex' && !realtime;
  const canTalk = conversations.some(has);
  const speedAliases = (codex || type === 'fenno') && (has(responses) || has(socket));
  const speedTier = (type === 'openai' || type === 'openai_responses') && [chat, responses, socket].some(has);
  const preferSocket = !realtime && !account && (has(responses) || has(socket)) && type !== 'typesafe';
  return {
    search: has('openai/search'),
    images: images.some(has) || (!realtime && (defaults?.[0]?.apiFormat ?? primary) === 'gemini/contents' && type !== 'antigravity'),
    speedAliases, speedTier,
    memory: canTalk,
    remoteCompaction: codex,
    identity: codex && account,
    dedicatedTools: codex,
    transport: codex || preferSocket,
    allPinned,
  };
}

export function pinnedSocketCount(protocols?: readonly ModelProtocol[] | null) {
  return (protocols ?? []).filter(rule => rule.enabled !== false && rule.apiFormats.includes(socket)).length;
}
