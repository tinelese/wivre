'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useTranslation } from 'react-i18next';
import {
  ArrowUp, Bot, ChevronDown, ChevronsDownUp, ChevronsUpDown, CodeXml, Copy, File, Image, ListOrdered,
  Search, Settings2, SlidersHorizontal, User, Wrench,
} from 'lucide-react';
import { hasDiscardedMedia } from '@/lib/discarded-media';
import { cn } from '@/lib/utils';
import { useDebounce } from '@/hooks/use-debounce';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { conversationText, parseRequestConversation, type ConversationData, type ConversationMessage } from '../utils/request-conversation';
import { useRequestBodyActions } from '../utils/request-conversation-export';
import './request-viewer.css';

interface RequestConversationViewerProps {
  body?: unknown;
  format?: string;
  data?: ConversationData | null;
  className?: string;
  viewAction?: ReactNode;
}

const roles = new Map([
  ['system', Settings2],
  ['developer', CodeXml],
  ['user', User],
  ['assistant', Bot],
  ['tool', Wrench],
]);
const defaultOptions = { system: true, reasoning: true, arguments: true, results: true };
type DisplayOptions = typeof defaultOptions;
const optionKeys = {
  system: 'requests.conversation.role.system',
  reasoning: 'requests.conversation.toggleReasoning',
  arguments: 'requests.conversation.toggleToolArgs',
  results: 'requests.conversation.toggleToolResult',
};

function Role({ role }: { role: string }) {
  const { t } = useTranslation();
  const Icon = roles.get(role) ?? User;
  return (
    <span className='wivre-conversation-role' data-role={role} title={role}>
      <Icon aria-hidden />
      {roles.has(role) ? t('requests.conversation.role.' + role) : role}
    </span>
  );
}

function matches(message: ConversationMessage, query: string, options: DisplayOptions) {
  if (message.role === 'system' && !options.system) return false;
  if (message.role === 'tool' && !options.results) return false;
  if (!options.reasoning && message.reasoning && !message.contentParts?.length && !message.toolCalls?.length) return false;
  if (!query || message.content.toLowerCase().includes(query)) return true;
  if (options.reasoning && message.reasoning?.toLowerCase().includes(query)) return true;
  if (message.toolCallId?.toLowerCase().includes(query)) return true;
  return message.toolCalls?.some((call) =>
    call.name.toLowerCase().includes(query) || call.id?.toLowerCase().includes(query) ||
    (options.arguments && call.arguments.toLowerCase().includes(query))
  );
}

type TextOptions = { query: string; expanded: boolean };

function TextBlock({ text, expanded, query, code }: TextOptions & { text: string; code?: boolean }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const match = query ? text.toLowerCase().indexOf(query) : -1;
  // Bound the actual DOM text, including a window around a search hit.
  // Clipping a multi-megabyte string with CSS still makes the browser lay it out.
  const start = expanded || open ? 0 : Math.max(0, match - 160);
  const preview = text.slice(start, start + Math.max(1000, query.length + 320));
  const limit = preview.split('\n', 13).slice(0, 12).join('\n').length;
  const end = expanded || open ? text.length : Math.min(text.length, Math.max(start + limit, match + query.length));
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
          {open ? t('requests.conversation.collapse') :
            t('requests.conversation.expandAllChars', { count: text.length.toLocaleString(i18n.language) })}
          <ChevronDown aria-hidden className={cn('size-4', open && 'rotate-180')} />
        </button>
      )}
    </div>
  );
}

function Part({ value, ...options }: TextOptions & { value: unknown }) {
  const { t } = useTranslation();
  if (typeof value === 'string') return <TextBlock text={value} {...options} />;
  if (value && typeof value === 'object') {
    const part = value as Record<string, unknown>;
    const text = part.text ?? part.refusal;
    if (typeof text === 'string' && text.trim()) return <TextBlock text={text} {...options} />;
    const type = typeof part.type === 'string' ? part.type : '';
    if (hasDiscardedMedia(part)) {
      return <span className='wivre-conversation-attachment'><File aria-hidden />{t('common.media.base64Discarded')}</span>;
    }
    const file = part.source ?? part.inlineData ?? part.inline_data ?? part.fileData ?? part.file_data ?? part;
    const media = typeof file === 'object' && file !== null ? file as Record<string, unknown> : part;
    const mime = media.mimeType ?? media.mime_type ?? media.media_type;
    if (part.image_url || part.input_audio || file !== part || /^(input_|output_)?(image|audio|video|file|document)(_url)?$/.test(type)) {
      const Icon = type.includes('image') || String(mime).startsWith('image/') ? Image : File;
      // Do not fetch external media or render data URLs in a text log.
      const name = part.filename ?? part.name ?? mime;
      return (
        <span className='wivre-conversation-attachment'>
          <Icon aria-hidden />{typeof name === 'string' ? name : type || t('requests.conversation.attachment')}
        </span>
      );
    }
  }
  return <TextBlock text={conversationText(value)} code {...options} />;
}

