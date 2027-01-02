'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useTranslation } from 'react-i18next';
import {
  ArrowDownToLine, ArrowUpToLine, ChevronsDownUp, ChevronsUpDown, ListOrdered,
  Search, SlidersHorizontal, UserRoundSearch,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDebounce } from '@/hooks/use-debounce';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  conversationAttachment, conversationText, parseRequestConversation, type ConversationData, type ConversationMessage, type ConversationTool,
} from '../utils/request-conversation';
import { latestInputIndex, linkToolResults } from '../utils/request-conversation-links';
import { Message, Role, roles, TextBlock } from './request-conversation-message';
import { ResultNavigation } from './request-viewer-search';
import './request-viewer.css';

interface RequestConversationViewerProps {
  body?: unknown;
  format?: string;
  data?: ConversationData | null;
  className?: string;
  viewAction?: ReactNode;
  filenamePrefix?: string;
}

const defaultOptions = { system: true, reasoning: true, arguments: true, results: true };
type DisplayOptions = typeof defaultOptions;
const optionKeys = {
  system: 'requests.conversation.role.system',
  reasoning: 'requests.conversation.toggleReasoning',
  arguments: 'requests.conversation.toggleToolArgs',
  results: 'requests.conversation.toggleToolResult',
};

function matches(message: ConversationMessage, query: string, options: DisplayOptions) {
  if (message.role === 'system' && !options.system) return false;
  if (message.role === 'tool' && !options.results) return false;
  if (!options.reasoning && (message.reasoning || message.sealedReasoning) && !message.contentParts?.length && !message.toolCalls?.length) return false;
  if (!query || message.content.toLowerCase().includes(query)) return true;
  if (options.reasoning && message.reasoning?.toLowerCase().includes(query)) return true;
  if (message.toolCallId?.toLowerCase().includes(query) || message.toolName?.toLowerCase().includes(query)) return true;
  if (message.contentParts?.some((part) => conversationAttachment(part)?.label.toLowerCase().includes(query))) return true;
  return message.toolCalls?.some((call) =>
    call.name.toLowerCase().includes(query) || call.id?.toLowerCase().includes(query) ||
    (options.arguments && call.arguments.toLowerCase().includes(query))
  );
}

function ToolDefinition({ tool }: { tool: ConversationTool }) {
  const [open, setOpen] = useState(false);
  return (
    <details className='ps-3' onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary><code>{tool.name}</code></summary>
      {open && (
        <>
          {tool.description && <p className='mb-1 text-sm whitespace-pre-wrap'>{tool.description}</p>}
          <TextBlock text={conversationText(tool.parameters)} query='' expanded={false} code />
        </>
      )}
    </details>
  );
}

