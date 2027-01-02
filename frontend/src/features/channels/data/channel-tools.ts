import type { Channel, DetectedChannelEndpoint } from './schema';

// Standalone operations have distinct inbound formats and routing rules.
// An ordinary chat completion says nothing about its optional hosted tools.
export const CHANNEL_TOOLS = ['search', 'alpha_search', 'image_generation', 'image_edit'] as const;
export const ENDPOINT_TOOLS = ['embeddings', 'moderations', 'image_variation', 'audio_speech',
  'audio_transcriptions', 'audio_translations', 'decisions', 'video'] as const;
export type ChannelTool = (typeof CHANNEL_TOOLS)[number] | (typeof ENDPOINT_TOOLS)[number];

// Video creates an asynchronous job on the provider. Always require a
// separate action, even when checking every other available operation.
export const batchEligible = (tool: ChannelTool) => tool !== 'video';

const sharedImageFormats = ['modelscope/image_generation', 'gemini/contents', 'gemini/interactions'];
const formatsByTool: Record<ChannelTool, readonly string[]> = {
  embeddings: ['openai/embeddings'],
  moderations: ['openai/moderations'],
  image_variation: ['openai/image_variation'],
  audio_speech: ['openai/audio_speech'],
  audio_transcriptions: ['openai/audio_transcriptions'],
  audio_translations: ['openai/audio_translations'],
  decisions: ['openai/decisions'],
  video: ['openai/video'],
  search: ['openai/search'],
  alpha_search: ['openai/alpha_search'],
  image_generation: ['openai/image_generation', ...sharedImageFormats],
  image_edit: ['openai/image_edit', ...sharedImageFormats],
};

export function isChannelToolFormat(format: string): boolean {
  // Gemini's general-purpose interfaces must stay in the protocol table.
  return format === 'modelscope/image_generation' || [...CHANNEL_TOOLS, ...ENDPOINT_TOOLS].some((tool) => format === `openai/${tool}`);
}

function successfulStatus(code: unknown): boolean {
  return typeof code === 'number' && Number.isInteger(code) && code >= 200 && code < 300;
}

// The protocol detector also marks some 4xx responses as route existence.
// Only a successful probe should be offered as a pending configuration change.
export function isSuccessfulProtocolProbe(result: DetectedChannelEndpoint): boolean {
  return result.supported && result.reason === 'supported' && successfulStatus(result.statusCode);
}

type ToolChannel = Pick<Channel, 'id' | 'updatedAt' | 'type' | 'status' | 'settings' | 'policies' | 'defaultEndpoints' | 'endpoints'>;