interface MessageProps extends TextOptions {
  message: ConversationMessage;
  options: DisplayOptions;
  raw: boolean;
  onRaw: () => void;
  calls: Map<string, number>;
  results: Map<string, number>;
  jump: (index: number) => void;
}

function Message({ message, options, expanded, query, raw, onRaw, calls, results, jump }: MessageProps) {
  const { t } = useTranslation();
  const { copyBody } = useRequestBodyActions();
  const { role, content, contentParts, reasoning, toolCalls, toolCallId } = message;
  const source = toolCallId ? calls.get(toolCallId) : undefined;
  const searchHit = (text: string) => !!query && text.toLowerCase().includes(query);
  return (
    <article className='wivre-conversation-message' data-message-index={message.index}>
      <header>
        <Role role={role} />
        <span className='text-muted-foreground text-xs tabular-nums'>#{message.index}</span>
        {source !== undefined && (
          <button type='button' className='wivre-conversation-link' title={t('requests.conversation.jumpToToolCall')} onClick={() => jump(source)}>
            ↑ #{source}
          </button>
        )}
        <div className='ms-auto flex'>
          <Button variant='ghost' size='icon' aria-pressed={raw} title={t('requests.conversation.viewRaw')}
            aria-label={t('requests.conversation.viewRaw')} onClick={onRaw}>
            <CodeXml aria-hidden />
          </Button>
          <Button variant='ghost' size='icon' title={t('requests.actions.copy')} aria-label={t('requests.actions.copy')}
            onClick={() => void copyBody(raw || !content || toolCalls?.length ? message.raw : content)}>
            <Copy aria-hidden />
          </Button>
        </div>
      </header>
      {raw ? <TextBlock text={conversationText(message.raw)} code expanded={expanded} query={query} /> : (
        <div className='wivre-conversation-content'>
          {toolCallId && <code className='text-muted-foreground text-xs'>{toolCallId}</code>}
          {reasoning && options.reasoning && (
            <details open={expanded || searchHit(reasoning) || (!contentParts?.length && !toolCalls?.length)}>
              <summary>{t('requests.conversation.toggleReasoning')}</summary>
              <TextBlock expanded={expanded} query={query} text={reasoning} />
            </details>
          )}
          {contentParts?.length ? contentParts.map((part, i) => <Part key={i} value={part} expanded={expanded} query={query} />)
            : content ? <TextBlock text={content} expanded={expanded} query={query} /> : null}
          {toolCalls?.map((call, i) => {
            const result = call.id ? results.get(call.id) : undefined;
            return (
              <div className='wivre-conversation-call' key={i}>
                <div className='flex flex-wrap items-center gap-2'>
                  <Wrench className='size-4 shrink-0' aria-hidden />
                  <code className='font-semibold'>{call.name}</code>
                  {result !== undefined && (
                    <button type='button' className='wivre-conversation-link' onClick={() => jump(result)}>
                      {t('requests.conversation.toolResultJump', { index: result })}
                    </button>
                  )}
                </div>
                {call.id && <code className='text-muted-foreground text-xs'>{call.id}</code>}
                {options.arguments && call.arguments && (
                  <details open={expanded || searchHit(call.arguments)}>
                    <summary>{t('requests.conversation.viewArgsJson')}</summary>
                    <TextBlock text={call.arguments} code expanded={expanded} query={query} />
                  </details>
                )}
              </div>
            );
          })}
          {!content && !contentParts?.length && !toolCalls?.length && !reasoning && (
            <span className='text-muted-foreground text-sm'>{t('requests.conversation.noContent')}</span>
          )}
        </div>
      )}
    </article>
  );
}