function ConversationIndex({ data, visible, jump }: {
  data: ConversationData;
  visible: ConversationMessage[];
  jump: (index: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const fmt = (n: number) => n.toLocaleString(i18n.language);
  const { chars, calls, counts } = useMemo(() => {
    let chars = 0;
    let calls = 0;
    const counts = new Map<string, number>();
    for (const message of data.messages) {
      chars += message.content.length;
      calls += message.toolCalls?.length ?? 0;
      counts.set(message.role, (counts.get(message.role) ?? 0) + 1);
    }
    return { chars, calls, counts };
  }, [data.messages]);
  const [target, setTarget] = useState('');
  const selected = target.trim() ? data.messages[Number(target)] : undefined;
  const submit = useRef<HTMLButtonElement>(null);
  const indexRef = useRef<HTMLDivElement>(null);
  const indexList = useVirtualizer<HTMLDivElement, HTMLButtonElement>({
    count: visible.length,
    getScrollElement: () => indexRef.current,
    estimateSize: () => 44,
    overscan: 4,
    getItemKey: useCallback((i: number) => visible[i]?.index ?? i, [visible]),
  });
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
          {data.tools.map((tool, index) => <ToolDefinition key={index} tool={tool} />)}
        </details>
      )}
      <div className='wivre-inspector-jump'>
        <Input type='number' min={0} max={data.messages.length - 1} placeholder={t('requests.inspector.messageNumber')}
          aria-label={t('requests.inspector.messageNumber')} value={target} onChange={(event) => setTarget(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && selected) submit.current?.click();
          }} />
        <PopoverClose asChild>
          <Button ref={submit} variant='secondary' size='sm' disabled={!selected} onClick={() => selected && jump(selected.index)}>
            {t('requests.conversation.jump')}
          </Button>
        </PopoverClose>
      </div>
      <div className='wivre-inspector-index-list' ref={indexRef}>
        <div className='relative' style={{ height: indexList.getTotalSize() }}>
          {indexList.getVirtualItems().map((item) => {
            const message = visible[item.index];
            const summary = message.content || message.toolCalls?.[0]?.name || message.toolName || message.toolCallId || message.reasoning || '';
            return (
              <PopoverClose key={message.index} asChild>
                <button type='button' ref={indexList.measureElement} data-index={item.index} onClick={() => jump(message.index)}
                  style={{ transform: 'translateY(' + item.start + 'px)' }}>
                  <span className='text-muted-foreground tabular-nums'>#{message.index}</span>
                  <Role role={message.role} />
                  <span className='min-w-0 truncate'>{summary.slice(0, 80)}</span>
                </button>
              </PopoverClose>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function RequestConversationViewer({ body, format, data, className, viewAction, filenamePrefix }: RequestConversationViewerProps) {
  const { t } = useTranslation();
  const parsed = useMemo(() => data === undefined ? parseRequestConversation(body, format) : data, [data, body, format]);
  if (!parsed) return <p className='text-muted-foreground p-5 text-sm'>{t('requests.conversation.noMessages')}</p>;
  return <Conversation data={parsed} className={className} viewAction={viewAction} filenamePrefix={filenamePrefix} />;
}

function Conversation({ data, className, viewAction, filenamePrefix = 'request' }: RequestConversationViewerProps & { data: ConversationData }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const query = useDebounce(search.trim().toLowerCase(), 140);
  const [role, setRole] = useState('');
  const [options, setOptions] = useState(defaultOptions);
  const [expanded, setExpanded] = useState(false);
  const [rawIndex, setRawIndex] = useState<number>();
  const [activeMessage, setActiveMessage] = useState<number>();
  const [toolOnly, setToolOnly] = useState(false);
  const pendingJump = useRef<number | undefined>(undefined);
  const previous = useRef<ConversationMessage[] | undefined>(undefined);
  const scroller = useRef<HTMLDivElement>(null);
  const roleNames = useMemo(() => Array.from(new Set(data.messages.map((m) => m.role))), [data]);
  const links = useMemo(() => linkToolResults(data.messages), [data.messages]);
  const visible = useMemo(() => data.messages.filter((m) => {
    if (role && m.role !== role) return false;
    if (toolOnly && !m.toolCalls?.length && m.role !== 'tool') return false;
    if (matches(m, query, options)) return true;
    return !!query && m.role === 'tool' && options.results && links.originFor.get(m.index)?.call.name.toLowerCase().includes(query);
  }), [data, role, options, query, links, toolOnly]);
  const activeIndex = useMemo(() => activeMessage == null ? 0 :
    Math.max(0, visible.findIndex((message) => message.index === activeMessage)), [visible, activeMessage]);
  const userIndex = useMemo(() => latestInputIndex(visible), [visible]);

  const virtualizer = useVirtualizer<HTMLDivElement, HTMLDivElement>({
    count: visible.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => 176,
    overscan: 4,
    getItemKey: useCallback((i: number) => visible[i]?.index ?? i, [visible]),
  });
  const select = useCallback((index: number) => {
    if (index < 0 || index >= visible.length) return;
    setActiveMessage(visible[index].index);
    virtualizer.scrollToIndex(index, { align: 'start' });
  }, [visible, virtualizer]);

  useEffect(() => {
    if (previous.current === visible) return;
    const initial = previous.current == null;
    previous.current = visible;
    if (pendingJump.current != null) {
      if (query) return;
      const index = visible.findIndex((m) => m.index === pendingJump.current);
      if (index >= 0) {
        pendingJump.current = undefined;
        select(index);
      }
      return;
    }
    // For long histories keep the most recent user instruction in sight.
    // Observe filters thereafter without following unrelated status refreshes.
    if (initial && visible.length > 18 && userIndex > 0) select(userIndex);
    else {
      setActiveMessage(query ? visible[0]?.index : undefined);
      if (scroller.current) scroller.current.scrollTop = 0;
    }
  }, [visible, userIndex, select, query]);

  function reset() {
    setSearch('');
    setRole('');
    setOptions(defaultOptions);
    setToolOnly(false);
  }

  function jump(messageIndex: number) {
    const index = visible.findIndex((message) => message.index === messageIndex);
    if (index >= 0) select(index);
    else {
      pendingJump.current = messageIndex;
      reset();
    }
  }

  function step(by: number) {
    if (visible.length) select((activeIndex + by + visible.length) % visible.length);
  }

  const filtered = !!role || toolOnly || Object.values(options).includes(false);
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
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                step(event.shiftKey ? -1 : 1);
              }
            }}
            placeholder={t('requests.conversation.searchPlaceholder')} aria-label={t('requests.conversation.searchPlaceholder')}
            className='h-10 ps-8' />
        </div>
        <Popover modal>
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
                setToolOnly(false);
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
              <label className='flex min-h-11 cursor-pointer items-center gap-2 text-sm'>
                <input type='checkbox' className='accent-primary size-4' checked={toolOnly} onChange={(event) => {
                  setToolOnly(event.target.checked);
                  setRole('');
                }} />
                {t('requests.inspector.toolOnly')}
              </label>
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
        {visible.length > 1 && (
          <div className='wivre-conversation-transport'>
            <Button data-testid='request-conversation-first' variant='ghost' size='icon' onClick={() => select(0)}
              aria-label={t('requests.conversation.backToTop')} title={t('requests.conversation.backToTop')}><ArrowUpToLine aria-hidden /></Button>
            {userIndex >= 0 && (
              <Button data-testid='request-conversation-user' variant='ghost' size='icon' onClick={() => select(userIndex)}
                aria-label={t('requests.inspector.latestUser')} title={t('requests.inspector.latestUser')}><UserRoundSearch aria-hidden /></Button>
            )}
            <Button data-testid='request-conversation-last' variant='ghost' size='icon' onClick={() => select(visible.length - 1)}
              aria-label={t('requests.inspector.latest')} title={t('requests.inspector.latest')}><ArrowDownToLine aria-hidden /></Button>
          </div>
        )}
        <Popover modal>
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
      {(query || filtered) && (
        <div className='wivre-inspector-filter-row'>
          <span>{toolOnly ? t('requests.inspector.toolOnly') : role ? (roles.has(role) ? t('requests.conversation.role.' + role) : role)
            : t('requests.conversation.statMessages')}</span>
          <ResultNavigation index={activeIndex} count={visible.length} step={step} />
          {resetButton}
        </div>
      )}
      <div ref={scroller} className='wivre-conversation-scroll' role='region' tabIndex={0}
        aria-label={t('requests.conversation.statMessages')} onKeyDown={(event) => {
          if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey) return;
          if (event.key === 'Home' || event.key === 'End') {
            event.preventDefault();
            select(event.key === 'Home' ? 0 : visible.length - 1);
          }
        }}>
        {!visible.length && (
          <div className='flex flex-col items-center gap-2 p-5 text-center text-sm' role='status'>
            {t('requests.conversation.noMatch')}
          </div>
        )}
        <div className='relative' style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => {
            const message = visible[item.index];
            return (
              <div key={message.index} ref={virtualizer.measureElement} data-index={item.index}
                className='absolute inset-x-0 top-0' style={{ transform: 'translateY(' + item.start + 'px)' }}>
                <Message key={String(expanded)} message={message} options={options} expanded={expanded} query={query}
                  raw={rawIndex === message.index} onRaw={() => setRawIndex(rawIndex === message.index ? undefined : message.index)}
                  links={links} jump={jump} selected={activeMessage === message.index} filenamePrefix={filenamePrefix} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
