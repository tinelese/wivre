'use client';

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { AlertCircle, Check, ChevronDown, Info, Pencil, Plus, RotateCcw, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { usePermissions } from '@/hooks/usePermissions';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Switch } from '@/components/ui/switch';
import { AutoCompleteSelect } from '@/components/auto-complete-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { displayEndpointBase, endpointInventory, type EndpointRow } from '../data/endpoint-inventory';
import { EndpointInventory } from './endpoint-inventory';
import { isChannelToolFormat, isSuccessfulProtocolProbe, suggestedToolFormats, type ChannelToolInfo } from '../data/channel-tools';
import { useProbeJob } from '../data/use-probe-job';
import { useUpdateChannelSettings } from '../data/channels';
import {
  setResponsesTransport,
  getAvailableProtocolFormats,
  getModelProtocolValidationFormats,
  getCodexResponsesWebSocketState,
  responsesSocketPreview,
  getConfigurableApiFormatsForChannelType,
  isResponsesFamilyFormat,
  resolveResponsesFormat,
  toHttpBaseURL,
  translateLegacyCodexModelProtocols,
} from '../data/protocol-options';
import { isRelayProtocol } from '../data/relay-protocols';
import {
  Channel,
  ChannelEndpoint,
  DetectedChannelEndpoint,
  ModelProtocol,
  channelEndpointSchema,
  configurableChannelEndpointApiFormatSchema,
} from '../data/schema';
import { getRealtimeDefaultEndpoint, hasLegacyRealtimeEndpoints, isRealtimeProtocol } from '../data/channel-realtime';
import { ChannelToolsPanel } from './channel-tools';

