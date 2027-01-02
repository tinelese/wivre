import { memo, useId, useState } from 'react';
import { ChevronDown, Copy, Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { JsonViewer } from '@/components/json-tree-view';
import { Button } from '@/components/ui/button';
import { useRequestBodyActions } from '../utils/request-conversation-export';

interface ChunkItemProps {
  chunk: unknown;
  index: number;
  filenamePrefix?: string;
}

function eventName(chunk: unknown) {
  if (!chunk || typeof chunk !== 'object') return '';
  const record = chunk as Record<string, unknown>;
  const payload = record.data as Record<string, unknown> | null;
  return [payload?.type, record.type, record.event, record.object].find((name): name is string => typeof name === 'string' && !!name);
}

export const ChunkItem = memo(function ChunkItem({ chunk, index, filenamePrefix }: ChunkItemProps) {
  const { t } = useTranslation();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const { copyBody, downloadBody } = useRequestBodyActions();
  const name = t('requests.detail.chunk', { index: index + 1 });
  const filename = `${filenamePrefix ? filenamePrefix + '-' : ''}chunk-${index + 1}.json`;

  return (
    <article className='wivre-chunk bg-background min-w-0 rounded-xl border' aria-label={name}>
      <div className='flex min-w-0 flex-wrap items-center gap-1 p-1'>
        <button
          type='button'
          className='hover:bg-muted flex min-h-11 min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-x-2 rounded-lg p-2 text-start'
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(!expanded)}
        >
          <ChevronDown aria-hidden className={`size-4 shrink-0 ${expanded ? '' : '-rotate-90'}`} />
          <span className='text-sm font-medium tabular-nums'>{name}</span>
          <span className='text-muted-foreground font-mono text-xs'>{eventName(chunk)}</span>
        </button>
        <Button variant='ghost' size='icon' className='size-11'
          aria-label={`${t('requests.actions.copy')} · ${name}`} title={t('requests.actions.copy')}
          onClick={() => void copyBody(chunk)}>
          <Copy aria-hidden />
        </Button>
        <Button variant='ghost' size='icon' className='size-11'
          aria-label={`${t('requests.actions.download')} · ${name}`} title={t('requests.actions.download')}
          onClick={() => void downloadBody(chunk, filename)}>
          <Download aria-hidden />
        </Button>
      </div>
      <div id={id} hidden={!expanded} className='wivre-detail-json min-w-0 overflow-auto border-t p-3'>
        {expanded && <JsonViewer data={chunk} rootName='' defaultExpanded expandDepth={2} className='text-xs' />}
      </div>
    </article>
  );
});
