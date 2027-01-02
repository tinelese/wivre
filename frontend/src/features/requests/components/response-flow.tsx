import { useMemo } from 'react';
import { Brain, Copy, LoaderCircle, Wrench } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Response as UIResponse } from '@/components/ai-elements/response';
import { Message, MessageContent } from '@/components/ai-elements/message';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useRequestBodyActions } from '../utils/request-conversation-export';
import { parseResponse, type ParsedResponse } from '../utils/response-parser';

interface ResponseFlowProps {
  chunks?: unknown[] | null;
  body?: unknown;
  parsed?: ParsedResponse;
  isLive?: boolean;
  reasoningDurationMs?: number | null;
}

// Unknown provider payloads must remain viewable in the JSON tab even when
// their parts or stream events cannot be decoded as a conversation.
export function parseResponsePreview(body?: unknown, chunks?: unknown[] | null): ParsedResponse {
  try {
    const result = parseResponse(body, chunks);
    const fields = body && typeof body === 'object' ? body as Record<string, unknown> : {};
    const alternative = [body, fields.output_text, fields.text, fields.transcript, fields.output]
      .find((value): value is string => typeof value === 'string' && !!value);
    return {
      content: typeof result.content === 'string' && result.content ? result.content : alternative ?? '',
      reasoning: typeof result.reasoning === 'string' ? result.reasoning : '',
      toolCalls: result.toolCalls.filter((call) => call && typeof call === 'object'),
    };
  } catch {
    return { content: '', reasoning: '', toolCalls: [] };
  }
}

function toolArguments(input: unknown): string {
  if (typeof input !== 'string') return JSON.stringify(input ?? {}, null, 2);
  try {
    const value: unknown = JSON.parse(input);
    if (value && typeof value === 'object') return JSON.stringify(value, null, 2);
  } catch {
    // Custom tools and in-progress deltas also carry plain text.
  }
  return input;
}

export function responsePreviewText({ reasoning, content, toolCalls }: ParsedResponse): string {
  return [
    reasoning,
    content,
    ...toolCalls.map((call) => [call.function?.name, toolArguments(call.function?.arguments)].filter(Boolean).join('\n')),
  ].filter(Boolean).join('\n\n');
}

export function ResponseFlow({ chunks, body, parsed, isLive, reasoningDurationMs }: ResponseFlowProps) {
  const { t } = useTranslation();
  const { copyBody } = useRequestBodyActions();
  const { content, reasoning, toolCalls } = useMemo(
    () => parsed ?? parseResponsePreview(body, chunks),
    [parsed, chunks, body]
  );

  if (!content && !reasoning && toolCalls.length === 0) {
    return isLive ? (
      <div className='text-muted-foreground flex items-center justify-center gap-2 py-8 text-sm' role='status'>
        <LoaderCircle className='size-4 animate-spin' aria-hidden />
        {t('common.loading')}
      </div>
    ) : null;
  }

  return (
    <div className='wivre-response-flow bg-muted/20 min-w-0 rounded-xl border p-3 sm:p-5'>
      {isLive && (
        <Badge variant='secondary' className='mb-3 gap-2'>
          <span className='size-2 animate-pulse rounded-full bg-emerald-500' />
          {t('requests.detail.live')}
        </Badge>
      )}
      <Message from='assistant' fullWidth className='min-w-0'>
        <MessageContent className='w-full min-w-0 gap-3 leading-relaxed [overflow-wrap:anywhere]'>
          {reasoning && (
            <details className='text-muted-foreground min-w-0 border-b pb-2' open={isLive || !content}>
              <summary className='min-h-11 cursor-pointer py-3 font-medium'>
                <Brain className='mx-1 inline size-4' aria-hidden />
                {t('requests.columns.reasoning')}
                {reasoningDurationMs != null && <span className='ms-2 tabular-nums'>{(reasoningDurationMs / 1000).toFixed(2)} s</span>}
              </summary>
              <div className='max-h-[45dvh] overflow-auto'>
                <UIResponse className='h-auto min-w-0'>{reasoning}</UIResponse>
              </div>
              <Button variant='ghost' size='sm' onClick={() => void copyBody(reasoning)}>
                <Copy aria-hidden />{t('requests.actions.copy')} · {t('requests.columns.reasoning')}
              </Button>
            </details>
          )}
          {content && <UIResponse className='h-auto min-w-0 overflow-auto'>{content}</UIResponse>}
          {content && (reasoning || toolCalls.length > 0) && (
            <Button className='self-start' variant='ghost' size='sm' onClick={() => void copyBody(content)}>
              <Copy aria-hidden />{t('requests.inspector.copyText')}
            </Button>
          )}
          {toolCalls.map((call, index) => {
            const name = typeof call.function?.name === 'string' ? call.function.name : '';
            const args = toolArguments(call.function?.arguments);
            return (
              <details key={`${call.id ?? ''}-${index}`} className='bg-background min-w-0 rounded-lg border' open={toolCalls.length === 1}>
                <summary className='cursor-pointer p-3 text-sm font-medium'>
                  <Wrench className='mx-1 inline size-4' aria-hidden />
                  {name || t('requests.conversation.role.tool')}
                  {typeof call.id === 'string' && <span className='text-muted-foreground ms-2 font-mono text-xs'>{call.id}</span>}
                </summary>
                <div className='min-w-0 border-t p-3'>
                  <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
                    <span className='text-muted-foreground text-xs'>{t('requests.conversation.toggleToolArgs')}</span>
                    <Button type='button' variant='outline' size='sm' onClick={() => void copyBody(call.function?.arguments ?? args)}>
                      <Copy aria-hidden />{t('requests.actions.copy')}
                    </Button>
                  </div>
                  <pre className='bg-muted/60 max-h-[35dvh] overflow-auto rounded-md p-3 font-mono text-xs whitespace-pre-wrap'>{args}</pre>
                </div>
              </details>
            );
          })}
        </MessageContent>
      </Message>
    </div>
  );
}