function ConversationIndex({ data, visible, jump }: {
  data: ConversationData;
  visible: ConversationMessage[];
  jump: (index: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const fmt = (n: number) => n.toLocaleString(i18n.language);
  const chars = data.messages.reduce((sum, m) => sum + m.content.length, 0);
  const calls = data.messages.reduce((sum, m) => sum + (m.toolCalls?.length ?? 0), 0);
  const counts = new Map<string, number>();
  for (const message of data.messages) counts.set(message.role, (counts.get(message.role) ?? 0) + 1);
  return (
    <div className='wivre-conversation-index'>
      <details>
        <summary>{t('requests.detail.overview')}</summary>
        <dl>
          {data.model && <><dt>{t('requests.columns.model')}</dt><dd>{data.model}</dd></>}
          <dt>{t('requests.conversation.statMessages')}</dt><dd>{fmt(data.messages.length)}</dd>
          <dt>{t('requests.conversation.statToolCalls')}</dt><dd>{fmt(calls)}</dd>
          <dt>{t('requests.conversation.statChars')}</dt><dd>{fmt(chars)}</dd>
          <dt>{t('requests.conversation.estimatedTokens')}</dt><dd>{fmt(Math.round(chars / 3.5))}</dd>
          {data.maxTokens != null && <><dt>max_tokens</dt><dd>{fmt(data.maxTokens)}</dd></>}
          {data.stream != null && <><dt>{t('requests.columns.stream')}</dt><dd>{String(data.stream)}</dd></>}
          {data.toolChoice != null && <><dt>tool_choice</dt><dd>{conversationText(data.toolChoice)}</dd></>}
        </dl>
        <div className='flex flex-wrap gap-2 py-2'>
          {Array.from(counts, ([role, count]) => (
            <span key={role} className='inline-flex items-center gap-1 text-xs'><Role role={role} />{fmt(count)}</span>
          ))}
        </div>
      </details>
      {data.tools.length > 0 && (
        <details>
          <summary>{t('requests.conversation.statTools')} · {fmt(data.tools.length)}</summary>
          {data.tools.map((tool, index) => (
            <details key={index} className='ps-3'>
              <summary><code>{tool.name}</code></summary>
              {tool.description && <p className='mb-1 text-sm whitespace-pre-wrap'>{tool.description}</p>}
              <TextBlock text={conversationText(tool.parameters)} query='' expanded={false} code />
            </details>
          ))}
        </details>
      )}
      <h3>{t('requests.conversation.jump')}</h3>
      {visible.map((message) => {
        const summary = message.content || message.toolCalls?.[0]?.name || message.toolCallId || message.reasoning || '';
        return (
          <PopoverClose key={message.index} asChild>
            <button type='button' onClick={() => jump(message.index)}>
              <span className='text-muted-foreground tabular-nums'>#{message.index}</span>
              <Role role={message.role} />
              <span className='min-w-0 truncate'>{summary.slice(0, 80)}</span>
            </button>
          </PopoverClose>
        );
      })}
    </div>
  );
}

export function RequestConversationViewer({ body, format, data, className, viewAction }: RequestConversationViewerProps) {
  const { t } = useTranslation();
  const parsed = useMemo(() => data === undefined ? parseRequestConversation(body, format) : data, [data, body, format]);
  if (!parsed) return <p className='text-muted-foreground p-5 text-sm'>{t('requests.conversation.noMessages')}</p>;
  return <Conversation data={parsed} className={className} viewAction={viewAction} />;
}

function Conversation({ data, className, viewAction }: { data: ConversationData; className?: string; viewAction?: ReactNode }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const query = useDebounce(search.trim().toLowerCase(), 140);
  const [role, setRole] = useState('');
  const [options, setOptions] = useState(defaultOptions);
  const [expanded, setExpanded] = useState(false);
  const [rawIndex, setRawIndex] = useState<number>();
  const [backTop, setBackTop] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const roleNames = useMemo(() => Array.from(new Set(data.messages.map((m) => m.role))), [data]);
  const { visible, calls, results } = useMemo(() => {
    const visible = data.messages.filter((m) => (!role || m.role === role) && matches(m, query, options));
    const calls = new Map<string, number>();
    const results = new Map<string, number>();
    for (const message of visible) {
      for (const call of message.toolCalls ?? []) if (call.id) calls.set(call.id, message.index);
      if (message.toolCallId) results.set(message.toolCallId, message.index);
    }
    return { visible, calls, results };
  }, [data, role, options, query]);

  const virtualizer = useVirtualizer<HTMLDivElement, HTMLDivElement>({
    count: visible.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => 176,
    overscan: 4,
    getItemKey: useCallback((i: number) => visible[i].index, [visible]),
  });
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [query, role, options]);

  function jump(index: number) {
    const target = visible.findIndex((m) => m.index === index);
    if (target >= 0) virtualizer.scrollToIndex(target, { align: 'start' });
  }

  function reset() {
    setSearch('');
    setRole('');
    setOptions(defaultOptions);
  }

  const filtered = !!role || Object.values(options).includes(false);
  const resetButton = <Button variant='ghost' size='sm' onClick={reset}>{t('requests.conversation.reset')}</Button>;
  const expandLabel = t(expanded ? 'requests.conversation.collapseAll' : 'requests.conversation.expandAll');
  const total = data.messages.length;
  return (
    <div className={cn('wivre-conversation', className)} data-testid='request-conversation'>
      <div className='wivre-conversation-controls'>
        {viewAction}
        <div className='relative min-w-0 flex-1'>
          <Search aria-hidden className='text-muted-foreground pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2' />
          <Input type='search' value={search} onChange={(event) => setSearch(event.target.value)}
            placeholder={t('requests.conversation.searchPlaceholder')} aria-label={t('requests.conversation.searchPlaceholder')}
            className='h-10 ps-8' />
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button size='icon' variant={filtered ? 'secondary' : 'ghost'} title={t('requests.conversation.filters')}
              aria-label={t('requests.conversation.filters')} className='relative'>
              <SlidersHorizontal aria-hidden />
              {filtered && <span className='bg-primary absolute end-1 top-1 size-2 rounded-full' />}
            </Button>
          </PopoverTrigger>
          <PopoverContent className='wivre-conversation-popover' align='end' aria-label={t('requests.conversation.filters')}>
            <label className='flex flex-col gap-1 text-sm font-medium'>
              {t('requests.conversation.statRoles')}
              <select value={role} className='bg-background h-11 rounded-lg border px-2' onChange={(event) => {
                const next = event.target.value;
                setRole(next);
                if (next === 'system') setOptions({ ...options, system: true });
                if (next === 'tool') setOptions({ ...options, results: true });
              }}>
                <option value=''>{t('requests.conversation.allRoles')}</option>
                {roleNames.map((name) => (
                  <option key={name} value={name}>{roles.has(name) ? t('requests.conversation.role.' + name) : name}</option>
                ))}
              </select>
            </label>
            <div className='my-2 border-b pb-2'>
              {(Object.keys(optionKeys) as (keyof DisplayOptions)[]).map((key) => (
                <label key={key} className='flex min-h-11 cursor-pointer items-center gap-2 text-sm'>
                  <input type='checkbox' className='accent-primary size-4' checked={options[key]} onChange={(event) => {
                    setOptions({ ...options, [key]: event.target.checked });
                    if ((role === 'system' && key === 'system') || (role === 'tool' && key === 'results')) setRole('');
                  }} />
                  {t(optionKeys[key])}
                </label>
              ))}
            </div>
            <div className='flex flex-wrap items-center justify-between gap-1'>
              <Button size='sm' variant='outline' onClick={() => setExpanded(!expanded)}>
                {expanded ? <ChevronsDownUp aria-hidden /> : <ChevronsUpDown aria-hidden />}{expandLabel}
              </Button>
              {resetButton}
            </div>
          </PopoverContent>
        </Popover>
        <Popover>
          <PopoverTrigger asChild>
            <Button data-testid='conversation-index' variant='ghost' size='sm' className='wivre-conversation-count' title={t('requests.conversation.index')}
              aria-label={t('requests.conversation.index') + ' · ' + visible.length + '/' + total}>
              <ListOrdered aria-hidden />
              <span className='tabular-nums' aria-live='polite'>{visible.length}{visible.length !== total && '/' + total}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent className='wivre-conversation-popover w-96' align='end' aria-label={t('requests.conversation.index')}>
            <ConversationIndex data={data} visible={visible} jump={jump} />
          </PopoverContent>
        </Popover>
      </div>
      <div ref={scroller} className='wivre-conversation-scroll' role='region' tabIndex={0}
        aria-label={t('requests.conversation.statMessages')} onScroll={(event) => setBackTop(event.currentTarget.scrollTop > 400)}>
        {!visible.length && (
          <div className='flex flex-col items-center gap-2 p-5 text-center text-sm' role='status'>
            {t('requests.conversation.noMatch')}{resetButton}
          </div>
        )}
        <div className='relative' style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => {
            const message = visible[item.index];
            return (
              <div key={message.index} ref={virtualizer.measureElement} data-index={item.index}
                className='absolute inset-x-0 top-0' style={{ transform: 'translateY(' + item.start + 'px)' }}>
                <Message message={message} options={options} expanded={expanded} query={query}
                  raw={rawIndex === message.index} onRaw={() => setRawIndex(rawIndex === message.index ? undefined : message.index)}
                  calls={calls} results={results} jump={jump} />
              </div>
            );
          })}
        </div>
      </div>
      {backTop && (
        <Button variant='outline' size='icon' className='absolute end-4 bottom-4 size-11 rounded-full shadow-sm'
          onClick={() => scroller.current?.scrollTo({ top: 0 })} aria-label={t('requests.conversation.backToTop')}
          title={t('requests.conversation.backToTop')}>
          <ArrowUp aria-hidden />
        </Button>
      )}
    </div>
  );
}
