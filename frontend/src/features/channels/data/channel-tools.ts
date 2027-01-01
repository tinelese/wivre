import type { Channel, DetectedChannelEndpoint } from './schema';

// Standalone operations have distinct inbound formats and routing rules.
// An ordinary chat completion says nothing about its optional hosted tools.
export const CHANNEL_TOOLS = ['search', 'alpha_search', 'image_generation', 'image_edit'] as const;
export type ChannelTool = (typeof CHANNEL_TOOLS)[number];

const sharedImageFormats = ['modelscope/image_generation', 'gemini/contents', 'gemini/interactions'];
const formatsByTool: Record<ChannelTool, readonly string[]> = {
  search: ['openai/search'],
  alpha_search: ['openai/alpha_search'],
  image_generation: ['openai/image_generation', ...sharedImageFormats],
  image_edit: ['openai/image_edit', ...sharedImageFormats],
};

export function isChannelToolFormat(format: string): boolean {
  // Gemini's general-purpose interfaces must stay in the protocol table.
  return format === 'modelscope/image_generation' || CHANNEL_TOOLS.some((tool) => format === `openai/${tool}`);
}

// The protocol detector also marks some 4xx responses as route existence.
// Only a successful probe should be offered as a pending configuration change.
export function isSuccessfulProtocolProbe(result: DetectedChannelEndpoint): boolean {
  const code = result.statusCode;
  return result.supported && result.reason === 'supported' && typeof code === 'number' && Number.isInteger(code) && code >= 200 && code < 300;
}

type ToolChannel = Pick<Channel, 'id' | 'updatedAt' | 'type' | 'status' | 'settings' | 'policies' | 'defaultEndpoints' | 'endpoints'>;

type DisabledReason = 'channelDisabled' | 'realtime' | 'memoryOnly' | 'routedElsewhere' | 'mcpOnly' | 'dedicated';
export type UnknownReason = 'unverified' | 'noPermission' | 'configChanged';
type ToolObservation = {
  state: 'confirmed' | 'failed';
  source: 'probe';
  reason?: string;
  modelID: string;
  format: string;
  observedAt: string;
  statusCode: number | null;
};
type ToolEvidence =
  | { state: 'disabled'; source: 'policy'; reason: DisabledReason }
  | { state: 'unknown'; source: 'none'; reason: UnknownReason }
  | ToolObservation;
export type ChannelToolInfo = {
  tool: ChannelTool;
  configuredFormats: string[];
  customFormats: string[];
} & ToolEvidence;

// Match biz/channel_search_only.go. Codex's standalone search exception
// applies to openai/search only. Alpha Search is a separate request type.
function disabledReason(channel: ToolChannel, tool: ChannelTool): DisabledReason | undefined {
  if (channel.status !== 'enabled') return 'channelDisabled';
  if (channel.settings?.realtime?.enabled) return 'realtime';
  const codex = channel.type === 'codex';
  const searchOnly = codex && channel.settings?.codexSearchOnly;
  const imageOnly = codex && channel.settings?.codexImageOnly;
  if (!searchOnly && !imageOnly && channel.policies?.codexMemory === 'only') return 'memoryOnly';
  if (tool === 'search') {
    if (codex && channel.policies?.webSearch === 'other_channels') return 'routedElsewhere';
    if (!searchOnly && imageOnly) return 'dedicated';
    if (codex && !searchOnly && channel.policies?.webSearch === 'mcp_only') return 'mcpOnly';
  } else if (tool === 'alpha_search') {
    if (searchOnly || imageOnly) return 'dedicated';
  } else {
    if (channel.policies?.imageGeneration === 'other_channels') return 'routedElsewhere';
    if (searchOnly && !imageOnly) return 'dedicated';
  }
}

export interface Observations {
  id: string;
  updatedAt: string;
  tools: Partial<Record<ChannelTool, ToolObservation>>;
}

export function describeChannelTools(
  channel: ToolChannel,
  row: Observations | undefined,
  unknown: UnknownReason,
  model?: string,
): ChannelToolInfo[] {
  const defaults = new Set((channel.defaultEndpoints ?? []).map((ep) => ep.apiFormat));
  const overrides = new Set((channel.endpoints ?? []).map((ep) => ep.apiFormat));
  return CHANNEL_TOOLS.map((tool): ChannelToolInfo => {
    const formats = formatsByTool[tool].filter(isChannelToolFormat);
    const info = {
      tool,
      configuredFormats: formats.filter((format) => defaults.has(format) && !overrides.has(format)),
      customFormats: formats.filter((format) => overrides.has(format)),
    };
    const reason = disabledReason(channel, tool);
    if (reason) return { ...info, state: 'disabled', source: 'policy', reason };
    if (unknown !== 'unverified') return { ...info, state: 'unknown', source: 'none', reason: unknown };
    if (row && (row.id !== channel.id || row.updatedAt !== channel.updatedAt)) {
      return { ...info, state: 'unknown', source: 'none', reason: 'configChanged' };
    }
    const observation = row?.tools?.[tool];
    if (observation?.source === 'probe' && observation.format === 'openai/' + tool && observation.modelID && (!model || observation.modelID === model) &&
      Number.isFinite(Date.parse(observation.observedAt)) && ['confirmed', 'failed'].includes(observation.state)) {
      return { ...info, ...observation };
    }
    return { ...info, state: 'unknown', source: 'none', reason: 'unverified' };
  });
}
