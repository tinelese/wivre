import { planChannelKeys } from './channel-key-edits.ts';
import { channelStatusSchema, channelTypeSchema, type ChannelStatus, type ChannelType } from './schema.ts';

export const channelImportMaxBytes = 5 * 1024 * 1024;
export const channelImportMaxRows = 1000;
export type ChannelImportFormat = 'wivchannels' | 'csv';

export interface ImportRow {
  line: number;
  type: ChannelType;
  name: string;
  baseURL: string;
  supportedModels: string[];
  defaultTestModel: string;
  status?: ChannelStatus;
  tags?: string[];
  orderingWeight?: number;
  apiKey: string;
}

export type ImportProblem =
  | 'size' | 'limit' | 'empty' | 'file' | 'json' | 'version' | 'fields' | 'csv'
  | 'type' | 'name' | 'url' | 'models' | 'testModel' | 'options' | 'key'
  | 'duplicate' | 'existing' | 'names';

export interface ImportIssue {
  line?: number;
  reason: ImportProblem;
}

export interface ChannelPreview {
  rows: ImportRow[];
  issues: ImportIssue[];
}

const csvHeader = 'type,name,baseURL,apiKey,supportedModels,defaultTestModel';
const sample = {
  type: 'openai',
  name: 'OpenAI',
  baseURL: 'https://api.openai.com/v1',
  supportedModels: ['gpt-4.1', 'gpt-4.1-mini'],
  defaultTestModel: 'gpt-4.1',
};

export function channelImportTemplate(format: ChannelImportFormat) {
  if (format === 'csv') {
    return csvHeader + '\r\n' +
      [sample.type, sample.name, sample.baseURL, '', sample.supportedModels.join('|'), sample.defaultTestModel].join(',') + '\r\n';
  }
  return JSON.stringify({ format: 'wivre.channels', version: 1, channels: [sample] }, null, 2) + '\n';
}

export async function readChannelFile(file: File, format: ChannelImportFormat): Promise<string | ImportIssue> {
  if (!file.name.toLowerCase().endsWith('.' + format)) return { reason: 'file' };
  if (file.size > channelImportMaxBytes) return { reason: 'size' };
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    return { reason: 'file' };
  }
}

