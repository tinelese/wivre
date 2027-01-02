import { hasDiscardedMedia, isDiscardedMedia } from '../../../lib/discarded-media.ts';

export interface ConversationToolCall {
  id?: string;
  name: string;
  arguments: string;
}

export interface ConversationMessage {
  index: number;
  role: string;
  content: string;
  /** Only visible parts. Calls, results and reasoning have their own presentation. */
  contentParts?: unknown[];
  reasoning?: string;
  toolCalls?: ConversationToolCall[];
  toolCallId?: string;
  toolName?: string;
  toolError?: boolean;
  sealedReasoning?: boolean;
  raw: unknown;
}

export interface ConversationTool {
  name: string;
  description: string;
  parameters: unknown;
}

export interface ConversationData {
  model?: string;
  maxTokens?: number;
  stream?: boolean;
  toolChoice?: unknown;
  messages: ConversationMessage[];
  tools: ConversationTool[];
}

type Fields = Record<string, unknown>;
const isRecord = (value: unknown): value is Fields => value !== null && typeof value === 'object' && !Array.isArray(value);
const asString = (value: unknown) => typeof value === 'string' ? value : '';
const asList = (value: unknown): unknown[] => Array.isArray(value) ? value : value == null ? [] : [value];

export function conversationText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2);
}

function normalizeTools(tools: unknown, prefix = ''): ConversationTool[] {
  return asList(tools).flatMap((tool): ConversationTool[] => {
    if (!isRecord(tool)) return [];
    const declarations = tool.functionDeclarations ?? tool.function_declarations;
    if (Array.isArray(declarations)) return normalizeTools(declarations);
    if (tool.type === 'namespace' && Array.isArray(tool.tools)) {
      return normalizeTools(tool.tools, asString(tool.name) + '.');
    }
    const fn = isRecord(tool.function) ? tool.function : tool;
    const name = asString(fn.name) || asString(fn.type);
    if (!name) return [];
    return [{
      name: prefix + name,
      description: asString(fn.description),
      parameters: fn.parameters ?? fn.input_schema ?? fn.parametersJsonSchema ?? fn.format ?? {},
    }];
  });
}

function toolCall(block: Fields): ConversationToolCall {
  const fn = isRecord(block.function) ? block.function : isRecord(block.custom) ? block.custom : block;
  const namespace = asString(fn.namespace) || asString(block.namespace);
  const name = asString(fn.name) || asString(fn.toolName) || asString(block.type);
  return {
    id: asString(block.call_id ?? block.toolCallId ?? block.id) || undefined,
    name: namespace ? namespace + '.' + name : name,
    arguments: conversationText(fn.arguments ?? fn.args ?? fn.input),
  };
}

export function partText(part: unknown): string {
  if (typeof part === 'string') return part;
  if (!isRecord(part)) return '';
  return asString(part.text) || (isRecord(part.text) ? asString(part.text.value) : '') ||
    asString(part.refusal) || asString(part.input_text) || asString(part.output_text) ||
    (textTypes.has(asString(part.type)) ? asString(part.value) : '');
}

const textTypes = new Set(['text', 'input_text', 'output_text', 'refusal', 'summary_text', 'reasoning_text']);
const inlineMediaType = /^(?:image\/(?:png|jpeg|gif|webp|avif)|audio\/(?:mpeg|ogg|wav|webm|mp4)|video\/(?:mp4|webm|ogg))$/i;

export interface ConversationAttachment {
  label: string;
  kind: 'image' | 'audio' | 'video' | 'file';
  mime?: string;
  bytes?: number;
  discarded: boolean;
  // Evaluated only on an explicit preview. Never fetch a provider URL or
  // expose signed URL parameters to an image, media element or link.
  localSource?: () => string;
}

