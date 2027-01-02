import type { ConversationMessage, ConversationToolCall } from './request-conversation.ts';

export interface ToolOrigin {
  message: ConversationMessage;
  call: ConversationToolCall;
}

export interface ConversationLinks {
  resultFor: Map<ConversationToolCall, ConversationMessage>;
  originFor: Map<number, ToolOrigin>;
}

// A request may start with the result of an earlier request or reuse a call
// id in another turn. Resolve against prior, unmatched calls in the full
// history before applying any display filters. Never guess among parallel
// calls with the same name and no id.
export function linkToolResults(messages: ConversationMessage[]): ConversationLinks {
  const resultFor = new Map<ConversationToolCall, ConversationMessage>();
  const originFor = new Map<number, ToolOrigin>();
  const pending = new Map<string, { origin?: ToolOrigin; count: number }>();
  for (const message of messages) {
    if (message.role === 'tool') {
      const key = message.toolCallId ? 'id:' + message.toolCallId : message.toolName ? 'name:' + message.toolName : '';
      const entry = pending.get(key);
      if (entry) {
        if (entry.origin) {
          resultFor.set(entry.origin.call, message);
          originFor.set(message.index, entry.origin);
        }
        if (--entry.count === 0) pending.delete(key);
      }
    }
    for (const call of message.toolCalls ?? []) {
      if (!call.id && !call.name) continue;
      const key = call.id ? 'id:' + call.id : 'name:' + call.name;
      const entry = pending.get(key);
      pending.set(key, entry ? { count: entry.count + 1 } : { origin: { message, call }, count: 1 });
    }
  }
  return { resultFor, originFor };
}

export function latestInputIndex(messages: ConversationMessage[]) {
  return messages.findLastIndex((message) => message.role === 'user');
}
