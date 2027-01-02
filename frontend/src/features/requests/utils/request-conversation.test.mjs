// 职责: 验证 Interactions 请求的会话预览保留文本、工具及多模态内容。
// 关联文件:
//   frontend/src/features/requests/utils/request-conversation.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseRequestConversation } from './request-conversation.ts';

test('previews stateless Interactions text and system instructions', () => {
  const conversation = parseRequestConversation({ model: '3.8-flash', system_instruction: 'Be concise', input: 'Hello', store: false }, 'gemini/interactions');
  assert.deepEqual(conversation.messages.map(({ role, content }) => ({ role, content })), [
    { role: 'system', content: 'Be concise' }, { role: 'user', content: 'Hello' },
  ]);
});

test('preserves modern Interactions steps, multimodal parts and tool results', () => {
  const image = { type: 'image', uri: 'https://example.com/image.png' };
  const conversation = parseRequestConversation({
    input: [
      { type: 'user_input', content: [{ type: 'text', text: 'Describe' }, image] },
      { type: 'function_call', id: 'call-1', name: 'lookup', arguments: { q: 'image' } },
      { type: 'function_result', call_id: 'call-1', result: 'Found' },
      { type: 'thought', summary: [{ type: 'text', text: 'Checking the result' }] },
      { type: 'model_output', content: [{ type: 'text', text: 'Done' }] },
    ],
    tools: [{ type: 'function', name: 'lookup', parameters: { type: 'object' } }],
  }, 'gemini/interactions');
  assert.equal(conversation.messages[0].content, 'Describe');
  assert.deepEqual(conversation.messages[0].contentParts[1], image);
  assert.equal(conversation.messages[1].role, 'assistant');
  assert.equal(conversation.messages[1].toolCalls[0].name, 'lookup');
  assert.equal(conversation.messages[2].role, 'tool');
  assert.equal(conversation.messages[2].toolCallId, 'call-1');
  assert.equal(conversation.messages[2].content, 'Found');
  assert.equal(conversation.messages[3].role, 'assistant');
  assert.equal(conversation.messages[3].reasoning, 'Checking the result');
  assert.equal(conversation.messages[4].content, 'Done');
  assert.equal(conversation.tools[0].name, 'lookup');
});

test('Responses WebSocket custom outputs render as linked tool results, including a leading result without a preceding call', () => {
  const picture = { type: 'input_image', image_url: 'data:image/png;base64,QQ==' };
  const first = { type: 'custom_tool_call_output', call_id: 'prior', output: [{ type: 'input_text', text: 'Read file' }, picture] };
  const body = {
    input: [
      first,
      { type: 'custom_tool_call', call_id: 'next', name: 'apply_patch', input: 'patch text' },
      { type: 'custom_tool_call_output', call_id: 'next', output: [{ type: 'input_text', text: 'Applied' }] },
    ],
  };
  const { messages } = parseRequestConversation(body, 'openai/responses-ws');
  assert.deepEqual(messages.map((m) => [m.role, m.content]), [['tool', 'Read file'], ['assistant', ''], ['tool', 'Applied']]);
  assert.deepEqual(messages[0].contentParts, first.output);
  assert.equal(messages[0].raw, first);
  assert.equal(messages[0].toolCallId, 'prior');
  assert.equal(messages[1].toolCalls[0].arguments, 'patch text');
  assert.equal(messages[1].toolCalls[0].id, messages[2].toolCallId);
});

test('Responses retains system instructions, developer input, tool media and summarized reasoning without placeholder users', () => {
  const file = { type: 'input_file', filename: 'result.pdf', file_data: 'data:application/pdf;base64,QQ==' };
  const body = {
    instructions: 'Stay concise',
    max_output_tokens: 1234,
    input: [
      { role: 'developer', content: [{ type: 'input_text', text: 'Important' }] },
      { type: 'reasoning', summary: [{ type: 'summary_text', text: 'Checking' }] },
      { type: 'function_call_output', call_id: 'call1', output: [file] },
      { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Done' }] },
    ],
  };
  const { messages, maxTokens } = parseRequestConversation(body, 'openai/responses');
  assert.equal(maxTokens, 1234);
  assert.deepEqual(messages.map((m) => m.role), ['system', 'developer', 'assistant', 'tool', 'assistant']);
  assert.equal(messages[2].reasoning, 'Checking');
  assert.deepEqual(messages[3].contentParts, [file]);
  assert.equal(messages[4].content, 'Done');
  assert.equal(parseRequestConversation({ input: 'Plain input' }, 'openai/responses').messages[0].content, 'Plain input');
  assert.equal(parseRequestConversation({ input: 'Plain input' }, 'openai/embeddings'), null);
});

test('Anthropic interleaved and repeated tool results preserve order and do not add empty user turns', () => {
  const result = (id) => ({ type: 'tool_result', tool_use_id: id, content: [{ type: 'text', text: id }] });
  const { messages } = parseRequestConversation({
    messages: [
      { role: 'user', content: [result('a'), result('b')] },
      { role: 'user', content: [result('c'), { type: 'text', text: 'Next' }, result('d')] },
    ],
  }, 'anthropic/messages');
  assert.deepEqual(messages.map((m) => [m.role, m.content]), [
    ['tool', 'a'], ['tool', 'b'], ['tool', 'c'], ['user', 'Next'], ['tool', 'd'],
  ]);
  assert.deepEqual(messages.map((m) => m.index), [0, 1, 2, 3, 4]);
});

test('Gemini and AI SDK split thinking, calls and multiple tool results from visible text', () => {
  const { messages } = parseRequestConversation({ contents: [
    { role: 'model', parts: [{ thought: true, text: 'Working' }, { text: 'Look' }, { functionCall: { name: 'lookup', id: 'a' } }] },
    { role: 'user', parts: [{ functionResponse: { id: 'a', response: 'Found' } }, { functionResponse: { id: 'b', response: 'OK' } }] },
  ] }, 'gemini/contents');
  assert.equal(messages[0].reasoning, 'Working');
  assert.deepEqual(messages[0].contentParts, [{ text: 'Look' }]);
  assert.equal(messages[0].toolCalls[0].id, messages[1].toolCallId);
  assert.deepEqual(messages.map((m) => m.role), ['assistant', 'tool', 'tool']);
  const sdk = parseRequestConversation({ messages: [
    { role: 'user', content: 'Classic turn' },
    { role: 'tool', parts: [{ type: 'tool-result', toolCallId: 't', result: false }] },
  ] }, 'aisdk/text');
  assert.equal(sdk.messages[0].content, 'Classic turn');
  assert.deepEqual(sdk.messages[1].contentParts, [false]);
});

test('structured tool results stay searchable without adding image data to message text', () => {
  const result = { source: 'database', rows: [{ code: 'searchable' }] };
  const { messages } = parseRequestConversation({ input: [
    { type: 'function_call_output', call_id: 'a', output: result },
    { type: 'custom_tool_call_output', call_id: 'b', output: [{ type: 'input_image', image_url: 'data:image/png;base64,QQ==' }] },
  ] }, 'openai/responses-ws');
  assert.deepEqual(JSON.parse(messages[0].content), result);
  assert.equal(messages[1].content, '');
  assert.equal(messages[1].contentParts[0].type, 'input_image');
});
