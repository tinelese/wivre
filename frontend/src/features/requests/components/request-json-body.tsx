import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Copy, Search } from 'lucide-react';
import { useDebounce } from '@/hooks/use-debounce';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRequestBodyActions } from '../utils/request-conversation-export';
import { jsonDocument, jsonKeyPrefix, jsonLineNumbers, jsonLinePreview, jsonValueAt, matchingJsonLines } from '../utils/request-conversation-json';
import { ResultNavigation } from './request-viewer-search';
import './request-viewer.css';

function JsonText({ line, query }: { line: string; query: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { prefix, body, suffix, position } = jsonLinePreview(line, query, open);
  const key = !query && jsonKeyPrefix(body);
  const value = key ? body.slice(key.length) : body;
  return (
    <code>
      {prefix}
      {position >= 0 ? (
        <>{body.slice(0, position)}<mark>{body.slice(position, position + query.length)}</mark>{body.slice(position + query.length)}</>
      ) : (
        <>{key && <span className='wivre-json-key'>{key}</span>}
          <span data-value={/^\s*"/.test(value) ? 'string' : /^\s*[-\d]/.test(value) ? 'number' : undefined}>{value}</span>
        </>
      )}
      {suffix}
      {(prefix || suffix || open) && (
        <button type='button' className='wivre-conversation-link' onClick={() => setOpen(!open)}>
          {open ? t('requests.conversation.collapse') : t('requests.conversation.expandAllChars', { count: line.length })}
        </button>
      )}
    </code>
  );
}

export function RequestJsonBody({ data, viewAction }: { data: unknown; viewAction?: ReactNode }) {
  const { t } = useTranslation();
  const { copyBody } = useRequestBodyActions();
  const doc = useMemo(() => jsonDocument(data), [data]);
  const [folded, setFolded] = useState(() => new Set<number>());
  const [search, setSearch] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const query = useDebounce(search.trim().toLowerCase(), 140);
  const matches = useMemo(() => matchingJsonLines(doc, query), [doc, query]);
  const active = Math.min(matchIndex, Math.max(0, matches.length - 1));
  const target = matches[active];
  // Searches expand the full document temporarily, including folded keys.
  // Clearing the query restores the previous folds.
  const rows = useMemo(() => jsonLineNumbers(doc, query ? new Set<number>() : folded), [doc, folded, query]);
  const scroller = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer<HTMLDivElement, HTMLDivElement>({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => 28,
    getItemKey: useCallback((index: number) => rows[index] ?? index, [rows]),
    overscan: 8,
  });

  useEffect(() => {
    if (target != null) virtualizer.scrollToIndex(target, { align: 'center' });
  }, [target, query, virtualizer]);

  function step(by: number) {
    if (matches.length) setMatchIndex((active + by + matches.length) % matches.length);
  }

  function toggle(line: number) {
    const next = new Set(folded);
    if (next.has(line)) next.delete(line);
    else next.add(line);
    setFolded(next);
  }

  const expandLabel = t(folded.size ? 'requests.drawer.expandAll' : 'requests.drawer.collapseAll');
  return (
    <div className='wivre-peek-raw wivre-inspector-json'>
      <div className='wivre-peek-mode'>
        {viewAction && <div className='wivre-json-view-action'>{viewAction}</div>}
        <div className='relative min-w-0 flex-1'>
          <Search aria-hidden className='text-muted-foreground pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2' />
          <Input type='search' data-testid='request-json-search' value={search} className='h-10 ps-8'
            aria-label={t('requests.inspector.searchJson')} placeholder={t('requests.inspector.searchJson')}
            onChange={(event) => { setSearch(event.target.value); setMatchIndex(0); }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                step(event.shiftKey ? -1 : 1);
              }
            }} />
        </div>
        {!query && doc.endings.size > 1 && (
          <Button variant='ghost' size='icon' onClick={() => setFolded(folded.size ? new Set() :
            new Set(Array.from(doc.endings.keys()).filter((i) => i > 0)))} title={expandLabel} aria-label={expandLabel}>
            {folded.size ? <ChevronsUpDown aria-hidden /> : <ChevronsDownUp aria-hidden />}
          </Button>
        )}
      </div>
      {query && (
        <div className='wivre-inspector-filter-row'>
          <span>{t('requests.inspector.lines')}</span>
          <ResultNavigation index={active} count={matches.length} step={step} />
          <Button variant='ghost' size='sm' onClick={() => setSearch('')}>{t('requests.conversation.reset')}</Button>
        </div>
      )}
      <div className='wivre-peek-scroll wivre-json-scroll' role='region' ref={scroller}
        aria-label={t('requests.detail.tabs.json')} tabIndex={0}>
        <div className='relative' style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => {
            const line = rows[item.index];
            const end = doc.endings.get(line);
            const collapsed = !query && folded.has(line) && end != null;
            const text = doc.lines[line];
            const closing = /^\s*[\]}],?$/.test(text);
            const copy = t('requests.actions.copy') + ' · ' + (line + 1);
            return (
              <div key={line} className='wivre-json-line' data-line={line + 1} data-selected={target === line || undefined}
                data-index={item.index} ref={virtualizer.measureElement}
                style={{ transform: 'translateY(' + item.start + 'px)' }}>
                <span className='wivre-json-gutter'>{line + 1}</span>
                {end != null && !query ? (
                  <button type='button' aria-expanded={!collapsed} onClick={() => toggle(line)}
                    aria-label={t(collapsed ? 'requests.inspector.openLine' : 'requests.inspector.foldLine', { line: line + 1 })}>
                    {collapsed ? <ChevronRight aria-hidden /> : <ChevronDown aria-hidden />}
                  </button>
                ) : <span />}
                <JsonText line={collapsed ? text + ' … ' + doc.lines[end].trimStart() : text} query={query} />
                {!closing && (
                  <button type='button' className='wivre-json-copy' title={copy} aria-label={copy}
                    onClick={() => void copyBody(jsonValueAt(doc, line))}>
                    <Copy aria-hidden />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
