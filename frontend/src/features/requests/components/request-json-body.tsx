import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { JsonViewer } from '@/components/json-tree-view';

const pageSize = 50;

// Top-level arrays (especially saved stream events) can hold thousands of
// entries. Bound the mounted tree without changing the exported payload.
export function RequestJsonBody({ data, viewAction }: { data: unknown; viewAction?: ReactNode }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const paginated = Array.isArray(data) && data.length > pageSize;
  const start = paginated ? Math.min(page, Math.ceil(data.length / pageSize) - 1) * pageSize : 0;
  const content = paginated ? data.slice(start, start + pageSize) : data;
  const expandLabel = t(expanded ? 'requests.drawer.collapseAll' : 'requests.drawer.expandAll');
  return (
    <div className='wivre-peek-raw'>
      <div className='wivre-peek-mode'>
        {viewAction || <span className='text-muted-foreground ps-1 text-sm'>{t('requests.detail.tabs.json')}</span>}
        <Button variant='ghost' size='sm' aria-pressed={expanded} onClick={() => setExpanded(!expanded)} title={expandLabel}>
          {expanded ? <ChevronsDownUp aria-hidden /> : <ChevronsUpDown aria-hidden />}{expandLabel}
        </Button>
      </div>
      {paginated && (
        <div className='flex shrink-0 items-center justify-center gap-2 text-sm tabular-nums'>
          <Button variant='ghost' size='icon' aria-label={t('requests.drawer.previous')} disabled={!start}
            onClick={() => setPage(start / pageSize - 1)}><ChevronLeft aria-hidden /></Button>
          <span>{start + 1}–{Math.min(data.length, start + pageSize)} / {data.length}</span>
          <Button variant='ghost' size='icon' aria-label={t('requests.drawer.next')} disabled={start + pageSize >= data.length}
            onClick={() => setPage(start / pageSize + 1)}><ChevronRight aria-hidden /></Button>
        </div>
      )}
      <div key={start} className='wivre-peek-scroll' role='region' aria-label={t('requests.detail.tabs.json')} tabIndex={0}>
        <JsonViewer key={String(expanded)} data={content} rootName='' expandDepth={expanded ? 'all' : 0} hideArrayIndices globalStringExpanded={expanded} />
      </div>
    </div>
  );
}