export function conversationAttachment(part: unknown): ConversationAttachment | undefined {
  if (!isRecord(part)) return undefined;
  const type = asString(part.type);
  const embedded = part.inlineData ?? part.inline_data ?? part.fileData ?? part.file_data;
  if (!part.image_url && !part.input_audio && !embedded && !/^(input_|output_)?(image|audio|video|file|document|media)([_-](?:url|data|file-id))?$/.test(type)) {
    return undefined;
  }
  const media = [embedded, part.source, part.input_audio, part.file, part.image_url].find(isRecord) ?? part;
  const raw = asString(media.data ?? media.file_data ?? media.url ?? part.image_url ?? part.file_data);
  const dataPrefix = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,/i.exec(raw);
  const format = asString(media.format);
  const mime = (dataPrefix?.[1] ?? asString(media.mimeType ?? media.mime_type ?? media.mediaType ?? media.media_type)) ||
    (format === 'mp3' ? 'audio/mpeg' : format === 'wav' ? 'audio/wav' : '');
  const kind = type.includes('image') || part.image_url || mime.startsWith('image/') ? 'image' :
    type.includes('audio') || mime.startsWith('audio/') ? 'audio' :
    type.includes('video') || mime.startsWith('video/') ? 'video' : 'file';
  const meta: ConversationAttachment = {
    kind,
    label: asString(part.filename ?? part.name ?? media.filename ?? media.displayName) || mime || type,
    mime: mime || undefined,
    discarded: isDiscardedMedia(raw) || hasDiscardedMedia(part),
  };
  const hasInlineBytes = dataPrefix || ((media.data === raw || media.file_data === raw) && !/^[a-z][a-z+.-]*:/i.test(raw.slice(0, 16)));
  if (!meta.discarded && raw && hasInlineBytes && inlineMediaType.test(mime)) {
    const size = raw.length - (dataPrefix?.[0].length ?? 0);
    if (size >= 4) {
      meta.bytes = Math.max(0, Math.floor(size * 3 / 4) - (raw.endsWith('==') ? 2 : raw.endsWith('=') ? 1 : 0));
      meta.localSource = () => dataPrefix ? raw : 'data:' + mime + ';base64,' + raw;
    }
  }
  return meta;
}

function meaningful(part: unknown): boolean {
  if (typeof part === 'string') return !!part.trim();
  if (!isRecord(part)) return part != null;
  if (textTypes.has(asString(part.type)) || (!part.type && 'text' in part)) return !!partText(part).trim();
  return Object.keys(part).length > 0;
}

function visibleContent(content: unknown): Pick<ConversationMessage, 'content' | 'contentParts'> {
  if (typeof content === 'string') return { content: content.trim() ? content : '' };
  const parts = asList(content).filter(meaningful);
  const values = parts.map((part) => partText(part) || (conversationAttachment(part) ? '' : conversationText(part)));
  return { content: values.filter(Boolean).join('\n'), contentParts: parts.length ? parts : undefined };
}

function resultContent(output: unknown) {
  // AI SDK output envelopes carry tool data in value. JSON output is a
  // literal value, even when its fields resemble a message or an attachment.
  if (isRecord(output) && 'value' in output) {
    if (output.type === 'json' || output.type === 'error-json') {
      return { content: JSON.stringify(output.value, null, 2) };
    }
    if (output.type === 'content' || output.type === 'text' || output.type === 'error-text') output = output.value;
  }
  // A tool returning an empty collection still produced a concrete value.
  if ((Array.isArray(output) && !output.length) || (isRecord(output) && !Object.keys(output).length)) {
    return { content: conversationText(output) };
  }
  return visibleContent(output);
}

function reasoningText(part: Fields) {
  const summary = asList(part.summary).map(partText).filter(Boolean).join('\n');
  const detail = asList(part.content).map(partText).filter(Boolean).join('\n');
  return summary || detail || asString(part.thinking) || asString(part.text) || asString(part.reasoning);
}

const callTypes = new Set(['function_call', 'custom_tool_call', 'tool_use', 'tool-call']);
const resultTypes = new Set(['function_call_output', 'custom_tool_call_output', 'function_result', 'tool_result', 'tool-result']);
const reasoningTypes = new Set(['reasoning', 'reasoning-summary', 'reasoning_text', 'thought', 'thinking', 'redacted_thinking']);

/**
 * A provider turn can interleave visible content with multiple tool results.
 * Flush only nonempty runs, keeping each result at its actual position. A
 * results-only Anthropic user turn, for example, has no separate user row.
 */
