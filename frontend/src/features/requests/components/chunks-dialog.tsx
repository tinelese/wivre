import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Copy, Download, Layers } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useRequestBodyActions } from '../utils/request-conversation-export';
import { ChunkItem } from './chunk-item';
import './request-detail-chunks.css';

interface ChunksDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chunks: unknown[];
  title?: string;
  isLive?: boolean;
  filenamePrefix?: string;
}

const PAGE_SIZES = [10, 20, 30, 50];

export function ChunksDialog({ open, onOpenChange, ...content }: ChunksDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <ChunkPages key={content.filenamePrefix} {...content} />}
    </Dialog>
  );
}

function ChunkPages({ chunks, title, isLive, filenamePrefix }: Omit<ChunksDialogProps, 'open' | 'onOpenChange'>) {
  const { t } = useTranslation();
  const { copyBody, downloadBody } = useRequestBodyActions();
  const list = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState(20);
  const [selectedPage, setSelectedPage] = useState(1);
  const [draft, setDraft] = useState<string | null>(null);
  // Following is deliberate. Reading page one must not jump back to the end
  // when a new event arrives, and a completed stream must keep its last page.
  const [following, setFollowing] = useState(!!isLive);
  const total = Math.max(1, Math.ceil(chunks.length / pageSize));
  const page = following ? total : Math.min(selectedPage, total);
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, chunks.length);
  const liveEnd = following ? end : 0;
  const filename = filenamePrefix ? `${filenamePrefix}-chunks.json` : 'chunks.json';

  function goTo(next: number) {
    setFollowing(false);
    setSelectedPage(Math.max(1, Math.min(next, total)));
    setDraft(null);
  }

  function commitPage() {
    if (draft == null) return;
    const next = Number(draft);
    if (Number.isInteger(next) && next >= 1 && next <= total) goTo(next);
    else setDraft(null);
  }

  useEffect(() => {
    if (list.current) list.current.scrollTop = following ? list.current.scrollHeight : 0;
  }, [start, following, liveEnd]);

  return (
    <DialogContent className='wivre-chunks-dialog'>
      <DialogHeader>
        <DialogTitle className='flex min-w-0 flex-wrap items-center gap-2 text-start leading-snug'>
          <Layers className='size-5 shrink-0' aria-hidden />
          <span>{title || t('requests.dialogs.jsonViewer.responseChunks')}</span>
          <Badge variant='secondary' className='tabular-nums'>{chunks.length.toLocaleString()}</Badge>
          {isLive && <Badge variant='outline'>{t('requests.detail.live')}</Badge>}
        </DialogTitle>
        <DialogDescription className='sr-only'>
          {t('pagination.currentPage', { current: page, total })}
        </DialogDescription>
      </DialogHeader>
      <div className='flex min-w-0 flex-wrap items-center gap-2'>
        <Button variant='outline' size='sm' onClick={() => void copyBody(chunks)} disabled={!chunks.length}>
          <Copy aria-hidden />{t('requests.detail.copyAll')}
        </Button>
        <Button variant='outline' size='sm' onClick={() => void downloadBody(chunks, filename)} disabled={!chunks.length}>
          <Download aria-hidden />{t('requests.detail.downloadAll')}
        </Button>
        {isLive && (
          <Button variant={following ? 'secondary' : 'outline'} size='sm' aria-pressed={following}
            onClick={() => following ? goTo(page) : setFollowing(true)}>
            {t('requests.detail.followLive')}
          </Button>
        )}
      </div>
      <div ref={list} className='wivre-chunks-list' tabIndex={0}>
        {chunks.slice(start, end).map((chunk, i) => (
          <ChunkItem key={start + i} index={start + i} chunk={chunk} filenamePrefix={filenamePrefix} />
        ))}
        {!chunks.length && <p className='text-muted-foreground p-5 text-center text-sm'>{t('requests.detail.noResponse')}</p>}
      </div>
      {chunks.length > PAGE_SIZES[0] && (
        <div className='wivre-chunks-footer'>
          <span className='text-muted-foreground text-sm tabular-nums'>
            {t('pagination.showing', { start: start + 1, end, total: chunks.length })}
          </span>
          <div className='flex flex-wrap items-center gap-2'>
            <Select value={String(pageSize)} onValueChange={(value) => {
              const size = Number(value);
              setPageSize(size);
              setSelectedPage(Math.floor(start / size) + 1);
              setDraft(null);
            }}>
              <SelectTrigger aria-label={t('pagination.rowsPerPage')} title={t('pagination.rowsPerPage')}><SelectValue /></SelectTrigger>
              <SelectContent side='top'>
                {PAGE_SIZES.map((size) => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input className='w-16 text-center tabular-nums' inputMode='numeric'
              aria-label={t('pagination.currentPage', { current: page, total })}
              value={draft ?? String(page)}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commitPage}
              onKeyDown={(event) => { if (event.key === 'Enter') commitPage(); }}
            />
            <span className='text-muted-foreground text-sm tabular-nums'>/ {total}</span>
          </div>
          <div className='flex flex-wrap items-center gap-1'>
            <Button variant='outline' size='icon' onClick={() => goTo(1)} disabled={page === 1} aria-label={t('pagination.firstPage')}>
              <ChevronsLeft aria-hidden />
            </Button>
            <Button variant='outline' size='icon' onClick={() => goTo(page - 1)} disabled={page === 1} aria-label={t('pagination.previousPage')}>
              <ChevronLeft aria-hidden />
            </Button>
            <Button variant='outline' size='icon' onClick={() => goTo(page + 1)} disabled={page === total} aria-label={t('pagination.nextPage')}>
              <ChevronRight aria-hidden />
            </Button>
            <Button variant='outline' size='icon' onClick={() => goTo(total)} disabled={page === total} aria-label={t('pagination.lastPage')}>
              <ChevronsRight aria-hidden />
            </Button>
          </div>
        </div>
      )}
    </DialogContent>
  );
}
