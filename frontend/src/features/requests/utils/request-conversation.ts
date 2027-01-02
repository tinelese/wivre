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

function textOf(part: unknown): string {
  if (typeof part === 'string') return part;
  if (!isRecord(part)) return '';
  return asString(part.text) || asString(part.refusal);
}

// Only provider media parts are attachments. A tool can legitimately return
// structured data with a "source" field, which must remain readable JSON.
export function conversationAttachment(part: unknown): { image: boolean; label: string } | undefined {
  if (!isRecord(part)) return undefined;
  const type = asString(part.type);
  const embedded = part.inlineData ?? part.inline_data ?? part.fileData ?? part.file_data;
  if (!part.image_url && !part.input_audio && !embedded && !/^(input_|output_)?(image|audio|video|file|document)(_url)?$/.test(type)) {
    return undefined;
  }
  const media = isRecord(embedded) ? embedded : isRecord(part.source) ? part.source : part;
  const mime = asString(media.mimeType ?? media.mime_type ?? media.media_type);
  return {
    image: type.includes('image') || !!part.image_url || mime.startsWith('image/'),
    label: asString(part.filename ?? part.name) || mime || type,
  };
}

function visibleContent(content: unknown): Pick<ConversationMessage, 'content' | 'contentParts'> {
  if (typeof content === 'string') return { content };
  const parts = asList(content).filter((part) => part != null && part !== '');
  const values = parts.map((part) => textOf(part) || (conversationAttachment(part) ? '' : conversationText(part)));
  return { content: values.filter(Boolean).join('\n'), contentParts: parts.length ? parts : undefined };
}

function reasoningText(part: Fields) {
  const summary = asList(part.summary).map(textOf).filter(Boolean).join('\n');
  const detail = asList(part.content).map(textOf).filter(Boolean).join('\n');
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
  const initialReasoning = metadata?.reasoning_content ?? metadata?.reasoning_text ?? metadata?.reasoning ?? metadata?.thinking;
  if (typeof initialReasoning === 'string' && initialReasoning) reasoning.push(initialReasoning);
  for (const call of asList(metadata?.tool_calls ?? metadata?.function_call)) {
    if (isRecord(call)) calls.push(toolCall(call));
  }
  function flush() {
    if (!parts.length && !reasoning.length && !calls.length) return;
    const visible = visibleContent(parts.splice(0));
    messages.push({
      index: messages.length,
      role,
      raw,
      ...visible,
      reasoning: reasoning.splice(0).join('\n') || undefined,
      toolCalls: calls.length ? calls.splice(0) : undefined,
      toolCallId: asString(metadata?.tool_call_id) || undefined,
    });
  }

  for (const part of asList(content)) {
    if (part == null || part === '') continue;
    if (!isRecord(part)) {
      parts.push(part);
      continue;
    }
    const type = asString(part.type);
    const geminiCall = part.functionCall ?? part.function_call;
    const geminiResult = part.functionResponse ?? part.function_response;
    if (isRecord(geminiResult) || resultTypes.has(type) || type.endsWith('_tool_result')) {
      flush();
      const result = isRecord(geminiResult) ? geminiResult : part;
      const output = isRecord(geminiResult) ? result.response : result.output ?? result.result ?? result.content;
      messages.push({
        index: messages.length,
        role: 'tool',
        toolCallId: asString(result.call_id ?? result.tool_use_id ?? result.toolCallId ?? result.id) || undefined,
        ...visibleContent(output),
        raw,
      });
    } else if (isRecord(geminiCall) || callTypes.has(type) || type.endsWith('_tool_use')) {
      calls.push(toolCall(isRecord(geminiCall) ? geminiCall : part));
    } else if (part.thought === true || reasoningTypes.has(type)) {
      const text = reasoningText(part);
      if (text) reasoning.push(text);
      // A sealed thought has no displayable text. Preserve the type and let
      // the reader inspect the exact item via its raw JSON if needed.
      else parts.push({ type: type || 'thought' });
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
      const content = turn.parts ?? turn.content ?? turn.text ?? turn.refusal;
      appendTurn(messages, turn, role === 'model' ? 'assistant' : role, content, turn);
    }
  } else if (
    format.startsWith('openai/responses') || format === 'gemini/interactions' ||
    (!format && typeof body.input === 'string') || (Array.isArray(body.input) && body.input.some(isRecord))
  ) {
    appendInput(messages, body.input);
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
