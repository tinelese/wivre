import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Request } from '../data';
import { responseAttachments } from '../utils/request-conversation';
import { useRequestBodyActions } from '../utils/request-conversation-export';
import { ConversationMedia } from './request-conversation-media';
import { RequestJsonBody } from './request-json-body';
import { parseResponsePreview, responsePreviewText, ResponseFlow } from './response-flow';

export default function ResponsePreview({ request, json, isLive, chunksOnly }: {
  request: Request;
  json: unknown;
  isLive: boolean;
  chunksOnly: boolean;
}) {
  const { t } = useTranslation();
  const [raw, setRaw] = useState(false);
  const { copyBody } = useRequestBodyActions();
  const { responseBody, responseChunks, metricsReasoningDurationMs } = request;
  const parsed = useMemo(() => parseResponsePreview(responseBody, responseChunks), [responseBody, responseChunks]);
  const media = useMemo(() => responseAttachments(responseBody), [responseBody]);
  const hasText = !!(parsed.content || parsed.reasoning || parsed.toolCalls.length);
  const hasPreview = hasText || media.length > 0;
  const reason = responseBody?.choices?.[0]?.finish_reason ?? responseBody?.stop_reason ??
    responseBody?.candidates?.[0]?.finishReason ?? responseBody?.incomplete_details?.reason;
  const finish = typeof reason === 'string' && /^[a-z0-9_.-]{1,64}$/i.test(reason) ? reason : undefined;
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
        {hasText && (
          <Button variant='ghost' size='sm' onClick={() => void copyBody(parsed.content || responsePreviewText(parsed))}>
            <Copy aria-hidden />{t('requests.inspector.copyText')}
          </Button>
        )}
      </div>
      <div className='wivre-peek-scroll' tabIndex={0} role='region' aria-label={t('requests.detail.tabs.preview')}>
        {hasText && <ResponseFlow parsed={parsed} isLive={isLive} reasoningDurationMs={metricsReasoningDurationMs} />}
        {media.length > 0 && (
          <div className='my-2 flex flex-col items-start gap-2'>
            {media.map((attachment, index) => <ConversationMedia key={index} media={attachment} />)}
          </div>
        )}
        {finish && (
          <p className='text-muted-foreground mt-4 flex flex-wrap items-center gap-2 border-t pt-3 text-xs'>
            {t('requests.inspector.finish')} <code>{finish}</code>
          </p>
        )}
      </div>
    </div>
  );
}
