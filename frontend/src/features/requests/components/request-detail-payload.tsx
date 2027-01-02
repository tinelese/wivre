import { type ReactNode, useId, useMemo, useState } from 'react';
import { ChevronDown, Copy, Download, FileText, Layers, LoaderCircle, Terminal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { JsonViewer } from '@/components/json-tree-view';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { extractNumberID } from '@/lib/utils';
import type { Request, RequestExecution } from '../data';
import { generateExecutionCurl, generateRequestCurl, type ChannelType } from '../utils/curl-generator';
import { parseRequestConversation, responseAttachments } from '../utils/request-conversation';
import { safeRequestHeaders, useRequestBodyActions } from '../utils/request-conversation-export';
import { getVideoLastFrameURL, isVideoRequestFormat } from '../utils/video-display';
import { ChunksDialog } from './chunks-dialog';
import { CurlPreviewDialog } from './curl-preview-dialog';
import { RequestConversationViewer } from './request-conversation-viewer';
import { ConversationMedia } from './request-conversation-media';
import { RequestDetailMedia } from './request-detail-media';
import { displayHeaders, endpointForDisplay, hasPayload, safeDiagnosticText } from './request-detail-diagnostics';
import { RequestJsonBody } from './request-json-body';
import { parseResponsePreview, responsePreviewText, ResponseFlow } from './response-flow';

type PayloadSource = Request | RequestExecution;

function filePrefix(record: PayloadSource) {
  return `${'errorMessage' in record ? 'execution' : 'request'}-${extractNumberID(record.id)}`;
}

function curlFor(record: PayloadSource) {
  const headers = safeRequestHeaders(record.requestHeaders);
  const apiFormat = record.format as Parameters<typeof generateRequestCurl>[2];
  return 'errorMessage' in record
    ? generateExecutionCurl(headers, record.requestBody, {
      baseURL: endpointForDisplay(record.channel?.baseURL, true),
      type: record.channel?.type as ChannelType | undefined,
    }, apiFormat, endpointForDisplay(record.requestURL))
    : generateRequestCurl(headers, record.requestBody, apiFormat);
}

export function DetailJson({ data }: { data: unknown }) {
  // Keep long conversations bounded and do not expand nested tool schemas.
  return (
    <div className='wivre-detail-json bg-muted/20 max-h-[65dvh] min-w-0 overflow-auto rounded-xl border p-3'>
      <JsonViewer data={data} rootName='' defaultExpanded expandDepth={2} hideArrayIndices className='text-sm' />
    </div>
  );
}

export function DetailActions({ label, value, filename, copyValue, children }: {
  label: string;
  value: unknown;
  filename: string;
  copyValue?: () => unknown;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const { copyBody, downloadBody } = useRequestBodyActions();
  return (
    <div className='wivre-detail-actions' role='group' aria-label={label}>
      {children}
      {(value != null || copyValue) && (
        <Button variant='outline' size='sm' title={`${t('requests.actions.copy')} · ${label}`}
          onClick={() => void copyBody(copyValue ? copyValue() : value)}>
          <Copy aria-hidden />{t('requests.actions.copy')}
        </Button>
      )}
      {value != null && (
        <Button variant='outline' size='sm' title={filename} data-testid='request-download' data-filename={filename}
          onClick={() => void downloadBody(value, filename)}>
          <Download aria-hidden />{t('requests.actions.download')}
        </Button>
      )}
    </div>
  );
}

function Headers({ source, kind }: { source: PayloadSource; kind: 'request' | 'response' }) {
  const { t } = useTranslation();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const raw = kind === 'request' ? source.requestHeaders : source.responseHeaders;
  const headers = useMemo(() => displayHeaders(raw), [raw]);
  if (!headers) return null;
  const label = t(kind === 'request' ? 'requests.columns.requestHeaders' : 'requests.columns.responseHeaders');
  return (
    <div className='wivre-detail-headers'>
      <div className='wivre-detail-toolbar'>
        <button className='flex min-h-11 max-w-full cursor-pointer items-center gap-2 text-sm font-semibold' type='button'
          data-testid={kind + '-headers-toggle'} aria-controls={id} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <ChevronDown aria-hidden className={`size-4 shrink-0 ${expanded ? '' : '-rotate-90'}`} />
          <span>{label}</span>
          <span className='text-muted-foreground font-normal tabular-nums'>{Object.keys(headers).length}</span>
        </button>
        <DetailActions label={label} value={headers} filename={`${filePrefix(source)}-${kind}-headers.json`} />
      </div>
      <div id={id} hidden={!expanded}>
        {expanded && (
          <dl className='wivre-header-rows' data-testid={kind + '-headers-content'}>
            {Object.entries(headers).map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{Array.isArray(value) ? value.join('\n') : String(value)}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}

export function RequestBodyPanel({ source }: { source: PayloadSource }) {
  const { t } = useTranslation();
  const [curl, setCurl] = useState<string | null | undefined>();
  const conversation = useMemo(
    () => parseRequestConversation(source.requestBody, source.format),
    [source.requestBody, source.format]
  );
  const label = t('requests.columns.requestBody');
  const recorded = hasPayload(source.requestBody);
  return (
    <div className='wivre-detail-payload'>
      <Tabs key={conversation ? 'conversation' : 'json'} defaultValue={conversation ? 'conversation' : 'json'}>
        <div className='wivre-detail-toolbar'>
          {conversation ? (
            <TabsList aria-label={label}>
              <TabsTrigger value='conversation'>{t('requests.detail.tabs.conversation')}</TabsTrigger>
              <TabsTrigger value='json'>{t('requests.detail.tabs.json')}</TabsTrigger>
            </TabsList>
          ) : (
            <h3 className='flex items-center gap-2 font-semibold'><FileText className='size-4' aria-hidden />{label}</h3>
          )}
          <DetailActions label={label} value={recorded ? source.requestBody : undefined} filename={`${filePrefix(source)}-body.json`}>
            {recorded && (!('errorMessage' in source) || source.channel?.baseURL || source.requestURL) && (
              <Button variant='outline' size='sm' onClick={() => setCurl(curlFor(source))}>
                <Terminal aria-hidden />{t('requests.actions.copyCurl')}
              </Button>
            )}
          </DetailActions>
        </div>
        {conversation && (
          <TabsContent value='conversation'>
            <RequestConversationViewer data={conversation} filenamePrefix={filePrefix(source)} />
          </TabsContent>
        )}
        <TabsContent value='json'>
          {!recorded ? <p className='text-muted-foreground py-5 text-sm'>{t('requests.drawer.noRequestBody')}</p>
            : <RequestJsonBody data={source.requestBody} />}
        </TabsContent>
      </Tabs>
      <Headers source={source} kind='request' />
      {curl !== undefined && <CurlPreviewDialog open onOpenChange={(open) => { if (!open) setCurl(undefined); }} curlCommand={curl} />}
    </div>
  );
}

export function ResponseBodyPanel({ source, projectId, isLive = false }: {
  source: PayloadSource;
  projectId?: string | null;
  isLive?: boolean;
}) {
  const { t } = useTranslation();
  const [chunksOpen, setChunksOpen] = useState(false);
  const [view, setView] = useState<string>();
  const { responseBody: body, responseChunks: chunks } = source;
  const parsed = useMemo(() => parseResponsePreview(body, chunks), [body, chunks]);
  const attachments = useMemo(() => responseAttachments(body), [body]);
  const text = Boolean(parsed.content || parsed.reasoning || parsed.toolCalls.length);
  const waiting = source.status === 'processing' || source.status === 'pending';
  const media = !('errorMessage' in source) && source.status === 'completed' &&
    (source.format === 'openai/audio_speech' || (isVideoRequestFormat(source.format) &&
      ((source.contentSaved && source.contentStorageKey) || getVideoLastFrameURL(body)))) ? source : null;
  const hasChunks = !!chunks?.length;
  const hasBody = hasPayload(body);
  const hasPreview = text || isLive || !!media || attachments.length > 0;
  const label = t(hasChunks && !hasBody ? 'requests.columns.responseChunks' : 'requests.columns.responseBody');
  const prefix = `${filePrefix(source)}-response`;
  const json = hasBody ? body : hasChunks ? chunks : undefined;
  const active = hasPreview && (view !== 'json' || json == null) ? 'preview' : 'json';
  const reason = body?.choices?.[0]?.finish_reason ?? body?.stop_reason ?? body?.candidates?.[0]?.finishReason
    ?? body?.incomplete_details?.reason ?? body?.response?.incomplete_details?.reason;

  return (
    <div className='wivre-detail-payload'>
      {typeof reason === 'string' && /^[a-z0-9_.-]{1,64}$/i.test(reason) && (
        <div className='wivre-response-end'>
          <span>{t('requests.detail.finish')}</span>
          <code>{safeDiagnosticText(reason)}</code>
        </div>
      )}
      <Tabs value={active} onValueChange={setView}>
        <div className='wivre-detail-toolbar'>
          {hasPreview && json != null ? (
            <TabsList aria-label={label}>
              <TabsTrigger value='preview'>{t('requests.detail.tabs.preview')}</TabsTrigger>
              <TabsTrigger value='json'>{t('requests.detail.tabs.json')}</TabsTrigger>
            </TabsList>
          ) : (
            <h3 className='flex items-center gap-2 font-semibold'><FileText aria-hidden className='size-4' />{label}</h3>
          )}
          <DetailActions label={label} value={json} filename={`${prefix}-${hasBody ? 'body' : 'chunks'}.json`}
            copyValue={active === 'preview' && text ? () => responsePreviewText(parsed) : undefined}>
            {hasChunks && (
              <Button variant='outline' size='sm' onClick={() => setChunksOpen(true)} data-testid='request-show-chunks'>
                <Layers aria-hidden />{t('requests.columns.responseChunks')} <span className='tabular-nums'>{chunks.length}</span>
              </Button>
            )}
          </DetailActions>
        </div>
        <TabsContent value='preview' className='space-y-3'>
          {media && <RequestDetailMedia key={`${media.id}-${media.contentStorageKey ?? ''}`} request={media} projectId={projectId} />}
          {(text || isLive) && <ResponseFlow parsed={parsed} isLive={isLive} reasoningDurationMs={source.metricsReasoningDurationMs} />}
          {attachments.map((item, index) => <ConversationMedia key={index} media={item} />)}
        </TabsContent>
        <TabsContent value='json'>
          {json != null ? <RequestJsonBody data={json} /> : (
            <div className='text-muted-foreground flex items-center justify-center gap-2 py-8 text-sm' role='status'>
              {waiting && <LoaderCircle aria-hidden className='size-4 animate-spin' />}
              {t(waiting ? 'common.loading' : 'requests.detail.noResponse')}
            </div>
          )}
        </TabsContent>
      </Tabs>
      <Headers source={source} kind='response' />
      {hasChunks && <ChunksDialog open={chunksOpen} onOpenChange={setChunksOpen} chunks={chunks}
        isLive={isLive} filenamePrefix={prefix} />}
    </div>
  );
}
