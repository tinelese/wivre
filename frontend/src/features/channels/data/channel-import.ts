import { planChannelKeys } from './channel-key-edits.ts';
import { backupMaxBytes } from './channel-snapshot.ts';
import { channelEnvelope, channelTransferMaxBytes, channelTransferMaxRows, type ChannelEnvelope } from './channel-transfer.ts';
import { channelStatusSchema, channelTypeSchema, type ChannelStatus, type ChannelType } from './schema.ts';

export const channelImportMaxBytes = channelTransferMaxBytes;
export const channelImportMaxRows = channelTransferMaxRows;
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

export async function readChannelFile(file: File): Promise<string | ImportIssue> {
  const named = /\.(?:json|wivchannels|csv)$/i.test(file.name);
  // Android document providers can supply a MIME type without an extension.
  const unnamed = !file.name.includes('.') && (file.type === 'application/json' || file.type === 'text/csv');
  if (!named && !unnamed) return { reason: 'file' };
  // Native snapshots have a larger allowance. Apply the tighter transfer
  // limit after inspecting the content, regardless of its filename.
  if (file.size > backupMaxBytes) return { reason: 'size' };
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
function ambiguousDocument(text: string, maxDepth = 2) {
  const objects: Set<string>[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') {
      if (objects.length >= maxDepth) return true;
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

function parseDocument(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function validatedEnvelope(source: string, document: unknown) {
  const parsed = channelEnvelope.safeParse(document);
  if (parsed.success && !ambiguousDocument(source, 1)) return parsed.data;
}

// Website hand-offs can only contain encrypted channel documents. Never
// treat a malformed link as a plaintext import, a snapshot or pasted CSV.
export function readEnvelope(text: string): ChannelEnvelope | undefined {
  if (text.length > channelImportMaxBytes || new TextEncoder().encode(text).length > channelImportMaxBytes) return;
  const source = text.replace(/^\uFEFF/, '');
  return validatedEnvelope(source, parseDocument(source));
}

type ChannelInput =
  | { kind: 'encrypted'; file: ChannelEnvelope }
  | { kind: 'snapshot' }
  | { kind: 'configuration'; preview: ChannelPreview; settingsOnly: boolean };

export function inspectChannelInput(text: string): ChannelInput {
  const problem = (reason: ImportProblem): ChannelInput => ({
    kind: 'configuration', preview: { rows: [], issues: [{ reason }] }, settingsOnly: false,
  });
  if (text.length > backupMaxBytes) return problem('size');
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > backupMaxBytes) return problem('size');
  const source = text.replace(/^\uFEFF/, '').trimStart();
  if (!source) return problem('empty');
  if (source[0] !== '{' && source[0] !== '[') {
    if (bytes > channelImportMaxBytes) return problem('size');
    if (!source.includes(',')) return problem('version');
    return { kind: 'configuration', settingsOnly: false, preview: previewRows(csvRows(text.replace(/^\uFEFF/, ''))) };
  }
  const value = parseDocument(source);
  if (!isRecord(value)) return problem('json');
  if ('nonce' in value || 'sealed' in value || 'wrappedKey' in value || value.version === 2) {
    if (bytes > channelImportMaxBytes) return problem('size');
    const file = validatedEnvelope(source, value);
    return file ? { kind: 'encrypted', file } : problem('json');
  }
  if (!('format' in value) && typeof value.version === 'string' && 'timestamp' in value && 'channels' in value) {
    if (ambiguousDocument(source, 128)) return problem('json');
    return { kind: 'snapshot' };
  }
  if (bytes > channelImportMaxBytes) return problem('size');
  return { kind: 'configuration', settingsOnly: true, preview: previewRows(jsonRows(source, value)) };
}

function jsonRows(text: string, document: unknown): Records {
  if (document === undefined) return [{ reason: 'json' }];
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
  return previewRows(format === 'wivchannels' ? jsonRows(source, parseDocument(source)) : csvRows(source), existingNames);
}

function previewRows(entries: Records, existingNames: readonly string[] = []): ChannelPreview {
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