function appendTurn(messages: ConversationMessage[], raw: unknown, role: string, content: unknown, metadata?: Fields) {
  const parts: unknown[] = [];
  const reasoning: string[] = [];
  const calls: ConversationToolCall[] = [];
  let sealedReasoning = false;
  const initialReasoning = metadata?.reasoning_content ?? metadata?.reasoning_text ?? metadata?.reasoning ?? metadata?.thinking;
  if (content !== metadata && typeof initialReasoning === 'string' && initialReasoning.trim()) reasoning.push(initialReasoning);
  for (const call of asList(metadata?.tool_calls ?? metadata?.function_call)) {
    if (isRecord(call)) calls.push(toolCall(call));
  }
  function flush() {
    if (!parts.length && !reasoning.length && !calls.length && !sealedReasoning) return;
    const visible = visibleContent(parts.splice(0));
    messages.push({
      index: messages.length,
      role,
      raw,
      ...visible,
      reasoning: reasoning.splice(0).join('\n') || undefined,
      toolCalls: calls.length ? calls.splice(0) : undefined,
      toolCallId: asString(metadata?.tool_call_id ?? metadata?.toolCallId) || undefined,
      toolName: role === 'tool' ? asString(metadata?.name ?? metadata?.toolName) || undefined : undefined,
      toolError: role === 'tool' && metadata?.is_error === true,
      sealedReasoning,
    });
    sealedReasoning = false;
  }

  for (const part of asList(content)) {
    if (!meaningful(part)) continue;
    if (!isRecord(part)) {
      parts.push(part);
      continue;
    }
    const type = asString(part.type);
    const geminiCall = part.functionCall ?? part.function_call;
    const geminiResult = part.functionResponse ?? part.function_response;
    if ((type === 'dynamic-tool' || type.startsWith('tool-')) && type !== 'tool-call' && type !== 'tool-result' && part.toolCallId) {
      const name = asString(part.toolName) || type.slice(5);
      calls.push(toolCall({ ...part, name }));
      if ('output' in part || 'errorText' in part) {
        flush();
        messages.push({
          index: messages.length, role: 'tool', raw, toolName: name,
          toolCallId: asString(part.toolCallId) || undefined,
          toolError: part.state === 'output-error' || !!part.errorText,
          ...resultContent(part.output ?? part.errorText),
        });
      }
    } else if (isRecord(geminiResult) || resultTypes.has(type) || type.endsWith('_tool_result')) {
      flush();
      const result = isRecord(geminiResult) ? geminiResult : part;
      const output = isRecord(geminiResult) ? result.response : result.output ?? result.result ?? result.content;
      messages.push({
        index: messages.length,
        role: 'tool',
        toolCallId: asString(result.call_id ?? result.tool_use_id ?? result.toolCallId ?? result.id) || undefined,
        toolName: asString(result.name ?? result.toolName) || undefined,
        toolError: result.is_error === true || result.isError === true || result.status === 'failed' ||
          (isRecord(output) && (output.type === 'error-text' || output.type === 'error-json' || !!output.error)),
        ...resultContent(output),
        raw,
      });
    } else if (isRecord(geminiCall) || callTypes.has(type) || type.endsWith('_tool_use')) {
      calls.push(toolCall(isRecord(geminiCall) ? geminiCall : part));
    } else if (part.thought === true || reasoningTypes.has(type)) {
      const text = reasoningText(part);
      if (text.trim()) reasoning.push(text);
      else if (part.encrypted_content || part.data || part.signature || type === 'redacted_thinking') sealedReasoning = true;
    } else {
      parts.push(part);
    }
  }
  flush();
}

function appendInput(messages: ConversationMessage[], input: unknown) {
  for (const item of asList(input)) {
    if (typeof item === 'string') {
      appendTurn(messages, item, 'user', item);
      continue;
    }
    if (!isRecord(item)) continue;
    const type = asString(item.type);
    const role = asString(item.role);
    const isBlock = callTypes.has(type) || resultTypes.has(type) || reasoningTypes.has(type);
    const assistant = role === 'model' || type === 'model_output' || callTypes.has(type) || reasoningTypes.has(type);
    const message = type === 'message' || type === 'user_input' || type === 'model_output' || !type;
    const content = isBlock ? item : item.content ?? item.parts ?? (message && !item.text ? undefined : item);
    // Native context records (e.g. compaction, additional_tools) have no
    // user-authored text. Avoid inventing an empty user message for them.
    const fallbackRole = message || type.startsWith('input_') || type === 'text' || conversationAttachment(item) ? 'user' : 'system';
    appendTurn(messages, item, assistant ? 'assistant' : role || fallbackRole, content, item);
  }
}