interface Props {
  channel: Channel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Include persisted formats supported by the gateway that have no channel
// provider picker entry, including compact Responses and legacy Completions.
const ALLOWED_API_FORMATS = [
  ...configurableChannelEndpointApiFormatSchema.options, 'openai/search', 'openai/completions', 'openai/responses_compact', 'openai/video',
] as const;
const OPENAI_RESPONSES = 'openai/responses';
const OPENAI_RESPONSES_WEBSOCKET = 'openai/responses-ws';
// WebSocket Responses endpoints are valid persisted endpoints, but they are not
// offered as custom endpoints: Codex manages them with its WebSocket checkbox.
const RECOGNIZED_API_FORMATS: readonly string[] = [...ALLOWED_API_FORMATS, OPENAI_RESPONSES_WEBSOCKET];

// Codex saves canonical Responses endpoints, so legacy WebSocket-only restrictions
// are edited in their WebSocket identity (mirrors the backend legacy mapping).
function getInitialModelProtocols(channel: Pick<Channel, 'type' | 'baseURL' | 'endpoints' | 'settings'>): ModelProtocol[] {
  const protocols = channel.settings?.modelProtocols ?? [];
  return (channel.type === 'codex' && translateLegacyCodexModelProtocols(channel, protocols)) || protocols;
}

function ProtocolFormatMultiSelect({
  formats,
  selectedFormats,
  onToggle,
  placeholder,
  portalContainer,
}: {
  formats: string[];
  selectedFormats: string[];
  onToggle: (format: string) => void;
  placeholder: string;
  portalContainer?: HTMLElement | null;
}) {
  const [open, setOpen] = useState(false);
  const displayText = selectedFormats.length > 0 ? selectedFormats.join(', ') : placeholder;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type='button' variant='outline' className='h-10 w-full min-w-0 justify-between font-normal'>
          <span className={selectedFormats.length > 0 ? 'truncate font-mono text-xs' : 'text-muted-foreground truncate text-xs'}>
            {displayText}
          </span>
          <ChevronDown className='ml-2 h-4 w-4 shrink-0 opacity-50' />
        </Button>
      </PopoverTrigger>
      <PopoverContent container={portalContainer} className='w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-2rem)] p-1' align='start'>
        {formats.length === 0 ? (
          <div className='text-muted-foreground px-2 py-3 text-center text-xs'>{placeholder}</div>
        ) : (
          <div className='max-h-56 overflow-y-auto'>
            {formats.map((format) => {
              const checked = selectedFormats.includes(format);
              return (
                <label
                  key={format}
                  className='hover:bg-accent flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-left text-xs'
                >
                  <Checkbox checked={checked} onCheckedChange={() => onToggle(format)} />
                  <span className='font-mono break-all'>{format}</span>
                </label>
              );
            })}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function ChannelsEndpointsDialog({ channel, open, onOpenChange }: Props) {
  const { t } = useTranslation();
  const { hasSystemScope } = usePermissions();
  const canManage = hasSystemScope('read_channels') && hasSystemScope('write_channels');
  const [initialChannel, setInitialChannel] = useState(channel);
  const updateChannelSettings = useUpdateChannelSettings(initialChannel);
  const { job } = useProbeJob(channel);
  const probing = !!job;
  const [dialogContentElement, setDialogContentElement] = useState<HTMLDivElement | null>(null);
  const wasOpenRef = useRef(false);

  const isCodexChannel = channel.type === 'codex';
  const realtimeDefaultEndpoint = useMemo(() => getRealtimeDefaultEndpoint(channel.settings?.realtime), [channel.settings?.realtime]);
  // Codex Responses defaults are projected by the WebSocket checkbox, so only the
  // remaining built-in defaults are listed and validated as defaults.
  const defaultEndpoints = useMemo(() => {
    if (realtimeDefaultEndpoint) return [realtimeDefaultEndpoint];
    const defaults = channel.defaultEndpoints ?? [];
    return channel.type === 'codex' ? defaults.filter((ep) => !isResponsesFamilyFormat(ep.apiFormat)) : defaults;
  }, [channel.defaultEndpoints, channel.type, realtimeDefaultEndpoint]);

  const [endpoints, setEndpoints] = useState<ChannelEndpoint[]>(() => channel.endpoints ?? []);
  const legacyRealtimeEndpoints = hasLegacyRealtimeEndpoints(channel.endpoints ?? []);
  const [tab, setTab] = useState('routes');
  const [editor, setEditor] = useState<{ format?: string; endpoint: ChannelEndpoint } | null>(null);
  const [modelProtocols, setModelProtocols] = useState<ModelProtocol[]>(() => getInitialModelProtocols(channel));
  const [newProtocolModel, setNewProtocolModel] = useState('');
  const [newProtocolFormats, setNewProtocolFormats] = useState<string[]>([]);
  const [editingProtocolModel, setEditingProtocolModel] = useState<string | null>(null);
  const [blockedEndpointRemoval, setBlockedEndpointRemoval] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const initialCodexResponses = useMemo(() => getCodexResponsesWebSocketState(channel), [channel]);
  const [codexResponsesWebSocket, setCodexResponsesWebSocket] = useState(initialCodexResponses.enabled);
  const [preferResponsesWebSocket, setPreferResponsesWebSocket] = useState<boolean>();

  const supportedModelOptions = useMemo(
    () =>
      Array.from(new Set([...channel.supportedModels, ...modelProtocols.map((mp) => mp.model)])).map((model) => ({
        value: model,
        label: model,
      })),
    [channel.supportedModels, modelProtocols]
  );

  const availableModelOptions = useMemo(() => {
    const configuredModels = new Set(modelProtocols.filter((mp) => mp.model !== editingProtocolModel).map((mp) => mp.model));
    return supportedModelOptions.filter((option) => !configuredModels.has(option.value));
  }, [editingProtocolModel, modelProtocols, supportedModelOptions]);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) {
      return;
    }

    setInitialChannel(channel);
    setEndpoints(channel.endpoints ?? []);
    setCodexResponsesWebSocket(initialCodexResponses.enabled);
    setPreferResponsesWebSocket(undefined);
    setEditor(null);
    setTab('routes');
    setModelProtocols(getInitialModelProtocols(channel));
    setNewProtocolModel('');
    setNewProtocolFormats([]);
    setEditingProtocolModel(null);
    setBlockedEndpointRemoval(null);
    setError(null);
  }, [open, channel, initialCodexResponses.enabled]);

  const configurableFormats = useMemo(
    () => getConfigurableApiFormatsForChannelType(channel.type, ALLOWED_API_FORMATS),
    [channel.type]
  );

  // Project the transport selector without rewriting legacy data on an unrelated edit.
  const transportChanged = isCodexChannel && codexResponsesWebSocket !== initialCodexResponses.enabled;
  const savedEndpoints = useMemo(() => {
    if (!isCodexChannel) return endpoints;
    const routes = setResponsesTransport(endpoints, channel.baseURL, codexResponsesWebSocket);
    return initialCodexResponses.webSocketOnly && !transportChanged
      ? routes.filter(ep => ep.apiFormat !== OPENAI_RESPONSES) : routes;
  }, [isCodexChannel, endpoints, channel.baseURL, codexResponsesWebSocket, initialCodexResponses.webSocketOnly, transportChanged]);
  const codexWebSocketURL = isCodexChannel && codexResponsesWebSocket
    ? responsesSocketPreview(channel.baseURL, endpoints) : undefined;
  const draftChannel = useMemo(() => ({
    ...channel,
    baseURL: transportChanged ? toHttpBaseURL(channel.baseURL) : channel.baseURL,
    defaultEndpoints: transportChanged ? defaultEndpoints : channel.defaultEndpoints,
    endpoints: transportChanged ? savedEndpoints : endpoints,
  }), [channel, transportChanged, defaultEndpoints, savedEndpoints, endpoints]);
  const rows = useMemo(() => endpointInventory(draftChannel), [draftChannel]);
  // A legacy Responses row may use the HTTP name for a WebSocket. Keep
  // both identities reserved when staging a new endpoint.
  const availableApiFormats = configurableFormats.filter(format =>
    !rows.some(row => row.endpoint.apiFormat === format) && !endpoints.some(ep => ep.apiFormat === format));
  const stale = initialChannel.updatedAt !== channel.updatedAt;
  const dirty = transportChanged
    || JSON.stringify(endpoints) !== JSON.stringify(initialChannel.endpoints ?? [])
    || JSON.stringify(modelProtocols) !== JSON.stringify(getInitialModelProtocols(initialChannel))
    || (preferResponsesWebSocket !== undefined && preferResponsesWebSocket !== (initialChannel.settings?.preferResponsesWebSocket ?? false));
  const editing = !!editor || !!newProtocolModel || newProtocolFormats.length > 0 || !!editingProtocolModel;
  const writable = canManage && !stale && !legacyRealtimeEndpoints && !updateChannelSettings.isPending;
  const canStage = writable && !probing && !editing && !realtimeDefaultEndpoint;

  function openEditor(row?: EndpointRow) {
    setError(null);
    const format = row?.endpoint.apiFormat;
    // Resolve by format, not by a projected index. Codex may insert a pair
    // of Responses entries ahead of this row when switching transport.
    const stored = endpoints.find(ep => ep.apiFormat === format);
    setEditor({ format, endpoint: stored ?? { apiFormat: format ?? '' } });
    setTab('routes');
  }

  function applyEndpoint(event: React.FormEvent) {
    event.preventDefault();
    if (!editor || !writable) return;
    const { apiFormat } = editor.endpoint;
    const baseURL = editor.endpoint.baseURL?.trim() || undefined;
    const path = editor.endpoint.path?.trim() || undefined;
    if (!configurableFormats.includes(apiFormat) || isRealtimeProtocol(apiFormat)) {
      setError(t('channels.endpoints.invalidApiFormat'));
      return;
    }
    if (path && (!path.startsWith('/') || path.startsWith('//') || /\s/.test(path))) {
      setError(t('channels.endpoints.inventory.invalidPath'));
      return;
    }
    const parsed = channelEndpointSchema.safeParse({ ...editor.endpoint, baseURL, path });
    if (!parsed.success || baseURL && !/^https?:\/\//i.test(baseURL)) {
      setError(t('channels.endpoints.invalidBaseURL'));
      return;
    }
    const index = endpoints.findIndex(ep => ep.apiFormat === apiFormat);
    if (editor.format && (endpoints[index]?.baseURL || undefined) === baseURL && (endpoints[index]?.path || undefined) === path) {
      setError(null);
      setEditor(null);
      return;
    }
    if (index !== -1 && !editor.format) {
      setError(t('channels.endpoints.duplicateError'));
      return;
    }
    setEndpoints(previous => index < 0 ? [...previous, parsed.data]
      : previous.map((ep, position) => position === index ? parsed.data : ep));
    setError(null);
    setEditor(null);
  }

  function handleRequestRemoveEndpoint(row: EndpointRow) {
    const { apiFormat } = row.endpoint;
    if (row.source !== 'override' && modelProtocols.some(mp => mp.enabled !== false && mp.apiFormats.includes(apiFormat))) {
      setBlockedEndpointRemoval(apiFormat);
      return;
    }
    setEndpoints(previous => previous.filter(endpoint =>
      resolveResponsesFormat(endpoint, channel.baseURL) !== apiFormat));
    setError(null);
  }

  // Disabling WebSocket follows the endpoint removal rule: enabled restrictions
  // that still use it must be edited first.
  const handleCodexWebSocketChange = useCallback(
    (checked: boolean) => {
      if (!checked && modelProtocols.some((mp) => mp.enabled !== false && mp.apiFormats.includes(OPENAI_RESPONSES_WEBSOCKET))) {
        setBlockedEndpointRemoval(OPENAI_RESPONSES_WEBSOCKET);
        return;
      }
      setCodexResponsesWebSocket(checked);
    },
    [modelProtocols]
  );

  function stageFormat(apiFormat: string) {
    if (!canStage || !availableApiFormats.includes(apiFormat)) return;
    setEndpoints(previous => previous.some(ep => ep.apiFormat === apiFormat)
      ? previous : [...previous, channelEndpointSchema.parse({ apiFormat })]);
    setError(null);
  }

  // The HTTP detector cannot attest to WebSocket transport. A successful
  // check is only a suggestion, never a write or an override of an existing row.
  function protocolResults(results: DetectedChannelEndpoint[]) {
    const additions = results.filter(result =>
      isSuccessfulProtocolProbe(result) && isRelayProtocol(result.apiFormat) && availableApiFormats.includes(result.apiFormat)
      && !channel.endpoints?.some(endpoint => endpoint.apiFormat === result.apiFormat));
    if (!canStage || !additions.length) return null;
    return (
      <div className='endpoint-suggestions' data-testid='add-detected-protocols'>
        <p>{t('probe.scope.adopt')}</p>
        {additions.map(result => (
          <Button key={result.apiFormat} type='button' size='sm' variant='outline' data-testid={'adopt-protocol-' + result.apiFormat}
            onClick={() => stageFormat(result.apiFormat)}>
            <Plus aria-hidden />{result.apiFormat}
          </Button>
        ))}
      </div>
    );
  }

  function toolSuggestions(tools: ChannelToolInfo[]) {
    if (!canStage) return null;
    const additions = suggestedToolFormats(tools, new Set(availableApiFormats), channel);
    if (!additions.length) return null;
    return (
      <div className='endpoint-suggestions' data-testid='tool-suggestions'>
        <p>{t('probe.addToolHint')}</p>
        {additions.map(apiFormat => (
          <Button key={apiFormat} type='button' size='sm' variant='outline' data-testid={'adopt-tool-' + apiFormat}
            onClick={() => stageFormat(apiFormat)}>
            <Plus aria-hidden />{apiFormat}
          </Button>
        ))}
      </div>
    );
  }

  // Ordinary model rules remain editable while Realtime is enabled.
  const availableProtocolFormats = useMemo(
    () => getAvailableProtocolFormats([], rows.map(row => row.endpoint)),
    [rows]
  );
  const canPreferResponsesWebSocket =
    availableProtocolFormats.includes(OPENAI_RESPONSES) && availableProtocolFormats.includes(OPENAI_RESPONSES_WEBSOCKET);

  const affectedProtocolModels = useMemo(
    () =>
      blockedEndpointRemoval && !defaultEndpoints.some((ep) => ep.apiFormat === blockedEndpointRemoval)
        ? modelProtocols.filter((mp) => mp.enabled !== false && mp.apiFormats.includes(blockedEndpointRemoval)).map((mp) => mp.model)
        : [],
    [blockedEndpointRemoval, defaultEndpoints, modelProtocols]
  );

  useEffect(() => {
    setNewProtocolFormats((prev) => prev.filter((format) => availableProtocolFormats.includes(format)));
  }, [availableProtocolFormats]);

  const handleToggleProtocolFormat = useCallback((format: string) => {
    setNewProtocolFormats((prev) => (prev.includes(format) ? prev.filter((f) => f !== format) : [...prev, format]));
  }, []);

  const handleSaveModelProtocol = useCallback(() => {
    setError(null);

    const model = newProtocolModel.trim();
    if (!model) {
      setError(t('channels.endpoints.modelProtocols.modelRequired'));
      return;
    }

    if (modelProtocols.some((mp) => mp.model === model && mp.model !== editingProtocolModel)) {
      setError(t('channels.endpoints.modelProtocols.duplicateModel'));
      return;
    }

    if (newProtocolFormats.length === 0) {
      setError(t('channels.endpoints.modelProtocols.formatsRequired'));
      return;
    }

    if (editingProtocolModel) {
      setModelProtocols((prev) =>
        prev.map((mp) => (mp.model === editingProtocolModel ? { ...mp, model, apiFormats: [...newProtocolFormats] } : mp))
      );
    } else {
      setModelProtocols((prev) => [...prev, { model, apiFormats: [...newProtocolFormats], enabled: true }]);
    }
    setNewProtocolModel('');
    setNewProtocolFormats([]);
    setEditingProtocolModel(null);
  }, [editingProtocolModel, newProtocolModel, newProtocolFormats, modelProtocols, t]);

  const handleStartEditModelProtocol = useCallback((protocol: ModelProtocol) => {
    setNewProtocolModel(protocol.model);
    setNewProtocolFormats([...protocol.apiFormats]);
    setEditingProtocolModel(protocol.model);
    setError(null);
  }, []);

  const handleCancelEditModelProtocol = useCallback(() => {
    setNewProtocolModel('');
    setNewProtocolFormats([]);
    setEditingProtocolModel(null);
    setError(null);
  }, []);

  const handleRemoveModelProtocol = useCallback(
    (model: string) => {
      setModelProtocols((prev) => prev.filter((mp) => mp.model !== model));
      if (editingProtocolModel === model) {
        setEditingProtocolModel(null);
        setNewProtocolModel('');
        setNewProtocolFormats([]);
      }
      setError(null);
    },
    [editingProtocolModel]
  );

  const handleToggleModelProtocol = useCallback((model: string, enabled: boolean) => {
    setModelProtocols((prev) => prev.map((mp) => (mp.model === model ? { ...mp, enabled } : mp)));
    setError(null);
  }, []);

  const handleSave = useCallback(async () => {
    if (!writable || probing || !dirty || editing) return;
    setError(null);
    if (legacyRealtimeEndpoints || hasLegacyRealtimeEndpoints(savedEndpoints)) {
      setError(t('channels.realtime.legacyEndpoint'));
      return;
    }

    const apiFormats = savedEndpoints.map((ep) => resolveResponsesFormat(ep, draftChannel.baseURL));
    const duplicates = apiFormats.filter((f, i) => apiFormats.indexOf(f) !== i);
    if (duplicates.length > 0) {
      setError(t('channels.endpoints.duplicateError'));
      return;
    }

    const invalidApiFormat = apiFormats.find((format) => !RECOGNIZED_API_FORMATS.includes(format));
    if (invalidApiFormat) {
      setError(t('channels.endpoints.invalidApiFormat'));
      return;
    }

    // Every model protocol must reference an endpoint that exists after this save.
    // The backend validates against resolved endpoints (type defaults + custom), so
    // the check here must include the default endpoints too.
    const modelProtocolValidationDefaults = realtimeDefaultEndpoint && !isCodexChannel ? channel.defaultEndpoints ?? [] : defaultEndpoints;
    const savedFormats = getModelProtocolValidationFormats(modelProtocolValidationDefaults, savedEndpoints, channel.settings?.realtime);
    const invalidProtocolFormat = modelProtocols.find((mp) => mp.enabled !== false && mp.apiFormats.some((f) => !savedFormats.has(f)));
    if (invalidProtocolFormat) {
      setError(t('channels.endpoints.modelProtocols.formatsRequired'));
      return;
    }

    const baseURL = transportChanged ? toHttpBaseURL(channel.baseURL) : channel.baseURL;
    const outgoingEndpoints = transportChanged ? savedEndpoints : endpoints;
    const protocolChanges = transportChanged ||
      JSON.stringify(modelProtocols) !== JSON.stringify(getInitialModelProtocols(initialChannel));

    try {
      // Endpoints and model protocol overrides must be committed together in one
      // update: saving them separately validates each half against the other's
      // stale state (e.g. deleting an endpoint together with the override that
      // references it would be rejected) and a later failure would leave the
      // earlier change half-applied.
      await updateChannelSettings.mutateAsync({
        id: channel.id,
        expectedUpdatedAt: initialChannel.updatedAt,
        input: {
          ...(baseURL !== channel.baseURL ? { baseURL } : {}),
          endpoints: outgoingEndpoints.map((ep) => ({
            apiFormat: ep.apiFormat,
            path: ep.path || undefined,
            baseURL: ep.baseURL || undefined,
            transport: ep.transport || undefined,
            handshakeTimeoutMs: ep.handshakeTimeoutMs ?? undefined,
          })),
        },
        patch: {
          ...(protocolChanges ? { modelProtocols } : {}),
          preferResponsesWebSocket: transportChanged && !codexResponsesWebSocket ? false : preferResponsesWebSocket,
        },
      });

      toast.success(t('channels.messages.updateSuccess'));
      onOpenChange(false);
    } catch {
      // error handled by hook
    }
  }, [
    channel,
    draftChannel.baseURL,
    initialChannel,
    endpoints,
    transportChanged,
    codexResponsesWebSocket,
    writable,
    probing,
    dirty,
    editing,
    defaultEndpoints,
    realtimeDefaultEndpoint,
    isCodexChannel,
    legacyRealtimeEndpoints,
    savedEndpoints,
    modelProtocols,
    preferResponsesWebSocket,
    onOpenChange,
    updateChannelSettings,
    t,
  ]);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent ref={setDialogContentElement} data-testid='channel-endpoint-dialog'
          className='endpoint-dialog flex min-h-0 flex-col gap-3 overflow-hidden p-4 sm:max-w-4xl sm:p-6'>
          <DialogHeader className='shrink-0 gap-1 pr-9 text-start'>
            <DialogTitle>{t('channels.endpoints.title')}</DialogTitle>
            <DialogDescription className='line-clamp-2 break-all'>
              {channel.name} · {displayEndpointBase(draftChannel.baseURL)}
            </DialogDescription>
          </DialogHeader>
          {stale && <p role='alert' className='text-destructive text-sm'>{t('probe.changed')}</p>}
          {legacyRealtimeEndpoints && (
            <div role='alert' className='text-destructive bg-destructive/10 rounded-md p-3 text-sm'>{t('channels.realtime.legacyEndpoint')}</div>
          )}
          <Tabs value={tab} onValueChange={setTab} className='min-h-0 min-w-0 flex-1 gap-3'>
            <TabsList className='grid h-auto w-full shrink-0 grid-cols-3' aria-label={t('channels.endpoints.title')}>
              <TabsTrigger value='routes' data-testid='endpoint-routes'>
                {t('channels.columns.endpointProtocols')} · {rows.length}
              </TabsTrigger>
              <TabsTrigger value='checks' data-testid='endpoint-checks'>
                {t('probe.verify')}{probing && <span aria-hidden>…</span>}
              </TabsTrigger>
              <TabsTrigger value='models' data-testid='endpoint-models'>
                {t('channels.endpoints.inventory.rules')} · {modelProtocols.length}
              </TabsTrigger>
            </TabsList>
            <TabsContent value='routes' className='endpoint-pane'>
              {realtimeDefaultEndpoint && (
                <p className='text-muted-foreground bg-muted/50 rounded-md px-3 py-2 text-xs'>{t('channels.realtime.endpointsInactive')}</p>
              )}
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <p className='text-muted-foreground min-w-0 flex-1 basis-56 text-xs leading-relaxed'>
                  {t('channels.endpoints.inventory.hint')}
                </p>
                {canManage && !editor && (
                  <Button type='button' size='sm' variant='outline' data-testid='endpoint-new'
                    disabled={!writable || editing || !availableApiFormats.length}
                    onClick={() => openEditor()}>
                    <Plus aria-hidden />{t('channels.endpoints.addEndpoint')}
                  </Button>
                )}
              </div>
              {editor && (
                <form className='endpoint-form' onSubmit={applyEndpoint} data-testid='endpoint-editor'>
                  <div className='min-w-0 space-y-1'>
                    <label htmlFor='endpoint-api-format'>{t('channels.endpoints.apiFormat')}</label>
                    {editor.format ? (
                      <code id='endpoint-api-format' className='block py-2 text-xs'>{editor.format}</code>
                    ) : (
                      <Select value={editor.endpoint.apiFormat}
                        onValueChange={apiFormat => setEditor({ ...editor, endpoint: { ...editor.endpoint, apiFormat } })}>
                        <SelectTrigger id='endpoint-api-format' className='w-full' autoFocus>
                          <SelectValue placeholder={t('channels.endpoints.selectFormatFirst')} />
                        </SelectTrigger>
                        <SelectContent>
                          {availableApiFormats.filter(format => !isChannelToolFormat(format)).map(format => (
                            <SelectItem key={format} value={format}>{format}</SelectItem>
                          ))}
                          {availableApiFormats.some(isChannelToolFormat) && (
                            <SelectGroup>
                              <SelectLabel>{t('channels.standaloneTools.title')}</SelectLabel>
                              {availableApiFormats.filter(isChannelToolFormat).map(format => (
                                <SelectItem key={format} value={format}>{format}</SelectItem>
                              ))}
                            </SelectGroup>
                          )}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className='min-w-0 space-y-1'>
                    <label htmlFor='endpoint-base-url'>{t('channels.endpoints.baseURL')}</label>
                    <Input id='endpoint-base-url' autoFocus={!!editor.format} autoComplete='off' spellCheck={false}
                      placeholder={t('channels.endpoints.baseURLPlaceholder')}
                      value={editor.endpoint.baseURL ?? ''}
                      onChange={event => setEditor({ ...editor, endpoint: { ...editor.endpoint, baseURL: event.target.value } })}
                      aria-describedby='endpoint-base-url-hint' />
                    <p id='endpoint-base-url-hint'>{t('channels.endpoints.baseURLHint')}</p>
                  </div>
                  <div className='min-w-0 space-y-1'>
                    <label htmlFor='endpoint-path'>{t('channels.endpoints.path')}</label>
                    <Input id='endpoint-path' autoComplete='off' spellCheck={false}
                      placeholder={t('channels.endpoints.pathPlaceholder')}
                      value={editor.endpoint.path ?? ''}
                      onChange={event => setEditor({ ...editor, endpoint: { ...editor.endpoint, path: event.target.value } })}
                      aria-describedby='endpoint-path-hint' />
                    <p id='endpoint-path-hint'>{t('channels.endpoints.pathHint')}</p>
                  </div>
                  <div className='col-span-full flex flex-wrap justify-end gap-2'>
                    <Button type='button' variant='outline' size='sm' onClick={() => { setEditor(null); setError(null); }}>
                      {t('common.buttons.cancel')}
                    </Button>
                    <Button type='submit' size='sm' disabled={!editor.endpoint.apiFormat || !writable} data-testid='endpoint-stage'>
                      <Check aria-hidden />{t('channels.endpoints.inventory.apply')}
                    </Button>
                  </div>
                </form>
              )}
              <fieldset disabled={!writable || editing} className='min-w-0 space-y-3'>
                {isCodexChannel && (
                  <div className='space-y-3'>
                    <label className='text-sm font-medium'>{t('channels.dialogs.fields.apiFormat.label')}</label>
                    <div className='space-y-1 rounded-lg border px-3 py-2.5'>
                      <div className='flex min-h-8 flex-wrap items-center justify-between gap-4'>
                        <span className='flex flex-wrap items-center gap-2 text-sm'>
                          {t('channels.dialogs.fields.apiFormat.formats.openai/responses')}
                        </span>
                        <label className='flex cursor-pointer items-center gap-2 text-sm'>
                          <Checkbox
                            checked={codexResponsesWebSocket}
                            onCheckedChange={(checked) => handleCodexWebSocketChange(checked === true)}
                            data-testid='codex-endpoints-websocket-checkbox'
                          />
                          <span>{t('channels.dialogs.fields.apiFormat.codexWebSocket.label')}</span>
                        </label>
                      </div>
                      {codexWebSocketURL && (
                        <p className='text-muted-foreground text-xs break-all' data-testid='codex-endpoints-websocket-url'>
                          {t('channels.dialogs.fields.apiFormat.codexWebSocket.derivedURL', { url: codexWebSocketURL })}
                        </p>
                      )}
                      {initialCodexResponses.webSocketOnly && !transportChanged && (
                        <p className='text-muted-foreground text-xs' data-testid='codex-endpoints-websocket-upgrade-note'>
                          {t('channels.editor.socketOnly')}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {canPreferResponsesWebSocket && (
                  <div className='flex items-center justify-between gap-4 py-2'>
                    <div className='flex items-center gap-2 text-sm'>
                      {t('channels.endpoints.preferResponsesWebSocket.label')}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button type='button' className='text-muted-foreground' aria-label={t('channels.endpoints.preferResponsesWebSocket.label')}><Info className='h-3.5 w-3.5' /></button>
                        </TooltipTrigger>
                        <TooltipContent className='max-w-72 leading-relaxed text-wrap'>{t('channels.endpoints.preferResponsesWebSocket.description')}</TooltipContent>
                      </Tooltip>
                    </div>
                    <Switch aria-label={t('channels.endpoints.preferResponsesWebSocket.label')} checked={preferResponsesWebSocket ?? channel.settings?.preferResponsesWebSocket ?? false} onCheckedChange={setPreferResponsesWebSocket} />
                  </div>
                )}

                {/* Default endpoints */}
                <EndpointInventory channel={draftChannel} rows={rows} actions={row => {
                  const { apiFormat } = row.endpoint;
                  const managed = isCodexChannel && isResponsesFamilyFormat(apiFormat);
                  const editable = configurableFormats.includes(apiFormat);
                  const removable = row.source === 'override' || row.source === 'custom';
                  if (!canManage || managed || (!editable && !removable)) {
                    return <span className='text-muted-foreground text-xs'>{t('channels.endpoints.readOnly')}</span>;
                  }
                  const edit = t('channels.endpoints.editEndpoint', { apiFormat });
                  const remove = t(row.source === 'override' ? 'channels.endpoints.inventory.restore' : 'channels.endpoints.removeEndpoint', { apiFormat });
                  return (
                    <>
                      {removable && !RECOGNIZED_API_FORMATS.includes(apiFormat) && (
                        <Badge variant='destructive'>{t('channels.endpoints.unsupportedBadge')}</Badge>
                      )}
                      {editable && (
                        <Button type='button' variant='ghost' size='icon' aria-label={edit} title={edit}
                          data-testid={'edit-endpoint-' + apiFormat} onClick={() => openEditor(row)}>
                          <Pencil aria-hidden />
                        </Button>
                      )}
                      {removable && (
                        <Button type='button' variant='ghost' size='icon' aria-label={remove} title={remove}
                          className='hover:text-destructive' data-testid={'remove-endpoint-' + apiFormat}
                          onClick={() => handleRequestRemoveEndpoint(row)}>
                          {row.source === 'override' ? <RotateCcw aria-hidden /> : <X aria-hidden />}
                        </Button>
                      )}
                    </>
                  );
                }} />
              </fieldset>
            </TabsContent>
            <TabsContent value='checks' className='endpoint-pane' forceMount hidden={tab !== 'checks'}>
              {(dirty || editing) && <p className='bg-muted rounded-lg p-3 text-sm' role='status'>{t('channels.endpoints.inventory.saveFirst')}</p>}
              {open && <ChannelToolsPanel channel={channel} locked={!writable || editing || dirty}
                protocols={protocolResults} suggestions={toolSuggestions} />}
            </TabsContent>
            <TabsContent value='models' className='endpoint-pane'>
              <fieldset disabled={!writable || !!editor} className='min-w-0'>
                {/* Model protocol overrides */}
                <div className='space-y-3'>
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <h3 className='text-sm font-medium'>{t('channels.endpoints.modelProtocols.title')}</h3>
                    {modelProtocols.length > 0 && (
                      <span className='text-muted-foreground text-xs'>
                        {t('channels.endpoints.modelProtocols.count', { count: modelProtocols.length })}
                      </span>
                    )}
                  </div>
                  <p className='text-muted-foreground text-xs'>{t('channels.endpoints.modelProtocols.description')}</p>

                  <div className='endpoint-model-form'>
                    <div className='min-w-0'>
                      <AutoCompleteSelect
                        selectedValue={newProtocolModel}
                        onSelectedValueChange={setNewProtocolModel}
                        items={availableModelOptions}
                        placeholder={t('channels.endpoints.modelProtocols.modelPlaceholder')}
                        emptyMessage={t(
                          availableModelOptions.length === 0 && supportedModelOptions.length > 0
                            ? 'channels.endpoints.modelProtocols.allModelsConfigured'
                            : 'channels.endpoints.modelProtocols.noModelsAvailable'
                        )}
                        portalContainer={dialogContentElement}
                      />
                    </div>
                    <div className='min-w-0'>
                      <ProtocolFormatMultiSelect
                        formats={availableProtocolFormats}
                        selectedFormats={newProtocolFormats}
                        onToggle={handleToggleProtocolFormat}
                        placeholder={t('channels.endpoints.modelProtocols.formatsPlaceholder')}
                        portalContainer={dialogContentElement}
                      />
                    </div>
                    <div className='flex items-center gap-2 justify-self-end'>
                      <Button
                        type='button'
                        variant='default'
                        size='icon'
                        onClick={handleSaveModelProtocol}
                        disabled={!newProtocolModel || newProtocolFormats.length === 0 || availableModelOptions.length === 0}
                        className='shrink-0'
                        aria-label={t(
                          editingProtocolModel ? 'channels.endpoints.modelProtocols.save' : 'channels.endpoints.modelProtocols.add'
                        )}
                      >
                        {editingProtocolModel ? <Check className='h-4 w-4' /> : <Plus className='h-4 w-4' />}
                      </Button>
                      {(editingProtocolModel || newProtocolModel || newProtocolFormats.length > 0) && (
                        <Button
                          type='button'
                          variant='ghost'
                          size='icon'
                          onClick={handleCancelEditModelProtocol}
                          className='shrink-0'
                          aria-label={t('channels.endpoints.modelProtocols.cancelEdit')}
                        >
                          <X className='h-4 w-4' />
                        </Button>
                      )}
                    </div>
                  </div>

                  {modelProtocols.length === 0 ? (
                    <div className='text-muted-foreground rounded-lg border border-dashed p-3 text-center text-xs'>
                      {t('channels.endpoints.modelProtocols.empty')}
                    </div>
                  ) : (
                    <div className='divide-y rounded-lg border'>
                      {modelProtocols.map((mp) => (
                        <div
                          key={mp.model}
                          className={`endpoint-model-row flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm ${mp.enabled !== false ? '' : 'bg-muted/30 opacity-70'}`}
                        >
                          <div className='flex min-w-0 items-center gap-2'>
                            <Switch
                              checked={mp.enabled !== false}
                              onCheckedChange={(checked) => handleToggleModelProtocol(mp.model, checked)}
                              aria-label={t('channels.endpoints.modelProtocols.toggle', { model: mp.model })}
                            />
                            <span className='font-mono text-xs break-all'>{mp.model}</span>
                          </div>
                          <div className='flex min-w-0 flex-1 basis-56 flex-wrap items-center justify-end gap-1.5'>
                            {mp.apiFormats.map((format) => (
                              <Badge key={format} variant='secondary' className='font-mono text-xs'>
                                {format}
                              </Badge>
                            ))}
                            <Button
                              type='button'
                              variant='ghost'
                              size='sm'
                              className='hover:bg-accent h-7 w-7 p-0'
                              disabled={editing}
                              onClick={() => handleStartEditModelProtocol(mp)}
                              aria-label={t('channels.endpoints.modelProtocols.edit', { model: mp.model })}
                            >
                              <Pencil className='h-3.5 w-3.5' />
                            </Button>
                            <Button
                              type='button'
                              variant='ghost'
                              size='sm'
                              className='hover:text-destructive hover:bg-destructive/10 h-7 w-7 p-0'
                              onClick={() => handleRemoveModelProtocol(mp.model)}
                              aria-label={t('channels.endpoints.modelProtocols.remove', { model: mp.model })}
                            >
                              <X className='h-3.5 w-3.5' />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </fieldset>
            </TabsContent>
          </Tabs>
          {error && (
            <div className='text-destructive bg-destructive/10 flex items-center gap-2 rounded-md px-3 py-2 text-sm' role='alert'>
              <AlertCircle className='h-4 w-4 shrink-0' />
              <span>{error}</span>
            </div>
          )}
          <DialogFooter pinned divided layout='inline' className='items-center justify-end'>
            {editing && <button type='button' className='mr-auto min-w-0 text-start text-xs underline' onClick={() => setTab(editor ? 'routes' : 'models')}>
              {t('channels.endpoints.inventory.finish')}
            </button>}
            {!editing && dirty && <span className='text-muted-foreground mr-auto text-xs' role='status'>
              {t('channels.endpoints.inventory.draft')}
            </span>}
            <Button type='button' variant='outline' onClick={() => onOpenChange(false)}>
              {t(dirty || editing ? 'common.buttons.cancel' : 'common.buttons.close')}
            </Button>
            <Button type='button' data-testid='save-endpoints' onClick={handleSave}
              disabled={!writable || probing || !dirty || editing}>
              {updateChannelSettings.isPending ? t('common.buttons.saving') : t('common.buttons.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={blockedEndpointRemoval !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setBlockedEndpointRemoval(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader className='text-left'>
            <AlertDialogTitle>{t('channels.endpoints.removeEndpointBlockedTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('channels.endpoints.removeEndpointBlockedDescription', {
                apiFormat: blockedEndpointRemoval ?? '',
                count: affectedProtocolModels.length,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {affectedProtocolModels.length > 0 && (
            <div className='flex flex-wrap gap-1 rounded-md border px-3 py-2'>
              {affectedProtocolModels.map((model) => (
                <Badge key={model} variant='secondary' className='font-mono text-xs'>
                  {model}
                </Badge>
              ))}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.buttons.close')}</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