// A v1 export only contains displayable configuration. Even a valid URL must
// not carry credentials into previews or channel names, logs and lists.
const privateText = /(?:\b(?:bearer|basic)\s+|(?:api[_-]?key|secret|password|token|authorization)\s*[:=]|(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza)[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/i;
const privateURL = /(?:^|[./_-])(?:api[_-]?key|key|password|secret|token|auth|authorization|bearer)(?:[./_-]|$)|[A-Za-z0-9]{32,}/i;
const unsafeText = /[\p{Cc}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ud800-\udfff<>]/u;

function publicText(value: unknown) {
  if (typeof value !== 'string' || unsafeText.test(value)) return;
  const text = value.trim();
  if (!text || text.length > 510 || [...text].length > 255 || privateText.test(text)) return;
  return text;
}

function textList(value: unknown) {
  if (!Array.isArray(value)) return;
  const result = new Set<string>();
  for (const item of value) {
    const text = publicText(item);
    if (!text || result.has(text)) return;
    result.add(text);
  }
  return [...result];
}

function validBaseURL(text: string, type: ChannelType) {
  if (/[\s\\%?#@{}$]/u.test(text) || privateURL.test(text)) return false;
  const parts = /^https?:\/\/([^/]+)(\/.*)?$/i.exec(text);
  if (!parts || !/^(?:[a-z0-9._-]+|\[[a-f0-9:.]+\])(?::\d+)?$/i.test(parts[1])) return false;
  const path = parts[2] || '/';
  if (!/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(path) || path.split('/').some(part => part === '.' || part === '..')) {
    return false;
  }
  try {
    const url = new URL(text);
    if (!url.hostname || url.username || url.password || url.search || url.hash) return false;
    if (type === 'commandcode' || type === 'commandcode_anthropic') return url.protocol === 'https:';
    if (type === 'xai_subscription') return text === 'https://cli-chat-proxy.grok.com/v1';
    return true;
  } catch {
    return false;
  }
}

export function supportsImportKey(type: ChannelType) {
  return !['gemini_vertex', 'anthropic_gcp', 'antigravity', 'github_copilot', 'xai_subscription', 'openai_fake', 'anthropic_fake'].includes(type);
}

export function validImportKey(type: ChannelType, value: string) {
  if (!value) return true;
  const key = value.trim();
  return supportsImportKey(type) && key.length > 0 && key.length <= 8192 && !unsafeText.test(value)
    && !/[\s{}]/u.test(key) && !key.startsWith('[') && !planChannelKeys([], [key]).invalid;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

const fields = new Set(['type', 'name', 'baseURL', 'supportedModels', 'defaultTestModel', 'status', 'tags', 'orderingWeight']);

function parseRow(value: unknown, line: number, apiKey = ''): ImportRow | ImportIssue {
  if (!isRecord(value) || Object.keys(value).some(key => !fields.has(key))) return { line, reason: 'fields' };
  if (typeof value.type !== 'string') return { line, reason: 'type' };
  const type = channelTypeSchema.safeParse(value.type);
  if (!type.success) return { line, reason: 'type' };
  const name = publicText(value.name);
  if (!name) return { line, reason: 'name' };
  const baseURL = publicText(value.baseURL);
  if (!baseURL || !validBaseURL(baseURL, type.data)) return { line, reason: 'url' };
  const supportedModels = textList(value.supportedModels);
  if (!supportedModels?.length) return { line, reason: 'models' };
  const defaultTestModel = value.defaultTestModel === undefined ? supportedModels[0] : publicText(value.defaultTestModel);
  if (!defaultTestModel || !supportedModels.includes(defaultTestModel)) return { line, reason: 'testModel' };
  const tags = value.tags === undefined ? undefined : textList(value.tags);
  if (value.status !== undefined && typeof value.status !== 'string') return { line, reason: 'options' };
  const status = channelStatusSchema.optional().safeParse(value.status);
  const weight = value.orderingWeight;
  if (!status.success || (value.tags !== undefined && !tags) ||
      (weight !== undefined && (typeof weight !== 'number' || !Number.isInteger(weight) || weight < 0 || weight > 100))) {
    return { line, reason: 'options' };
  }
  if (!validImportKey(type.data, apiKey)) return { line, reason: 'key' };
  return {
    line, type: type.data, name, baseURL, supportedModels, defaultTestModel,
    status: status.data, tags, orderingWeight: weight, apiKey,
  };
}

// JSON.parse would silently pick the last of two conflicting versions, URLs
// or names. Scan only already-valid JSON, including keys written as escapes.
function ambiguousDocument(text: string) {
  const objects: Set<string>[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') {
      if (objects.length >= 2) return true; // The v1 shape has no nested row objects.
      objects.push(new Set());
    } else if (text[i] === '}') {
      objects.pop();
    } else if (text[i] === '"') {
      const start = i;
      for (i++; text[i] !== '"'; i++) {
        if (text[i] === '\\') i++;
      }
      let next = i + 1;
      while (/\s/.test(text[next])) next++;
      if (text[next] !== ':') continue;
      const key = JSON.parse(text.slice(start, i + 1)) as string;
      const names = objects.at(-1)!;
      if (names.has(key)) return true;
      names.add(key);
    }
  }
  return false;
}

type Records = (ImportRow | ImportIssue)[];

function jsonRows(text: string): Records {
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    return [{ reason: 'json' }];
  }
  if (!isRecord(document) || document.format !== 'wivre.channels' || document.version !== 1) return [{ reason: 'version' }];
  if (Object.keys(document).length !== 3 || !Array.isArray(document.channels)) return [{ reason: 'json' }];
  if (document.channels.length > channelImportMaxRows) return [{ reason: 'limit' }];
  if (ambiguousDocument(text)) return [{ reason: 'json' }];
  return document.channels.map((entry, i) => parseRow(entry, i + 1));
}

// Single-line CSV records. Quoted commas and escaped quotes are legal. A
// newline inside a value is never valid for a channel configuration field.
function csvCells(line: string) {
  const cells: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (line[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        closed = true;
        quoted = false;
      }
    } else if (char === ',') {
      cells.push(field.trim());
      if (cells.length > 5) return;
      field = '';
      closed = false;
    } else if (closed) {
      if (char.trim()) return;
    } else if (char === '"') {
      if (field.trim()) return;
      field = '';
      quoted = true;
    } else field += char;
  }
  if (quoted || cells.length < 4) return;
  return [...cells, field.trim()];
}

function csvRows(text: string): Records {
  const entries: Records = [];
  let header = false;
  let line = 0;
  for (const [source] of text.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g)) {
    line++;
    if (!source.trim()) continue;
    const cells = csvCells(source.trim());
    if (!header && !entries.length && cells && cells.every((cell, i) => cell.toLowerCase() === csvHeader.split(',')[i].toLowerCase())) {
      header = true;
      continue;
    }
    if (entries.length === channelImportMaxRows) return [{ reason: 'limit' }];
    if (!cells) {
      entries.push({ line, reason: 'csv' });
      continue;
    }
    const [type, name, baseURL, key, models, testModel] = cells;
    entries.push(parseRow({ type, name, baseURL, supportedModels: models.split('|'), defaultTestModel: testModel || undefined }, line, key));
  }
  return entries;
}

function normalizedName(value: string) {
  return value.trim().normalize('NFKC').toLowerCase();
}

export function existingNameIssues(rows: readonly Pick<ImportRow, 'line' | 'name'>[], existingNames: readonly string[]): ImportIssue[] {
  const names = new Set(existingNames.map(normalizedName));
  return rows.filter(row => names.has(normalizedName(row.name))).map(({ line }) => ({ line, reason: 'existing' }));
}

export function parseChannelImport(text: string, format: ChannelImportFormat, existingNames: readonly string[] = []): ChannelPreview {
  if (text.length > channelImportMaxBytes || new TextEncoder().encode(text).length > channelImportMaxBytes) {
    return { rows: [], issues: [{ reason: 'size' }] };
  }
  const source = text.replace(/^\uFEFF/, '');
  if (!source.trim()) return { rows: [], issues: [{ reason: 'empty' }] };
  const entries = format === 'wivchannels' ? jsonRows(source) : csvRows(source);
  const rows: ImportRow[] = [];
  const issues: ImportIssue[] = [];
  const seen = new Set<string>();
  if (!entries.length) issues.push({ reason: 'empty' });
  for (const entry of entries) {
    if ('reason' in entry) {
      issues.push(entry);
      continue;
    }
    const name = normalizedName(entry.name);
    if (seen.has(name)) issues.push({ line: entry.line, reason: 'duplicate' });
    else rows.push(entry);
    seen.add(name);
  }
  issues.push(...existingNameIssues(rows, existingNames));
  return { rows, issues };
}

// An ordinary createChannel transaction validates each provider, creates
// model prices and defaults to disabled. bulkImportChannels requires a key
// and cannot carry tags or weights. Only generated indices enter the query.
// Only an explicit archive marker changes the default. A plaintext file
// can never place a channel into active routing.
export const channelImportBatchSize = 20;

export function channelImportBatch(rows: ImportRow[]) {
  if (!rows.length || rows.length > channelImportBatchSize) throw new RangeError('Invalid batch size');
  const variables: Record<string, unknown> = {};
  const declarations: string[] = [];
  const fields: string[] = [];
  rows.forEach(({ name, type, baseURL, supportedModels, defaultTestModel, tags, orderingWeight, status, apiKey }, index) => {
    if (!validImportKey(type, apiKey)) throw new TypeError('Invalid API key');
    const variable = 'input' + index;
    declarations.push('$' + variable + ': CreateChannelInput!');
    fields.push('row' + index + ': createChannel(input: $' + variable + (status === 'archived' ? ', archived: true' : '') + ') { id name status }');
    variables[variable] = {
      name, type, baseURL, supportedModels, defaultTestModel, tags, orderingWeight,
      credentials: apiKey ? { apiKeys: [apiKey.trim()] } : {},
    };
  });
  const query = 'mutation ImportChannelBatch(' + declarations.join(', ') + ') { ' + fields.join(' ') + ' }';
  return { query, variables };
}
