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

export const TOOL_HISTORY_DAYS = 7;
export const TOOL_BATCH_SIZE = 100;
const historyMs = TOOL_HISTORY_DAYS * 86_400_000;

// Ent loads named connections in batches. Filter before taking the latest
// attempt so tests, chat and another tool cannot crowd out the observation.
// In particular, ModelScope uses one wire format for both image operations.
const historyFields = CHANNEL_TOOLS.map((tool) => `
  ${tool}: executions(first: 1, orderBy: {field: CREATED_AT, direction: DESC}, where: {
    createdAtGTE: $since, statusIn: [completed, failed], formatIn: ${JSON.stringify(formatsByTool[tool])}
    hasRequestWith: [{sourceIn: [api, playground], statusIn: [completed, failed], format: "openai/${tool}", createdAtGTE: $since}]
  }) {
    edges { node { ...ToolExecution } }
  }`).join('\n');

export const CHANNEL_TOOL_HISTORY_QUERY = `
  query ChannelToolHistory($ids: [ID!]!, $first: Int!, $since: Time!) {
    channels(first: $first, where: {idIn: $ids}) {
      edges {
        node {
          id
          updatedAt
          ${historyFields}
        }
      }
    }
  }
  fragment ToolExecution on RequestExecution {
    channelID
    createdAt
    format
    modelID
    status
    responseStatusCode
    request { channelID createdAt source status format }
  }
`;

interface Execution {
  channelID: string | null;
  createdAt: string;
  format: string;
  modelID: string;
  status: string;
  responseStatusCode: number | null;
  request: { channelID: string | null; createdAt: string; source: string; status: string; format: string };
}

type Connection<T> = { edges: Array<{ node: T | null } | null> | null };
type ToolHistoryRow = { id: string; updatedAt: string } & Record<ChannelTool, Connection<Execution>>;

export interface ToolHistoryResponse {
  channels: Connection<ToolHistoryRow>;
}

type DisabledReason = 'channelDisabled' | 'realtime' | 'memoryOnly' | 'routedElsewhere' | 'mcpOnly' | 'dedicated';
export type UnknownReason = 'unverified' | 'noPermission' | 'loading' | 'historyUnavailable' | 'configChanged';
type ToolObservation = {
  state: 'confirmed' | 'failed';
  source: 'execution';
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

export function channelToolBatches(channels: readonly ToolChannel[]) {
  const revisions = new Map<string, string>();
  for (const channel of channels) {
    if (channel.id && CHANNEL_TOOLS.some((tool) => !disabledReason(channel, tool))) {
      revisions.set(channel.id, channel.updatedAt);
    }
  }
  const ids = Array.from(revisions.keys()).sort();
  const batches = [];
  for (let start = 0; start < ids.length; start += TOOL_BATCH_SIZE) {
    const batch = ids.slice(start, start + TOOL_BATCH_SIZE);
    batches.push({ ids: batch, revisions: batch.map((id) => revisions.get(id)) });
  }
  return batches;
}

export function toolHistoryVariables(ids: readonly string[], now: number) {
  return { ids, first: ids.length, since: new Date(now - historyMs).toISOString() };
}

export interface Observations {
  id: string;
  updatedAt: string;
  tools: Partial<Record<ChannelTool, ToolObservation>>;
}

function observe(tool: ChannelTool, channelID: string, execution: Execution, revision: number, now: number): ToolObservation | undefined {
  const { request, format, modelID, responseStatusCode } = execution;
  if (execution.channelID !== channelID || !request || request.format !== `openai/${tool}`) return;
  if (request.source !== 'api' && request.source !== 'playground') return;
  if (!formatsByTool[tool].includes(format) || !modelID?.trim()) return;
  if (execution.status !== 'completed' && execution.status !== 'failed') return;
  if (request.status !== 'completed' && request.status !== 'failed') return;
  // On retry the final request can belong to another channel. Its success
  // cannot verify this execution. A local failure still belongs to this row.
  if (execution.status === 'completed' && request.channelID !== channelID) return;
  const started = Date.parse(request.createdAt);
  const when = Date.parse(execution.createdAt);
  if (!Number.isFinite(started) || !Number.isFinite(when)) return;
  if (started <= revision || started < now - historyMs || when < started || when > now) return;
  // Wivre records the HTTP code on errors. A completed execution ordinarily
  // has an explicit null here, so both terminal statuses are essential.
  if (responseStatusCode !== null && !Number.isInteger(responseStatusCode)) return;
  const ok = execution.status === 'completed' && request.status === 'completed' &&
    (responseStatusCode === null || (responseStatusCode >= 200 && responseStatusCode < 300));
  return {
    state: ok ? 'confirmed' : 'failed',
    source: 'execution',
    modelID,
    format,
    observedAt: execution.createdAt,
    statusCode: responseStatusCode,
  };
}

export function collectToolObservations(response: ToolHistoryResponse, now: number): Map<string, Observations> {
  const result = new Map<string, Observations>();
  for (const edge of response?.channels?.edges ?? []) {
    const row = edge?.node;
    if (!row?.id) continue;
    const revision = Date.parse(row.updatedAt);
    if (!Number.isFinite(revision)) continue;
    const tools: Observations['tools'] = {};
    for (const tool of CHANNEL_TOOLS) {
      const execution = row[tool]?.edges?.[0]?.node;
      if (!execution) continue;
      const observation = observe(tool, row.id, execution, revision, now);
      if (observation) tools[tool] = observation;
    }
    result.set(row.id, { id: row.id, updatedAt: row.updatedAt, tools });
  }
  return result;
}

export function describeChannelTools(
  channel: ToolChannel,
  row: Observations | undefined,
  unknown: UnknownReason,
  now: number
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
    const observation = row?.tools[tool];
    if (observation && Date.parse(observation.observedAt) >= now - historyMs && Date.parse(observation.observedAt) <= now) {
      return { ...info, ...observation };
    }
    return { ...info, state: 'unknown', source: 'none', reason: 'unverified' };
  });
}
