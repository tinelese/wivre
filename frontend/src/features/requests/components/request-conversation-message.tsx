import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Bot, ChevronDown, CodeXml, Copy, Download, Settings2, User, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { conversationAttachment, conversationText, partText, type ConversationMessage, type ConversationToolCall } from '../utils/request-conversation';
import { useRequestBodyActions } from '../utils/request-conversation-export';
import type { ConversationLinks } from '../utils/request-conversation-links';
import { ConversationMedia } from './request-conversation-media';

export const roles = new Map([
  ['system', Settings2],
  ['developer', CodeXml],
  ['user', User],
  ['assistant', Bot],
  ['tool', Wrench],
]);

export function Role({ role }: { role: string }) {
  const { t } = useTranslation();
  const Icon = roles.get(role) ?? User;
  return (
    <span className='wivre-conversation-role' data-role={role} title={role}>
      <Icon aria-hidden />{roles.has(role) ? t('requests.conversation.role.' + role) : role}
    </span>
  );
}

type TextOptions = { query: string; expanded: boolean };

export function TextBlock({ text, expanded, query, code }: TextOptions & { text: string; code?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const match = useMemo(() => query ? text.toLowerCase().indexOf(query) : -1, [query, text]);
  // Clip the actual text, including a window around a search hit. A CSS
  // height limit alone still lays out all the text in a large tool result.
  const start = expanded || open ? 0 : Math.max(0, match - 160);
  const preview = text.slice(start, start + Math.max(850, match >= 0 ? query.length + 320 : 0));
  const limit = preview.split('\n', 12).slice(0, 11).join('\n').length;
  const end = expanded || open ? text.length : Math.min(text.length, Math.max(start + limit, match >= 0 ? match + query.length : 0));
  const truncated = start > 0 || end < text.length;
  return (
    <div className='wivre-conversation-text'>
      <pre data-code={code || undefined} dir='auto'>
        {start > 0 && '…'}
        {match >= 0 ? (
          <>{text.slice(start, match)}<mark>{text.slice(match, match + query.length)}</mark>{text.slice(match + query.length, end)}</>
        ) : text.slice(start, end)}
        {end < text.length && '…'}
      </pre>
      {!expanded && (truncated || open) && (
        <button type='button' aria-expanded={open} onClick={() => setOpen(!open)} className='wivre-conversation-link'>
          {open ? t('requests.conversation.collapse') : t('requests.conversation.expandAllChars', { count: text.length })}
          <ChevronDown aria-hidden className={open ? 'size-4 rotate-180' : 'size-4'} />
        </button>
      )}
    </div>
  );
}

function Parts({ message, ...options }: TextOptions & { message: ConversationMessage }) {
  if (!message.contentParts?.length) return message.content ? <TextBlock text={message.content} {...options} /> : null;
  return message.contentParts.map((part, index) => {
    const text = partText(part);
    if (text) return <TextBlock key={index} text={text} {...options} />;
    const media = conversationAttachment(part);
    if (media) return <ConversationMedia key={index} media={media} />;
    return <TextBlock key={index} text={conversationText(part)} code {...options} />;
  });
}

interface PairProps extends TextOptions {
  call: ConversationToolCall;
  result?: ConversationMessage;
  showArguments: boolean;
  jump: (index: number) => void;
}

function ToolPair({ call, result, query, expanded, showArguments, jump }: PairProps) {
  const { t } = useTranslation();
  const { copyBody } = useRequestBodyActions();
  const hasArgs = showArguments && !!call.arguments;
  const [open, setOpen] = useState<boolean>();
  const matched = !!query && hasArgs && call.arguments.toLowerCase().includes(query);
  const reveal = open ?? (expanded || matched);
  return (
    <div className='wivre-tool-pair' data-error={result?.toolError || undefined}>
      <div className='wivre-tool-line'>
        <button type='button' data-testid='request-tool-pair' data-call-id={call.id}
          aria-expanded={reveal} onClick={() => setOpen(!reveal)} disabled={!result && !hasArgs}>
          <Wrench aria-hidden />
          <code>{call.name || t('requests.conversation.role.tool')}</code>
          {result?.toolError && <AlertCircle className='text-destructive' aria-label={t('requests.status.failed')} />}
          {(result || hasArgs) && <ChevronDown className={reveal ? 'rotate-180' : ''} aria-hidden />}
        </button>
        {result && (
          <button type='button' className='wivre-conversation-link' onClick={() => jump(result.index)}>
            {t('requests.conversation.toolResultJump', { index: result.index })}
          </button>
        )}
      </div>
      {call.id && <code className='wivre-tool-id'>{call.id}</code>}
      {!reveal && hasArgs && <code className='wivre-tool-excerpt'>{call.arguments.slice(0, 160)}</code>}
      {reveal && hasArgs && (
        <div className='wivre-tool-section'>
          <div><strong>{t('requests.conversation.toggleToolArgs')}</strong>
            <Button size='icon' variant='ghost' title={t('requests.actions.copy')} aria-label={t('requests.actions.copy')}
              onClick={() => void copyBody(call.arguments)}><Copy aria-hidden /></Button>
          </div>
          <TextBlock key={call.id} text={call.arguments} code expanded={expanded} query={query} />
        </div>
      )}
      {reveal && result && (
        <div className='wivre-tool-section' data-testid='request-paired-result'>
          <div><strong>{t('requests.conversation.toggleToolResult')} · #{result.index}</strong>
            <Button size='icon' variant='ghost' title={t('requests.actions.copy')} aria-label={t('requests.actions.copy')}
              onClick={() => void copyBody(result.content || result.raw)}><Copy aria-hidden /></Button>
          </div>
          <Parts message={result} expanded={expanded} query={query} />
        </div>
      )}
    </div>
  );
}

interface MessageProps extends TextOptions {
  message: ConversationMessage;
  links: ConversationLinks;
  options: { reasoning: boolean; results: boolean; arguments: boolean };
  selected: boolean;
  raw: boolean;
  filenamePrefix: string;
  onRaw: () => void;
  jump: (index: number) => void;
}

export function Message({ message, options, expanded, query, raw, onRaw, links, jump, selected, filenamePrefix }: MessageProps) {
  const { t } = useTranslation();
  const { copyBody, downloadBody } = useRequestBodyActions();
  const { role, content, contentParts, reasoning, toolCalls, toolCallId } = message;
  const source = links.originFor.get(message.index);
  const name = source?.call.name || message.toolName;
  const rawText = useMemo(() => raw ? JSON.stringify(message.raw, null, 2) : '', [raw, message.raw]);
  const searchingReasoning = reasoning && !!query && reasoning.toLowerCase().includes(query);
  return (
    <article className='wivre-conversation-message' data-message-index={message.index} data-speaker={role}
      data-selected={selected || undefined} data-error={message.toolError || undefined}>
      <header>
        <Role role={role} />
        <span className='text-muted-foreground text-xs tabular-nums'>#{message.index}</span>
        {source && (
          <button type='button' className='wivre-conversation-link' title={t('requests.conversation.jumpToToolCall')}
            aria-label={t('requests.conversation.jumpToToolCall') + ' #' + source.message.index}
            onClick={() => jump(source.message.index)}>↑ #{source.message.index}</button>
        )}
        <div className='ms-auto flex'>
          <Button variant='ghost' size='icon' aria-pressed={raw} title={t('requests.conversation.viewRaw')}
            aria-label={t('requests.conversation.viewRaw')} onClick={onRaw}>
            <CodeXml aria-hidden />
          </Button>
          <Button variant='ghost' size='icon' title={t('requests.actions.copy')} aria-label={t('requests.actions.copy')}
            onClick={() => void copyBody(raw ? rawText : content || reasoning || message.raw)}>
            <Copy aria-hidden />
          </Button>
          {raw && (
            <Button variant='ghost' size='icon' title={t('requests.actions.download')} aria-label={t('requests.actions.download')}
              onClick={() => void downloadBody(message.raw, filenamePrefix + '-message-' + message.index + '.json')}>
              <Download aria-hidden />
            </Button>
          )}
        </div>
      </header>
      {raw ? <TextBlock text={rawText} code expanded={expanded} query={query} /> : (
        <div className='wivre-conversation-content'>
          {message.toolError && <strong className='text-destructive text-sm'>{t('requests.status.failed')}</strong>}
          {name && <code className='text-sm font-semibold'>{name}</code>}
          {toolCallId && <code className='wivre-tool-id'>{toolCallId}</code>}
          {message.sealedReasoning && options.reasoning && (
            <span className='text-muted-foreground text-sm'>{t('requests.inspector.sealed')}</span>
          )}
          {reasoning && options.reasoning && (
            <details open={expanded || !!searchingReasoning || (!contentParts?.length && !toolCalls?.length)}>
              <summary>{t('requests.conversation.toggleReasoning')}</summary>
              <TextBlock expanded={expanded} query={query} text={reasoning} />
            </details>
          )}
          <Parts message={message} expanded={expanded} query={query} />
          {toolCalls?.map((call, index) => (
            <ToolPair key={index} call={call} showArguments={options.arguments} jump={jump} expanded={expanded}
              query={query} result={options.results ? links.resultFor.get(call) : undefined} />
          ))}
          {!content && !contentParts?.length && !toolCalls?.length && !reasoning && !message.sealedReasoning && (
            <span className='text-muted-foreground text-sm'>{t('requests.conversation.noContent')}</span>
          )}
        </div>
      )}
    </article>
  );
}