type DisabledReason = 'channelDisabled' | 'realtime' | 'memoryOnly' | 'routedElsewhere' | 'mcpOnly' | 'dedicated';
export type UnknownReason = 'unverified' | 'noPermission' | 'configChanged';
type ToolObservation = {
  state: 'confirmed' | 'failed' | 'accepted';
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

// DetectChannelEndpoints sends up to three HTTP probes. Keep this list
// separate from RELAY_PROTOCOLS, which also includes Gemini and WS relay.
export const HTTP_PROBE_FORMATS = ['openai/chat_completions', 'openai/responses', 'anthropic/messages'] as const;
export type ProbeScope = 'common' | 'tools' | 'protocols' | 'all';

export function channelProbePlans(tools: ChannelToolInfo[], allowHTTP: boolean) {
  const operations = tools.filter(info => info.state !== 'disabled' && batchEligible(info.tool));
  const common = operations.filter(info => CHANNEL_TOOLS.some(tool => tool === info.tool));
  const plans: { scope: ProbeScope; tools: ChannelToolInfo[]; discover: boolean; limit: number }[] = [];
  if (common.length) plans.push({ scope: 'common', tools: common, discover: false, limit: common.length });
  if (allowHTTP) plans.push({ scope: 'protocols', tools: [], discover: true, limit: HTTP_PROBE_FORMATS.length });
  if (operations.length > common.length) {
    plans.push({ scope: 'tools', tools: operations, discover: false, limit: operations.length });
  }
  if (allowHTTP && operations.length) {
    plans.push({ scope: 'all', tools: operations, discover: true, limit: operations.length + HTTP_PROBE_FORMATS.length });
  }
  return plans;
}

// Match biz/channel_search_only.go. Codex's standalone search exception
// applies to openai/search only. Alpha Search is a separate request type.
function disabledReason(channel: ToolChannel, tool: ChannelTool): DisabledReason | undefined {
  if (channel.status !== 'enabled' && channel.status !== 'disabled') return 'channelDisabled';
  if (channel.settings?.realtime?.enabled) return 'realtime';
  const codex = channel.type === 'codex';
  const searchOnly = codex && channel.settings?.codexSearchOnly;
  const imageOnly = codex && channel.settings?.codexImageOnly;
  if (!searchOnly && !imageOnly && channel.policies?.codexMemory === 'only') return 'memoryOnly';
  if (tool === 'search') {
    if (channel.policies?.webSearch === 'other_channels') return 'routedElsewhere';
    if (!searchOnly && imageOnly) return 'dedicated';
    if (codex && !searchOnly && channel.policies?.webSearch === 'mcp_only') return 'mcpOnly';
  } else if (tool === 'alpha_search') {
    if (searchOnly || imageOnly) return 'dedicated';
  } else if (tool === 'image_generation' || tool === 'image_edit') {
    if (channel.policies?.imageGeneration === 'other_channels') return 'routedElsewhere';
    if (searchOnly && !imageOnly) return 'dedicated';
  } else if (searchOnly || imageOnly) {
    return 'dedicated';
  } else if (tool === 'image_variation' && channel.policies?.imageGeneration === 'other_channels') {
    return 'routedElsewhere';
  }
}

export interface Observations {
  id: string;
  updatedAt: string;
  tools: Partial<Record<ChannelTool, ToolObservation>>;
}

export type ToolProgress = {
  current?: ChannelTool;
  results: Observations['tools'];
  stopped?: 'configChanged' | 'noPermission' | 'busy' | 'probeError';
};

type ToolProbeResult = { success: boolean; statusCode?: number; reason?: string };
const probeReasons = new Set(['network', 'configuration', 'rejected', 'unexpected', 'disabled', 'key', 'unsupported', 'model', 'accepted']);

type ToolCheck = {
  tools: ChannelToolInfo[];
  model: string;
  signal: AbortSignal;
  probe: (tool: ChannelTool, model: string, signal: AbortSignal) => Promise<ToolProbeResult>;
  onProgress: (progress: ToolProgress) => void;
};

// The server accepts only one active probe per channel. Never retry a
// billable request, or publish a late response to a cancelled run.
export async function verifyChannelTools({ tools, model, signal, probe, onProgress }: ToolCheck) {
  if (!model || signal.aborted) return;
  const enabled = tools.filter((info) => info.state !== 'disabled');
  if (!enabled.length || enabled.some((info) => info.source === 'none' && info.reason !== 'unverified')) return;
  let results: Observations['tools'] = {};
  for (const { tool } of enabled) {
    if (signal.aborted) return;
    onProgress({ current: tool, results });
    let result: ToolProbeResult;
    try {
      result = await probe(tool, model, signal);
    } catch (error) {
      if (signal.aborted) return;
      // These responses apply to the entire channel, unlike a rejected
      // upstream tool call (returned as HTTP 200 with success=false).
      const status = error instanceof Error && 'status' in error ? error.status : undefined;
      if (status === 409 || status === 401 || status === 403 || status === 429) {
        const stopped = status === 409 ? 'configChanged' : status === 429 ? 'busy' : 'noPermission';
        onProgress({ stopped, results: stopped === 'busy' ? results : {} });
        return;
      }
      result = { success: false };
    }
    if (signal.aborted) return;
    const statusCode = Number.isInteger(result?.statusCode) ? result.statusCode ?? null : null;
    const confirmed = result?.success === true && successfulStatus(statusCode);
    const accepted = tool === 'video' && result?.reason === 'accepted' && successfulStatus(statusCode);
    const reason = result?.reason && probeReasons.has(result.reason) ? result.reason : 'error';
    results = {
      ...results,
      [tool]: {
        source: 'probe', format: 'openai/' + tool, modelID: model, observedAt: new Date().toISOString(),
        state: accepted ? 'accepted' : confirmed ? 'confirmed' : 'failed', statusCode, reason: confirmed || accepted ? undefined : reason,
      } satisfies ToolObservation,
    };
  }
  onProgress({ results });
}

// Only suggest endpoints after a successful probe. Native image routes on
// Gemini and ModelScope already cover those operations.
export function suggestedToolFormats(
  tools: readonly ChannelToolInfo[],
  configurable: ReadonlySet<string>,
  channel: Pick<ToolChannel, 'defaultEndpoints' | 'endpoints'>
): string[] {
  const existing = new Set([...(channel.defaultEndpoints ?? []), ...(channel.endpoints ?? [])].map(entry => entry.apiFormat));
  return tools.flatMap(info => {
    if (info.source !== 'probe' || info.state !== 'confirmed' || !successfulStatus(info.statusCode) ||
        !CHANNEL_TOOLS.some(tool => info.tool === tool) || info.format !== 'openai/' + info.tool ||
        !configurable.has(info.format) || formatsByTool[info.tool].some(format => existing.has(format))) return [];
    return [info.format];
  });
}

export function describeChannelTools(
  channel: ToolChannel,
  row: Observations | undefined,
  unknown: UnknownReason,
  model?: string,
): ChannelToolInfo[] {
  const defaults = new Set((channel.defaultEndpoints ?? []).map((ep) => ep.apiFormat));
  const overrides = new Set((channel.endpoints ?? []).map((ep) => ep.apiFormat));
  const extras = ENDPOINT_TOOLS.filter(tool => formatsByTool[tool].some(f => defaults.has(f) || overrides.has(f)));
  return [...CHANNEL_TOOLS, ...extras].map((tool): ChannelToolInfo => {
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
      Number.isFinite(Date.parse(observation.observedAt)) &&
      (observation.state === 'failed' ||
        ((observation.state === 'confirmed' || (tool === 'video' && observation.state === 'accepted')) && successfulStatus(observation.statusCode)))) {
      return { ...info, ...observation };
    }
    return { ...info, state: 'unknown', source: 'none', reason: 'unverified' };
  });
}
