import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Request } from '../data';
import { RequestJsonBody } from './request-json-body';
import { parseResponsePreview, ResponseFlow } from './response-flow';

export default function ResponsePreview({ request, json, isLive, chunksOnly }: {
  request: Request;
  json: unknown;
  isLive: boolean;
  chunksOnly: boolean;
}) {
  const { t } = useTranslation();
  const [raw, setRaw] = useState(false);
  const { responseBody, responseChunks, metricsReasoningDurationMs } = request;
  const parsed = useMemo(() => parseResponsePreview(responseBody, responseChunks), [responseBody, responseChunks]);
  const hasPreview = !!(parsed.content || parsed.reasoning || parsed.toolCalls.length);
  if (!hasPreview || raw) {
    return (
      <RequestJsonBody data={json} viewAction={hasPreview && (
        <Button variant='ghost' size='sm' onClick={() => setRaw(false)}>
          <FileText aria-hidden />{t('requests.detail.tabs.preview')}
        </Button>
      )} />
    );
  }
  return (
    <div className='wivre-peek-raw'>
      <div className='wivre-peek-mode'>
        <Button variant='ghost' size='sm' className='font-mono' onClick={() => setRaw(true)}>
          {t('requests.detail.tabs.json')}
        </Button>
        {chunksOnly && <span className='text-muted-foreground text-xs'>{t('requests.columns.responseChunks')}</span>}
      </div>
      <div className='wivre-peek-scroll' tabIndex={0} role='region' aria-label={t('requests.detail.tabs.preview')}>
        <ResponseFlow parsed={parsed} isLive={isLive} reasoningDurationMs={metricsReasoningDurationMs} />
      </div>
    </div>
  );
}
