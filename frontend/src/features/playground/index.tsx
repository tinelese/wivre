import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from '@tanstack/react-router';
import { IconTrash, IconRefresh } from '@tabler/icons-react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type ChatStatus, type FileUIPart } from 'ai';
import { ImagePlus, ArrowUp, FlaskConical, SlidersHorizontal, Square, RefreshCcw, Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import { useSelectedProjectId } from '@/stores/projectStore';
import { appPath } from '@/lib/app-path';
import { ensureFreshAccessToken } from '@/lib/auth-session';
import { copyTextToClipboard } from '@/lib/clipboard';
import { cn } from '@/lib/utils';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { FilterOption, SegmentedFilter } from '@/components/ui/segmented-filter';
import { Textarea } from '@/components/ui/textarea';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Actions, Action } from '@/components/ai-elements/actions';
import { Conversation, ConversationContent, ConversationEmptyState, ConversationScrollButton } from '@/components/ai-elements/conversation';
import { Loader } from '@/components/ai-elements/loader';
import { Message, MessageContent } from '@/components/ai-elements/message';
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputSubmit,
  PromptInputButton,
  PromptInputHeader,
  PromptInputAttachments,
  PromptInputAttachment,
  usePromptInputAttachments,
} from '@/components/ai-elements/prompt-input';
import { Reasoning, ReasoningTrigger, ReasoningContent } from '@/components/ai-elements/reasoning';
import { Response as UIResponse } from '@/components/ai-elements/response';
import { AutoCompleteSelect } from '@/components/auto-complete-select';
import { useAllChannelSummarys } from '@/features/channels/data/channels';
import { useQueryModels } from '@/features/models/data/models';
import { PromptLibrary } from './prompt-library';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import './playground.css';
import { readSelection, resolveSelection, writeSelection, type PlaygroundModelSource } from './selection';

function PlaygroundImageButton() {
  const { t } = useTranslation();
  const attachments = usePromptInputAttachments();

  return (
    <PromptInputButton
      aria-label={t('playground.chat.addImage')}
      className='wivre-composer-file'
      title={t('playground.chat.addImage')}
      onClick={() => attachments.openFileDialog()}
    >
      <ImagePlus className='size-4' />
    </PromptInputButton>
  );
}

function PlaygroundAttachments() {
  const attachments = usePromptInputAttachments();

  if (attachments.files.length === 0) {
    return null;
  }

  return (
    <PromptInputHeader>
      <PromptInputAttachments>{(attachment) => <PromptInputAttachment data={attachment} />}</PromptInputAttachments>
    </PromptInputHeader>
  );
}

function PlaygroundSubmit({ input, status, onStop, ready }: {
  input: string;
  status: ChatStatus;
  onStop: () => void;
  ready: boolean;
}) {
  const { t } = useTranslation();
  const attachments = usePromptInputAttachments();
  const hasInput = input.trim().length > 0 || attachments.files.length > 0;
  const busy = status === 'submitted' || status === 'streaming';
  const label = t(busy ? 'playground.chat.stop' : 'playground.chat.send');
  return (
    <PromptInputSubmit
      className='wivre-composer-send'
      aria-label={label}
      title={label}
      data-testid='playground-send'
      status={status}
      disabled={!busy && (!ready || !hasInput)}
      onClick={(event) => {
        if (busy) {
          event.preventDefault();
          onStop();
        }
      }}
    >
      {busy ? <Square aria-hidden /> : <ArrowUp aria-hidden />}
    </PromptInputSubmit>
  );
}

export default function Playground() {
  const selectedProjectId = useSelectedProjectId();
  const userId = useAuthStore((state) => state.auth.user?.id ?? null);
  // The chat, draft, attachments and settings belong to this user and project.
  return <PlaygroundSession key={JSON.stringify([userId, selectedProjectId])} selectedProjectId={selectedProjectId} userId={userId} />;
}