/** Normalize saved chat, Responses, Interactions, Anthropic, Gemini, AI SDK and Ollama requests. */
export function parseRequestConversation(body: unknown, format = ''): ConversationData | null {
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return null;
    }
  }
  if (!isRecord(body)) return null;
  if (body.type === 'response.create' && isRecord(body.response)) {
    return parseRequestConversation(body.response, format || 'openai/responses-ws');
  }
  const messages: ConversationMessage[] = [];
  const instruction = body.systemInstruction ?? body.system_instruction ?? body.system ?? body.instructions;
  if (instruction) {
    const content = isRecord(instruction) ? instruction.parts ?? instruction.content ?? instruction : instruction;
    appendTurn(messages, instruction, 'system', content);
  }

  const turns = body.messages ?? body.contents;
  if (Array.isArray(turns)) {
    for (const turn of turns) {
      if (!isRecord(turn)) continue;
      const role = asString(turn.role) || 'user';
      const content = Array.isArray(turn.parts) && turn.parts.length ? turn.parts : turn.content ?? turn.text ?? turn.refusal;
      appendTurn(messages, turn, role === 'model' ? 'assistant' : role === 'function' ? 'tool' : role, content, turn);
    }
  } else if (
    format.startsWith('openai/responses') || format === 'gemini/interactions' ||
    (!format && typeof body.input === 'string') || (Array.isArray(body.input) && body.input.some(isRecord))
  ) {
    appendInput(messages, body.input);
  } else if (typeof body.prompt === 'string' && (format.startsWith('ollama/') || format === 'openai/completions')) {
    appendTurn(messages, body.prompt, 'user', body.prompt);
  }

  if (!messages.length) return null;
  const generation = isRecord(body.generationConfig) ? body.generationConfig : {};
  const maxTokens = body.max_tokens ?? body.max_completion_tokens ?? body.max_output_tokens ?? body.maxTokens ?? generation.maxOutputTokens;
  return {
    model: asString(body.model) || undefined,
    maxTokens: typeof maxTokens === 'number' ? maxTokens : undefined,
    stream: typeof body.stream === 'boolean' ? body.stream : undefined,
    toolChoice: body.tool_choice ?? body.toolChoice,
    messages,
    tools: normalizeTools(body.tools),
  };
}

// Image generation, chat and Gemini return media in different envelopes.
// Inspect only the documented content arrays. Tool arguments and arbitrary
// metadata must not become media elements in the inspector.
export function responseAttachments(body: unknown): ConversationAttachment[] {
  if (!isRecord(body)) return [];
  const parts = [...asList(body.parts), ...asList(body.content)];
  for (const choice of asList(body.choices)) {
    if (isRecord(choice) && isRecord(choice.message)) {
      parts.push(...asList(choice.message.content), ...asList(choice.message.images));
      if (isRecord(choice.message.audio)) parts.push({ ...choice.message.audio, type: 'audio' });
    }
  }
  for (const candidate of asList(body.candidates)) {
    if (isRecord(candidate) && isRecord(candidate.content)) parts.push(...asList(candidate.content.parts));
  }
  for (const item of asList(body.output)) {
    if (!isRecord(item)) continue;
    if (item.type === 'message') parts.push(...asList(item.content));
    if (item.type === 'image_generation_call' && typeof item.result === 'string') {
      parts.push({ type: 'image', data: item.result, mime_type: 'image/' + (asString(item.output_format) || 'png') });
    }
  }
  if (Array.isArray(body.data)) {
    for (const item of body.data) {
      if (isRecord(item) && typeof item.b64_json === 'string') {
        parts.push({ type: 'image', data: item.b64_json, mime_type: 'image/' + (asString(body.output_format) || 'png') });
      }
    }
  }
  return parts.map(conversationAttachment).filter((media): media is ConversationAttachment => !!media);
}