function PlaygroundSession({ selectedProjectId, userId }: { selectedProjectId: string | null; userId: string | null }) {
  const { t } = useTranslation();
  const workbench = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const { checkRouteAccess } = useRoutePermissions();
  const [libraryOpen, setLibraryOpen] = useState(false);
  const canReadPrompts = !!selectedProjectId && checkRouteAccess('/project/prompts').hasAccess;
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    const node = workbench.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const narrow = entry.contentRect.width < 50 * parseFloat(getComputedStyle(document.documentElement).fontSize);
      setCompact(narrow);
      if (!narrow) setSettingsOpen(false);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const [selectionState, setSelectionState] = useState(() => ({
    projectId: selectedProjectId,
    ...readSelection(selectedProjectId, userId),
    ready: false,
  }));
  // Reset during render so a project switch never renders or saves the prior project's choice.
  const selection =
    selectionState.projectId === selectedProjectId
      ? selectionState
      : { projectId: selectedProjectId, ...readSelection(selectedProjectId, userId), ready: false };
  if (selectionState.projectId !== selectedProjectId) setSelectionState(selection);
  const { modelSource, selectedChannel, model } = selection;
  const setModel = (nextModel: string) => setSelectionState((current) => ({ ...current, model: nextModel }));
  const [temperature, setTemperature] = useState(0.6);
  const [sendTemperature, setSendTemperature] = useState(true);
  const [maxTokenInput, setMaxTokenInput] = useState('4096');
  const maxTokens = Number(maxTokenInput);
  const validLimit = Number.isSafeInteger(maxTokens) && maxTokens > 0;
  const [systemPrompt, setSystemPrompt] = useState(t('playground.settings.defaultSystemPrompt'));

  // useRef hooks for direct access to current values
  const modelRef = useRef(model);
  const temperatureRef = useRef<number | undefined>(temperature);
  const maxTokensRef = useRef(maxTokens);
  const systemPromptRef = useRef(systemPrompt);
  const selectedChannelRef = useRef(selectedChannel);
  const modelSourceRef = useRef(modelSource);

  // Keep refs synchronized with state
  useEffect(() => {
    modelRef.current = model;
  }, [model]);

  useEffect(() => {
    temperatureRef.current = sendTemperature ? temperature : undefined;
  }, [temperature, sendTemperature]);

  useEffect(() => {
    maxTokensRef.current = maxTokens;
  }, [maxTokens]);

  useEffect(() => {
    systemPromptRef.current = systemPrompt;
  }, [systemPrompt]);

  useEffect(() => {
    selectedChannelRef.current = selectedChannel;
  }, [selectedChannel]);

  useEffect(() => {
    modelSourceRef.current = modelSource;
  }, [modelSource]);

  const { accessToken } = useAuthStore((state) => state.auth);
  const { user, hasSystemScope } = usePermissions();
  const canUseModelGateway = hasSystemScope('read_channels');

  // 获取 channels 数据
  const { data: channelsData, isLoading: channelsLoading } = useAllChannelSummarys(selectedProjectId);
  const isModelGatewaySource = modelSource === 'model_gateway';
  const { data: modelsData, isLoading: modelsLoading } = useQueryModels(
    {
      first: 10000,
      orderBy: { field: 'NAME', direction: 'ASC' },
      where: {
        statusIn: ['enabled'],
        typeIn: ['chat'],
      },
    },
    { enabled: isModelGatewaySource && canUseModelGateway }
  );

  const [input, setInput] = useState('');

  const { messages, sendMessage, status, setMessages, regenerate, stop, clearError } = useChat({
    transport: new DefaultChatTransport({
      api: appPath('/admin/playground/chat'),
      credentials: 'include',
      headers: () => {
        const headers: Record<string, string> = {
          Authorization: 'Bearer ' + accessToken,
          'X-Project-ID': selectedProjectId || '',
        };
        if (modelSourceRef.current === 'channel' && selectedChannelRef.current) {
          headers['X-Channel-ID'] = selectedChannelRef.current;
        }
        return headers;
      },
      body: () => {
        return {
          model: modelRef.current,
          ...(temperatureRef.current !== undefined ? { temperature: temperatureRef.current } : {}),
          max_tokens: maxTokensRef.current,
          system: systemPromptRef.current,
        };
      },
      fetch: async (url, init) => {
        const token = await ensureFreshAccessToken();
        const headers = new Headers(init?.headers);
        if (token) {
          headers.set('Authorization', `Bearer ${token}`);
        } else {
          headers.delete('Authorization');
        }
        const res = await fetch(url, { ...init, headers });
        if (!res.ok) {
          let message = res.statusText || 'Request failed';
          let code: number | undefined = res.status;
          try {
            const body = await res.clone().json();
            const upstream = body?.error?.message || body?.message;
            const upstreamCode = typeof body?.error?.code === 'number' ? body.error.code : undefined;
            if (upstream) message = upstream;
            if (typeof upstreamCode === 'number') code = upstreamCode;
          } catch {
            // ignore JSON parse errors
          }
          const err: any = new Error(message);
          err.status = res.status;
          err.code = code;
          err.response = res;
          throw err;
        }
        return res;
      },
    }),
    onError: (error) => {
      const anyErr = error as any;
      const status = anyErr?.status;
      const codeFromError = typeof anyErr?.code === 'number' ? anyErr.code : undefined;

      // If the error includes a fetch Response, try to parse JSON body
      const response: Response | undefined = anyErr?.response instanceof Response ? anyErr.response : undefined;
      if (response) {
        response
          .clone()
          .json()
          .then((data: any) => {
            const upstreamMsg = data?.error?.message || data?.message;
            const upstreamCode = typeof data?.error?.code === 'number' ? data.error.code : undefined;
            const code = upstreamCode ?? codeFromError ?? status;
            const message = upstreamMsg || error.message || 'Unknown error';
            const title = code ? `${code} ${message}` : message;
            toast.error(title);
          })
          .catch(() => {
            const upstreamMsg = anyErr?.error?.message || anyErr?.response?.error?.message;
            const code = codeFromError ?? status;
            const message = upstreamMsg || error.message || 'Unknown error';
            const title = code ? `${code} ${message}` : message;
            toast.error(title);
          });
        return;
      }

      try {
        const upstreamMsg = anyErr?.error?.message || anyErr?.response?.error?.message;
        const code = codeFromError ?? status;
        const message = upstreamMsg || error.message || 'Unknown error';
        const title = code ? `${code} ${message}` : message;
        toast.error(title);
      } catch {
        toast.error(error.message);
      }
    },
  });
  useEffect(
    () => () => {
      void stop();
    },
    [stop]
  );
  const isLoading = status === 'submitted' || status === 'streaming';
  const hasUserMessage = useMemo(() => messages.some((m) => m.role === 'user'), [messages]);

  // 渠道选项列表（仅展示启用中的渠道，已关闭的渠道不可用）
  const channelOptions = useMemo(() => {
    if (!channelsData?.edges) return [];
    return channelsData.edges
      .filter((edge) => edge.node.status === 'enabled' && edge.node.allModelEntries.length > 0)
      .map((edge) => ({
        value: edge.node.id,
        label: edge.node.name,
      }));
  }, [channelsData]);

  const modelPageModelOptions = useMemo(() => {
    if (!modelsData?.edges) return [];
    return modelsData.edges.map((edge) => {
      const modelID = edge.node.modelID;
      return {
        value: modelID,
        label: edge.node.name || modelID,
      };
    });
  }, [modelsData]);

  useEffect(() => {
    if (!user || !channelsData || (modelSource === 'model_gateway' && canUseModelGateway && !modelsData)) return;
    const channels = channelOptions.map((option) => ({
      value: option.value,
      models:
        channelsData.edges.find((edge) => edge.node.id === option.value)?.node.allModelEntries.map((entry) => entry.requestModel) ?? [],
    }));
    const gatewayModels = modelPageModelOptions.map((option) => option.value);
    setSelectionState((current) => {
      if (current.projectId !== selectedProjectId) return current;
      const resolved = resolveSelection(current, channels, gatewayModels, canUseModelGateway);
      if (
        current.ready &&
        current.modelSource === resolved.modelSource &&
        current.selectedChannel === resolved.selectedChannel &&
        current.model === resolved.model
      ) {
        return current;
      }
      return { ...current, ...resolved, ready: true };
    });
  }, [canUseModelGateway, channelOptions, channelsData, modelPageModelOptions, modelSource, modelsData, selectedProjectId, user]);

  useEffect(() => {
    if (selection.ready && selection.projectId === selectedProjectId) {
      writeSelection(selectedProjectId, { modelSource, selectedChannel, model }, userId);
    }
  }, [model, modelSource, selectedChannel, selectedProjectId, selection.projectId, selection.ready, userId]);

  // 根据选中渠道过滤出模型列表（渠道已关闭时不展示其模型）
  const modelOptions = useMemo(() => {
    if (isModelGatewaySource) return modelPageModelOptions;
    if (!channelsData?.edges || !selectedChannel) return [];
    const channelEdge = channelsData.edges.find((edge) => edge.node.id === selectedChannel);
    if (!channelEdge || channelEdge.node.status !== 'enabled') return [];
    return channelEdge.node.allModelEntries.map((entry) => ({
      value: entry.requestModel,
      label: entry.requestModel,
    }));
  }, [channelsData, isModelGatewaySource, modelPageModelOptions, selectedChannel]);

  const selectedModelSourceLoading = isModelGatewaySource ? modelsLoading : channelsLoading;

  // 处理渠道选择，自动选第一个模型
  const handleChannelChange = useCallback(
    (channelId: string) => {
      const channelEdge = channelsData?.edges?.find((edge) => edge.node.id === channelId && edge.node.status === 'enabled');
      const firstModel = channelEdge?.node.allModelEntries[0]?.requestModel ?? '';
      setSelectionState((current) => ({ ...current, selectedChannel: channelId, model: firstModel }));
    },
    [channelsData]
  );

  const handleModelSourceChange = useCallback(
    (source: string) => {
      const nextSource = source as PlaygroundModelSource;
      if (nextSource === 'model_gateway' && !canUseModelGateway) {
        return;
      }
      if (nextSource === 'model_gateway') {
        setSelectionState((current) => ({
          ...current,
          modelSource: nextSource,
          model: modelPageModelOptions[0]?.value ?? '',
          ready: current.ready && !!modelsData,
        }));
        return;
      }
      const channelEdge = channelsData?.edges?.find((edge) => edge.node.id === selectedChannel && edge.node.status === 'enabled');
      setSelectionState((current) => ({
        ...current,
        modelSource: nextSource,
        model: channelEdge?.node.allModelEntries[0]?.requestModel ?? '',
      }));
    },
    [canUseModelGateway, channelsData, modelPageModelOptions, modelsData, selectedChannel]
  );

  const channel = channelOptions.find((option) => option.value === selectedChannel);
  const modelReady = !selectedModelSourceLoading && !!model && (isModelGatewaySource || !!channel)
    && modelOptions.some((item) => item.value === model);
  const ready = modelReady && validLimit;

  // Handle form submission
  const handleSubmit = useCallback(
    (message: { text?: string; files?: FileUIPart[] }, e: React.FormEvent): Promise<void> | void => {
      e.preventDefault();
      // block submit while a request is in-flight; reject so PromptInput
      // keeps the still-attached files instead of clearing them
      if (isLoading) {
        return Promise.reject(new Error('request in-flight'));
      }
      if (!ready) {
        return Promise.reject(new Error('Check model and token limit'));
      }
      const text = message.text?.trim() ?? '';
      const files = message.files ?? [];
      if (text || files.length > 0) {
        sendMessage({ text, files });
        setInput('');
      }
    },
    [sendMessage, ready, isLoading]
  );


  const settings = (
    <div className='space-y-6'>
      <div className='space-y-3'>
        <Label className='text-xs font-semibold'>{t('playground.settings.modelSource')}</Label>
        <SegmentedFilter aria-label={t('playground.settings.modelSource')} value={modelSource} onValueChange={handleModelSourceChange} className={cn('grid w-full', canUseModelGateway ? 'grid-cols-2' : 'grid-cols-1')}>
          <FilterOption value='channel'>{t('playground.settings.channel')}</FilterOption>
          {canUseModelGateway && <FilterOption value='model_gateway'>{t('playground.settings.modelGateway')}</FilterOption>}
        </SegmentedFilter>
      </div>

      {modelSource === 'channel' && (
        <div className='space-y-3'>
          <Label htmlFor='channel' className='text-xs font-semibold'>
            {t('playground.settings.channel')}
          </Label>
          <AutoCompleteSelect
            inputProps={{ id: 'channel' }}
            selectedValue={selectedChannel}
            onSelectedValueChange={(v) => handleChannelChange(v)}
            items={channelOptions}
            isLoading={channelsLoading}
            emptyMessage={t('playground.errors.noChannelsAvailable')}
            placeholder={channelsLoading ? t('loading') : t('playground.settings.selectChannel')}
          />
        </div>
      )}

      <div className='space-y-3'>
        <Label htmlFor='model' className='text-xs font-semibold'>
          {t('playground.settings.model')}
        </Label>
        <AutoCompleteSelect
          inputProps={{ id: 'model' }}
          selectedValue={model}
          onSelectedValueChange={(v) => setModel(v)}
          items={modelOptions}
          isLoading={selectedModelSourceLoading}
          emptyMessage={t('playground.errors.noModelsAvailable')}
          placeholder={selectedModelSourceLoading ? t('loading') : t('playground.settings.selectModel')}
        />
        {selectedModelSourceLoading && <p className='text-muted-foreground text-xs'>{t('loading')}...</p>}
        {!selectedModelSourceLoading && modelOptions.length > 0 && (
          <p className='text-muted-foreground text-xs'>
            {isModelGatewaySource
              ? t('playground.modelPageModelsAvailable', {
                  count: modelOptions.length,
                })
              : t('playground.modelsAvailable', {
                  count: modelOptions.length,
                  channels: channelOptions.length,
                })}
          </p>
        )}
      </div>

      <div className='space-y-3'>
        <div className='flex items-center justify-between gap-2'>
          <Label htmlFor='temperature' className='text-xs font-semibold'>
            {t('playground.settings.temperature')}: {temperature}
          </Label>
          <Switch
            aria-label={t('playground.settings.sendTemperature')}
            checked={sendTemperature}
            onCheckedChange={setSendTemperature}
          />
        </div>
        <div className='px-1'>
          <Input
            id='temperature'
            type='range'
            min='0'
            max='2'
            step='0.1'
            value={temperature}
            disabled={!sendTemperature}
            onChange={(e) => setTemperature(parseFloat(e.target.value))}
            className='bg-muted h-2 w-full cursor-pointer appearance-none rounded-lg'
          />
          <div className='text-muted-foreground mt-1 flex justify-between text-[10px]'>
            <span>0</span>
            <span>1</span>
            <span>2</span>
          </div>
        </div>
        {!sendTemperature && <p className='text-muted-foreground text-xs'>{t('playground.settings.temperatureOmitted')}</p>}
      </div>

      <div className='space-y-3'>
        <Label htmlFor='maxTokens' className='text-xs font-semibold'>
          {t('playground.settings.maxTokens')}
        </Label>
        <Input
          id='maxTokens'
          type='number'
          min='1'
          step='1'
          inputMode='numeric'
          value={maxTokenInput}
          onChange={(e) => setMaxTokenInput(e.target.value)}
          aria-invalid={!validLimit}
          aria-describedby={validLimit ? undefined : 'limit-error'}
        />
        {!validLimit && <p id='limit-error' role='alert' className='text-sm text-destructive'>{t('playground.settings.invalidLimit')}</p>}
      </div>

      <div className='space-y-3'>
        <Label htmlFor='systemPrompt' className='text-xs font-semibold'>
          {t('playground.settings.systemPrompt')}
        </Label>
        <Textarea
          id='systemPrompt'
          data-testid='playground-system-prompt'
          placeholder={t('playground.settings.defaultSystemPrompt')}
          value={systemPrompt}
          onChange={(e) => setSystemPrompt(e.target.value)}
          rows={4}
          className='min-h-[80px] resize-none text-sm'
        />
        {canReadPrompts && <>
          <Button variant='outline' type='button' className='min-h-12 w-full' data-testid='browse-prompts'
            aria-expanded={libraryOpen} onClick={() => setLibraryOpen(!libraryOpen)}>
            {t('playground.library.title')}
          </Button>
          {libraryOpen && <PromptLibrary insert={text => {
            setSystemPrompt(current => current.trim() ? current + '\n\n' + text : text);
            setLibraryOpen(false);
            requestAnimationFrame(() => {
              const field = document.getElementById('systemPrompt') as HTMLTextAreaElement | null;
              field?.focus();
              if (field) field.setSelectionRange(field.value.length, field.value.length);
            });
          }} />}
        </>}
      </div>
    </div>
  );

  const insertExample = (text: string) => {
    setInput(text);
    workbench.current?.querySelector<HTMLTextAreaElement>('[data-testid="playground-draft"]')?.focus();
  };

  return (
    <TooltipProvider>
      <div className='wivre-workbench' ref={workbench} data-compact={compact}>
        <div className='wivre-lab-header'>
          <h1><FlaskConical aria-hidden />{t('playground.title')}</h1>
          {compact && (
            <Button variant='outline' onClick={() => setSettingsOpen(true)} data-testid='playground-settings'>
              <SlidersHorizontal aria-hidden />{t('playground.settings.open')}
            </Button>
          )}
          {hasUserMessage && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant='outline' disabled={isLoading} aria-label={t('playground.chat.clear')} title={t('playground.chat.clear')}>
                  <IconTrash aria-hidden /><span>{t('playground.chat.clear')}</span>
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t('playground.chat.clear')}</AlertDialogTitle>
                  <AlertDialogDescription>{t('playground.chat.confirmClear')}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t('playground.cancel')}</AlertDialogCancel>
                  <AlertDialogAction onClick={() => { clearError(); setMessages([]); }}>{t('playground.chat.clear')}</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
        <div className='wivre-lab-body'>
          <div className='wivre-lab-chat wivre-glass-card'>
            <div className='wivre-lab-target' role='status'>
              <i aria-hidden data-ready={modelReady} />
              <strong title={model}>{model || t('playground.settings.selectModel')}</strong>
              <span>{isModelGatewaySource ? t('playground.settings.modelGateway') : channel?.label}</span>
            </div>
            <Conversation className='min-h-0 flex-1' aria-label={t('playground.title')}>
              <ConversationContent className='wivre-lab-messages'>
                {messages.length === 0 ? (
                  <ConversationEmptyState className='wivre-lab-empty'>
                    <FlaskConical aria-hidden className='text-primary' strokeWidth={1.55} />
                    <h2>{t(selectedModelSourceLoading ? 'loading' : modelReady ? 'playground.chat.startConversation' : 'playground.errors.noModelsAvailable')}</h2>
                    <p>{t(modelReady ? 'playground.chat.preview' : 'playground.chat.setup')}</p>
                    {!input && modelReady && (
                      <div className='wivre-lab-examples'>
                        {['test', 'explain', 'language'].map((id) => (
                          <Button key={id} variant='outline' data-testid={'playground-example-' + id}
                            onClick={() => insertExample(t('playground.examples.' + id + '.prompt'))}>
                            {t('playground.examples.' + id + '.label')}
                          </Button>
                        ))}
                      </div>
                    )}
                    {!selectedModelSourceLoading && !modelReady && canUseModelGateway && (
                      <Button asChild variant='outline'><Link to='/channels'>{t('playground.chat.channels')}</Link></Button>
                    )}
                  </ConversationEmptyState>
                ) : (
                  (() => {
                    const lastAssistantIndex = (() => {
                      for (let i = messages.length - 1; i >= 0; i--) {
                        if (messages[i].role === 'assistant') return i;
                      }
                      return -1;
                    })();
                    return messages.map((message, messageIndex) => {
                      const isLastAssistant = message.role === 'assistant' && messageIndex === lastAssistantIndex;
                      const textContent = message.parts
                        ?.filter((p) => p.type === 'text')
                        .map((p: any) => p.text)
                        .join('\n');
                      return (
                        <Message from={message.role} key={message.id} fullWidth={!hasUserMessage}>
                          <MessageContent>
                            {message.parts?.map((part, index) => {
                              if (part.type === 'text') {
                                return <UIResponse key={index}>{part.text}</UIResponse>;
                              }
                              if (part.type === 'reasoning') {
                                return (
                                  <Reasoning key={index} isStreaming={isLastAssistant && status === 'streaming'}>
                                    <ReasoningTrigger />
                                    <ReasoningContent>{part.text}</ReasoningContent>
                                  </Reasoning>
                                );
                              }
                              if (part.type === 'file' && part.url) {
                                const isImage = part.mediaType?.startsWith('image/');
                                return isImage ? (
                                  <img
                                    key={index}
                                    alt={part.filename || 'attachment'}
                                    className='rounded-md border object-contain'
                                    src={part.url}
                                  />
                                ) : (
                                  <a key={index} className='text-primary underline' href={part.url} rel='noreferrer' target='_blank'>
                                    {part.filename || 'attachment'}
                                  </a>
                                );
                              }
                              return null;
                            })}
                            {isLastAssistant && textContent ? (
                              <Actions className='mt-2'>
                                <Action disabled={isLoading || !ready} onClick={() => regenerate()} label={t('playground.chat.retry')}>
                                  <RefreshCcw className='size-3' />
                                </Action>
                                <Action
                                  onClick={async () => {
                                    try {
                                      await copyTextToClipboard(textContent);
                                    } catch {
                                      toast.error(t('common.errors.copyFailed'));
                                    }
                                  }}
                                  label={t('copy')}
                                >
                                  <Copy className='size-3' />
                                </Action>
                              </Actions>
                            ) : null}
                          </MessageContent>
                        </Message>
                      );
                    });
                  })()
                )}
                {status === 'submitted' && <Loader />}
              </ConversationContent>
              <ConversationScrollButton />
            </Conversation>

            {!validLimit && compact && (
              <Button variant='ghost' className='h-auto text-wrap text-destructive' onClick={() => setSettingsOpen(true)}>
                {t('playground.settings.invalidLimit')}
              </Button>
            )}
            {status === 'error' && hasUserMessage && (
              <div className='wivre-lab-retry'>
                <Button variant='outline' disabled={!ready} onClick={() => void regenerate()}>
                  <IconRefresh aria-hidden />{t('playground.chat.retry')}
                </Button>
              </div>
            )}
            <PromptInput
              onSubmit={handleSubmit}
              accept='image/*'
              multiple
              className='wivre-composer'
              onError={({ message }) => toast.error(message)}
            >
              <PlaygroundAttachments />
              <PromptInputTextarea
                data-testid='playground-draft'
                value={input}
                placeholder={t('playground.chat.typeMessage')}
                onChange={(e) => setInput(e.currentTarget.value)}
                aria-label={t('playground.chat.typeMessage')}
              />
              <PlaygroundImageButton />
              <PlaygroundSubmit ready={ready} input={input} status={status} onStop={stop} />
            </PromptInput>
          </div>
          {compact ? (
            <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
              <SheetContent side='right' className='wivre-lab-panel'>
                <SheetHeader>
                  <SheetTitle>{t('playground.settings.open')}</SheetTitle>
                  <SheetDescription>{t('playground.description')}</SheetDescription>
                </SheetHeader>
                <div className='wivre-lab-settings'>{settings}</div>
                <Button className='m-4 mt-0 min-h-12' data-testid='playground-done' disabled={!validLimit} onClick={() => setSettingsOpen(false)}>
                  {t('playground.settings.done')}
                </Button>
              </SheetContent>
            </Sheet>
          ) : (
            <aside className='wivre-lab-panel wivre-glass-card' aria-label={t('playground.settings.open')}>
              <h2><SlidersHorizontal aria-hidden />{t('playground.settings.open')}</h2>
              <div className='wivre-lab-settings'>{settings}</div>
            </aside>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}
