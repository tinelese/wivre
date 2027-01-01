'use client';

import { type ComponentProps, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, memo } from 'react';
import { z } from 'zod';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { RESPONSE_TIMEOUT_MAX_SECONDS } from '@/config/retry-policy';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  X,
  RefreshCw,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  KeyRound,
  List,
  LockKeyhole,
  Network,
  Tags,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Copy,
  Play,
  Info,
  Upload,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { copyTextToClipboard } from '@/lib/clipboard';
import './channel-editor.css';
import { ChannelSavedKeys } from './channel-key-fields';
import { parseOrderingWeightInput } from '../utils/ordering-weight';
import { catalogKeySlot, channelKeys, hasEnabledCredential, isAccountChannel, planChannelKeys } from '../data/channel-key-edits';
import { ChannelEditorSection, type ChannelEditorSectionName } from './channel-editor-sections';
import {
  applyModelChange, credentialTarget, gatewayAdapter, matchingModelIDs, modelChange, parseModelIDs, providerHost, supportsQuotaReserve, type ModelChange,
} from './channel-editor-state';
import { ChannelProviderPicker, providerTitle } from './channel-provider-picker';
import { usePlugins, type PluginProvider } from '@/features/plugins/data/plugins';
import { usePermissions } from '@/hooks/usePermissions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TagsAutocompleteInput } from '@/components/ui/tags-autocomplete-input';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { SelectDropdown } from '@/components/select-dropdown';
import {
  usePassThroughSettings,
  useProviderQuotaCollectionSettings,
  useProxyPresets,
  useQuotaRoutingSettings,
  useRetryPolicy,
  useUserAgentPassThroughSettings,
} from '@/features/system/data/system';
import { isSuggestedModel } from '../../models/data/model-suggestions';
import { ANTIGRAVITY_BASE_URLS, antigravityOAuthExchange, antigravityOAuthStart } from '../data/antigravity';
import { filterChannelModelGroups, groupChannelModelEntries } from '../data/channel-model-aliases';
import {
  useCreateChannel,
  useDuplicateChannel,
  useUpdateChannelSettings,
  useFetchModels,
  useAllChannelNames,
  useAllChannelTags,
  useChannelDisabledAPIKeys,
  useDisableChannelAPIKey,
  useEnableChannelAPIKey,
  useSyncChannelModels,
  useTestChannel,
  type CodexCatalogSkippedReason,
  type CodexCatalogVersion,
  type ModelCatalogFallbackReason,
} from '../data/channels';
import { claudecodeOAuthExchange, claudecodeOAuthStart } from '../data/claudecode';
import {
  VERTEX_DEFAULT_REGION,
  getVertexServiceAccountIdentity,
  parseVertexServiceAccountJSON,
  toVertexServiceAccountInputs,
  vertexServiceAccountParseErrorMessage,
} from '../data/vertex-service-account';
import { codexDecodeAuthJSON, codexOAuthExchange, codexOAuthStart } from '../data/codex';
import {
  getDefaultBaseURL,
  getDefaultModels,
  CHANNEL_CONFIGS,
  OPENAI_CHAT_COMPLETIONS,
  OPENAI_RESPONSES,
  ANTHROPIC_MESSAGES,
  GEMINI_CONTENTS,
} from '../data/config_channels';
import {
  PROVIDER_CONFIGS,
  getProviderFromChannelType,
  getApiFormatsForProvider,
  getChannelTypeForApiFormat,
} from '../data/config_providers';
import { editorCapabilities, pinnedSocketCount } from '../data/editor-capabilities';
import {
  getCodexResponsesWebSocketState,
  getEffectiveResponsesFormats,
  responsesSocketPreview,
  setResponsesTransport as withResponsesTransport,
  getInitialApiFormatForChannel,
  getModelProtocolsForApiFormat,
  toHttpBaseURL,
  translateLegacyCodexModelProtocols,
} from '../data/protocol-options';
import {
  Channel,
  ChannelSettings,
  ChannelQuotaRoutingMode,
  ModelPrice,
  ChannelType,
  ApiFormat,
  RetryableErrorPattern,
  RoutingTier,
  CodexIdentityPolicy,
  RemoteCompactionPolicy,
  WebSearchPolicy,
  createChannelInputSchema,
  updateChannelInputSchema,
} from '../data/schema';
import { useChannelModelPreview } from '../data/use-channel-model-preview';
import { xaiDecodeSSO, xaiOAuthExchange, xaiOAuthStart } from '../data/xai';
import { ProxyConfig, useOAuthFlow } from '../hooks/use-oauth-flow';
import { CodexToolSettings } from './codex-tool-settings';
import { mergeChannelSettingsForUpdate } from '../utils/merge';
import { isValidModelPattern, matchesModelPattern } from '../utils/pattern';
import { ApiKeyStrategyFields, type APIKeyStrategyValue } from './channel-api-key-strategy';
import { ChannelModelAliases } from './channel-model-preview';
import { ProxyType } from './channels-proxy-dialog';
import { CopilotDeviceFlow } from './copilot-device-flow';
import { ManualModelBadge } from './manual-model-badge';
import { getChannelBaseURLInputValue, getModelFetchBaseURL, getRealtimeClientEventsPerSecondInputValue, getRealtimeHandshakeTimeoutInputValue, getRealtimeQuickModels, isRealtimeProtocol, isRealtimeQuickModel, realtimeForSelection, withoutRealtimeModelProtocols } from '../data/channel-realtime';
import { aliasPreviewSettings, createExtras, extrasDirty, extrasPatch } from '../data/channel-editor-extras';
import { createLimits, limitsPatch, withMaxConcurrent } from '../data/channel-editor-limits';
import { EditorAliases, EditorTransforms } from './channel-editor-extras';
import { EditorAffinity, EditorLimits } from './channel-editor-limits';
import { EditorChecks, EditorLinks, EditorPage, EditorTabs, editorTabFor, type EditorDestination, type EditorTab } from './channel-editor-tabs';
import { ChannelsRoutingDialog } from './channels-routing-dialog';

interface Props {
  currentRow?: Channel;
  duplicateFromRow?: Channel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  showModelsPanel?: boolean;
  startChecks?: boolean;
  onOpenSettings?: (destination: EditorDestination, channel: Channel) => void;
}

const MAX_MODELS_DISPLAY = 4;
const MAX_QUICK_MODELS = 6;

const duplicateNameRegex = /^(.*) \((\d+)\)$/;

type ApiFormatOption = ApiFormat;
type ResponsesTransport = 'http' | 'websocket';
type HTTPProtocolOption = 'auto' | 'http1';

const OPENAI_RESPONSES_WEBSOCKET: ApiFormatOption = 'openai/responses-ws';
// A single trailing # suppresses automatic version suffix appending while still
// allowing the Responses transformer to append /responses. Do not replace these
// defaults with ## unless the upstream URL should be used fully raw.
const OPENAI_RESPONSES_WEBSOCKET_BASE_URL = 'wss://api.openai.com/v1#';
const HTTP2_CONNECTION_SHARD_OPTIONS = [1, 2, 4, 8] as const;

import { ChannelQuotaReserveFields, type QuotaReserve } from './channel-quota-reserve';

const ROUTING_TIER_OPTIONS: ReadonlyArray<{
  value: RoutingTier;
}> = [{ value: 'preferred' }, { value: 'standard' }, { value: 'fallback' }];

const WEB_SEARCH_POLICY_OPTIONS: ReadonlyArray<{
  value: WebSearchPolicy;
}> = [{ value: 'native' }, { value: 'other_channels' }, { value: 'mcp_only' }];

const REMOTE_COMPACTION_POLICY_OPTIONS: ReadonlyArray<{
  value: RemoteCompactionPolicy;
}> = [{ value: 'native' }, { value: 'auto' }, { value: 'local_bridge' }];

const CODEX_IDENTITY_POLICY_OPTIONS: ReadonlyArray<{
  value: CodexIdentityPolicy;
}> = [{ value: 'off' }, { value: 'device' }, { value: 'session' }, { value: 'full' }];

function CompactPolicyMenu<T extends string>({
  value,
  onValueChange,
  options,
  translationPrefix,
  testId,
  ...triggerProps
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: ReadonlyArray<{ value: T }>;
  translationPrefix: string;
  testId: string;
} & Pick<ComponentProps<typeof Button>, 'id' | 'aria-describedby' | 'aria-invalid'>) {
  const { t } = useTranslation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          {...triggerProps}
          type='button'
          variant='outline'
          size='sm'
          className='wivre-editor-policy w-full justify-between font-normal shadow-none'
          data-testid={testId}
        >
          <span>{t(String(`${translationPrefix}.${value}.label`))}</span>
          <ChevronDown className='text-muted-foreground size-3 shrink-0' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start' className='max-w-[min(20rem,calc(100vw-2rem))]'>
        <DropdownMenuRadioGroup value={value} onValueChange={(nextValue) => onValueChange(nextValue as T)}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value} data-testid={`${testId}-${option.value}`}>
              <span className='min-w-0'>
                <span className='block'>{t(String(`${translationPrefix}.${option.value}.label`))}</span>
                <span className='text-muted-foreground mt-0.5 block text-xs whitespace-normal'>
                  {t(String(`${translationPrefix}.${option.value}.description`))}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PolicyFieldHeader({ label, description, testId }: { label: string; description: string; testId: string }) {
  return (
    <div className='flex min-h-5 items-center gap-1.5'>
      <FormLabel className='text-sm font-medium'>{label}</FormLabel>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type='button'
            className='text-muted-foreground hover:text-foreground inline-flex items-center'
            aria-label={description}
            data-testid={testId}
          >
            <Info className='h-3.5 w-3.5' />
          </button>
        </TooltipTrigger>
        <TooltipContent className='max-w-72 leading-relaxed text-wrap'>
          <p>{description}</p>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

function getResponsesTransportFromBaseURL(baseURL?: string): ResponsesTransport {
  return baseURL?.trim().toLowerCase().startsWith('ws') ? 'websocket' : 'http';
}

function baseURLMatchesResponsesTransport(baseURL: string | undefined, transport: ResponsesTransport): boolean {
  const normalized = baseURL?.trim().toLowerCase() ?? '';
  if (transport === 'websocket') {
    return normalized.startsWith('ws://') || normalized.startsWith('wss://');
  }
  return normalized.startsWith('http://') || normalized.startsWith('https://');
}

function getResponsesTransportBaseURLError(transport: ResponsesTransport): string {
  return transport === 'websocket'
    ? 'channels.dialogs.fields.baseURL.errors.websocketScheme'
    : 'channels.dialogs.fields.baseURL.errors.httpScheme';
}

// Dialog-init recall for the per-channel quota routing mode: an absent
// settings field displays as INHERIT (the backend stores "" for inherit).
export function recallQuotaRoutingMode(settings: ChannelSettings | null | undefined): ChannelQuotaRoutingMode {
  return settings?.quotaRoutingMode ?? 'INHERIT';
}

// Single dialog-state -> GraphQL-input mapping: every wire value passes
// through unchanged. Explicit INHERIT is required to override the merge
// whitelist's stored-value fallback; the backend maps INHERIT to empty storage.
export function quotaRoutingModeSettingsPatch(mode: ChannelQuotaRoutingMode): Partial<ChannelSettings> {
  return mode === 'INHERIT' ? { quotaRoutingMode: 'INHERIT' } : { quotaRoutingMode: mode };
}

function formatRetryableStatusCodes(codes: number[] | null | undefined): string {
  return (codes ?? []).join(', ');
}

function parseRetryableStatusCodesInput(value: string): number[] | null {
  const tokens = value.split(/[,\s]+/).filter(Boolean);

  if (tokens.length === 0) {
    return [];
  }

  const codes: number[] = [];
  for (const token of tokens) {
    if (!/^\d+$/.test(token)) {
      return null;
    }

    const code = Number(token);
    if (code < 400 || code > 599) {
      return null;
    }

    codes.push(code);
  }

  return Array.from(new Set(codes)).sort((a, b) => a - b);
}

function formatRetryableErrorPatterns(patterns: RetryableErrorPattern[] | null | undefined): string {
  return (patterns ?? []).map(({ pattern, regex }) => (regex ? `regex:${pattern}` : pattern)).join('\n');
}

// formatMaxSingleChannelRetries renders the channel override of the global
// "max single channel retries". An empty string means "inherit the global value".
function formatMaxSingleChannelRetries(value: number | null | undefined): string {
  return value == null ? '' : String(value);
}

// parseMaxSingleChannelRetriesInput parses the override input. An empty input
// means "inherit the global value" (value null, valid true). A non-negative
// integer within the supported range is a valid override; anything else is
// invalid.
function parseMaxSingleChannelRetriesInput(value: string): { valid: boolean; value: number | null } {
  const trimmed = value.trim();
  if (!trimmed) {
    return { valid: true, value: null };
  }

  if (!/^\d+$/.test(trimmed)) {
    return { valid: false, value: null };
  }

  // The editor bounds the override it accepts; reads stay permissive so an
  // out-of-range value stored through the API cannot break the channel list.
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed > 65535) {
    return { valid: false, value: null };
  }

  return { valid: true, value: parsed };
}

function formatResponseTimeoutSeconds(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

// Parses one optional response timeout input.
// - empty string => null (inherit the global timeout)
// - undefined   => invalid input
// - number      => override in seconds
function parseResponseTimeoutSeconds(value: string): number | null | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  if (!/^\d+$/.test(trimmed)) {
    return undefined;
  }

  const seconds = Number(trimmed);
  if (seconds > RESPONSE_TIMEOUT_MAX_SECONDS) {
    return undefined;
  }

  return seconds;
}

function parseRetryableErrorPatternsInput(value: string): RetryableErrorPattern[] | null {
  const patterns: RetryableErrorPattern[] = [];
  const seen = new Set<string>();

  for (const rawLine of value.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line) {
      continue;
    }

    const regex = line.toLowerCase().startsWith('regex:');
    if (regex) {
      line = line.slice('regex:'.length).trim();
    }

    if (!line) {
      return null;
    }

    const key = `${regex}\0${line}`;
    if (!seen.has(key)) {
      seen.add(key);
      patterns.push({ pattern: line, regex });
    }
  }

  return patterns;
}

function getResponsesTransportFromChannel(channel?: Pick<Channel, 'type' | 'baseURL' | 'endpoints'>): ResponsesTransport {
  // Codex always edits an HTTP(S) Base URL; WebSocket is its separate checkbox.
  if (channel?.type === 'codex') return 'http';
  const responsesEndpoint = channel?.endpoints?.find((endpoint) => endpoint.apiFormat === OPENAI_RESPONSES);
  if (responsesEndpoint?.transport === 'http' || responsesEndpoint?.transport === 'websocket') return responsesEndpoint.transport;
  return getResponsesTransportFromBaseURL(channel?.baseURL);
}

// Vertex credentials are project-bound triples; the form keeps the same shape as
// the backend contract so project/region stay attached to their key.
type VertexAPIKeyCredential = NonNullable<NonNullable<Channel['credentials']>['vertexApiKeys']>[number];

function emptyVertexAPIKey(): VertexAPIKeyCredential {
  return { projectID: '', apiKey: '', region: 'global' };
}

// Service account credentials are the second Vertex credential type: they keep the
// same project/region binding, plus the JSON body the backend exchanges for a token.
type VertexServiceAccountCredential = NonNullable<NonNullable<Channel['credentials']>['vertexServiceAccounts']>[number];

function emptyVertexServiceAccount(): VertexServiceAccountCredential {
  return { projectID: '', region: VERTEX_DEFAULT_REGION, jsonData: '' };
}

function getResponsesWebSocketBaseURL(channelType: ChannelType): string | undefined {
  if (channelType === 'openai_responses') return OPENAI_RESPONSES_WEBSOCKET_BASE_URL;
  return undefined;
}

// Custom hook for debounced value
function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);

  return debouncedValue;
}

// Memoized FetchedModelItem component
const FetchedModelItem = memo(
  ({
    model,
    isAdded,
    isSelected,
    bulk,
    disabled,
    onToggle,
    addedLabel,
    willRemoveLabel,
    pricingSummary,
    noPricingLabel,
  }: {
    model: string;
    isAdded: boolean;
    isSelected: boolean;
    bulk: boolean;
    disabled: boolean;
    onToggle: () => void;
    addedLabel: string;
    willRemoveLabel: string;
    pricingSummary: string | null;
    noPricingLabel: string;
  }) => (
    <div
      data-testid='catalog-model-row'
      className={`flex items-center gap-2 rounded-md p-2 text-sm transition-colors ${
        isAdded && !isSelected
          ? 'bg-muted/50 text-muted-foreground'
          : isSelected
            ? 'bg-primary/10 border-primary/30 border'
            : 'hover:bg-accent cursor-pointer'
      }`}
    >
      {bulk ? (
        <Checkbox aria-label={model} checked={isSelected} disabled={disabled} onCheckedChange={onToggle} />
      ) : (
        <button type='button' className='wivre-editor-disclosure' aria-label={model} disabled={disabled}
          data-testid='catalog-add-model' onClick={onToggle}>
          {isAdded ? <Check aria-hidden /> : <Plus aria-hidden />}
        </button>
      )}
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={`flex min-w-0 flex-1 flex-col ${disabled ? '' : 'cursor-pointer'}`} onClick={disabled ? undefined : onToggle}>
            <span data-testid='catalog-model-id' className='truncate'>{model}</span>
            <span className='text-muted-foreground block truncate text-xs'>{pricingSummary ?? noPricingLabel}</span>
          </span>
        </TooltipTrigger>
        <TooltipContent>
          <p className='max-w-xs break-all'>{model}</p>
          <p className='max-w-xl text-xs break-words'>{pricingSummary ?? noPricingLabel}</p>
        </TooltipContent>
      </Tooltip>
      {isAdded && !isSelected && (
        <Badge variant='secondary' className='shrink-0 text-xs'>
          {addedLabel}
        </Badge>
      )}
      {isAdded && isSelected && (
        <Badge variant='destructive' className='shrink-0 text-xs'>
          {willRemoveLabel}
        </Badge>
      )}
    </div>
  )
);
FetchedModelItem.displayName = 'FetchedModelItem';

// Memoized SupportedModelItem component
const SupportedModelItem = memo(({ model, isManual, onRemove, removeLabel }: { model: string; isManual: boolean; onRemove: () => void; removeLabel: string }) => (
  <div className='hover:bg-accent flex items-center gap-2 rounded-md p-2 text-sm'>
    <Tooltip>
      <TooltipTrigger asChild>
        <span className='w-0 flex-1 cursor-help truncate'>{model}</span>
      </TooltipTrigger>
      <TooltipContent>
        <p className='max-w-xs break-all'>{model}</p>
      </TooltipContent>
    </Tooltip>
    <ManualModelBadge isManual={isManual} />
    <Button type='button' variant='ghost' size='sm' className='hover:text-destructive shrink-0 p-0' aria-label={removeLabel} onClick={onRemove}>
      <X className='h-3 w-3' />
    </Button>
  </div>
));
SupportedModelItem.displayName = 'SupportedModelItem';

function getDuplicateBaseName(name: string) {
  const match = name.match(duplicateNameRegex);
  if (match?.[1]) {
    return match[1];
  }
  return name;
}

function getNextDuplicateName(name: string, existingNames: Set<string>) {
  const baseName = getDuplicateBaseName(name);
  let i = 1;
  for (;;) {
    const candidate = `${baseName} (${i})`;
    if (!existingNames.has(candidate)) {
      return candidate;
    }
    i++;
  }
}

// Protocols and account sign-in methods are independent of the brand picker.
const variants: Record<string, string> = {
  openai: 'codex', anthropic: 'claudecode', gemini: 'antigravity', xai: 'xai_subscription',
};
const oauthNames: Record<string, string> = {
  codex: 'Codex OAuth', claudecode: 'Claude Code OAuth', antigravity: 'Gemini OAuth', xai_subscription: 'Grok OAuth',
};
function brandFor(key: string) {
  return Object.keys(variants).find((brand) => variants[brand] === key) ?? key;
}

const alwaysOAuthProviderKeys = ['antigravity', 'github_copilot', 'xai_subscription'];

function isOfficialCodexChannel(channel: Pick<Channel, 'credentials'>): boolean {
  const { apiKey, apiKeys, isOAuth, oauth } = channel.credentials ?? {};
  // Older Codex exports may carry an access-only account or auth.json in
  // either field. Never interpret a JSON account as a relay key.
  return !!(isOAuth || oauth?.accessToken || [apiKey, ...(apiKeys ?? [])].some((key) => key?.trimStart().startsWith('{')));
}

function isClaudeCodeOAuthCredential(raw: string): boolean {
  const key = raw.trim();
  return key.startsWith('{') || key.startsWith('sk-ant-oat');
}

function isOfficialClaudeCodeChannel(channel: Pick<Channel, 'baseURL' | 'credentials'>): boolean {
  const { apiKey, apiKeys, isOAuth, oauth } = channel.credentials ?? {};
  if (isOAuth || oauth?.accessToken || isClaudeCodeOAuthCredential(apiKey || '') || apiKeys?.some(isClaudeCodeOAuthCredential)) return true;
  if (apiKey || apiKeys?.some((key) => key.trim())) return false;
  return channel.baseURL === getDefaultBaseURL('claudecode');
}

type AuthMode = 'official' | 'auth-json' | 'third-party';

// Codex and Claude Code rows derive these values from stored credentials. The
// form state starts from them, so opening a saved channel is not an unsaved edit.
function getSavedAuthMode(row: Channel | undefined): AuthMode | undefined {
  if (row?.type === 'codex') return isOfficialCodexChannel(row) ? 'official' : 'third-party';
  if (row?.type === 'claudecode') return isOfficialClaudeCodeChannel(row) ? 'official' : 'third-party';
  return undefined;
}

// React Hook Form can retain empty nested objects for pristine field arrays.
// Only a changed leaf is a reason to replace credentials on the server.
function hasCredentialEdits(dirty: unknown): boolean {
  if (dirty === true) return true;
  return dirty !== null && typeof dirty === 'object' && Object.values(dirty).some(hasCredentialEdits);
}

function editorPageForError(field: string): ChannelEditorSectionName {
  if (['supportedModels', 'manualModels', 'autoSyncSupportedModels', 'autoSyncModelPattern', 'defaultTestModel'].includes(field)) {
    return 'models';
  }
  if (field === 'policies') return 'routing';
  if (field === 'settings.providerQuota') return 'quota';
  return 'connection';
}

// Codex forms edit only an HTTP(S) Base URL: official and auth.json rows show the
// canonical Base URL and legacy WS(S) third-party rows their HTTP(S) equivalent.
// Opening the form never changes the stored channel.
function getInitialBaseURL(row: Pick<Channel, 'type' | 'baseURL' | 'credentials'>): string {
  if (row.type !== 'codex') return row.baseURL;
  return isOfficialCodexChannel(row) ? getDefaultBaseURL('codex') : toHttpBaseURL(row.baseURL);
}

// Used by both the submit path and fetch-models: reads the access_token out of
// an OAuth/auth.json credential, falling back to the raw string.
function parseOauthToken(oauthApiKey: string): string {
  if (!oauthApiKey) return '';
  try {
    const parsed = JSON.parse(oauthApiKey);
    if (parsed.access_token) {
      return parsed.access_token;
    }
    if (parsed.tokens?.access_token) {
      return parsed.tokens.access_token;
    }
  } catch {
    // Not JSON, use as-is
  }
  return oauthApiKey;
}

// Third-party Codex and Claude Code channels use plain API keys. An OAuth
// or auth.json row that is copied/edited into third-party mode still carries its
// old JSON in `credentials.apiKey`; the backend replaces credentials wholesale,
// so the inherited value must be dropped before submit or it silently revives.
function getThirdPartySubmitCredentials<T extends { apiKey?: string | null; apiKeys?: string[] | null }>(
  credentials: T,
  channel: { type?: ChannelType | null; authMode: string }
): T {
  if (channel.authMode !== 'third-party' || (channel.type !== 'codex' && channel.type !== 'claudecode')) return credentials;
  if (channel.type === 'claudecode' && !credentials.apiKeys?.length && !isClaudeCodeOAuthCredential(credentials.apiKey || '')) return credentials;

  const { apiKey: _inheritedOAuthCredentials, ...thirdPartyCredentials } = credentials;
  return thirdPartyCredentials as T;
}

// An unsaved change of authentication mode must use that mode’s credential.
function getFetchModelsApiKey(input: {
  type?: string | null;
  authMode: string;
  oauthApiKey?: string | null;
  apiKeys?: (string | null | undefined)[] | null;
}): string {
  const plainApiKey = (input.apiKeys || []).find((key) => (key || '').trim().length > 0)?.trim() || '';
  const oauthApiKey = input.oauthApiKey || '';

  if (input.type === 'claudecode') {
    if (input.authMode === 'official') {
      return isClaudeCodeOAuthCredential(oauthApiKey) ? oauthApiKey : (input.apiKeys || []).find((key) => key && isClaudeCodeOAuthCredential(key)) || '';
    }
    // Older API-key channels stored a single plain key in apiKey.
    return plainApiKey || (isClaudeCodeOAuthCredential(oauthApiKey) ? '' : oauthApiKey);
  }
  if (input.type === 'codex' && input.authMode === 'third-party') {
    return plainApiKey;
  }

  // OAuth JSON is sent whole so the backend can detect isOAuthJSON.
  if (oauthApiKey.trimStart().startsWith('{')) {
    return oauthApiKey;
  }

  return parseOauthToken(oauthApiKey) || plainApiKey;
}

// Third-party Codex rejects an empty or OAuth-shaped credential so a save can
// never persist a channel that still authenticates with the inherited JSON.
function getThirdPartyCredentialError(channel: {
  type?: string | null;
  authMode: string;
  oauthApiKey?: string | null;
  apiKeys?: (string | null | undefined)[] | null;
}): string | undefined {
  if (channel.authMode !== 'third-party') return undefined;
  if (channel.type === 'claudecode') {
    const key = getFetchModelsApiKey(channel);
    if (!key || channel.apiKeys?.some((key) => key && isClaudeCodeOAuthCredential(key))) {
      return 'channels.dialogs.oauth.errors.thirdPartyPlainKeyRequired';
    }
    return undefined;
  }
  if (channel.type !== 'codex') return undefined;

  const apiKeys = (channel.apiKeys || []).map((key) => (key || '').trim()).filter((key) => key.length > 0);
  if (apiKeys.length === 0) {
    return 'channels.dialogs.oauth.errors.codexThirdPartyApiKeyRequired';
  }
  if (apiKeys.some((key) => key.startsWith('{'))) {
    return 'channels.dialogs.oauth.errors.codexThirdPartyApiKeyInvalid';
  }

  return undefined;
}

// Mount a fresh draft for each authorized editing session. A cached detail
// response must never keep secrets visible after access changes or on reopen.
export function ChannelsActionDialog(props: Props) {
  const { channelPermissions } = usePermissions();
  const { t } = useTranslation();
  const [filter, setFilter] = useState('');
  const row = props.currentRow ?? props.duplicateFromRow;
  if (!props.open) return null;
  if (channelPermissions.canWrite && (!row || row.credentials)) {
    return <ChannelEditor key={row?.id ?? 'new'} {...props} />;
  }

  // The model count in the list is also available to read-only operators.
  const models = props.showModelsPanel && channelPermissions.canRead && row
    ? row.supportedModels.filter((model) => model.toLowerCase().includes(filter.trim().toLowerCase()))
    : undefined;
  return (
    <Dialog open onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(models ? 'channels.editor.models' : 'channels.editor.detailsUnavailable')}</DialogTitle>
          <DialogDescription>
            {models ? row?.name : t(channelPermissions.canWrite ? 'channels.editor.detailsRetry' : 'common.errors.forbidden')}
          </DialogDescription>
        </DialogHeader>
        {models && (
          <>
            <Input
              type='search'
              aria-label={t('channels.dialogs.fields.supportedModels.searchPlaceholder')}
              placeholder={t('channels.dialogs.fields.supportedModels.searchPlaceholder')}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
            <ul className='max-h-[50dvh] space-y-2 overflow-auto break-all'>
              {models.map((model) => <li key={model}>{model}</li>)}
              {!models.length && <li role='status'>{t('wivre.noMatch')}</li>}
            </ul>
          </>
        )}
        <DialogFooter>
          <Button variant='outline' onClick={() => props.onOpenChange(false)}>{t('common.buttons.close')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ChannelEditor({
  currentRow,
  duplicateFromRow,
  open,
  onOpenChange,
  showModelsPanel = false,
  startChecks = false,
  onOpenSettings,
}: Props) {
  const { t } = useTranslation();
  const isEdit = !!currentRow;
  const isDuplicate = !!duplicateFromRow && !isEdit;
  const { hasSystemScope, channelPermissions } = usePermissions();
  // React Query can return cached data even for a disabled query. Only expose
  // presets while creating, with plugin access and before entering credentials.
  const canUsePresets = open && !isEdit && !isDuplicate && hasSystemScope('read_plugins');
  const { data: installedPlugins } = usePlugins(canUsePresets);
  const presets = (canUsePresets ? installedPlugins?.plugins ?? [] : []).filter((plugin) => plugin.enabled)
    .flatMap((plugin) => (plugin.providers ?? []).map((provider) => ({ key: plugin.pluginID + '/' + provider.id, plugin: plugin.name, provider })));
  const initialRow: Channel | undefined = currentRow || duplicateFromRow;
  const createChannel = useCreateChannel();
  const duplicateChannel = useDuplicateChannel(duplicateFromRow);
  const updateChannelSettings = useUpdateChannelSettings(currentRow);
  const fetchModels = useFetchModels();
  const syncChannelModels = useSyncChannelModels();
  const testChannel = useTestChannel();
  const { data: allChannelNames = [], isSuccess: allChannelNamesLoaded } = useAllChannelNames({ enabled: open && isDuplicate });
  const { data: allTags = [], isLoading: isLoadingTags } = useAllChannelTags();
  const { data: proxyPresets = [] } = useProxyPresets();
  const { data: quotaRoutingSettings } = useQuotaRoutingSettings();
  const { data: quotaCollection } = useProviderQuotaCollectionSettings();
  const canReadSystemSettings = hasSystemScope('read_settings');
  const { data: userAgentPassThroughSettings } = useUserAgentPassThroughSettings({ enabled: canReadSystemSettings });
  const { data: passThroughSettings } = usePassThroughSettings({ enabled: canReadSystemSettings });
  const { data: globalRetryPolicy, isLoading: loadingPolicy, isError: policyError } = useRetryPolicy({ enabled: canReadSystemSettings });
  const [supportedModels, setSupportedModels] = useState<string[]>(() => initialRow?.supportedModels || []);
  const [manualModels, setManualModels] = useState<string[]>(() => initialRow?.manualModels || []);
  const [newModel, setNewModel] = useState('');
  const [recentlyAdded, setRecentlyAdded] = useState<string[]>([]);
  const [modelConfirmation, setModelConfirmation] = useState<ModelChange | null>(null);
  const [catalogRemovals, setCatalogRemovals] = useState<string[]>([]);
  const [isBulkSelecting, setIsBulkSelecting] = useState(false);
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [modelCatalog, setModelCatalog] = useState<{
    provider: 'codex' | 'claudecode';
    version: CodexCatalogVersion | null;
    fallback: boolean;
    skippedReason: CodexCatalogSkippedReason | null;
    fallbackReason: ModelCatalogFallbackReason | null;
  }>();
  const catalogGeneration = useRef(0);
  const mayOpenCatalog = useRef(false);
  const [fetchedModelPrices, setFetchedModelPrices] = useState<Record<string, ModelPrice>>({});
  const [useFetchedModels, setUseFetchedModels] = useState(false);
  const [dialogContent, setDialogContent] = useState<HTMLDivElement | null>(null);
  const [showDirectory, setShowDirectory] = useState(!initialRow);
  const [customGateway, setCustomGateway] = useState(() => {
    if (!initialRow || initialRow.settings?.realtime?.enabled || isAccountChannel(initialRow)) return false;
    const host = providerHost(initialRow.baseURL);
    const format = CHANNEL_CONFIGS[initialRow.type]?.apiFormat;
    return !!host && gatewayAdapter(format)?.type === initialRow.type && host !== providerHost(getDefaultBaseURL(initialRow.type));
  });
  const [providerPicker, setProviderPicker] = useState(false);
  const [pendingProvider, setPendingProvider] = useState<string>();
  const [selectedPreset, setSelectedPreset] = useState<{ key: string; name: string }>();
  const presetName = selectedPreset?.name ?? '';
  const [activeTab, setActiveTab] = useState<EditorTab>(startChecks ? 'checks' : 'connect');
  const [systemRouting, setSystemRouting] = useState(false);
  const [extras, setExtras] = useState(() => createExtras(initialRow?.settings));
  const [limits, setLimits] = useState(() => createLimits(initialRow?.settings));
  const [leaveFor, setLeaveFor] = useState<'close' | EditorDestination | null>(null);
  const [replacementDestination, setReplacementDestination] = useState<EditorDestination>();
  const [confirmSync, setConfirmSync] = useState(false);
  const [replaceKeys, setReplaceKeys] = useState(false);
  const [removedKeys, setRemovedKeys] = useState(new Set<number>());
  const [confirmReplacement, setConfirmReplacement] = useState(false);
  const [keyView, setKeyView] = useState(0);
  const [keyTarget, setKeyTarget] = useState<string | null>(null);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelTrigger = useRef<HTMLElement | null>(null);
  const hadSidePanel = useRef(false);
  const providerButton = useRef<HTMLButtonElement>(null);
  const [editMetadata, setEditMetadata] = useState(false);
  const [showAllSuggestions, setShowAllSuggestions] = useState(false);
  const [issue, setIssue] = useState<{ target: string; message: string } | null>(null);

  const showFields = useCallback((page: ChannelEditorSectionName, invalid = false, targetId?: string) => {
    setProviderPicker(false);
    setActiveTab(editorTabFor(page));
    if (invalid) {
      setShowApiKey(false);
      setShowFetchedModelsPanel(false);
      setShowSupportedModelsPanel(false);
      setShowApiKeysPanel(false);
    }
    requestAnimationFrame(() => {
      const fields = fieldsRef.current;
      const panel = fields?.querySelector<HTMLElement>('#channel-panel-' + page);
      if (!fields || !panel || panel.hidden) return;
      if (!invalid && page === 'connection') fields.scrollTop = 0;
      const target = targetId
        ? panel.querySelector<HTMLElement>('#' + targetId)
        : invalid && panel.querySelector<HTMLElement>('[aria-invalid=true]:not([type=hidden]):not(:disabled)');
      const destination = target || panel.querySelector<HTMLElement>('h3');
      if (!destination) return;
      destination.focus({ preventScroll: true });
      if (!invalid && page === 'connection' && !target) return;

      // Keep the header and actions pinned. scrollIntoView would also
      // scroll the portal or the page beneath this form on narrow screens.
      const rect = destination.getBoundingClientRect();
      const inset = target ? Math.max(12, (fields.clientHeight - rect.height) / 2) : 12;
      fields.scrollTop += rect.top - fields.getBoundingClientRect().top - inset;
    });
  }, []);

  function reportIssue(page: ChannelEditorSectionName, target: string, message: string) {
    setIssue({ target, message });
    showFields(page, true, target);
  }

  function fieldError(target: string) {
    if (issue?.target !== target) return null;
    return <p className='text-destructive text-sm' role='alert' id={target + '-error'}>{issue.message}</p>;
  }

  function inputProps(target: string) {
    const invalid = issue?.target === target;
    return { id: target, 'aria-invalid': invalid, 'aria-describedby': invalid ? target + '-error' : undefined };
  }

  // Expandable panel states
  const [showFetchedModelsPanel, setShowFetchedModelsPanel] = useState(false);
  const [showSupportedModelsPanel, setShowSupportedModelsPanel] = useState(showModelsPanel && !!initialRow?.supportedModels.length);
  const previewSettings = useMemo(() => aliasPreviewSettings(extras), [extras]);
  const modelPreview = useChannelModelPreview(supportedModels, previewSettings, open && showSupportedModelsPanel);
  const [fetchedModelsSearch, setFetchedModelsSearch] = useState('');
  const [supportedModelsSearch, setSupportedModelsSearch] = useState('');
  const [selectedFetchedModels, setSelectedFetchedModels] = useState<string[]>([]);
  const [showNotAddedModelsOnly, setShowNotAddedModelsOnly] = useState(false);
  const [showClearAllPopover, setShowClearAllPopover] = useState(false);
  const [applyPatternFilter, setApplyPatternFilter] = useState(false);
  const hasAutoSetDuplicateNameRef = useRef(false);
  const codexThirdPartyBaseURLRef = useRef('');
  const claudeThirdPartyBaseURLRef = useRef('');
  const keyDraft = useRef<{
    brand: string;
    type: ChannelType;
    url: string;
    format: ApiFormatOption;
    client: boolean;
    realtimeHost?: string;
    realtimeTimeout: string;
    realtimeClientEventsPerSecond: string;
  } | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showCommandCodeAuthCookie, setShowCommandCodeAuthCookie] = useState(false);
  const [showOllamaAuthCookie, setShowOllamaAuthCookie] = useState(false);
  const [showApiKeysPanel, setShowApiKeysPanel] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>(() => getSavedAuthMode(initialRow) ?? 'official');
  const [codexAuthJSONText, setCodexAuthJSONText] = useState('');
  const [xaiSSOToken, setXaiSSOToken] = useState('');
  const [isImportingXAISSO, setIsImportingXAISSO] = useState(false);
  const [patternError, setPatternError] = useState<string | null>(null);

  // Debounced search values for better performance
  const debouncedFetchedModelsSearch = useDebounce(fetchedModelsSearch, 300);
  const debouncedSupportedModelsSearch = useDebounce(supportedModelsSearch, 300);

  // Refs for virtual scrolling
  const fetchedModelsParentRef = useRef<HTMLDivElement>(null);
  const supportedModelsParentRef = useRef<HTMLDivElement>(null);

  const [proxyType, setProxyType] = useState<ProxyType>(() => {
    if (initialRow?.settings?.proxy?.type) {
      return initialRow.settings.proxy.type as ProxyType;
    }
    return ProxyType.ENVIRONMENT;
  });
  const [proxyUrl, setProxyUrl] = useState(() => initialRow?.settings?.proxy?.url || '');
  const [proxyUsername, setProxyUsername] = useState(() => initialRow?.settings?.proxy?.username || '');
  const [proxyPassword, setProxyPassword] = useState(() => initialRow?.settings?.proxy?.password || '');
  const [disableConnectionReuse, setDisableConnectionReuse] = useState(() => !!initialRow?.settings?.proxy?.disableConnectionReuse);
  const [passThroughUserAgent, setPassThroughUserAgent] = useState<boolean | null>(() => {
    return initialRow?.settings?.passThroughUserAgent ?? null;
  });
  const [passThroughBody, setPassThroughBody] = useState<boolean | null>(() => {
    return initialRow?.settings?.passThroughBody ?? null;
  });
  const [httpProtocol, setHTTPProtocol] = useState<HTTPProtocolOption>(() =>
    initialRow?.settings?.httpProtocol === 'http1' ? 'http1' : 'auto'
  );
  const [http2ConnectionShards, setHTTP2ConnectionShards] = useState(() => {
    const shards = initialRow?.settings?.http2ConnectionShards ?? 0;
    return shards >= 1 && shards <= 8 ? shards : 1;
  });
  const [codexSearchModel, setCodexSearchModel] = useState(() => initialRow?.settings?.codexSearchModel ?? '');
  const [codexSearchOnly, setCodexSearchOnly] = useState(() => initialRow?.settings?.codexSearchOnly ?? false);
  const [codexImageOnly, setCodexImageOnly] = useState(() => initialRow?.settings?.codexImageOnly ?? false);
  const [codexImageModel, setCodexImageModel] = useState(() => initialRow?.settings?.codexImageModel ?? '');
  const [quotaReserve, setQuotaReserve] = useState<QuotaReserve | null>(() => initialRow?.settings?.quotaReserve ?? null);
  const [quotaRoutingMode, setQuotaRoutingMode] = useState<ChannelQuotaRoutingMode>(() => recallQuotaRoutingMode(initialRow?.settings));
  const [retryableStatusCodesText, setRetryableStatusCodesText] = useState(() =>
    formatRetryableStatusCodes(initialRow?.settings?.retryableStatusCodes)
  );
  const [retryableErrorPatternsText, setRetryableErrorPatternsText] = useState(() =>
    formatRetryableErrorPatterns(initialRow?.settings?.retryableErrorPatterns)
  );
  const [maxSingleChannelRetriesText, setMaxSingleChannelRetriesText] = useState(() =>
    formatMaxSingleChannelRetries(initialRow?.settings?.maxSingleChannelRetries)
  );
  const [responseTimeoutMode, setResponseTimeoutMode] = useState<'INHERIT' | 'CUSTOM'>(() =>
    initialRow?.settings?.responseTimeout?.mode === 'CUSTOM' ? 'CUSTOM' : 'INHERIT'
  );
  const [streamFirstEventTimeoutText, setStreamFirstEventTimeoutText] = useState(() =>
    formatResponseTimeoutSeconds(initialRow?.settings?.responseTimeout?.streamFirstEventTimeoutSeconds)
  );
  const [nonStreamResponseTimeoutText, setNonStreamResponseTimeoutText] = useState(() =>
    formatResponseTimeoutSeconds(initialRow?.settings?.responseTimeout?.nonStreamResponseTimeoutSeconds)
  );
  const userAgentInheritLabel = userAgentPassThroughSettings
    ? t('channels.dialogs.userAgentPassThrough.inheritWithValue', {
        value: t(
          userAgentPassThroughSettings.enabled
            ? 'channels.dialogs.userAgentPassThrough.enabled'
            : 'channels.dialogs.userAgentPassThrough.disabled'
        ),
      })
    : t('channels.dialogs.userAgentPassThrough.inherit');
  const passThroughInheritLabel = passThroughSettings
    ? t('channels.dialogs.bodyPassThrough.inheritWithValue', {
        value: t(passThroughSettings.enabled ? 'channels.dialogs.bodyPassThrough.enabled' : 'channels.dialogs.bodyPassThrough.disabled'),
      })
    : t('channels.dialogs.bodyPassThrough.inherit');
  const [apiKeyStrategy, setApiKeyStrategy] = useState<APIKeyStrategyValue>(() => initialRow?.settings?.apiKeyStrategy ?? 'sticky');
  const [apiKeyRoundRobinSwitchAfter, setApiKeyRoundRobinSwitchAfter] = useState<number>(
    () => initialRow?.settings?.apiKeyRoundRobinSwitchAfter ?? 1
  );

  // Describes the global timeout a channel field inherits when left empty.
  const formatGlobalTimeoutSeconds = (seconds: number | undefined): string => {
    if (seconds === undefined) {
      return t('channels.dialogs.responseTimeout.valueUnset');
    }
    if (seconds <= 0) {
      return t('channels.dialogs.responseTimeout.valueDisabled');
    }
    return `${seconds}s`;
  };
  const formatGlobalTimeoutPlaceholder = (seconds: number | undefined): string =>
    t('channels.dialogs.responseTimeout.inheritWithValue', { value: formatGlobalTimeoutSeconds(seconds) });

  // Use one draft for saving, listing models and exchanging credentials.
  const proxyConfig = useMemo<ProxyConfig>(() => ({
    type: proxyType,
    ...(proxyType === ProxyType.URL && {
      url: proxyUrl.trim(),
      username: proxyUsername || undefined,
      password: proxyPassword || undefined,
      disableConnectionReuse,
    }),
  }), [proxyType, proxyUrl, proxyUsername, proxyPassword, disableConnectionReuse]);
  const proxyDraft = proxyConfig;
  const missingProxy = proxyType === ProxyType.URL && !proxyConfig.url;
  const proxyChanged = proxyType !== (initialRow?.settings?.proxy?.type ?? ProxyType.ENVIRONMENT)
    || proxyUrl !== (initialRow?.settings?.proxy?.url ?? '')
    || proxyUsername !== (initialRow?.settings?.proxy?.username ?? '')
    || proxyPassword !== (initialRow?.settings?.proxy?.password ?? '')
    || disableConnectionReuse !== !!initialRow?.settings?.proxy?.disableConnectionReuse;

  const handleProxyPresetSelect = (presetUrl: string) => {
    const preset = proxyPresets.find((p) => p.url === presetUrl);
    if (preset) {
      setProxyType(ProxyType.URL);
      setProxyUrl(preset.url);
      setProxyUsername(preset.username || '');
      setProxyPassword(preset.password || '');
    }
  };

  // OAuth flows using the reusable hook
  // OAuth credentials are stored in apiKey field as JSON string, not in apiKeys array
  const codexOAuth = useOAuthFlow({
    startFn: codexOAuthStart,
    exchangeFn: codexOAuthExchange,
    proxyConfig,
    onSuccess: (credentials) => {
      form.setValue('credentials.apiKey', credentials, { shouldDirty: true, shouldValidate: true });
      form.clearErrors('credentials');
      setIssue(null);
    },
  });

  const claudecodeOAuth = useOAuthFlow({
    startFn: claudecodeOAuthStart,
    exchangeFn: claudecodeOAuthExchange,
    proxyConfig,
    onSuccess: (credentials) => {
      form.setValue('credentials.apiKey', credentials, { shouldDirty: true, shouldValidate: true });
      form.clearErrors('credentials');
      setIssue(null);
    },
  });

  const xaiOAuth = useOAuthFlow({
    startFn: xaiOAuthStart,
    exchangeFn: xaiOAuthExchange,
    proxyConfig,
    onSuccess: (credentials) => {
      form.setValue('credentials.apiKey', credentials, { shouldDirty: true, shouldValidate: true });
      form.clearErrors('credentials');
      setIssue(null);
    },
  });

  const antigravityOAuth = useOAuthFlow({
    startFn: antigravityOAuthStart,
    exchangeFn: antigravityOAuthExchange,
    proxyConfig,
    onSuccess: (credentials) => {
      form.setValue('credentials.apiKey', credentials, { shouldDirty: true, shouldValidate: true });
      form.clearErrors('credentials');
      setIssue(null);
    },
  });
  const { reset: resetCodexOAuth } = codexOAuth;
  const { reset: resetClaudecodeOAuth } = claudecodeOAuth;
  const { reset: resetXaiOAuth } = xaiOAuth;
  const { reset: resetAntigravityOAuth } = antigravityOAuth;

  // Provider-based selection state
  const [selectedProvider, setSelectedProvider] = useState<string>(() => {
    if (initialRow) {
      return getProviderFromChannelType(initialRow.type) || 'openai';
    }
    return 'openai';
  });
  const [selectedApiFormat, setSelectedApiFormat] = useState<ApiFormat>(() => {
    if (initialRow) {
      return getInitialApiFormatForChannel(
        initialRow.type,
        CHANNEL_CONFIGS[initialRow.type as ChannelType]?.apiFormat || OPENAI_CHAT_COMPLETIONS,
        initialRow.settings?.modelProtocols,
        initialRow.settings?.realtime
      );
    }
    return OPENAI_CHAT_COMPLETIONS;
  });
  const [realtimeHost, setRealtimeHost] = useState(initialRow?.settings?.realtime?.baseURL || undefined);
  const [realtimeTimeout, setRealtimeTimeout] = useState(getRealtimeHandshakeTimeoutInputValue(initialRow?.settings?.realtime?.handshakeTimeoutMs));
  const [realtimeClientEventsPerSecond, setRealtimeClientEventsPerSecond] = useState(getRealtimeClientEventsPerSecondInputValue(initialRow?.settings?.realtime?.clientEventsPerSecond));
  const [responsesTransport, setResponsesTransport] = useState<ResponsesTransport>(() => getResponsesTransportFromChannel(initialRow));
  const initialCodexResponses = useMemo(() => getCodexResponsesWebSocketState(initialRow), [initialRow]);
  // Scope a choice to its adapter. Switching from OAuth to a key-backed
  // gateway must never enable the other connection's transport.
  const [socketChoice, setSocketChoice] = useState<{ type: ChannelType; value: 'http' | 'available' | 'prefer' }>();
  const [nativeWebSocketPreference, setNativeWebSocketPreference] = useState<boolean>();
  const [useGeminiVertex, setUseGeminiVertex] = useState(() => {
    if (initialRow) {
      return initialRow.type === 'gemini_vertex';
    }
    return false;
  });
  const [useAnthropicAws, setUseAnthropicAws] = useState(() => {
    if (initialRow) {
      return initialRow.type === 'anthropic_aws';
    }
    return false;
  });
  const [useKimiCoding, setUseKimiCoding] = useState(() => {
    if (initialRow) {
      return initialRow.type === 'moonshot_coding';
    }
    return false;
  });

  const resetFetchedCatalog = useCallback(() => {
    setFetchedModels([]);
    setFetchedModelPrices({});
    setModelCatalog(undefined);
    setUseFetchedModels(false);
    setShowFetchedModelsPanel(false);
    setSelectedFetchedModels([]);
    setCatalogRemovals([]);
    setIsBulkSelecting(false);
    setModelConfirmation(null);
  }, []);

  // Get available providers (excluding fake types)
  const availableProviders = useMemo(
    () =>
      Object.entries(PROVIDER_CONFIGS)
        .filter(([, config]) => {
          // Filter out providers that only have fake types
          const nonFakeTypes = config.channelTypes.filter((t) => !t.endsWith('_fake'));
          return nonFakeTypes.length > 0;
        })
        .map(([key, config]) => ({
          key,
          label: t(`channels.providers.${key}`),
          icon: config.icon,
          channelTypes: config.channelTypes.filter((t) => !t.endsWith('_fake')),
        })),
    [t]
  );

  const formatProvider = brandFor(selectedProvider);
  const availableApiFormats = useMemo(() => {
    return getApiFormatsForProvider(formatProvider);
  }, [formatProvider]);

  const availableApiFormatOptions = useMemo<ApiFormatOption[]>(() => {
    if (customGateway) return [OPENAI_CHAT_COMPLETIONS, OPENAI_RESPONSES, OPENAI_RESPONSES_WEBSOCKET, ANTHROPIC_MESSAGES, GEMINI_CONTENTS];
    if (formatProvider !== 'openai') return availableApiFormats;

    const options: ApiFormatOption[] = [];
    for (const format of availableApiFormats) {
      options.push(format);
      if (format === OPENAI_RESPONSES) {
        options.push(OPENAI_RESPONSES_WEBSOCKET);
      }
    }
    return options;
  }, [availableApiFormats, formatProvider, customGateway]);

  const selectedApiFormatOption: ApiFormatOption =
    selectedApiFormat === OPENAI_RESPONSES && responsesTransport === 'websocket' ? OPENAI_RESPONSES_WEBSOCKET : selectedApiFormat;

  const getApiFormatLabel = useCallback(
    (format: ApiFormat) => {
      return t(`channels.dialogs.fields.apiFormat.formats.${format}`);
    },
    [t]
  );

  const getApiFormatOptionLabel = useCallback(
    (format: ApiFormatOption) => {
      if (format === OPENAI_RESPONSES_WEBSOCKET) {
        return t('channels.dialogs.fields.apiFormat.formats.openai/responses_websocket');
      }
      return getApiFormatLabel(format);
    },
    [getApiFormatLabel, t]
  );

  // Determine the actual channel type based on provider and API format
  const derivedChannelType = useMemo(() => {
    // If gemini/contents is selected and vertex checkbox is checked, use gemini_vertex
    if (selectedApiFormat === 'gemini/contents' && useGeminiVertex) {
      return 'gemini_vertex';
    }

    // If anthropic/messages is selected, check which variant is selected
    if (selectedApiFormat === 'anthropic/messages') {
      if (useAnthropicAws) return 'anthropic_aws';
      if (useKimiCoding) return 'moonshot_coding';
    }

    return getChannelTypeForApiFormat(selectedProvider, selectedApiFormat) || 'openai';
  }, [selectedProvider, selectedApiFormat, useGeminiVertex, useAnthropicAws, useKimiCoding]);

  // Duplicate drafts can inherit credentials without populating the fields.
  // Validate the complete create payload once the saved keys are resolved.
  const formSchema = initialRow ? updateChannelInputSchema : createChannelInputSchema;
  const [weightText, setWeightText] = useState(() => String(initialRow?.orderingWeight ?? 0));

  const form = useForm<z.input<typeof formSchema>, unknown, z.output<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    shouldFocusError: false,
    defaultValues: {
      type: initialRow?.type ?? derivedChannelType,
      baseURL: initialRow ? getInitialBaseURL(initialRow) : getDefaultBaseURL(derivedChannelType),
      name: initialRow?.name ?? '',
      policies: {
        ...initialRow?.policies,
        routingTier: initialRow?.policies?.routingTier ?? 'standard',
        stream: initialRow?.policies?.stream ?? 'unlimited',
        remoteCompaction:
          initialRow?.policies?.remoteCompaction ?? (initialRow?.policies?.supportsRemoteCompaction ? 'native' : 'auto'),
        supportsRemoteCompaction: initialRow?.policies?.supportsRemoteCompaction ?? false,
        webSearch: initialRow?.policies?.webSearch ?? 'native',
        imageGeneration: initialRow?.policies?.imageGeneration ?? 'native',
        codexSpeed: initialRow?.policies?.codexSpeed ?? 'auto',
        codexMemory: initialRow?.policies?.codexMemory ?? 'normal',
        supportsWebSearch: initialRow?.policies?.supportsWebSearch ?? true,
        codexIdentity: initialRow?.policies?.codexIdentity ?? 'off',
      },
      supportedModels: initialRow?.supportedModels ?? [],
      autoSyncSupportedModels: initialRow?.autoSyncSupportedModels ?? false,
      autoSyncModelPattern: initialRow?.autoSyncModelPattern || '',
      defaultTestModel: initialRow?.defaultTestModel ?? '',
      tags: initialRow?.tags ?? [],
      remark: initialRow?.remark ?? '',
      settings: initialRow?.settings ?? undefined,
      credentials: {
        // Both fields contain new input only. Saved flat keys and account
        // credentials stay in the authorized snapshot until submission.
        apiKey: undefined,
        apiKeys: [],
        vertexApiKeys: initialRow?.type === 'gemini_vertex' ? initialRow.credentials?.vertexApiKeys ?? [] : [],
        vertexServiceAccounts: initialRow?.type === 'gemini_vertex' ? initialRow.credentials?.vertexServiceAccounts ?? [] : [],
        managementApiKey: undefined,
        gcp: {
          region: initialRow?.credentials?.gcp?.region ?? '',
          projectID: initialRow?.credentials?.gcp?.projectID ?? '',
          jsonData: initialRow?.credentials?.gcp?.jsonData ?? '',
        },
      },
    },
  });
  const { dirtyFields } = form.formState;

  // These controls live outside react-hook-form, but navigating away must still
  // warn before discarding their edits.
  const localSettingsSnapshot = JSON.stringify({
    supportedModels,
    manualModels,
    proxyChanged,
    passThroughUserAgent,
    passThroughBody,
    httpProtocol,
    http2ConnectionShards,
    codexSearchModel,
    codexImageModel,
    codexSearchOnly,
    codexImageOnly,
    quotaReserve,
    quotaRoutingMode,
    retryableStatusCodesText,
    retryableErrorPatternsText,
    maxSingleChannelRetriesText,
    weightText,
    responseTimeoutMode,
    streamFirstEventTimeoutText,
    nonStreamResponseTimeoutText,
    apiKeyStrategy,
    apiKeyRoundRobinSwitchAfter,
    authMode,
    pendingAuthJSON: !!codexAuthJSONText.trim(),
    pendingSSO: !!xaiSSOToken.trim(),
    selectedProvider,
    selectedApiFormat,
    realtimeHost,
    realtimeTimeout,
    realtimeClientEventsPerSecond,
    responsesTransport,
    socketChoice,
    nativeWebSocketPreference,
    useGeminiVertex,
    useAnthropicAws,
    useKimiCoding,
  });
  const initialLocalSettings = useRef(localSettingsSnapshot);

  const vertexApiKeyFields = useFieldArray({ control: form.control, name: 'credentials.vertexApiKeys' });
  const vertexServiceAccountFields = useFieldArray({ control: form.control, name: 'credentials.vertexServiceAccounts' });
  const vertexServiceAccountRowsRef = useRef(vertexServiceAccountFields.fields);
  const vertexJSONReads = useRef(new Map<string, symbol>());
  useEffect(() => {
    vertexServiceAccountRowsRef.current = vertexServiceAccountFields.fields;
  }, [vertexServiceAccountFields.fields]);
  useEffect(() => {
    const pending = vertexJSONReads.current;
    return () => pending.clear();
  }, []);
  // A saved service account JSON holds a private key, so it stays collapsed until the
  // operator explicitly reopens it; new and blank rows start revealed.
  const [revealedServiceAccountIds, setRevealedServiceAccountIds] = useState<Set<string>>(new Set());
  const apiKeys = form.watch('credentials.apiKeys');
  const disableAPIKey = useDisableChannelAPIKey();
  const enableAPIKey = useEnableChannelAPIKey();
  const updatingKeyStatus = disableAPIKey.isPending || enableAPIKey.isPending;
  const isSubmitting = createChannel.isPending || duplicateChannel.isPending || updateChannelSettings.isPending;

  const {
    data: disabledKeys, isFetching: isFetchingDisabledKeys, isError: disabledKeysFailed, isFetchedAfterMount, refetch: reloadDisabledKeys,
  } = useChannelDisabledAPIKeys(currentRow?.id || '', {
    enabled: isEdit && !!currentRow?.id && showApiKeysPanel && channelPermissions.canWrite,
  });
  const disabledKeySet = useMemo(
    () => new Set(((isFetchedAfterMount && !disabledKeysFailed ? disabledKeys : undefined) ?? initialRow?.disabledAPIKeys ?? []).map(({ key }) => key)),
    [disabledKeys, initialRow?.disabledAPIKeys, isFetchedAfterMount, disabledKeysFailed]
  );
  const savedFlatKeys = useMemo(() => {
    const keys = channelKeys(initialRow);
    // Duplicating a channel does not inherit its disabled state. Never
    // silently reactivate a disabled source key on the copy.
    return isDuplicate ? keys.filter((key) => !disabledKeySet.has(key)) : keys;
  }, [initialRow, isDuplicate, disabledKeySet]);

  useEffect(() => {
    if (!open || !isDuplicate || !duplicateFromRow) return;
    if (!allChannelNamesLoaded) return;
    if (hasAutoSetDuplicateNameRef.current) return;

    const currentName = form.getValues('name');
    if (currentName !== duplicateFromRow.name) {
      return;
    }

    const nextName = getNextDuplicateName(duplicateFromRow.name, new Set(allChannelNames));
    form.setValue('name', nextName);
    hasAutoSetDuplicateNameRef.current = true;
  }, [open, isDuplicate, duplicateFromRow, allChannelNamesLoaded, allChannelNames, form]);
  const selectedType = form.watch('type') as ChannelType | undefined;
  const isGeminiVertex = (selectedType || derivedChannelType) === 'gemini_vertex';
  const watchedAutoSync = form.watch('autoSyncSupportedModels');
  const watchedAutoSyncPattern = form.watch('autoSyncModelPattern');

  const activeChannelType = selectedType || derivedChannelType;
  const isCodexType = activeChannelType === 'codex';
  const isNativeResponsesWS = activeChannelType === 'openai_responses' && selectedApiFormatOption === OPENAI_RESPONSES_WEBSOCKET;
  const sameTransportType = initialRow?.type === activeChannelType;
  const savedPreference = sameTransportType && initialRow?.settings?.preferResponsesWebSocket === true;
  const isAntigravityType = activeChannelType === 'antigravity';
  const isClineType = activeChannelType === 'cline';
  const isClaudeCodeType = activeChannelType === 'claudecode';
  const isCopilotType = activeChannelType === 'github_copilot';
  const isXAISubscriptionType = activeChannelType === 'xai_subscription';
  const isZenmuxType = ['zenmux', 'zenmux_responses', 'zenmux_anthropic', 'zenmux_gemini', 'zenmux_video'].includes(activeChannelType);
  const isCommandCodeType = activeChannelType === 'commandcode' || activeChannelType === 'commandcode_anthropic';
  const isOllamaType = activeChannelType === 'ollama' || activeChannelType === 'ollama_anthropic';

  // OAuth providers cannot have their provider/API format changed during edit.
  // Derived from currentRow credentials so it stays stable across re-renders
  // and is not affected by mutable authMode state.
  const isOAuthChannel = useMemo(() => {
    if (!isEdit || !currentRow) return false;
    if (alwaysOAuthProviderKeys.includes(currentRow.type)) return true;
    if (currentRow.type === 'codex') return isOfficialCodexChannel(currentRow);
    if (currentRow.type === 'claudecode') return isOfficialClaudeCodeChannel(currentRow);
    return false;
  }, [isEdit, currentRow]);

  const wrapUnsupported = useCallback(
    (enabled: boolean, children: React.ReactNode, wrapperClassName: string) => {
      if (!enabled) return children;
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className={wrapperClassName}>{children}</span>
          </TooltipTrigger>
          <TooltipContent>
            <p>{t('channels.dialogs.fields.unsupported')}</p>
          </TooltipContent>
        </Tooltip>
      );
    },
    [t]
  );

  const baseURLPlaceholder = useMemo(() => {
    if (customGateway) {
      if (responsesTransport === 'websocket') return 'wss://gateway.example/v1';
      if (selectedApiFormat === ANTHROPIC_MESSAGES) return 'https://gateway.example';
      return selectedApiFormat === GEMINI_CONTENTS ? 'https://gateway.example/v1beta' : 'https://gateway.example/v1';
    }
    const currentType = selectedType || derivedChannelType;
    if (selectedApiFormat === OPENAI_RESPONSES && responsesTransport === 'websocket') {
      const websocketBaseURL = getResponsesWebSocketBaseURL(currentType);
      if (websocketBaseURL) {
        return websocketBaseURL;
      }
    }
    const defaultURL = getDefaultBaseURL(currentType);
    if (defaultURL) {
      return defaultURL;
    }
    return t('channels.dialogs.fields.baseURL.placeholder');
  }, [selectedType, derivedChannelType, selectedApiFormat, responsesTransport, customGateway, t]);

  const watchedBaseURL = form.watch('baseURL');
  const flatMode = authMode === 'third-party' ? 'third-party' : 'api-key';
  const fetchAddress = getModelFetchBaseURL(selectedApiFormat, watchedBaseURL, realtimeHost);
  const activeTarget = credentialTarget(activeChannelType, flatMode, fetchAddress);
  const originalFormat = initialRow && getInitialApiFormatForChannel(
    initialRow.type,
    CHANNEL_CONFIGS[initialRow.type]?.apiFormat || OPENAI_CHAT_COMPLETIONS,
    initialRow.settings?.modelProtocols,
    initialRow.settings?.realtime
  );
  const originalTarget = initialRow && originalFormat
    ? credentialTarget(
        initialRow.type,
        getSavedAuthMode(initialRow) === 'third-party' ? 'third-party' : 'api-key',
        getModelFetchBaseURL(originalFormat, getInitialBaseURL(initialRow), initialRow.settings?.realtime?.baseURL ?? undefined)
      )
    : null;
  const sameTarget = !!originalTarget && activeTarget === originalTarget;
  const changedDestination = !!initialRow && !sameTarget;
  const resetsEndpoints = changedDestination && !!initialRow?.endpoints?.some((endpoint) => endpoint.baseURL || endpoint.path);
  const hasSavedKeys = savedFlatKeys.length > 0;
  const hasSavedAccount = isAccountChannel(initialRow);
  const canKeepKeys = sameTarget && hasSavedKeys;
  const replacing = canKeepKeys && replaceKeys;
  const typedKey = !!keyTarget && keyTarget === activeTarget && !!apiKeys?.some((key) => key.trim());
  const staleDraft = !!keyTarget && keyTarget !== activeTarget;
  const needsFreshKey = staleDraft || (changedDestination && !typedKey);
  const keyPlan = useMemo(
    () => planChannelKeys(sameTarget ? savedFlatKeys : [], staleDraft ? [] : apiKeys ?? [], removedKeys, replacing),
    [apiKeys, removedKeys, replacing, sameTarget, savedFlatKeys, staleDraft]
  );
  const apiKeysCount = keyPlan.keys.length;
  const hasEnabledKey = hasEnabledCredential(keyPlan.keys, disabledKeySet);
  const usingFlatKeys = !isGeminiVertex && activeChannelType !== 'anthropic_gcp' &&
    !alwaysOAuthProviderKeys.includes(activeChannelType) &&
    (!(isCodexType || isClaudeCodeType) || authMode === 'third-party');
  const savedConnection = sameTarget ? initialRow : undefined;
  const capabilities = editorCapabilities({
    type: activeChannelType,
    primary: selectedApiFormatOption,
    saved: savedConnection,
    account: !usingFlatKeys,
    realtime: isRealtimeProtocol(selectedApiFormat),
    models: supportedModels,
    protocols: savedConnection?.settings?.modelProtocols,
  });
  const showTransport = capabilities.transport && !isNativeResponsesWS;
  const selectedSocket = showTransport && socketChoice?.type === activeChannelType ? socketChoice.value : undefined;
  const storedFormats = savedConnection ? getEffectiveResponsesFormats(savedConnection) : [];
  const savedSocket = isCodexType
    ? (savedConnection ? initialCodexResponses.enabled : authMode !== 'third-party')
    : storedFormats.includes(OPENAI_RESPONSES_WEBSOCKET);
  const onlySocket = !!savedConnection && (isCodexType
    ? initialCodexResponses.webSocketOnly
    : savedSocket && !storedFormats.includes(OPENAI_RESPONSES));
  const socketMode = selectedSocket ?? (onlySocket ? 'socket' : !savedSocket ? 'http' : savedPreference && sameTarget ? 'prefer' : 'available');
  const socketEnabled = socketMode !== 'http';
  const translatedProtocols = savedConnection
    ? translateLegacyCodexModelProtocols(savedConnection, savedConnection.settings?.modelProtocols)
    : undefined;
  const lockedSockets = pinnedSocketCount(translatedProtocols ?? savedConnection?.settings?.modelProtocols);
  const usingAccount = !usingFlatKeys && !isGeminiVertex && activeChannelType !== 'anthropic_gcp';
  // Removal indices and whole-list replacement belong to the original
  // destination. Never restore destructive choices after switching away.
  useLayoutEffect(() => {
    if (!sameTarget || !usingFlatKeys) {
      setRemovedKeys((previous) => previous.size ? new Set() : previous);
      setReplaceKeys(false);
      setConfirmReplacement(false);
    }
    if (sameTarget && staleDraft && usingFlatKeys) {
      form.setValue('credentials.apiKeys', [], { shouldDirty: true });
      setKeyTarget(null);
    }
  }, [form, sameTarget, staleDraft, usingFlatKeys]);

  const credentialValues = form.watch('credentials');
  const savedOAuth = sameTarget && !!(initialRow?.credentials?.isOAuth || initialRow?.credentials?.oauth?.accessToken);
  const quotaAccount = supportsQuotaReserve(
    activeChannelType, authMode, savedOAuth, credentialValues?.apiKey || (sameTarget ? initialRow?.credentials?.apiKey : undefined)
  );
  const collectionDisabled = canReadSystemSettings && quotaCollection && (!quotaCollection.enabled ||
    quotaCollection.providers.some(({ provider, enabled }) => provider === activeChannelType && !enabled));
  const canConfigureReserve = quotaAccount && !collectionDisabled;
  const preserveLegacyReserve = isEdit && sameTarget && !canConfigureReserve &&
    !!currentRow?.settings?.quotaReserve && currentRow.settings.quotaReserve === quotaReserve;
  // The target can also change while a project credential is being edited.
  // A project name or region edit must not authorize sending its old secret.
  const savedProjectSecrets = new Set([
    ...(initialRow?.credentials?.vertexApiKeys ?? []).map((entry) => entry.apiKey.trim()),
    ...(initialRow?.credentials?.vertexServiceAccounts ?? []).map((entry) => entry.jsonData.trim()),
    initialRow?.credentials?.gcp?.jsonData.trim(),
  ].filter(Boolean));
  const inheritedProjectSecret = !sameTarget && (
    (isGeminiVertex && (
      credentialValues?.vertexApiKeys?.some((row) => savedProjectSecrets.has(row.apiKey.trim())) ||
      credentialValues?.vertexServiceAccounts?.some((row) => savedProjectSecrets.has(row.jsonData.trim()))
    )) ||
    (activeChannelType === 'anthropic_gcp' && savedProjectSecrets.has(credentialValues?.gcp?.jsonData?.trim()))
  );
  const claudeCredential = isClaudeCodeType
    ? getFetchModelsApiKey({
        type: activeChannelType,
        authMode,
        oauthApiKey: credentialValues?.apiKey,
        apiKeys,
      })
    : undefined;
  // Invalidate synchronously when any credential field changes. This includes
  // Vertex rows, OAuth imports and newly appended keys.
  useLayoutEffect(() => {
    const subscription = form.watch((_, { name }) => {
      if (name === 'credentials' || name?.startsWith('credentials.')) {
        catalogGeneration.current++;
        resetFetchedCatalog();
      }
    });
    return () => subscription.unsubscribe();
  }, [form, resetFetchedCatalog]);
  useLayoutEffect(() => {
    resetFetchedCatalog();
    setShowApiKey(false);
    setShowApiKeysPanel(false);
    setRevealedServiceAccountIds(new Set());
    return () => { catalogGeneration.current++; };
  }, [activeChannelType, authMode, selectedApiFormat, responsesTransport, watchedBaseURL, realtimeHost, currentRow?.id,
      proxyType, proxyConfig, disableConnectionReuse, open, resetFetchedCatalog]);
  const socketURL = showTransport && socketEnabled
    ? responsesSocketPreview(watchedBaseURL, savedConnection?.endpoints)
    : undefined;

  function hasPresetCredentials(credentials: z.input<typeof formSchema>['credentials']) {
    return Boolean(
      xaiSSOToken.trim() || codexAuthJSONText.trim() ||
      credentials?.apiKey?.trim() ||
      credentials?.apiKeys?.some(key => key.trim()) ||
      credentials?.managementApiKey?.trim() ||
      credentials?.gcp?.jsonData?.trim() ||
      credentials?.vertexApiKeys?.some(row => row.apiKey?.trim()) ||
      credentials?.vertexServiceAccounts?.some(row => row.jsonData?.trim())
    );
  }

  function applyProviderPreset({ key, provider }: { key: string; provider: PluginProvider }) {
    if (!canUsePresets || hasPresetCredentials(form.getValues('credentials'))) return;
    if (key === selectedPreset?.key) {
      closeProviderPicker();
      return;
    }
    const format = provider.protocol === 'anthropic' ? 'anthropic/messages' : OPENAI_CHAT_COMPLETIONS;
    const type = getChannelTypeForApiFormat(provider.protocol, format);
    if (!type) return;

    setShowDirectory(false);
    selectTab('connect');
    setCustomGateway(false);
    setSelectedPreset({ key, name: provider.name });
    setIssue(null);
    setShowAllSuggestions(false);
    setRealtimeHost(undefined);
    setRealtimeTimeout(getRealtimeHandshakeTimeoutInputValue(undefined));
    setRealtimeClientEventsPerSecond(getRealtimeClientEventsPerSecondInputValue(undefined));
    keyDraft.current = null;
    setManualModels([]);
    setRecentlyAdded([]);
    showFields('connection');
    setSelectedProvider(provider.protocol);
    setSelectedApiFormat(format);
    setUseAnthropicAws(false);
    setUseGeminiVertex(false);
    setUseKimiCoding(false);
    setResponsesTransport('http');
    setAuthMode('official');
    setFetchedModels([]);
    setUseFetchedModels(false);
    setSupportedModels([...provider.models]);
    form.setValue('type', type, { shouldDirty: true });
    form.setValue('name', provider.name, { shouldDirty: true });
    form.setValue('baseURL', provider.baseURL, { shouldDirty: true });
    form.setValue('supportedModels', [...provider.models], { shouldDirty: true });
    form.setValue('defaultTestModel', provider.models[0] ?? '', { shouldDirty: true });
  }

  // Sync form type when provider or API format changes
  const handleProviderChange = useCallback(
    (provider: string) => {
      if (isOAuthChannel) return;
      if (isEdit && alwaysOAuthProviderKeys.includes(provider)) return;
      setSelectedPreset(undefined);
      setSelectedProvider(provider);
      setRealtimeHost(undefined);
      setRealtimeTimeout(getRealtimeHandshakeTimeoutInputValue(undefined));
      setRealtimeClientEventsPerSecond(getRealtimeClientEventsPerSecondInputValue(undefined));
      setAuthMode(isEdit && ['codex', 'claudecode'].includes(provider) ? 'third-party' : 'official');

      if (provider !== 'gemini') {
        setUseGeminiVertex(false);
      }
      if (provider !== 'anthropic') {
        setUseAnthropicAws(false);
      }
      if (provider !== 'moonshot') {
        setUseKimiCoding(false);
      }

      if (provider === 'codex') {
        setSelectedApiFormat(OPENAI_RESPONSES);
        form.setValue('type', 'codex');
        if (!isEdit) {
          const baseURL = getDefaultBaseURL('codex');
          if (baseURL) {
            form.setValue('baseURL', baseURL, { shouldDirty: true });
          }
          setFetchedModels([]);
          setUseFetchedModels(false);
        }
        return;
      }

      if (provider === 'xai_subscription') {
        setSelectedApiFormat(OPENAI_RESPONSES);
        setResponsesTransport('http');
        form.setValue('type', 'xai_subscription');
        if (!isEdit) {
          const baseURL = getDefaultBaseURL('xai_subscription');
          if (baseURL) {
            form.setValue('baseURL', baseURL, { shouldDirty: true });
          }
          setFetchedModels([]);
          setUseFetchedModels(false);
        }
        return;
      }

      if (provider === 'antigravity') {
        setSelectedApiFormat(GEMINI_CONTENTS);
        form.setValue('type', 'antigravity');
        if (!isEdit) {
          setFetchedModels([]);
          setUseFetchedModels(false);
          if (!isDuplicate) {
            const baseURL = getDefaultBaseURL('antigravity');
            if (baseURL) {
              form.resetField('baseURL', { defaultValue: baseURL });
            }
          }
        }
        return;
      }

      const formats = getApiFormatsForProvider(provider);
      const currentFormat = selectedApiFormat;
      let newFormat = currentFormat;

      if (!formats.includes(currentFormat)) {
        newFormat = formats[0] || 'openai/chat_completions';
      }

      setSelectedApiFormat(newFormat);
      const newChannelType =
        provider === 'gemini' && newFormat === 'gemini/contents' && useGeminiVertex
          ? 'gemini_vertex'
          : provider === 'anthropic' && newFormat === 'anthropic/messages' && useAnthropicAws
            ? 'anthropic_aws'
            : provider === 'moonshot' && newFormat === 'anthropic/messages' && useKimiCoding
              ? 'moonshot_coding'
              : getChannelTypeForApiFormat(provider, newFormat);
      if (newChannelType) {
        form.setValue('type', newChannelType);
        if (!isEdit) {
          if (!isDuplicate) {
            const baseURL = getDefaultBaseURL(newChannelType);
            if (baseURL) {
              form.resetField('baseURL', { defaultValue: baseURL });
            }
          }
          setFetchedModels([]);
          setUseFetchedModels(false);
        }
      }
    },
    [form, useGeminiVertex, useAnthropicAws, useKimiCoding, isDuplicate, isEdit, selectedApiFormat, isOAuthChannel]
  );

  const handleApiFormatChange = useCallback(
    (formatOption: ApiFormatOption, provider = selectedProvider) => {
      if (isOAuthChannel || provider === 'codex' || provider === 'antigravity') return;

      const format = formatOption === OPENAI_RESPONSES_WEBSOCKET ? OPENAI_RESPONSES : formatOption;
      const nextResponsesTransport = formatOption === OPENAI_RESPONSES_WEBSOCKET ? 'websocket' : 'http';

      setSelectedApiFormat(format);
      setResponsesTransport(nextResponsesTransport);

      // Reset vertex checkbox if not gemini/contents
      if (format !== 'gemini/contents') {
        setUseGeminiVertex(false);
      }
      // Reset anthropic/kimi checkboxes if not anthropic/messages
      if (format !== 'anthropic/messages') {
        setUseAnthropicAws(false);
        setUseKimiCoding(false);
      }

      const channelTypeFromFormat = getChannelTypeForApiFormat(provider, format);
      const newChannelType =
        format === 'gemini/contents' && useGeminiVertex
          ? 'gemini_vertex'
          : format === 'anthropic/messages' && useAnthropicAws
            ? 'anthropic_aws'
            : format === 'anthropic/messages' && useKimiCoding
              ? 'moonshot_coding'
              : channelTypeFromFormat;
      if (newChannelType) {
        form.setValue('type', newChannelType);

        if (!isEdit) {
          const baseURLFieldState = form.getFieldState('baseURL', form.formState);
          if (nextResponsesTransport === 'websocket') {
            const baseURL = getResponsesWebSocketBaseURL(newChannelType);
            if (baseURL) {
              form.resetField('baseURL', { defaultValue: baseURL });
            }
          } else if (!baseURLFieldState.isDirty && !isDuplicate) {
            const baseURL = getDefaultBaseURL(newChannelType);
            if (baseURL) {
              form.resetField('baseURL', { defaultValue: baseURL });
            }
          }
        }
      }
    },
    [selectedProvider, form, useGeminiVertex, useAnthropicAws, useKimiCoding, isDuplicate, isEdit, isOAuthChannel]
  );

  const handleGeminiVertexChange = useCallback(
    (checked: boolean) => {
      if (isOAuthChannel) return;
      setUseGeminiVertex(checked);

      if (selectedApiFormat === 'gemini/contents') {
        const newChannelType = checked ? 'gemini_vertex' : 'gemini';
        form.setValue('type', newChannelType);

        if (!isEdit) {
          const baseURLFieldState = form.getFieldState('baseURL', form.formState);
          if (!baseURLFieldState.isDirty && !isDuplicate) {
            const baseURL = getDefaultBaseURL(newChannelType);
            if (baseURL) {
              form.resetField('baseURL', { defaultValue: baseURL });
            }
          }
        }
      }
    },
    [selectedApiFormat, form, isDuplicate, isEdit, isOAuthChannel]
  );

  const handleAnthropicAwsChange = useCallback(
    (checked: boolean) => {
      if (isOAuthChannel) return;
      setUseAnthropicAws(checked);

      if (selectedApiFormat === 'anthropic/messages') {
        const newChannelType = checked ? 'anthropic_aws' : 'anthropic';
        form.setValue('type', newChannelType);

        if (!isEdit) {
          const baseURLFieldState = form.getFieldState('baseURL', form.formState);
          if (!baseURLFieldState.isDirty && !isDuplicate) {
            const baseURL = getDefaultBaseURL(newChannelType);
            if (baseURL) {
              form.resetField('baseURL', { defaultValue: baseURL });
            }
          }
        }
      }
    },
    [selectedApiFormat, form, isDuplicate, isEdit, isOAuthChannel]
  );

  const handleKimiCodingChange = useCallback(
    (checked: boolean) => {
      if (isOAuthChannel) return;
      setUseKimiCoding(checked);

      if (selectedApiFormat === 'anthropic/messages') {
        const newChannelType = checked ? 'moonshot_coding' : 'moonshot_anthropic';
        form.setValue('type', newChannelType);

        if (!isEdit) {
          const baseURLFieldState = form.getFieldState('baseURL', form.formState);
          if (!baseURLFieldState.isDirty && !isDuplicate) {
            const baseURL = getDefaultBaseURL(newChannelType);
            if (baseURL) {
              form.resetField('baseURL', { defaultValue: baseURL });
            }
          }
        }
      }
    },
    [selectedApiFormat, form, isDuplicate, isEdit, isOAuthChannel]
  );

  // The Command Code quota cookie only exists on Command Code channel types.
  // Reset the reveal state as soon as the active type leaves the two types.
  useEffect(() => {
    if (!isCommandCodeType) {
      setShowCommandCodeAuthCookie(false);
    }
    if (!isOllamaType) {
      setShowOllamaAuthCookie(false);
    }
  }, [isCommandCodeType, isOllamaType]);

  useEffect(() => {
    if (!isCodexType || authMode !== 'official') {
      resetCodexOAuth();
    }
    if (selectedProvider !== 'claudecode' || authMode !== 'official') {
      resetClaudecodeOAuth();
    }
    if (selectedProvider !== 'antigravity') {
      resetAntigravityOAuth();
    }
    if (selectedProvider !== 'xai_subscription') {
      resetXaiOAuth();
      setXaiSSOToken('');
    }

    if (isEdit || isDuplicate) return;
    const providerToChannelType: Partial<Record<string, ChannelType>> = {
      claudecode: authMode === 'official' ? 'claudecode' : undefined,
      codex: authMode === 'official' || authMode === 'auth-json' ? 'codex' : undefined,
      antigravity: 'antigravity',
      xai_subscription: 'xai_subscription',
    };

    const channelTypeForURL: ChannelType | undefined = providerToChannelType[selectedProvider];

    if (channelTypeForURL) {
      const baseURL = getDefaultBaseURL(channelTypeForURL);
      if (baseURL) {
        // Use setValue instead of resetField to avoid infinite loop
        const currentURL = form.getValues('baseURL');
        if (!currentURL || currentURL !== baseURL) {
          form.setValue('baseURL', baseURL);
        }
      }
    }
  }, [
    isEdit,
    isDuplicate,
    isCodexType,
    selectedProvider,
    authMode,
    form,
    resetCodexOAuth,
    resetClaudecodeOAuth,
    resetAntigravityOAuth,
    resetXaiOAuth,
  ]);

  // Zod also sees the live list when an empty legacy channel gains its first model.
  useEffect(() => {
    if (open) form.setValue('supportedModels', supportedModels);
  }, [form, open, supportedModels]);

  const watchedDefaultTestModel = form.watch('defaultTestModel');
  useEffect(() => {
    if (supportedModels.length === 0) {
      if (watchedDefaultTestModel) form.setValue('defaultTestModel', '');
      return;
    }
    const realtimeModels = getRealtimeQuickModels(selectedApiFormat);
    const realtimeTestModel = realtimeModels && supportedModels.find((model) => realtimeModels.includes(model));
    if (realtimeModels && realtimeTestModel && (!watchedDefaultTestModel || !realtimeModels.includes(watchedDefaultTestModel) || !supportedModels.includes(watchedDefaultTestModel))) {
      form.setValue('defaultTestModel', realtimeTestModel);
      return;
    }
    if (!realtimeModels && watchedDefaultTestModel && isRealtimeQuickModel(watchedDefaultTestModel)) {
      const ordinaryTestModel = supportedModels.find((model) => !isRealtimeQuickModel(model));
      if (ordinaryTestModel) {
        form.setValue('defaultTestModel', ordinaryTestModel);
        return;
      }
    }
    if (!watchedDefaultTestModel || !supportedModels.includes(watchedDefaultTestModel)) {
      form.setValue('defaultTestModel', supportedModels[0]);
    }
  }, [supportedModels, watchedDefaultTestModel, selectedApiFormat, form]);

  const renderOAuthSection = useCallback(
    (oauth: ReturnType<typeof useOAuthFlow>, description: string) => (
      <section className='min-w-0 space-y-3' data-testid='oauth-login'>
        <p className='text-sm text-muted-foreground'>{description}</p>
        <div className='flex flex-wrap items-center gap-2'>
          <Button id='channel-oauth-start' type='button' variant='secondary' data-testid='oauth-start' onClick={oauth.start} disabled={oauth.isStarting || oauth.isExchanging}>
            {oauth.isStarting ? t('channels.dialogs.oauth.buttons.starting') : t('channels.dialogs.oauth.buttons.startOAuth')}
          </Button>
          {oauth.authUrl && (
            <Button asChild variant='outline'>
              <a data-testid='oauth-authorize' href={oauth.authUrl} target='_blank' rel='noreferrer noopener'>
                {t('channels.dialogs.oauth.buttons.openOAuthLink')}
              </a>
            </Button>
          )}
        </div>
        {oauth.authUrl && (
          <>
            <details>
              <summary className='cursor-pointer py-2 text-sm'>{t('channels.dialogs.oauth.labels.authorizationUrl')}</summary>
              <Textarea aria-label={t('channels.dialogs.oauth.labels.authorizationUrl')} value={oauth.authUrl}
                readOnly className='min-h-[60px] resize-none font-mono text-xs' />
            </details>
            <label className='grid min-w-0 gap-2 text-sm'>
              {t('channels.dialogs.oauth.labels.callbackUrl')}
              <Textarea value={oauth.callbackUrl} onChange={e => oauth.setCallbackUrl(e.target.value)}
                autoComplete='off' spellCheck={false} placeholder={t('channels.dialogs.oauth.placeholders.callbackUrl')}
                className='min-h-[80px] resize-y font-mono text-xs' />
            </label>
            <Button type='button' onClick={oauth.exchange}
              disabled={missingProxy || oauth.isExchanging || oauth.isStarting || !oauth.sessionId || !oauth.callbackUrl.trim()}>
              {oauth.isExchanging
                ? t('channels.dialogs.oauth.buttons.exchanging')
                : t('channels.dialogs.oauth.buttons.exchangeAndFillApiKey')}
            </Button>
            <p className='text-xs text-muted-foreground'>{t('channels.dialogs.proxy.oauthHint')}</p>
          </>
        )}
      </section>
    ),
    [missingProxy, t]
  );

  const applyXAISSO = useCallback(async () => {
    const generation = catalogGeneration.current;
    if (missingProxy) {
      toast.error(t('channels.editor.proxyRequired'));
      return;
    }
    const token = xaiSSOToken.trim();
    if (!token) {
      toast.error(t('channels.dialogs.xaiSso.errors.required'));
      return;
    }

    setIsImportingXAISSO(true);
    try {
      const result = await xaiDecodeSSO({
        sso_token: token,
        proxy: proxyConfig,
      });
      if (generation !== catalogGeneration.current) return;
      setIssue(null);
      form.clearErrors('credentials');
      form.setValue('credentials.apiKey', result.credentials, {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: true,
      });
      setXaiSSOToken('');
      toast.success(t('channels.dialogs.xaiSso.messages.imported'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setIsImportingXAISSO(false);
    }
  }, [form, missingProxy, proxyConfig, t, xaiSSOToken]);

  const applyCodexAuthJSON = useCallback(async () => {
    try {
      const generation = catalogGeneration.current;
      const result = await codexDecodeAuthJSON({ auth_json: codexAuthJSONText });
      if (generation !== catalogGeneration.current) return;
      setIssue(null);
      form.clearErrors('credentials');
      form.setValue('credentials.apiKey', result.credentials, {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: true,
      });
      setCodexAuthJSONText((draft) => draft === codexAuthJSONText ? '' : draft);
      toast.success(t('channels.dialogs.codexAuthJson.messages.applied'));
    } catch {
      toast.error(t('channels.dialogs.codexAuthJson.messages.invalid'));
    }
  }, [codexAuthJSONText, form, t]);

  const savedMode = getSavedAuthMode(currentRow);
  const keepSavedClaudeOAuth = isEdit && sameTarget && currentRow?.type === 'claudecode' && authMode === 'official' &&
    isOfficialClaudeCodeChannel(currentRow) && !dirtyFields.credentials?.apiKey;
  const keepSavedCredentials =
    currentRow?.type === activeChannelType &&
    sameTarget &&
    (!savedMode || savedMode === authMode || (savedMode === 'official' && authMode === 'auth-json')) &&
    (usingFlatKeys
      ? !keyPlan.changed && !credentialValues?.managementApiKey?.trim()
      : usingAccount ? !dirtyFields.credentials?.apiKey : !hasCredentialEdits(dirtyFields.credentials));
  const { credentials: dirtyCredentials, ...otherFields } = dirtyFields;
  const hasFormChanges = hasCredentialEdits(otherFields) || replaceKeys || removedKeys.size > 0 ||
    (usingFlatKeys ? keyPlan.changed || keyPlan.invalid || staleDraft || !!credentialValues?.managementApiKey?.trim() : hasCredentialEdits(dirtyCredentials));
  const hasUpstreamChanges = hasFormChanges || localSettingsSnapshot !== initialLocalSettings.current || extrasDirty(extras);
  const hasDraftChanges = hasUpstreamChanges || JSON.stringify(limits.initial) !== JSON.stringify(limits.values);
  const replaceSavedSet = hasSavedKeys && (replacing || !sameTarget || !usingFlatKeys || !keyPlan.retained.length);

  const onSubmit = async (values: z.infer<typeof formSchema>, destination?: EditorDestination) => {
    let saved: Channel;
    setIssue(null);
    if (isSubmitting || updatingKeyStatus || !channelPermissions.canWrite) return;
    if (!values.name?.trim()) {
      form.setError('name', { type: 'required', message: t('channels.editor.nameRequired') });
      showFields('connection', true);
      return;
    }
    if (supportedModels.length === 0) {
      reportIssue('models', 'channel-model-entry', t('channels.editor.needModel'));
      return;
    }
    if (inheritedProjectSecret) {
      reportIssue('connection', 'channel-credential-target', t('channels.editor.projectTarget'));
      return;
    }
    if (showKeyInput) {
      const keyError = needsFreshKey ? 'channels.editor.newTarget'
        : keyPlan.invalid ? 'channels.editor.invalidKey'
        : !apiKeysCount && (activeChannelType !== 'anthropic_aws' || replacing || hasSavedKeys)
          ? 'channels.editor.keyRequired'
          : isEdit && keyPlan.changed && !hasEnabledKey ? 'channels.dialogs.fields.apiKey.mustKeepOneEnabled'
          : undefined;
      if (keyError) {
        form.setError('credentials.apiKeys', { type: 'manual', message: t(keyError) });
        showFields('connection', true);
        return;
      }
    }
    const newWeight = parseOrderingWeightInput(weightText, 0, 100);
    const changeWeight = !currentRow || weightText !== String(currentRow.orderingWeight ?? 0);
    if (changeWeight && newWeight === null) {
      reportIssue('routing', 'channel-routing-weight', t('channels.dialogs.bulkOrdering.errors.invalidWeight', { min: 0, max: 100 }));
      return;
    }
    if (missingProxy) {
      reportIssue('connection', 'channel-proxy-url', t('channels.editor.proxyRequired'));
      return;
    }
    if (values.autoSyncSupportedModels && patternError) {
      showFields('models', true, 'channel-sync-pattern');
      return;
    }
    try {
      if (quotaReserve && !canConfigureReserve && !preserveLegacyReserve) {
        reportIssue('quota', 'quota-reserve-enabled', t('channels.editor.disableReserve'));
        return;
      }
      if (quotaReserve && quotaReserve.fiveHourPercent == null && quotaReserve.sevenDayPercent == null) {
        reportIssue('quota', canConfigureReserve ? 'quota-reserve-fiveHourPercent' : 'quota-reserve-enabled',
          t('channels.dialogs.fields.quotaReserve.empty'));
        return;
      }
      if ((isCodexType || isClaudeCodeType) && quotaReserve &&
        [quotaReserve.fiveHourPercent, quotaReserve.sevenDayPercent].some((percent) => percent != null && (!Number.isInteger(percent) || percent < 1 || percent > 100))) {
        const fiveHour = quotaReserve.fiveHourPercent;
        const invalidFiveHour = fiveHour != null && (!Number.isInteger(fiveHour) || fiveHour < 1 || fiveHour > 100);
        reportIssue('quota', invalidFiveHour ? 'quota-reserve-fiveHourPercent' : 'quota-reserve-sevenDayPercent',
          t('channels.dialogs.fields.quotaReserve.validation'));
        return;
      }

      const retryableStatusCodes = parseRetryableStatusCodesInput(retryableStatusCodesText);
      const extraChanges = extrasPatch(extras, supportedModels);
      if (extraChanges.error) {
        const { page, id, message } = extraChanges.error;
        reportIssue(page, id, t(message));
        return;
      }
      const limitChanges = limitsPatch(limits);
      if (limitChanges.error) {
        const { id, message } = limitChanges.error;
        reportIssue('limits', id, t(message));
        return;
      }

      if (retryableStatusCodes === null) {
        reportIssue('reliability', 'channel-retry-status', t('channels.dialogs.retryableStatusCodes.validation'));
        return;
      }

      const retryableErrorPatterns = parseRetryableErrorPatternsInput(retryableErrorPatternsText);
      if (retryableErrorPatterns === null) {
        reportIssue('reliability', 'channel-retry-patterns', t('channels.dialogs.retryableErrorPatterns.validation'));
        return;
      }

      const maxSingleChannelRetriesParsed = parseMaxSingleChannelRetriesInput(maxSingleChannelRetriesText);
      if (!maxSingleChannelRetriesParsed.valid) {
        reportIssue('reliability', 'channel-retry-count', t('channels.dialogs.maxSingleChannelRetries.validation'));
        return;
      }
      const maxSingleChannelRetries = maxSingleChannelRetriesParsed.value;

      const streamFirstEventTimeoutSeconds =
        responseTimeoutMode === 'CUSTOM' ? parseResponseTimeoutSeconds(streamFirstEventTimeoutText) : null;
      const nonStreamResponseTimeoutSeconds =
        responseTimeoutMode === 'CUSTOM' ? parseResponseTimeoutSeconds(nonStreamResponseTimeoutText) : null;
      if (streamFirstEventTimeoutSeconds === undefined || nonStreamResponseTimeoutSeconds === undefined) {
        reportIssue('reliability', streamFirstEventTimeoutSeconds === undefined ? 'channel-stream-timeout' : 'channel-non-stream-timeout',
          t('channels.dialogs.responseTimeout.validation'));
        return;
      }

      const responseTimeout: ChannelSettings['responseTimeout'] =
        responseTimeoutMode === 'CUSTOM'
          ? {
              mode: 'CUSTOM',
              streamFirstEventTimeoutSeconds,
              nonStreamResponseTimeoutSeconds,
            }
          : null;

      const currentRealtime = values.settings?.realtime;
      const realtimeChannelType = values.type ?? derivedChannelType;
      const matchingRealtime = (realtimeChannelType === 'openai' && currentRealtime?.protocol === 'openai/realtime-ws') || (realtimeChannelType === 'bailian' && currentRealtime?.protocol === 'qwen/realtime-ws') ? currentRealtime : undefined;
      let realtime: ChannelSettings['realtime'];
      try {
        realtime = realtimeForSelection(selectedApiFormat, matchingRealtime, getChannelBaseURLInputValue(selectedApiFormat, values.baseURL, realtimeHost), realtimeTimeout, realtimeClientEventsPerSecond) ?? null;
      } catch (error) {
        const key = error instanceof Error ? error.message : 'channels.realtime.invalidHost';
        if (key === 'channels.endpoints.realtime.invalidTimeout') {
          reportIssue('reliability', 'channel-realtime-handshake', t(key));
        } else if (key === 'channels.endpoints.realtime.invalidClientEventsPerSecond') {
          reportIssue('reliability', 'channel-realtime-events', t(key));
        } else {
          reportIssue('connection', 'channel-realtime-url', t('channels.realtime.invalidHost'));
        }
        return;
      }

      const valuesForSubmit = isEdit
        ? values
        : {
            ...values,
            type: duplicateFromRow && selectedType === duplicateFromRow.type ? duplicateFromRow.type : derivedChannelType,
          };

      // Vertex credentials are project-bound triples and are the only credential for
      // that channel type: a leftover singular apiKey would still be selected at
      // runtime and would not resolve to a project/region pair. Both Vertex lists are
      // submitted together so editing an API key never drops the service accounts.
      // Ordinary channels keep their flat apiKeys and never carry the Vertex fields.
      const submittedCredentials = valuesForSubmit.credentials;
      const vertexApiKeys = submittedCredentials?.vertexApiKeys;
      const vertexServiceAccounts = submittedCredentials?.vertexServiceAccounts;
      const credentials =
        valuesForSubmit.type === 'gemini_vertex'
          ? {
              ...submittedCredentials,
              apiKey: undefined,
              apiKeys: undefined,
              vertexApiKeys: vertexApiKeys
                ?.filter((credential) => credential.apiKey.trim().length > 0 || credential.projectID.trim().length > 0)
                .map((credential) => ({
                  projectID: credential.projectID.trim(),
                  apiKey: credential.apiKey.trim(),
                  region: credential.region.trim() || 'global',
                })),
              vertexServiceAccounts: toVertexServiceAccountInputs(vertexServiceAccounts),
            }
          : { ...submittedCredentials, vertexApiKeys: undefined, vertexServiceAccounts: undefined };
      if (valuesForSubmit.type !== 'anthropic_gcp') delete credentials.gcp;
      if (showKeyInput) {
        // Only resolve the old keys into the mutation payload. An untouched
        // edit omits credentials entirely, including after duplicate pastes.
        credentials.apiKey = undefined;
        credentials.apiKeys = keepSavedCredentials ? undefined : keyPlan.keys;
      } else if (!isGeminiVertex) {
        credentials.apiKeys = undefined;
        if (activeChannelType === 'anthropic_gcp') credentials.apiKey = undefined;
      }
      if (!isZenmuxType) delete credentials.managementApiKey;

      // A third-party Codex channel authenticates with a plain API key: reject an
      // empty or inherited OAuth-shaped credential instead of saving it.
      const thirdPartyCredentialError = getThirdPartyCredentialError({
        type: values.type || derivedChannelType,
        authMode,
        oauthApiKey: credentials.apiKey,
        apiKeys: credentials.apiKeys,
      });
      if (!keepSavedCredentials && thirdPartyCredentialError) {
        showFields('connection', true);
        form.setError('credentials.apiKeys', {
          type: 'manual',
          message: t(thirdPartyCredentialError),
        });
        return;
      }

      // Switching a key-based channel to an account requires a new login.
      // The old key list must never accompany the newly linked account.
      if (usingAccount && !keepSavedCredentials && !keepSavedClaudeOAuth) {
        const sameAccount = sameTarget && initialRow?.type === activeChannelType && hasSavedAccount;
        if (isDuplicate && sameAccount && !credentials.apiKey) {
          credentials.apiKey = initialRow?.credentials?.apiKey ||
            (isClaudeCodeType ? initialRow?.credentials?.apiKeys?.find(isClaudeCodeOAuthCredential) : undefined);
        }
        if (!credentials.apiKey || (!sameAccount && !dirtyFields.credentials?.apiKey)) {
          reportIssue('connection', authMode === 'auth-json' ? 'channel-auth-json' : 'channel-oauth-start', t('channels.editor.accountRequired'));
          return;
        }
        if (credentials.apiKey) credentials.apiKeys = undefined;
      }

      const dataWithModels = {
        ...valuesForSubmit,
        ...(changeWeight && newWeight !== null ? { orderingWeight: newWeight } : {}),
        supportedModels,
        manualModels,
        credentials: credentials
          ? getThirdPartySubmitCredentials(credentials, {
              type: valuesForSubmit.type,
              authMode,
            })
          : credentials,
      };
      const effectiveChannelType = dataWithModels.type ?? currentRow?.type ?? derivedChannelType;
      const policies = dataWithModels.policies;
      const samePolicy = effectiveChannelType === initialRow?.type && !changedDestination;
      const useMemory = capabilities.memory || samePolicy;
      const remoteCompactionPolicy = capabilities.remoteCompaction || samePolicy ? (policies?.remoteCompaction ?? 'auto') : 'auto';
      const webSearchPolicy = capabilities.search && (isCodexType || policies?.webSearch !== 'mcp_only')
        ? (policies?.webSearch ?? 'native') : (samePolicy ? initialRow?.policies?.webSearch ?? 'native' : 'native');
      const requestedSpeed = policies?.codexSpeed ?? 'auto';
      const speed = capabilities.speedAliases ? requestedSpeed
        : capabilities.speedTier ? (requestedSpeed === 'ultrafast' ? 'fast' : requestedSpeed)
        : samePolicy ? initialRow?.policies?.codexSpeed ?? 'auto' : 'auto';
      dataWithModels.policies = {
        ...policies,
        routingTier: policies?.routingTier ?? 'standard',
        remoteCompaction: remoteCompactionPolicy,
        supportsRemoteCompaction: remoteCompactionPolicy === 'native',
        webSearch: webSearchPolicy,
        imageGeneration: capabilities.images || samePolicy ? (policies?.imageGeneration ?? 'native') : 'native',
        codexSpeed: speed,
        codexMemory: useMemory ? (policies?.codexMemory ?? 'normal') : 'normal',
        supportsWebSearch: webSearchPolicy === 'native',
        codexIdentity: capabilities.identity ? (policies?.codexIdentity ?? 'off') : 'off',
      };
      // The Command Code / Ollama quota cookie is a browser-session credential
      // that only belongs on its own channel type. Never let a
      // duplicate/type-switch flow attach it to an unrelated channel type.
      // Clearing it explicitly sends providerQuota: null so the backend
      // removes the stored cookie.
      const isCommandCodeSubmit = valuesForSubmit.type === 'commandcode' || valuesForSubmit.type === 'commandcode_anthropic';
      const commandCodeAuthCookie = isCommandCodeSubmit ? values.settings?.providerQuota?.commandCode?.authCookie?.trim() : undefined;
      const isOllamaSubmit = valuesForSubmit.type === 'ollama' || valuesForSubmit.type === 'ollama_anthropic';
      const ollamaAuthCookie = isOllamaSubmit ? values.settings?.providerQuota?.ollama?.authCookie?.trim() : undefined;
      const settingsForSubmit = values.settings
        ? {
            ...values.settings,
            ...((isCommandCodeSubmit && commandCodeAuthCookie) || (isOllamaSubmit && ollamaAuthCookie) ? {} : { providerQuota: null }),
          }
        : undefined;

      const shouldUseProtocolDefaultBaseURL =
        (isCodexType && (authMode === 'official' || authMode === 'auth-json')) ||
        (isClaudeCodeType && authMode === 'official' && !isDuplicate) ||
        isXAISubscriptionType;
      if (shouldUseProtocolDefaultBaseURL) {
        const currentType = selectedType || derivedChannelType;
        const baseURL = getDefaultBaseURL(currentType);
        if (baseURL) {
          dataWithModels.baseURL = baseURL;
        }
      }

      // Codex always saves an HTTP(S) Base URL; its WebSocket endpoint is derived from it.
      const requiredResponsesTransport: ResponsesTransport = isCodexType ? 'http' : responsesTransport;
      if (
        (isCodexType || selectedApiFormat === OPENAI_RESPONSES) &&
        !baseURLMatchesResponsesTransport(dataWithModels.baseURL, requiredResponsesTransport)
      ) {
        showFields('connection', true);
        form.setError('baseURL', {
          type: 'manual',
          message: t(getResponsesTransportBaseURLError(requiredResponsesTransport)),
        });
        return;
      }

      const transportChanged = !!selectedSocket && (socketEnabled !== savedSocket || onlySocket);
      const configureTransport = showTransport && (
        transportChanged || (!savedConnection && (isCodexType || socketEnabled))
      );
      if (configureTransport) {
        if (!socketEnabled && lockedSockets > 0) {
          reportIssue('connection', 'channel-transport', t('channels.endpoints.removeEndpointBlockedDescription', {
            count: lockedSockets, apiFormat: OPENAI_RESPONSES_WEBSOCKET,
          }));
          return;
        }
        dataWithModels.endpoints = withResponsesTransport(savedConnection?.endpoints, savedConnection?.baseURL, socketEnabled);
      } else if (changedDestination) {
        // Do not inherit endpoint overrides from another service.
        dataWithModels.endpoints = [];
      } else if (savedConnection) {
        if (isDuplicate) dataWithModels.endpoints = savedConnection.endpoints ?? [];
        // The form displays an HTTP(S) address. An edit to a name, limit or
        // speed does not authorize a transport upgrade of a legacy WS route.
        if (isCodexType && /^wss?:/i.test(savedConnection.baseURL) && watchedBaseURL === getInitialBaseURL(savedConnection)) {
          dataWithModels.baseURL = savedConnection.baseURL;
        }
      }
      const preferenceDraft = selectedSocket ? selectedSocket === 'prefer'
        : isNativeResponsesWS ? nativeWebSocketPreference : undefined;
      const webSocketPreferencePatch = preferenceDraft !== undefined || changedDestination
        ? { preferResponsesWebSocket: preferenceDraft ?? false } : {};
      const codexModelProtocols = configureTransport ? translatedProtocols : undefined;

      if (isEdit && currentRow) {
        if (!hasDraftChanges && keepSavedCredentials) {
          if (destination && onOpenSettings) onOpenSettings(destination, currentRow);
          else onOpenChange(false);
          return;
        }
        const existingModelProtocols = currentRow.settings?.modelProtocols;
        const shouldUpdateModelProtocols =
          selectedApiFormat === 'zenmux/video' ||
          existingModelProtocols?.some((protocol) => protocol.apiFormats.includes('zenmux/video')) === true;
        const settingsPatch: Partial<ChannelSettings> = {
          ...extraChanges.patch,
          ...limitChanges.patch,
          ...(proxyChanged ? { proxy: proxyDraft } : {}),
          realtime,
          passThroughUserAgent,
          passThroughBody,
          httpProtocol,
          http2ConnectionShards: httpProtocol === 'http1' || http2ConnectionShards === 1 ? 0 : http2ConnectionShards,
          retryableStatusCodes,
          retryableErrorPatterns,
          maxSingleChannelRetries,
          apiKeyStrategy,
          apiKeyRoundRobinSwitchAfter:
            apiKeyStrategy === 'round_robin' || apiKeyStrategy === 'round_robin_success' ? apiKeyRoundRobinSwitchAfter : null,

          responseTimeout,
          // Cookie edits (including clearing the saved cookie) travel through
          // the settings patch; mergeChannelSettingsForUpdate preserves the
          // field when the patch omits it and carries the null clear through.
          providerQuota: settingsForSubmit?.providerQuota,
          ...quotaRoutingModeSettingsPatch(quotaRoutingMode),
          quotaReserve,
          codexSearchOnly: isCodexType ? codexSearchOnly : false,
          codexImageOnly: isCodexType ? codexImageOnly : false,
          ...(changedDestination ? { codexPreserveSpeedModel: false } : {}),
          codexImageModel: isCodexType ? codexImageModel : '',
          codexSearchModel: isCodexType ? codexSearchModel : '',
          ...(shouldUpdateModelProtocols
            ? { modelProtocols: getModelProtocolsForApiFormat(selectedApiFormat, supportedModels, existingModelProtocols) }
            : {}),
          ...(codexModelProtocols ? { modelProtocols: codexModelProtocols } : {}),
          ...webSocketPreferencePatch,
        };
        if (currentRealtime && !matchingRealtime) settingsPatch.modelProtocols = withoutRealtimeModelProtocols(settingsPatch.modelProtocols ?? existingModelProtocols);

        const updateInput = {
          ...dataWithModels,
          ...(isOAuthChannel ? { type: currentRow.type } : {}),
        } as z.infer<typeof updateChannelInputSchema>;
        delete updateInput.settings;

        const apiKey = values.credentials?.apiKey || '';
        const hasApiKey = apiKey.trim().length > 0;
        const hasApiKeys = !!credentials.apiKeys?.length;
        const hasManagementApiKey = (values.credentials?.managementApiKey || '').trim().length > 0;
        const hasGcpCredentials =
          values.credentials?.gcp?.region &&
          values.credentials.gcp.region.trim() !== '' &&
          values.credentials?.gcp?.projectID &&
          values.credentials.gcp.projectID.trim() !== '' &&
          values.credentials?.gcp?.jsonData &&
          values.credentials.gcp.jsonData.trim() !== '';
        const hasVertexApiKeys =
          values.credentials?.vertexApiKeys && values.credentials.vertexApiKeys.some((binding) => binding.apiKey.trim() !== '');
        const hasVertexServiceAccounts =
          values.credentials?.vertexServiceAccounts &&
          values.credentials.vertexServiceAccounts.some((account) => account.jsonData.trim() !== '');

        // A catalog preview can refresh the saved credentials while the form is open.
        if (
          keepSavedCredentials || keepSavedClaudeOAuth ||
          (!hasApiKey && !hasApiKeys && !hasManagementApiKey && !hasGcpCredentials && !hasVertexApiKeys && !hasVertexServiceAccounts)
        ) {
          delete updateInput.credentials;
        }

        // An explicit change of provider or sign-in method can also
        // replace the entire key list, even when the key input is hidden.
        if (((updateInput.credentials && replaceSavedSet) || resetsEndpoints) && !confirmReplacement) {
          concealSecrets();
          setReplacementDestination(destination);
          setConfirmReplacement(true);
          return;
        }
        saved = await updateChannelSettings.mutateAsync({
          id: currentRow.id,
          expectedUpdatedAt: currentRow.updatedAt,
          input: updateInput,
          patch: settingsPatch,
        });
        toast.success(t('channels.messages.updateSuccess'));
      } else {
        const nextSettings = mergeChannelSettingsForUpdate(settingsForSubmit, {
          ...extraChanges.patch,
          ...limitChanges.patch,
          realtime,
          proxy: proxyDraft,
          passThroughUserAgent,
          passThroughBody,
          httpProtocol,
          http2ConnectionShards: httpProtocol === 'http1' || http2ConnectionShards === 1 ? 0 : http2ConnectionShards,
          retryableStatusCodes,
          retryableErrorPatterns,
          maxSingleChannelRetries,

          responseTimeout,
          ...quotaRoutingModeSettingsPatch(quotaRoutingMode),
          quotaReserve,
          codexSearchOnly: isCodexType ? codexSearchOnly : false,
          codexImageOnly: isCodexType ? codexImageOnly : false,
          ...(changedDestination ? { codexPreserveSpeedModel: false } : {}),
          codexImageModel: isCodexType ? codexImageModel : '',
          codexSearchModel: isCodexType ? codexSearchModel : '',
          apiKeyStrategy,
          apiKeyRoundRobinSwitchAfter:
            apiKeyStrategy === 'round_robin' || apiKeyStrategy === 'round_robin_success' ? apiKeyRoundRobinSwitchAfter : null,
          ...(selectedApiFormat === 'zenmux/video' ||
          settingsForSubmit?.modelProtocols?.some((protocol) => protocol.apiFormats.includes('zenmux/video'))
            ? {
                modelProtocols: getModelProtocolsForApiFormat(selectedApiFormat, supportedModels, settingsForSubmit?.modelProtocols),
              }
            : {}),
          ...(codexModelProtocols ? { modelProtocols: codexModelProtocols } : {}),
          ...webSocketPreferencePatch,
        });

        const createInput = createChannelInputSchema.parse({
          ...dataWithModels,
          settings: nextSettings,
        });
        if (currentRealtime && !matchingRealtime && createInput.settings) createInput.settings.modelProtocols = withoutRealtimeModelProtocols(createInput.settings.modelProtocols);

        if (isDuplicate && duplicateFromRow) {
          saved = await duplicateChannel.mutateAsync({
            sourceID: duplicateFromRow.id,
            input: createInput,
          });
        } else {
          saved = await createChannel.mutateAsync(createInput);
        }
      }

      // A channel proxy belongs to this channel. Reusable system presets
      // have a separate, explicit save action.
      if (destination && onOpenSettings) onOpenSettings(destination, saved);
      else onOpenChange(false);
    } catch (error) {
      // Request failures are already handled by their mutation hooks.
      if (error instanceof z.ZodError) toast.error(t('channels.editor.saveFailed'));
    }
  };

  const addModel = () => {
    if (pendingModels) return;
    const change = modelChange(supportedModels, parseModelIDs(newModel));
    if (change.add.length) {
      setSupportedModels([...supportedModels, ...change.add]);
      setManualModels([...new Set([...manualModels, ...change.add])]);
      setRecentlyAdded(change.add);
    }
    setNewModel('');
    if (issue?.target === 'channel-model-entry') setIssue(null);
  };

  const removeModel = (model: string) => {
    requestModelChange(modelChange(supportedModels, [], [model]));
  };

  const isModelManual = (model: string): boolean => {
    return manualModels.includes(model);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229 && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      addModel();
    }
  };

  function applyChange(change: ModelChange) {
    const next = applyModelChange(supportedModels, manualModels, change);
    setSupportedModels(next.supported);
    setManualModels(next.manual);
    setRecentlyAdded(change.add);
    setSelectedFetchedModels([]);
    setCatalogRemovals([]);
    setIsBulkSelecting(false);
    setModelConfirmation(null);
  }

  function requestModelChange(change: ModelChange) {
    if (change.remove.length) setModelConfirmation(change);
    else if (change.add.length) applyChange(change);
  }

  function addSuggestedModel(model: string) {
    requestModelChange(modelChange(supportedModels, [model]));
  }

  function undoAddition() {
    applyChange(modelChange(supportedModels, [], recentlyAdded));
  }

  const handleClearAllSupportedModels = () => {
    setSupportedModels([]);
    setManualModels([]);
    setRecentlyAdded([]);
  };

  const proxyExposesSavedKey = !!initialRow && proxyType === ProxyType.URL && !!proxyUrl.trim()
    && (initialRow.settings?.proxy?.type !== ProxyType.URL || initialRow.settings.proxy.url !== proxyUrl)
    && /^(?:http|ws):/i.test(fetchAddress ?? '');
  const retainedSlot = sameTarget && initialRow && usingFlatKeys
    ? catalogKeySlot(initialRow, keyPlan.retained, disabledKeySet)
    : undefined;
  const freshCatalogKey = usingFlatKeys && typedKey && keyPlan.added.some(key => !disabledKeySet.has(key));
  const proxyRequiresKey = proxyExposesSavedKey && !freshCatalogKey && usingFlatKeys;
  const savedCatalogURL = initialRow && originalFormat
    ? getModelFetchBaseURL(originalFormat, getInitialBaseURL(initialRow), initialRow.settings?.realtime?.baseURL ?? undefined)
    : undefined;
  const changedCatalogPath = sameTarget && !!savedCatalogURL && !!fetchAddress &&
    savedCatalogURL.replace(/\/+$/, '') !== fetchAddress.replace(/\/+$/, '');
  const pathRequiresKey = changedCatalogPath && (usingFlatKeys ? !freshCatalogKey : !hasCredentialEdits(dirtyFields.credentials));
  const blockedFetch = pathRequiresKey || proxyRequiresKey || missingProxy || inheritedProjectSecret ||
    (usingFlatKeys && (needsFreshKey || !activeTarget || keyPlan.invalid || ((keyPlan.changed || apiKeysCount > 0) && !hasEnabledKey))) ||
    (!!initialRow && !sameTarget && !usingFlatKeys && !hasCredentialEdits(dirtyFields.credentials));
  const handleFetchModels = useCallback(async () => {
    if (blockedFetch) return;
    const channelType = form.getValues('type');
    const baseURL = getModelFetchBaseURL(selectedApiFormat, form.getValues('baseURL'), realtimeHost);
    const oauthApiKey = form.getValues('credentials.apiKey');
    const vertexApiKeys = channelType === 'gemini_vertex' ? form.getValues('credentials.vertexApiKeys') : undefined;
    const selectedVertexCredential = vertexApiKeys?.find(
      (credential) => credential.apiKey.trim().length > 0 && !disabledKeySet.has(credential.apiKey.trim()) &&
        !initialRow?.credentials?.vertexApiKeys?.some((saved) => saved.apiKey === credential.apiKey.trim()) &&
        credential.projectID.trim().length > 0 && Boolean(credential.region?.trim())
    );

    if (!channelType || !baseURL) {
      return;
    }

    const generation = ++catalogGeneration.current;
    try {
      // Only a new draft may supply a credential to the preview. The server
      // resolves saved keys, account tokens and disabled status by channel ID.
      const firstApiKey = channelType === 'gemini_vertex' ? selectedVertexCredential?.apiKey.trim() : getFetchModelsApiKey({
        type: channelType,
        authMode,
        oauthApiKey: usingAccount ? oauthApiKey : undefined,
        apiKeys: usingFlatKeys && typedKey ? keyPlan.added.filter((key) => !disabledKeySet.has(key)) : [],
      });
      const claudeOAuth = channelType === 'claudecode' && authMode === 'official';
      const includeChannelID = sameTarget && !firstApiKey && (!usingAccount || hasSavedAccount);
      const savedKeyIndex = includeChannelID ? retainedSlot : undefined;
      if (includeChannelID && usingFlatKeys && keyPlan.changed && savedKeyIndex === undefined) {
        toast.error(t('probe.changed'));
        return;
      }
      const result = await fetchModels.mutateAsync({
        channelType,
        baseURL,
        apiKey: firstApiKey || undefined,
        // Match the connection that will be saved, including an explicit
        // direct connection that overrides an existing channel proxy.
        proxy: proxyConfig,
        projectID: selectedVertexCredential?.projectID.trim() || undefined,
        region: selectedVertexCredential?.region?.trim() || undefined,
        channelID: includeChannelID ? initialRow?.id : undefined,
        savedKeyIndex,
        expectedUpdatedAt: savedKeyIndex === undefined ? undefined : initialRow?.updatedAt,
      });

      if (generation !== catalogGeneration.current) return;
      if (result.error) {
        const http = /^failed to fetch models: HTTP (\d{3})$/.exec(result.error);
        toast.error(result.error === 'channel_preview_changed' ? t('probe.changed')
          : http ? t('channels.editor.fetchHttp', { status: http[1] }) : t('channels.editor.fetchFailed'));
        return;
      }
      if (!result.fallback) {
        const count = result.models.length;
        toast.success(t(count > 100 ? 'channels.messages.fetchModelsSuccessLarge' : 'channels.messages.fetchModelsSuccess', { count }));
      }

      setIsBulkSelecting(false);
      setCatalogRemovals([]);
      setModelCatalog(
        channelType === 'codex' || (channelType === 'claudecode' && (claudeOAuth || result.fallback))
          ? {
              provider: channelType,
              version: result.codexCatalogVersion,
              fallback: result.fallback,
              skippedReason: result.codexCatalogSkippedReason,
              fallbackReason: result.fallbackReason,
            }
          : undefined
      );

      const models = result.models.map((m) => m.id);
      const nextFetchedModelPrices: Record<string, ModelPrice> = {};
      for (const model of result.models) {
        if (model.pricing) {
          nextFetchedModelPrices[model.id] = model.pricing;
        }
      }
      // Reflect the fetch result even when empty: a successful empty response must clear
      // the previous fetch's models/prices instead of leaving stale data in the open panel.
      setFetchedModels(models);
      setFetchedModelPrices(nextFetchedModelPrices);
      setUseFetchedModels(true);
      if (mayOpenCatalog.current) {
        setShowFetchedModelsPanel(true);
        setShowSupportedModelsPanel(false);
        setShowApiKeysPanel(false);
      }
      setSelectedFetchedModels([]);
      setFetchedModelsSearch('');
      setShowNotAddedModelsOnly(false);
      setApplyPatternFilter(false);
    } catch {
      if (generation === catalogGeneration.current) toast.error(t('channels.editor.fetchFailed'));
    }
  }, [t, fetchModels, form, authMode, selectedApiFormat, realtimeHost, proxyConfig, blockedFetch,
    sameTarget, retainedSlot, typedKey, usingFlatKeys, usingAccount, keyPlan, disabledKeySet, initialRow, hasSavedAccount]);

  const handleSyncNow = useCallback(async () => {
    if (!currentRow) return [];
    if (patternError) {
      toast.error(patternError);
      return [];
    }

    const generation = ++catalogGeneration.current;
    const channelId = currentRow.id;
    const formPattern = form.getValues('autoSyncModelPattern') || '';
    const result = await syncChannelModels.mutateAsync({
      channelID: channelId,
      channelType: currentRow.type,
      pattern: formPattern.trim() ? formPattern : undefined,
    });
    if (result.fallback || generation !== catalogGeneration.current) return [];
    setRecentlyAdded([]);
    resetFetchedCatalog();

    // Sync is authoritative for both lists; refreshing only supportedModels
    // leaves manualModels stale and makes the header count drift from the badges.
    setSupportedModels(result.supportedModels || []);
    setManualModels(result.manualModels || []);
    return result.supportedModels || [];
  }, [currentRow, form, patternError, syncChannelModels, resetFetchedCatalog]);

  const canFetchModels = () => {
    if (blockedFetch) return false;
    const baseURL = getModelFetchBaseURL(selectedApiFormat, form.watch('baseURL'), realtimeHost);
    const hasApiKey = apiKeysCount > 0;
    const vertexApiKeys = form.watch('credentials.vertexApiKeys');
    const vertexServiceAccounts = form.watch('credentials.vertexServiceAccounts');
    const hasVertexCredential =
      (vertexApiKeys?.some((credential) => (credential.apiKey?.trim().length ?? 0) > 0) ?? false) ||
      (vertexServiceAccounts?.some((account) => (account.jsonData?.trim().length ?? 0) > 0) ?? false);

    if (isClaudeCodeType) {
      return !!baseURL && (authMode === 'official' || !!claudeCredential || hasApiKey);
    }

    if (isCodexType || isAntigravityType || isClineType || isXAISubscriptionType) {
      return !!baseURL;
    }

    if (isCopilotType) {
      const oauthApiKey = form.watch('credentials.apiKey');
      const hasOAuthToken = !!parseOauthToken(oauthApiKey || '');
      return !!baseURL && (hasOAuthToken || (hasSavedAccount && sameTarget));
    }

    if (isEdit) {
      return !!baseURL;
    }

    return !!baseURL && (isGeminiVertex ? hasVertexCredential : hasApiKey);
  };
  // Fallback catalogs keep the explanation shown in the full panel. Do
  // not present their preset IDs as a catalog read from this account.
  const hasCatalog = useFetchedModels && fetchedModels.length > 0 && !modelCatalog?.fallback;
  const supportedSet = useMemo(() => new Set(supportedModels), [supportedModels]);
  const quickModels = useMemo(() => {
    if (hasCatalog) return fetchedModels.filter(isSuggestedModel);
    const realtimeModels = getRealtimeQuickModels(selectedApiFormat);
    if (realtimeModels) return realtimeModels;
    if (customGateway || selectedPreset || modelCatalog?.fallback) return [];
    return getDefaultModels(activeChannelType);
  }, [activeChannelType, selectedApiFormat, customGateway, selectedPreset, hasCatalog, fetchedModels, modelCatalog?.fallback]);
  const suggestions = useMemo(
    () => matchingModelIDs(quickModels, supportedModels, newModel),
    [quickModels, supportedModels, newModel]
  );
  // Large fetched catalogs use the virtualized panel. Never expand thousands
  // of entries in the form or request a second copy just to browse the list.
  const visibleSuggestions = showAllSuggestions && !hasCatalog ? suggestions : suggestions.slice(0, MAX_QUICK_MODELS);

  // Filter suggestions only; the complete fetched list still drives sync and deprecation checks.
  const filteredFetchedModels = useMemo(() => {
    let models = fetchedModels.filter(isSuggestedModel);
    if (showNotAddedModelsOnly) {
      models = models.filter((model) => !supportedSet.has(model));
    }
    if (applyPatternFilter && watchedAutoSyncPattern && !patternError) {
      models = models.filter((model) => matchesModelPattern(model, watchedAutoSyncPattern));
    }
    if (debouncedFetchedModelsSearch.trim()) {
      const search = debouncedFetchedModelsSearch.toLowerCase();
      models = models.filter((model) => model.toLowerCase().includes(search));
    }
    return models;
  }, [
    fetchedModels,
    debouncedFetchedModelsSearch,
    showNotAddedModelsOnly,
    supportedSet,
    applyPatternFilter,
    watchedAutoSyncPattern,
    patternError,
  ]);

  // Single actions only append. Bulk deletion is a separate, explicit
  // intention and requires reviewing the exact list before changing the draft.
  function toggleFetchedModelSelection(model: string) {
    if (!isBulkSelecting) {
      addSuggestedModel(model);
      return;
    }
    const exists = supportedModels.includes(model);
    if (exists && modelCatalog?.fallback) return;
    const update = exists ? setCatalogRemovals : setSelectedFetchedModels;
    update((prev) => prev.includes(model) ? prev.filter((id) => id !== model) : [...prev, model]);
  }

  function selectAllFilteredModels() {
    const additions = filteredFetchedModels.filter((model) => !supportedSet.has(model));
    setSelectedFetchedModels((previous) => [...new Set([...previous, ...additions])]);
  }

  function deselectAllFetchedModels() {
    setSelectedFetchedModels([]);
    setCatalogRemovals([]);
  }

  const catalogChange = modelChange(supportedModels, selectedFetchedModels, catalogRemovals, !!modelCatalog?.fallback);

  // Close panel handler
  const closeFetchedModelsPanel = useCallback(() => {
    setShowFetchedModelsPanel(false);
    setSelectedFetchedModels([]);
    setCatalogRemovals([]);
    setIsBulkSelecting(false);
    setFetchedModelsSearch('');
    setShowNotAddedModelsOnly(false);
    setApplyPatternFilter(false);
  }, []);

  // Close supported models panel handler
  const closeSupportedModelsPanel = useCallback(() => {
    setShowSupportedModelsPanel(false);
  }, []);

  const closeApiKeysPanel = useCallback(() => setShowApiKeysPanel(false), []);

  function changeRemovedKeys(next: Set<number>) {
    setRemovedKeys(next);
    form.clearErrors('credentials.apiKeys');
    catalogGeneration.current++;
    resetFetchedCatalog();
  }

  function removeApiKeys(indexes: number[]) {
    const next = new Set([...removedKeys, ...indexes]);
    const retained = savedFlatKeys.filter((_, index) => !next.has(index));
    if (!hasEnabledCredential([...retained, ...keyPlan.added], disabledKeySet)) {
      toast.error(t('channels.dialogs.fields.apiKey.mustKeepOneEnabled'));
      return false;
    }
    changeRemovedKeys(next);
    return true;
  }

  function restoreApiKey(index: number) {
    const next = new Set(removedKeys);
    next.delete(index);
    changeRemovedKeys(next);
  }

  const savedKeyFields = {
    keys: savedFlatKeys,
    disabled: disabledKeySet,
    removed: removedKeys,
    replacing,
    canWrite: channelPermissions.canWrite,
    canRemoveLast: hasEnabledCredential(keyPlan.added, disabledKeySet),
    busy: isSubmitting || isFetchingDisabledKeys || updatingKeyStatus || (showApiKeysPanel && disabledKeysFailed),
    onRemove: removeApiKeys,
    onRestore: restoreApiKey,
  };

  const deprecatedModels = useMemo(() => {
    if (modelCatalog?.fallback || !fetchedModels.length) return [];
    const fetchedModelsSet = new Set(fetchedModels);
    const manualModelsSet = new Set(manualModels);
    return supportedModels.filter((model) => !fetchedModelsSet.has(model) && !manualModelsSet.has(model));
  }, [fetchedModels, manualModels, modelCatalog, supportedModels]);
  const deprecatedModelsCount = deprecatedModels.length;

  // Models to display (limited to MAX_MODELS_DISPLAY unless expanded)
  const displayedSupportedModels = useMemo(() => {
    if (supportedModels.length <= MAX_MODELS_DISPLAY) {
      return supportedModels;
    }
    const newest = recentlyAdded.filter((model) => supportedSet.has(model)).slice(-MAX_MODELS_DISPLAY);
    return [...supportedModels.filter((model) => !newest.includes(model)).slice(0, MAX_MODELS_DISPLAY - newest.length), ...newest];
  }, [supportedModels, supportedSet, recentlyAdded]);

  const modelGroups = useMemo(
    () => groupChannelModelEntries(supportedModels, modelPreview.data ?? []),
    [supportedModels, modelPreview.data]
  );

  // Searching an alias retains its upstream model and all sibling aliases.
  const filteredSupportedModels = useMemo(() => {
    return filterChannelModelGroups(modelGroups, debouncedSupportedModelsSearch);
  }, [modelGroups, debouncedSupportedModelsSearch]);

  // Virtual scrolling for fetched models
  const fetchedModelsVirtualizer = useVirtualizer({
    count: filteredFetchedModels.length,
    getScrollElement: () => fetchedModelsParentRef.current,
    getItemKey: (index) => filteredFetchedModels[index],
    estimateSize: () => 56,
    overscan: 5,
  });

  // Virtual scrolling for supported models
  const supportedModelsVirtualizer = useVirtualizer({
    count: filteredSupportedModels.length,
    getScrollElement: () => supportedModelsParentRef.current,
    estimateSize: () => 80,
    getItemKey: (index) => filteredSupportedModels[index].model,
    overscan: 5,
  });

  const busy = isSubmitting || updatingKeyStatus || syncChannelModels.isPending || (showApiKeysPanel && isFetchingDisabledKeys);

  function leaveEditor(destination: 'close' | EditorDestination) {
    if (busy) return;
    if (destination === 'checks') {
      selectTab('checks');
    } else if (hasDraftChanges || pendingInput || (destination !== 'close' && !currentRow)) {
      concealSecrets();
      setLeaveFor(destination);
    } else if (destination === 'close') {
      onOpenChange(false);
    } else if (currentRow) {
      onOpenSettings?.(destination, currentRow);
    }
  }

  const activeBrand = brandFor(selectedProvider);
  const variant = variants[activeBrand];
  const currentProvider = availableProviders.find(({ key }) => key === selectedProvider);
  const accountSelected = authMode !== 'third-party' && (selectedProvider === variant || isCopilotType);
  const activeChoice = customGateway ? 'custom' : accountSelected ? selectedProvider : activeBrand;
  const providerName = presetName || (customGateway
    ? t('channels.editor.customGateway')
    : providerTitle(activeChoice, currentProvider?.label));

  function chooseBrand(key: string, discardDraft = false) {
    if (providerLocked || (isEdit && alwaysOAuthProviderKeys.includes(key))) return;
    if (!showDirectory && !presetName && key === activeChoice) {
      closeProviderPicker();
      return;
    }
    // A provider change clears newly entered account and key material.
    // Masked keys in the saved snapshot do not require this draft prompt.
    if (!discardDraft && (codexAuthJSONText.trim() || xaiSSOToken.trim() ||
      credentialValues?.apiKey?.trim() || credentialValues?.managementApiKey?.trim() ||
      credentialValues?.apiKeys?.some((value) => value.trim()))) {
      setProviderPicker(false);
      setPendingProvider(key);
      return;
    }
    setShowDirectory(false);
    selectTab('connect');
    setIssue(null);
    setShowApiKey(false);
    setShowAllSuggestions(false);
    if (presetName || key !== activeChoice) {
      keyDraft.current = null;
      form.clearErrors('credentials');
      form.setValue('credentials.apiKey', undefined, { shouldDirty: true });
      form.setValue('credentials.apiKeys', [], { shouldDirty: true });
      form.setValue('credentials.managementApiKey', undefined, { shouldDirty: true });
      setKeyTarget(null);
      setCodexAuthJSONText('');
      setXaiSSOToken('');
      setResponsesTransport('http');
      const gateway = key === 'custom';
      setCustomGateway(gateway);
      const provider = gateway ? 'openai' : key;
      setSelectedPreset(undefined);
      setSelectedProvider(provider);
      setAuthMode('official');
      setRealtimeHost(undefined);
      setRealtimeTimeout(getRealtimeHandshakeTimeoutInputValue(undefined));
      setRealtimeClientEventsPerSecond(getRealtimeClientEventsPerSecondInputValue(undefined));
      // A directory selection must agree with the advertised service. Do
      // not inherit an old client's variant, protocol or relay address.
      const format = gateway ? OPENAI_CHAT_COMPLETIONS : getApiFormatsForProvider(provider)[0];
      const type = format && getChannelTypeForApiFormat(provider, format);
      if (type) {
        setUseAnthropicAws(false);
        setUseGeminiVertex(false);
        setUseKimiCoding(false);
        setSelectedApiFormat(format);
        form.setValue('type', type);
        form.setValue('baseURL', gateway ? '' : getDefaultBaseURL(type), { shouldDirty: true });
      }
    }
    showFields('connection');
  }
  const clientAuth = variant === 'codex' || variant === 'claudecode';
  const choices: ReadonlyArray<{ key: string; mode: AuthMode; label: string }> = [
    { key: activeBrand, mode: 'official', label: t('wivre.accessKey') },
    { key: variant, mode: 'official', label: oauthNames[variant] },
    ...(variant === 'codex' ? [{ key: variant, mode: 'auth-json' as const, label: 'auth.json' }] : []),
  ];
  const compatible = clientAuth && selectedProvider === variant && authMode === 'third-party';
  const apiKeyMode = (selectedProvider === activeBrand && !isCopilotType) || compatible;
  const formatItems: { value: string; label: string }[] = availableApiFormatOptions.map(format => ({
    value: format, label: getApiFormatOptionLabel(format),
  }));
  // Preserve the actual transport for an imported key-backed client. It
  // must never appear as an API format when creating a standard channel.
  if (compatible) {
    formatItems.unshift({
      value: 'existing-client',
      label: t('channels.dialogs.existingClient', { client: variant === 'codex' ? 'Codex' : 'Claude Code' }),
    });
  }
  function chooseCredential(key: string, mode: AuthMode) {
    if (isOAuthChannel) {
      // The same connected Codex account can be refreshed by either
      // supported sign-in method. Its provider and endpoint stay locked.
      if (isCodexType && key === 'codex' && mode !== 'third-party') {
        setIssue(null);
        form.clearErrors('credentials');
        setAuthMode(mode);
        if (mode !== 'auth-json') setCodexAuthJSONText('');
      }
      return;
    }
    setIssue(null);
    form.clearErrors('credentials');
    const returning = key === activeBrand;
    if (returning && apiKeyMode) return;
    if (isCodexType && authMode === 'third-party') {
      codexThirdPartyBaseURLRef.current = form.getValues('baseURL') ?? '';
    }
    if (isClaudeCodeType && authMode === 'third-party') {
      claudeThirdPartyBaseURLRef.current = form.getValues('baseURL') ?? '';
    }
    if (apiKeyMode && mode !== 'third-party') {
      keyDraft.current = {
        brand: activeBrand,
        type: activeChannelType,
        url: form.getValues('baseURL') ?? '',
        format: selectedApiFormatOption,
        client: compatible,
        realtimeHost,
        realtimeTimeout,
        realtimeClientEventsPerSecond,
      };
      form.setValue('credentials.apiKey', undefined, { shouldDirty: true });
      setShowApiKey(false);
    }
    const saved = keyDraft.current;
    if (returning) {
      // Only the key draft belongs to the API format. A newly authorized
      // account must never become the key of a different endpoint.
      form.setValue('credentials.apiKey', undefined, { shouldDirty: true });
    }
    if (returning && saved?.brand === activeBrand && saved.client) {
      key = variant;
      mode = 'third-party';
    }
    if (key !== selectedProvider) handleProviderChange(key);
    if (returning && key === activeBrand) {
      const format = saved?.brand === activeBrand ? saved.format : availableApiFormatOptions[0];
      if (format) handleApiFormatChange(format, activeBrand);
      const type = getChannelTypeForApiFormat(activeBrand, format);
      if (saved?.brand === activeBrand) {
        // Multiple clients share the same API format. Restore the exact
        // client and Realtime address when returning from account sign-in.
        form.setValue('type', saved.type);
        setUseGeminiVertex(saved.type === 'gemini_vertex');
        setUseAnthropicAws(saved.type === 'anthropic_aws');
        setUseKimiCoding(saved.type === 'moonshot_coding');
        setRealtimeHost(saved.realtimeHost);
        setRealtimeTimeout(saved.realtimeTimeout);
        setRealtimeClientEventsPerSecond(saved.realtimeClientEventsPerSecond);
        form.setValue('baseURL', saved.url);
      } else {
        form.setValue('baseURL', type ? getDefaultBaseURL(type) ?? '' : '');
      }
      return;
    }
    if (key !== variant || !clientAuth) return;
    setAuthMode(mode);
    setResponsesTransport('http');
    if (mode !== 'third-party') {
      const defaultURL = getDefaultBaseURL(key === selectedProvider ? selectedType || derivedChannelType : key as ChannelType);
      if (defaultURL) form.setValue('baseURL', defaultURL);
    } else if (key === 'codex') {
      form.setValue('baseURL', codexThirdPartyBaseURLRef.current);
    } else {
      form.setValue('baseURL', claudeThirdPartyBaseURLRef.current);
    }
  }
  function chooseFormat(value: string) {
    if (!value || isOAuthChannel) return;
    if (value === 'existing-client') return;
    const format = value as ApiFormatOption;
    if (customGateway) {
      const websocket = format === OPENAI_RESPONSES_WEBSOCKET;
      const protocol = websocket ? OPENAI_RESPONSES : format;
      const adapter = gatewayAdapter(protocol);
      if (!adapter) return;
      setSelectedProvider(adapter.provider);
      setSelectedApiFormat(protocol);
      setResponsesTransport(websocket ? 'websocket' : 'http');
      form.setValue('type', adapter.type, { shouldDirty: true });
      // Do not derive or rewrite an operator-supplied gateway address.
      // An incompatible transport is reported on the URL field at save.
      return;
    }
    if (!compatible) return handleApiFormatChange(format);
    const url = form.getValues('baseURL') ?? '';
    if (isCodexType) codexThirdPartyBaseURLRef.current = url;
    else claudeThirdPartyBaseURLRef.current = url;
    handleProviderChange(activeBrand);
    handleApiFormatChange(format, activeBrand);
    if (url && format !== OPENAI_RESPONSES_WEBSOCKET && !isRealtimeProtocol(format)) {
      form.setValue('baseURL', url, { shouldDirty: true });
    }
  }
  const hasSidePanel = showFetchedModelsPanel || showSupportedModelsPanel || showApiKeysPanel;
  useLayoutEffect(() => {
    // A response arriving after navigation populates the catalog without
    // opening a side panel or moving keyboard focus.
    mayOpenCatalog.current = open && activeTab === 'connect' && !hasSidePanel && !providerPicker && !showDirectory && !leaveFor;
  }, [open, activeTab, hasSidePanel, providerPicker, showDirectory, leaveFor]);
  const ProviderIcon = customGateway ? Network : availableProviders.find(({ key }) => key === activeChoice)?.icon;
  const hasCredentials = hasPresetCredentials(form.watch('credentials'));
  const providerLocked = isOAuthChannel || (!!presetName && hasCredentials);
  const directory = (
    <ChannelProviderPicker
      providers={availableProviders}
      presets={presets}
      current={showDirectory ? undefined : selectedPreset?.key ?? activeChoice}
      editing={isEdit}
      hasCredentials={hasCredentials}
      onSelect={chooseBrand}
      onPreset={applyProviderPreset}
    />
  );
  const showAccessOptions = !!variant && !presetName && !customGateway && (!isOAuthChannel || isCodexType) &&
    !(isEdit && alwaysOAuthProviderKeys.includes(variant));
  const showKeyInput = apiKeyMode && usingFlatKeys;
  const credentialTitle = () => {
    if (showKeyInput) return t('wivre.accessKey');
    if (isGeminiVertex) return t('channels.dialogs.fields.vertexCredential.label');
    if (selectedType === 'anthropic_gcp') return t('channels.types.anthropic_gcp');
    if (authMode === 'auth-json') return t('channels.dialogs.codexAuthJson.label');
    if (isCopilotType) return 'GitHub Copilot';
    return oauthNames[variant] || t('channels.editor.credentials');
  };
  const accountError = !apiKeyMode && (form.formState.errors.credentials?.apiKey || form.formState.errors.credentials?.apiKeys);
  const accountLinked = !apiKeyMode && (isOAuthChannel || (isDuplicate && hasSavedAccount && sameTarget && !!initialRow?.credentials?.apiKey) || (
    !!form.watch('credentials.apiKey') &&
    (!!dirtyFields.credentials?.apiKey || (initialRow?.type === activeChannelType && getSavedAuthMode(initialRow) !== 'third-party'))
  ));
  const pendingModels = catalogChange.add.length + catalogChange.remove.length > 0;
  const pendingInput = !!newModel.trim() || pendingModels;
  const undoCount = recentlyAdded.filter((id) => supportedSet.has(id)).length;
  const undoButton = undoCount > 0 && (
    <button type='button' className='wivre-editor-disclosure' onClick={undoAddition}
      disabled={pendingModels} data-testid='channel-undo-models'>
      {t('channels.editor.undoAddition', { count: undoCount })}
    </button>
  );

  function closePanel() {
    if (showFetchedModelsPanel) closeFetchedModelsPanel();
    if (showSupportedModelsPanel) closeSupportedModelsPanel();
    if (showApiKeysPanel) closeApiKeysPanel();
  }

  function closeProviderPicker() {
    setProviderPicker(false);
    requestAnimationFrame(() => providerButton.current?.focus());
  }

  useLayoutEffect(() => {
    if (!open) {
      hadSidePanel.current = false;
      panelTrigger.current = null;
      return;
    }
    if (hasSidePanel) {
      setShowApiKey(false);
      setRevealedServiceAccountIds(new Set());
      panelRef.current?.querySelector<HTMLElement>('[data-editor-view]:not([hidden]) [data-editor-back]')?.focus();
    } else if (hadSidePanel.current) {
      const trigger = panelTrigger.current;
      if (trigger && trigger.getClientRects().length && !trigger.matches(':disabled')) {
        trigger.focus({ preventScroll: true });
      } else {
        fieldsRef.current?.querySelector<HTMLElement>('#channel-panel-models h3')?.focus();
      }
      panelTrigger.current = null;
    }
    hadSidePanel.current = hasSidePanel;
  }, [open, hasSidePanel, showSupportedModelsPanel, showApiKeysPanel]);

  function concealSecrets() {
    setKeyView((view) => view + 1);
    setShowApiKey(false);
    setRevealedServiceAccountIds(new Set());
    setShowCommandCodeAuthCookie(false);
    setShowOllamaAuthCookie(false);
  }

  function selectTab(next: EditorTab) {
    if (next === activeTab && !hasSidePanel) return;
    concealSecrets();
    if (hasSidePanel) closePanel();
    setProviderPicker(false);
    setActiveTab(next);
    if (fieldsRef.current) fieldsRef.current.scrollTop = 0;
  }

  function saveEditor(destination?: EditorDestination) {
    if (showDirectory || providerPicker || busy) return;
    if (newModel.trim() && !supportedModels.includes(newModel.trim())) {
      reportIssue('models', 'channel-model-entry', t('channels.editor.modelInputPending'));
      return;
    }
    if (pendingModels) {
      selectTab('connect');
      setShowFetchedModelsPanel(true);
      toast.error(t('channels.messages.modelsNotConfirmed'));
      return;
    }
    if (authMode === 'auth-json' && codexAuthJSONText.trim()) {
      reportIssue('connection', 'channel-auth-json', t('channels.editor.confirmImport'));
      return;
    }
    void submitForm(destination)();
  }

  const submitForm = (destination?: EditorDestination) => form.handleSubmit(values => onSubmit(values, destination), (errors) => {
    setIssue(null);
    if (errors.name) form.setError('name', { type: 'required', message: t('channels.editor.nameRequired') });
    if (errors.baseURL) {
      const placeholder = /[<>]/.test(form.getValues('baseURL') ?? '');
      form.setError('baseURL', { type: 'validate', message: t(placeholder ? 'channels.editor.urlPlaceholder' : 'channels.editor.urlRequired') });
    }
    if (errors.defaultTestModel) {
      form.setError('defaultTestModel', { type: 'required', message: t('channels.editor.testModelRequired') });
    }
    if (showKeyInput && errors.credentials?.apiKeys?.message) {
      form.setError('credentials.apiKeys', { type: 'required', message: t('channels.editor.keyRequired') });
    }
    const field = Object.keys(errors)[0];
    if (field === 'tags' || field === 'remark') setEditMetadata(true);
    if (field === 'credentials' && !apiKeyMode) {
      const target = authMode === 'auth-json' ? 'channel-auth-json' : 'channel-oauth-start';
      showFields('connection', true, target);
      return;
    }
    const page = editorPageForError(field === 'settings' && errors.settings?.providerQuota ? 'settings.providerQuota' : field);
    showFields(page, true);
  });

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(state) => {
          if (state) onOpenChange(true);
          else leaveEditor('close');
        }}
      >
        <DialogContent
          ref={setDialogContent}
          data-testid='channel-editor'
          data-panel={hasSidePanel}
          data-directory={showDirectory}
          data-view={showApiKeysPanel ? 'keys' : hasSidePanel ? 'models' : 'main'}
          data-mode={isEdit ? 'edit' : isDuplicate ? 'duplicate' : 'create'}
          className='wivre-editor'
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || (!event.metaKey && !event.ctrlKey) || event.nativeEvent.isComposing) return;
            if (showDirectory || providerPicker || event.defaultPrevented || event.currentTarget.querySelector('[aria-expanded=true][role=combobox]')) return;
            if (!event.currentTarget.contains(event.target as Node)) return;
            event.preventDefault();
            event.currentTarget.querySelector<HTMLButtonElement>('[data-testid=channel-submit-button]')?.click();
          }}
          onEscapeKeyDown={(event) => {
            if (!providerPicker && !hasSidePanel) return;
            event.preventDefault();
            if (providerPicker) closeProviderPicker();
            else closePanel();
          }}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const target = hasSidePanel ? '[data-editor-view]:not([hidden]) [data-editor-back]'
              : showDirectory && !window.matchMedia('(pointer: coarse)').matches ? '[data-testid=provider-search]' : '[data-slot=dialog-title]';
            if (event.currentTarget instanceof HTMLElement) event.currentTarget.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
          }}
        >
          <DialogHeader>
            {!showDirectory && (
              <Popover open={providerPicker} onOpenChange={(next) => {
                if (next) concealSecrets();
                setProviderPicker(next);
              }}>
                <PopoverTrigger asChild>
                  <button
                    type='button'
                    ref={providerButton}
                    className='wivre-provider-choice'
                    data-testid='choose-provider'
                    title={providerName}
                    disabled={providerLocked}
                  >
                    {ProviderIcon && !presetName && <ProviderIcon size={19} />}
                    <span className='sr-only'>{t('channels.dialogs.fields.provider.label')}</span>
                    <strong>{providerName}</strong>
                    {providerLocked ? <LockKeyhole aria-hidden /> : <ChevronDown aria-hidden />}
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  container={dialogContent}
                  align='start'
                  sideOffset={6}
                  className='wivre-providers'
                  aria-label={t('channels.dialogs.fields.provider.label')}
                  onOpenAutoFocus={(event) => {
                    event.preventDefault();
                    if (!(event.currentTarget instanceof HTMLElement)) return;
                    const selected = event.currentTarget.querySelector<HTMLElement>('[role=option][aria-selected=true]');
                    const target = selected && window.matchMedia('(pointer: coarse)').matches
                      ? selected : event.currentTarget.querySelector<HTMLElement>('[data-testid=provider-search]');
                    target?.focus({ preventScroll: true });
                  }}
                >
                  {directory}
                </PopoverContent>
              </Popover>
            )}
            <div className='wivre-editor-title'>
              <DialogTitle tabIndex={-1}>
                {isEdit ? t('channels.dialogs.edit.title') : isDuplicate ? t('channels.editor.duplicate') : t('channels.dialogs.create.title')}
              </DialogTitle>
              {initialRow && <span title={initialRow.name}>{initialRow.name}</span>}
              {showDirectory && <span>{t('channels.editor.chooseProvider')}</span>}
            </div>
            <DialogDescription className='sr-only'>
              {isEdit ? t('channels.dialogs.edit.description') : t('channels.dialogs.create.description')}
            </DialogDescription>
          </DialogHeader>

          {showDirectory && <div className='wivre-provider-start' data-testid='channel-provider-directory'>{directory}</div>}
          {!showDirectory && !hasSidePanel && <EditorTabs value={activeTab} onChange={selectTab} />}
          <div className='wivre-editor-layout' hidden={showDirectory}>
            <Form {...form}>
              <form
                id='channel-form'
                noValidate
                className='wivre-editor-form'
                onSubmit={event => {
                  event.preventDefault();
                  saveEditor();
                }}
                onInput={(event) => {
                  if (issue && event.target instanceof HTMLElement && event.target.id === issue.target) setIssue(null);
                }}
              >
                <div className='wivre-editor-columns'>
                  <FormField control={form.control} name='type' render={() => <input type='hidden' />} />

                  <div ref={fieldsRef} className='wivre-editor-fields'>
                    <EditorPage name='connect' active={activeTab}>
                    <div id='channel-panel-connection'>
                      <ChannelEditorSection
                        name='connection'
                        title={t('channels.editor.connection')}
                        action={
                          <button
                            type='button'
                            className='wivre-editor-disclosure'
                            aria-expanded={editMetadata}
                            aria-controls='channel-metadata'
                            data-testid='channel-metadata-toggle'
                            onClick={() => setEditMetadata((value) => !value)}
                          >
                            <Tags aria-hidden />
                            {t('channels.editor.metadata')}
                            <ChevronDown aria-hidden />
                          </button>
                        }
                      >
                        <div id='channel-metadata' className='wivre-editor-pair' hidden={!editMetadata}>
                          <FormField
                            control={form.control}
                            name='tags'
                            render={({ field }) => (
                              <FormItem className='min-w-0' role='group' aria-label={t('channels.dialogs.fields.tags.label')}>
                                <span className='text-sm font-medium'>{t('channels.dialogs.fields.tags.label')}</span>
                                <TagsAutocompleteInput
                                  value={field.value || []}
                                  onChange={field.onChange}
                                  placeholder={t('channels.dialogs.fields.tags.placeholder')}
                                  suggestions={allTags}
                                  isLoading={isLoadingTags}
                                />
                                <p className='text-muted-foreground text-xs'>{t('channels.dialogs.fields.tags.description')}</p>
                                <FormMessage />
                              </FormItem>
                            )}
                          />

                          <FormField
                            control={form.control}
                            name='remark'
                            render={({ field }) => (
                              <FormItem className='min-w-0 space-y-1.5'>
                                <FormLabel className='min-h-5 text-sm font-medium'>{t('channels.dialogs.fields.remark.label')}</FormLabel>
                                <FormControl>
                                  <Textarea
                                    placeholder={t('channels.dialogs.fields.remark.placeholder')}
                                    className='min-h-[72px] resize-y'
                                    {...field}
                                    value={field.value || ''}
                                  />
                                </FormControl>
                                <p className='text-muted-foreground text-xs'>{t('channels.dialogs.fields.remark.description')}</p>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>

                        {presetName && currentProvider && (
                          <p className='text-muted-foreground'>
                            {t('channels.pluginProvider.compatibility', { name: presetName, protocol: currentProvider.label })}
                          </p>
                        )}
                        <div className='wivre-editor-pair wivre-editor-identity'>
                          <FormField
                            control={form.control}
                            name='name'
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>{t('channels.dialogs.fields.name.label')}</FormLabel>
                                <FormControl>
                                  <Input
                                    placeholder={t('channels.dialogs.fields.name.placeholder')}
                                    autoComplete='off'
                                    data-testid='channel-name-input'
                                    {...field}
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                          {selectedProvider !== 'jina' &&
                            apiKeyMode &&
                            selectedProvider !== 'antigravity' &&
                            selectedProvider !== 'typesafe' && (
                              <FormItem className='min-w-0'>
                                <FormLabel className='font-medium'>{t('channels.dialogs.fields.apiFormat.label')}</FormLabel>
                                <div className='space-y-1'>
                                  <SelectDropdown
                                    key={selectedProvider}
                                    defaultValue={compatible ? 'existing-client' : selectedApiFormatOption}
                                    onValueChange={chooseFormat}
                                    disabled={!!isOAuthChannel}
                                    placeholder={t('channels.dialogs.fields.apiFormat.placeholder')}
                                    data-testid='api-format-select'
                                    isControlled={true}
                                    items={formatItems}
                                  />
                                  {!customGateway && selectedProvider === 'gemini' && selectedApiFormat === 'gemini/contents' && (
                                    <div className='mt-3'>
                                      <label
                                        className={`flex items-center gap-2 text-sm ${isOAuthChannel ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                                      >
                                        <Checkbox
                                          checked={useGeminiVertex}
                                          onCheckedChange={(checked) => handleGeminiVertexChange(checked === true)}
                                          disabled={!!isOAuthChannel}
                                        />
                                        <span>{t('channels.dialogs.fields.apiFormat.geminiVertex.label')}</span>
                                      </label>
                                    </div>
                                  )}
                                  {!customGateway && selectedApiFormat === 'anthropic/messages' && selectedProvider === 'anthropic' && (
                                    <div className='mt-3 space-y-2'>
                                      <label
                                        className={`flex items-center gap-2 text-sm ${isOAuthChannel ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                                      >
                                        <Checkbox
                                          checked={useAnthropicAws}
                                          onCheckedChange={(checked) => handleAnthropicAwsChange(checked === true)}
                                          disabled={!!isOAuthChannel}
                                        />
                                        <span>{t('channels.dialogs.fields.apiFormat.anthropicAWS.label')}</span>
                                      </label>
                                    </div>
                                  )}
                                  {selectedApiFormat === 'anthropic/messages' && selectedProvider === 'moonshot' && (
                                    <div className='mt-3 space-y-2'>
                                      <label
                                        className={`flex items-center gap-2 text-sm ${isOAuthChannel ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                                      >
                                        <Checkbox
                                          checked={useKimiCoding}
                                          onCheckedChange={(checked) => handleKimiCodingChange(checked === true)}
                                          disabled={!!isOAuthChannel}
                                        />
                                        <span>{t('channels.dialogs.fields.apiFormat.kimiCoding.label')}</span>
                                      </label>
                                    </div>
                                  )}
                                </div>
                              </FormItem>
                            )}
                        </div>
                        <FormField
                          control={form.control}
                          name='baseURL'
                          render={({ field, fieldState }) => {
                            const antigravityItems = ANTIGRAVITY_BASE_URLS.some((item) => item.value === field.value)
                              ? ANTIGRAVITY_BASE_URLS
                              : field.value
                                ? [...ANTIGRAVITY_BASE_URLS, { label: field.value, value: field.value }]
                                : ANTIGRAVITY_BASE_URLS;

                            return (
                              <FormItem className='min-w-0'>
                                <div className='wivre-editor-line wivre-editor-url-label'>
                                  <FormLabel {...(isRealtimeProtocol(selectedApiFormat) ? { htmlFor: 'channel-realtime-url' } : {})}>
                                    {t('channels.dialogs.fields.baseURL.label')}
                                  </FormLabel>
                                  {onOpenSettings && activeChannelType !== 'xai_subscription' && channelPermissions.canWrite && (
                                    <button type='button' className='wivre-editor-endpoints wivre-editor-disclosure'
                                      data-testid='channel-open-endpoints' onClick={() => leaveEditor('endpoints')}>
                                      {t('channels.endpoints.title')} <ChevronRight aria-hidden />
                                    </button>
                                  )}
                                </div>
                                {selectedProvider === 'antigravity' ? (
                                  <SelectDropdown
                                    defaultValue={field.value || getDefaultBaseURL('antigravity')}
                                    onValueChange={field.onChange}
                                    items={antigravityItems}
                                    isControlled
                                    data-testid='channel-base-url-select'
                                  />
                                ) : (
                                  // Use type='url' (ignored by Bitwarden's field collector) and autoComplete='off'
                                  // so password managers do not treat Base URL as a login or password field.
                                  <FormControl>
                                    <Input
                                      {...field}
                                      type='url'
                                      value={isRealtimeProtocol(selectedApiFormat)
                                        ? getChannelBaseURLInputValue(selectedApiFormat, field.value, realtimeHost)
                                        : field.value ?? ''}
                                      onChange={isRealtimeProtocol(selectedApiFormat) ? (event) => setRealtimeHost(event.target.value) : field.onChange}
                                      placeholder={isRealtimeProtocol(selectedApiFormat) ? '' : baseURLPlaceholder}
                                      autoComplete='off'
                                      data-bwignore='true'
                                      data-1p-ignore='true'
                                      data-lpignore='true'
                                      data-form-type='other'
                                      {...(isRealtimeProtocol(selectedApiFormat) ? inputProps('channel-realtime-url') : {})}
                                      aria-invalid={!!fieldState.error || issue?.target === 'channel-realtime-url'}
                                      data-testid='channel-base-url-input'
                                      disabled={
                                        (isCodexType && authMode !== 'third-party') ||
                                        (isClaudeCodeType && authMode === 'official') ||
                                        isXAISubscriptionType
                                      }
                                    />
                                  </FormControl>
                                )}
                                <FormMessage />
                                {fieldError('channel-realtime-url')}
                                {customGateway && !activeTarget && !fieldState.error && (
                                  <FormDescription>{t('channels.editor.gatewayAddress')}</FormDescription>
                                )}
                              </FormItem>
                            );
                          }}
                        />
                        {isNativeResponsesWS && (
                          <div className='min-w-0 space-y-1.5'>
                            <label className='flex cursor-pointer items-center justify-between gap-3 text-sm font-medium'>
                              {t('channels.editor.wsHistory')}
                              <Switch
                                data-testid='native-image-history'
                                checked={nativeWebSocketPreference ?? savedPreference}
                                aria-describedby='native-image-history-help'
                                onCheckedChange={setNativeWebSocketPreference}
                              />
                            </label>
                            <p id='native-image-history-help' className='text-xs break-words text-muted-foreground'>{t('channels.editor.wsImages')}</p>
                          </div>
                        )}
                        {showTransport && (
                          <div className='min-w-0 wivre-editor-transport'>
                            <div className='grid gap-2 text-sm font-medium'>
                              <label htmlFor='channel-transport'>{getApiFormatLabel(OPENAI_RESPONSES)}</label>
                              <Select value={socketMode} onValueChange={value => {
                                if (value !== 'http' && value !== 'available' && value !== 'prefer') return;
                                setSocketChoice({ type: activeChannelType, value });
                                if (issue?.target === 'channel-transport') setIssue(null);
                              }}>
                                <SelectTrigger {...inputProps('channel-transport')}
                                  data-testid={isCodexType ? 'codex-transport' : 'responses-transport'} aria-label={t('channels.dialogs.transport')}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {onlySocket && <SelectItem value='socket' disabled>WebSocket</SelectItem>}
                                  <SelectItem value='http' disabled={lockedSockets > 0} data-transport='http'>{t('wivre.httpOnly')}</SelectItem>
                                  <SelectItem value='available' data-transport='available'>{t('channels.editor.httpFirst')}</SelectItem>
                                  <SelectItem value='prefer' data-transport='prefer' disabled={capabilities.allPinned}>{t('channels.editor.wsFirst')}</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            {fieldError('channel-transport')}
                            {capabilities.allPinned ? (
                              <p className='mt-1.5 text-xs text-muted-foreground'>{t('channels.editor.transportPinned')}</p>
                            ) : socketMode === 'prefer' && (
                              <p className='mt-1.5 text-xs text-muted-foreground'>{t('channels.editor.wsImages')}</p>
                            )}
                            {lockedSockets > 0 && <p className='mt-1.5 text-xs text-muted-foreground'>
                              {t('channels.endpoints.removeEndpointBlockedDescription', { count: lockedSockets, apiFormat: OPENAI_RESPONSES_WEBSOCKET })}
                            </p>}
                            {socketMode === 'socket' && (
                              <p className='text-xs text-muted-foreground' data-testid='codex-responses-websocket-upgrade-note'>
                                {t('channels.editor.socketOnly')}
                              </p>
                            )}
                            {socketURL && (
                              <details className='wivre-disclosure text-muted-foreground text-xs'>
                                <summary className='cursor-pointer py-3'>{t('channels.editor.webSocketURL')}</summary>
                                <code className='break-all' data-testid='codex-responses-websocket-url'>{socketURL}</code>
                              </details>
                            )}
                          </div>
                        )}
                          <div className='wivre-editor-pair wivre-editor-proxy' data-custom={proxyType === ProxyType.URL}>
                            <FormItem>
                              <FormLabel htmlFor='channel-proxy-mode'>{t('channels.dialogs.proxy.fields.type.label')}</FormLabel>
                              <Select value={proxyType} onValueChange={(value) => setProxyType(value as ProxyType)}>
                                <FormControl>
                                  <SelectTrigger id='channel-proxy-mode' data-testid='channel-proxy-mode'>
                                    <SelectValue placeholder={t('channels.dialogs.proxy.fields.type.placeholder')} />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  <SelectItem value={ProxyType.DISABLED}>{t('channels.dialogs.proxy.types.disabled')}</SelectItem>
                                  <SelectItem value={ProxyType.ENVIRONMENT}>{t('channels.dialogs.proxy.types.environment')}</SelectItem>
                                  <SelectItem value={ProxyType.URL}>{t('channels.dialogs.proxy.types.url')}</SelectItem>
                                </SelectContent>
                              </Select>
                            </FormItem>
                            {proxyType === ProxyType.URL && proxyPresets.length > 0 && (
                              <FormItem>
                                <FormLabel className='text-sm'>{t('channels.dialogs.proxy.presets.label')}</FormLabel>
                                <Select onValueChange={handleProxyPresetSelect}>
                                  <FormControl>
                                    <SelectTrigger>
                                      <SelectValue placeholder={t('channels.dialogs.proxy.presets.placeholder')} />
                                    </SelectTrigger>
                                  </FormControl>
                                  <SelectContent>
                                    {proxyPresets.map((preset) => (
                                      <SelectItem key={preset.url} value={preset.url}>
                                        {preset.name || preset.url}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </FormItem>
                            )}
                            {proxyType === ProxyType.URL && (
                              <>
                                <FormItem className='col-span-full'>
                                  <FormLabel htmlFor='channel-proxy-url'>{t('channels.dialogs.proxy.fields.url.label')}</FormLabel>
                                  <Input
                                    {...inputProps('channel-proxy-url')}
                                data-testid='channel-proxy-url'
                                    type='url'
                                    autoComplete='off'
                                    placeholder={t('channels.dialogs.proxy.fields.url.placeholder')}
                                    value={proxyUrl}
                                    onChange={(event) => setProxyUrl(event.target.value)}
                                  />
                                  {fieldError('channel-proxy-url')}
                                </FormItem>
                                <FormItem>
                                  <FormLabel htmlFor='channel-proxy-username'>{t('channels.dialogs.proxy.fields.username.label')}</FormLabel>
                                  <Input
                                    id='channel-proxy-username'
                                    autoComplete='off'
                                    placeholder={t('channels.dialogs.proxy.fields.username.placeholder')}
                                    value={proxyUsername}
                                    onChange={(event) => setProxyUsername(event.target.value)}
                                  />
                                </FormItem>
                                <FormItem>
                                  <FormLabel htmlFor='channel-proxy-password'>{t('channels.dialogs.proxy.fields.password.label')}</FormLabel>
                                  <Input
                                    id='channel-proxy-password'
                                    type='password'
                                    autoComplete='off'
                                    data-bwignore='true'
                                    data-1p-ignore='true'
                                    data-lpignore='true'
                                    data-form-type='other'
                                    placeholder={t('channels.dialogs.proxy.fields.password.placeholder')}
                                    value={proxyPassword}
                                    onChange={(event) => setProxyPassword(event.target.value)}
                                  />
                                </FormItem>
                              </>
                            )}
                          </div>
                          {proxyType === ProxyType.URL && (
                            <label className='flex items-center gap-2'>
                              <Checkbox checked={disableConnectionReuse} onCheckedChange={(checked) => setDisableConnectionReuse(checked === true)} />
                              {t('channels.dialogs.proxy.fields.disableConnectionReuse.label')}
                            </label>
                          )}
                          {proxyType === ProxyType.URL && (
                          <p className='text-muted-foreground' data-testid='channel-proxy-help'>
                            {t(missingProxy ? 'channels.editor.proxyRequired' : proxyRequiresKey ? 'channels.editor.proxyRequiresKey' : 'channels.editor.proxyPreview')}
                          </p>
                        )}
                        {currentRow && proxyType === ProxyType.URL && (
                            <Button type='button' variant='outline' size='sm' data-testid='channel-test-proxy'
                              disabled={testChannel.isPending || missingProxy || proxyExposesSavedKey || changedDestination}
                              onClick={() => testChannel.mutate({ channelID: currentRow.id, modelID: currentRow.defaultTestModel, proxy: proxyDraft })}>
                              <Play aria-hidden />{t(testChannel.isPending ? 'channels.dialogs.proxy.testing' : 'channels.editor.testSavedProxy')}
                            </Button>
                          )}
                      </ChannelEditorSection>

                      <ChannelEditorSection
                        name='credentials'
                        title={showAccessOptions ? t('channels.editor.access') : credentialTitle()}
                        action={showKeyInput && canKeepKeys && channelPermissions.canWrite && (
                          <div className='wivre-editor-key-actions'>
                            {isEdit && (
                              <button
                                type='button'
                                disabled={updatingKeyStatus || replacing}
                                aria-label={t('channels.editor.copyKeys')}
                                title={t('channels.editor.copyKeys')}
                                onClick={async () => {
                                  try {
                                    await copyTextToClipboard(savedFlatKeys.join('\n'));
                                    toast.success(t('channels.messages.credentialsCopied'));
                                  } catch {
                                    toast.error(t('common.errors.copyFailed'));
                                  }
                                }}
                              >
                                <Copy aria-hidden />
                              </button>
                            )}
                            {isEdit && (
                              <button
                                type='button'
                                data-testid='channel-manage-keys'
                                disabled={replacing}
                                aria-expanded={showApiKeysPanel}
                                aria-controls='channel-key-panel'
                                onClick={(event) => {
                                  if (showApiKeysPanel) {
                                    closeApiKeysPanel();
                                    return;
                                  }
                                  panelTrigger.current = event.currentTarget;
                                  concealSecrets();
                                  setShowFetchedModelsPanel(false);
                                  setShowSupportedModelsPanel(false);
                                  setShowApiKeysPanel(true);
                                }}
                              >
                                <KeyRound aria-hidden />
                                {t('channels.editor.manage', { count: savedFlatKeys.length })}
                              </button>
                            )}
                          </div>
                        )}
                      >
                        {showAccessOptions && (
                          <div role='group' aria-label={t('channels.editor.access')} className='wivre-editor-access'>
                            {choices.filter(choice => !isOAuthChannel || choice.key === 'codex').map(({ key, mode, label }) => (
                              <button
                                key={key + mode}
                                type='button'
                                data-testid={'access-' + (mode === 'official' ? key : mode)}
                                aria-pressed={key === activeBrand ? apiKeyMode : selectedProvider === key && (!clientAuth || authMode === mode)}
                                disabled={hasCredentials && !initialRow}
                                onClick={() => chooseCredential(key, mode)}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        )}
                        {resetsEndpoints && (
                          <p role='status' className='text-muted-foreground'>{t('channels.editor.resetEndpoints')}</p>
                        )}
                        {inheritedProjectSecret && (
                          <p id='channel-credential-target' role='alert' tabIndex={-1} className='text-destructive'>
                            {t('channels.editor.projectTarget')}
                          </p>
                        )}
                        {accountLinked && (
                          <p className='wivre-editor-saved' role='status' data-testid='channel-account-status'>
                            <Check aria-hidden />
                            {t(dirtyFields.credentials?.apiKey ? 'channels.editor.accountUpdated' : 'channels.editor.accountSaved')}
                          </p>
                        )}
                        {!apiKeyMode && variant && (
                          <div className='min-w-0' data-testid={isCodexType ? 'codex-authorization-section' : 'oauth-authorization-section'}>
                            {isCodexType && authMode === 'official' && renderOAuthSection(codexOAuth, t('channels.dialogs.fields.apiFormat.codex.description'))}
                            {isClaudeCodeType && authMode === 'official' && renderOAuthSection(claudecodeOAuth, t('channels.dialogs.fields.apiFormat.claudecode.description'))}
                            {isAntigravityType && renderOAuthSection(antigravityOAuth, t('channels.dialogs.fields.apiFormat.antigravity.description'))}
                            {isXAISubscriptionType && renderOAuthSection(xaiOAuth, t('channels.dialogs.fields.apiFormat.xaiSubscription.description'))}
                            {isCodexType && authMode === 'auth-json' && (
                              <div className='grid min-w-0 gap-2'>
                                <label className='sr-only' htmlFor='channel-auth-json'>
                                  {t('channels.dialogs.codexAuthJson.label')}
                                </label>
                                <Textarea
                                  {...inputProps('channel-auth-json')}
                                  value={codexAuthJSONText}
                                  onChange={(e) => setCodexAuthJSONText(e.target.value)}
                                  autoComplete='off'
                                  spellCheck={false}
                                  placeholder={t('channels.dialogs.codexAuthJson.placeholder')}
                                  className='min-h-32 resize-y font-mono text-xs'
                                  data-testid='codex-auth-json-input'
                                />
                                <Button
                                  type='button'
                                  variant='secondary'
                                  className='justify-self-start'
                                  onClick={applyCodexAuthJSON}
                                  disabled={!codexAuthJSONText.trim()}
                                  data-testid='codex-auth-json-apply'
                                >
                                  {t('channels.dialogs.codexAuthJson.applyButton')}
                                </Button>
                                <p className='text-muted-foreground'>{t('channels.dialogs.codexAuthJson.description')}</p>
                              </div>
                            )}
                          </div>
                        )}
                        {isCopilotType && (
                          <div className='space-y-4'>
                            <CopilotDeviceFlow
                              proxyConfig={proxyConfig}
                              existingCredentials={form.watch('credentials.apiKey') || (sameTarget && hasSavedAccount ? initialRow?.credentials?.apiKey ?? undefined : undefined)}
                              onSuccess={(token) => {
                                // Store as OAuth JSON format expected by backend
                                const oauthCredentials = JSON.stringify({
                                  access_token: token,
                                  token_type: 'bearer',
                                });
                                form.setValue('credentials.apiKey', oauthCredentials, { shouldDirty: true, shouldValidate: true });
                              }}
                              onError={(error) => {
                                toast.error(error);
                              }}
                            />
                          </div>
                        )}
                        {accountError && (
                          <p role='alert' className='text-destructive'>
                            {t(accountError.message?.startsWith('channels.') ? accountError.message : 'channels.editor.accountRequired')}
                          </p>
                        )}
                        {fieldError('channel-oauth-start')}
                        {fieldError('channel-auth-json')}
                        {isXAISubscriptionType && (
                          <details className='wivre-disclosure'>
                            <summary>{t('channels.dialogs.xaiSso.label')}</summary>
                            <div className='grid gap-2'>
                              <Textarea
                                aria-label={t('channels.dialogs.xaiSso.label')}
                                value={xaiSSOToken}
                                onChange={(event) => setXaiSSOToken(event.target.value)}
                                spellCheck={false}
                                autoComplete='off'
                                placeholder={t('channels.dialogs.xaiSso.placeholder')}
                                className='min-h-[96px] resize-y font-mono text-xs'
                              />
                              <Button
                                type='button'
                                variant='secondary'
                                onClick={applyXAISSO}
                                disabled={missingProxy || isImportingXAISSO || !xaiSSOToken.trim()}
                              >
                                {isImportingXAISSO
                                  ? t('channels.dialogs.xaiSso.buttons.importing')
                                  : t('channels.dialogs.xaiSso.buttons.import')}
                              </Button>
                              <p className='text-muted-foreground text-xs'>{t('channels.dialogs.xaiSso.description')}</p>
                            </div>
                          </details>
                        )}
                        {isGeminiVertex && (
                          <FormField
                            control={form.control}
                            name='credentials.vertexApiKeys'
                            render={({ fieldState }) => {
                              const apiKeyRows = vertexApiKeyFields.fields;
                              const watchedServiceAccounts = form.watch('credentials.vertexServiceAccounts');
                              const serviceAccountRows = vertexServiceAccountFields.fields.map((row, index) => ({
                                ...row,
                                ...watchedServiceAccounts?.[index],
                              }));
                              return (
                                <FormItem className='min-w-0'>
                                  <FormLabel className='sr-only'>
                                    {t('channels.dialogs.fields.vertexCredential.label')}
                                  </FormLabel>
                                  <div className='min-w-0 space-y-3'>
                                    {/* API key entries render first so the list order matches the management dialog. */}
                                    {apiKeyRows.map((_, index) => (
                                      <div
                                        className='grid gap-3 rounded-md border p-3'
                                        key={vertexApiKeyFields.fields[index]?.id ?? index}
                                      >
                                        <div className='flex items-center gap-2'>
                                          <Badge variant='secondary'>{t('channels.dialogs.fields.vertexCredential.apiKeyBadge')}</Badge>
                                        </div>
                                        <div className='wivre-editor-binding'>
                                          <FormField
                                            control={form.control}
                                            name={`credentials.vertexApiKeys.${index}.projectID`}
                                            render={({ field: rowField }) => (
                                              <FormItem className='grid gap-1.5'>
                                                <FormLabel className='text-muted-foreground text-xs font-medium'>
                                                  {t('channels.dialogs.fields.vertexCredential.projectIDLabel')}
                                                </FormLabel>
                                                <FormControl>
                                                  <Input
                                                    value={rowField.value}
                                                    onChange={(event) => rowField.onChange(event.target.value)}
                                                    placeholder={t('channels.dialogs.fields.vertexCredential.projectIDPlaceholder')}
                                                  />
                                                </FormControl>
                                                <FormMessage />
                                              </FormItem>
                                            )}
                                          />
                                          <FormField
                                            control={form.control}
                                            name={`credentials.vertexApiKeys.${index}.region`}
                                            render={({ field: rowField }) => (
                                              <FormItem className='grid gap-1.5'>
                                                <FormLabel className='text-muted-foreground text-xs font-medium'>
                                                  {t('channels.dialogs.fields.vertexCredential.regionLabel')}
                                                </FormLabel>
                                                <FormControl>
                                                  <Input
                                                    value={rowField.value}
                                                    onChange={(event) => rowField.onChange(event.target.value)}
                                                    placeholder={VERTEX_DEFAULT_REGION}
                                                  />
                                                </FormControl>
                                                <FormMessage />
                                              </FormItem>
                                            )}
                                          />
                                          <Button
                                            type='button'
                                            variant='ghost'
                                            size='icon'
                                            onClick={() => vertexApiKeyFields.remove(index)}
                                            aria-label={t('channels.dialogs.fields.vertexCredential.remove')}
                                          >
                                            <Trash2 className='h-4 w-4' />
                                          </Button>
                                        </div>
                                        <FormField
                                          control={form.control}
                                          name={`credentials.vertexApiKeys.${index}.apiKey`}
                                          render={({ field: rowField }) => (
                                            <FormItem className='grid gap-1.5'>
                                              <FormLabel className='text-muted-foreground text-xs font-medium'>
                                                {t('channels.dialogs.fields.vertexCredential.apiKeyLabel')}
                                              </FormLabel>
                                              <FormControl>
                                                <Input
                                                  type='password'
                                                  autoComplete='off'
                                                  data-bwignore='true'
                                                  data-1p-ignore='true'
                                                  data-lpignore='true'
                                                  data-form-type='other'
                                                  value={rowField.value}
                                                  onChange={(event) => rowField.onChange(event.target.value)}
                                                  placeholder={t('channels.dialogs.fields.vertexCredential.apiKeyPlaceholder')}
                                                />
                                              </FormControl>
                                              <FormMessage />
                                            </FormItem>
                                          )}
                                        />
                                      </div>
                                    ))}

                                    {/* Service account entries render second and keep the pasted JSON hidden until edited. */}
                                    {serviceAccountRows.map((row, index) => {
                                      const fieldID = vertexServiceAccountFields.fields[index]?.id ?? `service-account-${index}`;
                                      const identity = getVertexServiceAccountIdentity(row.jsonData);
                                      const isRevealed = row.jsonData.trim().length === 0 || revealedServiceAccountIds.has(fieldID);
                                      const revealJSON = () =>
                                        setRevealedServiceAccountIds((previous) => new Set(previous).add(fieldID));
                                      return (
                                        <div className='grid min-w-0 grid-cols-1 gap-3 rounded-md border p-3' key={fieldID}>
                                          <div className='flex flex-wrap items-center justify-between gap-2'>
                                            <Badge variant='secondary'>
                                              {t('channels.dialogs.fields.vertexCredential.serviceAccountBadge')}
                                            </Badge>
                                            <span className='text-muted-foreground truncate text-xs'>
                                              {identity.clientEmail ||
                                                t('channels.dialogs.fields.vertexCredential.serviceAccountMissing')}
                                            </span>
                                          </div>
                                          <div className='wivre-editor-binding'>
                                            <FormField
                                              control={form.control}
                                              name={`credentials.vertexServiceAccounts.${index}.projectID`}
                                              render={({ field: rowField }) => (
                                                <FormItem className='grid gap-1.5'>
                                                  <FormLabel className='text-muted-foreground text-xs font-medium'>
                                                    {t('channels.dialogs.fields.vertexCredential.projectIDLabel')}
                                                  </FormLabel>
                                                  <FormControl>
                                                    <Input
                                                      value={rowField.value}
                                                      onChange={(event) => rowField.onChange(event.target.value)}
                                                      placeholder={t('channels.dialogs.fields.vertexCredential.projectIDPlaceholder')}
                                                    />
                                                  </FormControl>
                                                  <FormMessage />
                                                </FormItem>
                                              )}
                                            />
                                            <FormField
                                              control={form.control}
                                              name={`credentials.vertexServiceAccounts.${index}.region`}
                                              render={({ field: rowField }) => (
                                                <FormItem className='grid gap-1.5'>
                                                  <FormLabel className='text-muted-foreground text-xs font-medium'>
                                                    {t('channels.dialogs.fields.vertexCredential.regionLabel')}
                                                  </FormLabel>
                                                  <FormControl>
                                                    <Input
                                                      value={rowField.value}
                                                      onChange={(event) => rowField.onChange(event.target.value)}
                                                      placeholder={VERTEX_DEFAULT_REGION}
                                                    />
                                                  </FormControl>
                                                  <FormMessage />
                                                </FormItem>
                                              )}
                                            />
                                            <Button
                                              type='button'
                                              variant='ghost'
                                              size='icon'
                                              onClick={() => vertexServiceAccountFields.remove(index)}
                                              aria-label={t('channels.dialogs.fields.vertexCredential.remove')}
                                            >
                                              <Trash2 className='h-4 w-4' />
                                            </Button>
                                          </div>
                                          <FormField
                                            control={form.control}
                                            name={`credentials.vertexServiceAccounts.${index}.jsonData`}
                                            render={({ field: rowField }) => (
                                              <FormItem className='grid min-w-0 grid-cols-1 gap-1.5'>
                                                <FormLabel className='text-muted-foreground text-xs font-medium'>
                                                  {t('channels.dialogs.fields.vertexCredential.jsonLabel')}
                                                </FormLabel>
                                                {isRevealed ? (
                                                  <>
                                                    <FormControl>
                                                      <Textarea
                                                        value={rowField.value}
                                                        onChange={(event) => {
                                                          revealJSON();
                                                          vertexJSONReads.current.delete(fieldID);
                                                          rowField.onChange(event.target.value);
                                                          const parsed = parseVertexServiceAccountJSON(event.target.value);
                                                          if (parsed.ok && !form.getValues(`credentials.vertexServiceAccounts.${index}.projectID`)?.trim()) {
                                                            form.setValue(`credentials.vertexServiceAccounts.${index}.projectID`, parsed.value.projectID, {
                                                              shouldDirty: true,
                                                              shouldValidate: true,
                                                            });
                                                          }
                                                        }}
                                                        onBlur={rowField.onBlur}
                                                        placeholder={t('channels.dialogs.fields.vertexCredential.jsonPlaceholder')}
                                                        rows={3}
                                                        wrap='off'
                                                        className='field-sizing-fixed min-h-0 min-w-0 max-w-full resize overflow-x-auto whitespace-pre font-mono text-xs'
                                                      />
                                                    </FormControl>
                                                    <div className='flex flex-wrap items-center gap-2'>
                                                      <Button type='button' variant='outline' size='sm' asChild>
                                                        <label className='cursor-pointer'>
                                                          <input
                                                            type='file'
                                                            accept='.json,application/json'
                                                            className='hidden'
                                                            onChange={(event) => {
                                                              const input = event.currentTarget;
                                                              const file = event.target.files?.[0];
                                                              event.target.value = '';
                                                              if (!file) return;
                                                              const readID = Symbol();
                                                              vertexJSONReads.current.set(fieldID, readID);
                                                              void file.text().then((text) => {
                                                                const currentIndex = vertexServiceAccountRowsRef.current.findIndex((field) => field.id === fieldID);
                                                                if (!input.isConnected || currentIndex < 0 || vertexJSONReads.current.get(fieldID) !== readID) return;
                                                                const parsed = parseVertexServiceAccountJSON(text);
                                                                if (!parsed.ok) {
                                                                  toast.error(vertexServiceAccountParseErrorMessage(parsed.error));
                                                                }
                                                                form.setValue(`credentials.vertexServiceAccounts.${currentIndex}.jsonData`, text, {
                                                                  shouldDirty: true,
                                                                  shouldValidate: true,
                                                                });
                                                                if (parsed.ok && !form.getValues(`credentials.vertexServiceAccounts.${currentIndex}.projectID`)?.trim()) {
                                                                  form.setValue(`credentials.vertexServiceAccounts.${currentIndex}.projectID`, parsed.value.projectID, {
                                                                    shouldDirty: true,
                                                                    shouldValidate: true,
                                                                  });
                                                                }
                                                                revealJSON();
                                                              }).catch(() => {
                                                                if (input.isConnected && vertexJSONReads.current.get(fieldID) === readID) {
                                                                  toast.error(t('channels.dialogs.fields.vertexCredential.readFileError'));
                                                                }
                                                              });
                                                            }}
                                                          />
                                                          <Upload className='mr-2 h-4 w-4' />
                                                          {t('channels.dialogs.fields.vertexCredential.loadFile')}
                                                        </label>
                                                      </Button>
                                                      {row.jsonData.trim().length > 0 && (
                                                        <Button
                                                          type='button'
                                                          variant='ghost'
                                                          size='sm'
                                                          onClick={() =>
                                                            setRevealedServiceAccountIds((previous) => {
                                                              const next = new Set(previous);
                                                              next.delete(fieldID);
                                                              return next;
                                                            })
                                                          }
                                                        >
                                                          {t('channels.dialogs.fields.vertexCredential.hideJSON')}
                                                        </Button>
                                                      )}
                                                    </div>
                                                  </>
                                                ) : (
                                                  <div className='flex flex-wrap items-center gap-2'>
                                                    <span className='text-muted-foreground text-xs'>
                                                      {t('channels.dialogs.fields.vertexCredential.jsonHidden')}
                                                    </span>
                                                    <Button type='button' variant='outline' size='sm' onClick={revealJSON}>
                                                      {t('channels.dialogs.fields.vertexCredential.editJSON')}
                                                    </Button>
                                                  </div>
                                                )}
                                                <FormMessage />
                                              </FormItem>
                                            )}
                                          />
                                        </div>
                                      );
                                    })}

                                    <div className='flex flex-wrap gap-2'>
                                      <Button
                                        type='button'
                                        variant='secondary'
                                        onClick={() => vertexApiKeyFields.append(emptyVertexAPIKey())}
                                      >
                                        <Plus className='mr-2 h-4 w-4' />
                                        {t('channels.dialogs.fields.vertexCredential.addApiKey')}
                                      </Button>
                                      <Button
                                        type='button'
                                        variant='secondary'
                                        onClick={() => {
                                          vertexServiceAccountFields.append(emptyVertexServiceAccount());
                                          void form.trigger('credentials.vertexServiceAccounts');
                                        }}
                                      >
                                        <Plus className='mr-2 h-4 w-4' />
                                        {t('channels.dialogs.fields.vertexCredential.addServiceAccount')}
                                      </Button>
                                    </div>
                                    <FormDescription>{t('channels.dialogs.fields.vertexCredential.description')}</FormDescription>
                                    {fieldState.error?.root?.message ? (
                                      <p className='text-destructive text-sm' role='alert'>
                                        {fieldState.error.root.message}
                                      </p>
                                    ) : (
                                      <FormMessage />
                                    )}
                                  </div>
                                </FormItem>
                              );
                            }}
                          />
                        )}
                        {selectedType === 'anthropic_gcp' && (
                          <div className='wivre-editor-pair'>
                            <FormField
                              control={form.control}
                              name='credentials.gcp.projectID'
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>{t('channels.dialogs.fields.vertexCredential.projectIDLabel')}</FormLabel>
                                  <FormControl><Input {...field} value={field.value ?? ''} /></FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                            <FormField
                              control={form.control}
                              name='credentials.gcp.region'
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>{t('channels.dialogs.fields.vertexCredential.regionLabel')}</FormLabel>
                                  <FormControl><Input {...field} value={field.value ?? ''} /></FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                            <FormField
                              control={form.control}
                              name='credentials.gcp.jsonData'
                              render={({ field, fieldState }) => (
                                <FormItem className='col-span-full'>
                                  <div className='wivre-editor-line'>
                                    <FormLabel>{t('channels.dialogs.fields.vertexCredential.jsonLabel')}</FormLabel>
                                    {showApiKey && field.value && (
                                      <Button type='button' variant='ghost' size='sm' onClick={() => setShowApiKey(false)}>
                                        {t('channels.dialogs.fields.vertexCredential.hideJSON')}
                                      </Button>
                                    )}
                                  </div>
                                  {showApiKey || !field.value || fieldState.error ? (
                                    <FormControl>
                                      <Textarea
                                        {...field}
                                        value={field.value ?? ''}
                                        autoComplete='off'
                                        spellCheck={false}
                                        className='min-h-24 resize-y font-mono text-xs'
                                        onChange={(event) => {
                                          setShowApiKey(true);
                                          field.onChange(event);
                                        }}
                                      />
                                    </FormControl>
                                  ) : (
                                    <Button type='button' variant='outline' onClick={() => setShowApiKey(true)}>
                                      {t('channels.dialogs.fields.vertexCredential.editJSON')}
                                    </Button>
                                  )}
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          </div>
                        )}
                        {showKeyInput && canKeepKeys && !hasSidePanel && (
                          <ChannelSavedKeys key={keyView} {...savedKeyFields} />
                        )}
                        {showKeyInput && (
                          <FormField
                            control={form.control}
                            name='credentials.apiKeys'
                            render={({ field }) => (
                              <FormItem>
                                <div className='wivre-editor-line'>
                                  <FormLabel className={canKeepKeys ? '' : 'sr-only'}>
                                    {t(canKeepKeys ? replacing ? 'channels.editor.newKeys' : 'channels.editor.appendKeys' : 'wivre.accessKey')}
                                  </FormLabel>
                                  {canKeepKeys && channelPermissions.canWrite && (
                                    <button type='button' className='wivre-editor-disclosure'
                                      data-testid='channel-replace-keys' aria-pressed={replacing}
                                      disabled={updatingKeyStatus || isSubmitting}
                                      onClick={() => {
                                        if (showApiKeysPanel) closeApiKeysPanel();
                                        concealSecrets();
                                        setReplaceKeys(!replacing);
                                        form.clearErrors('credentials.apiKeys');
                                        catalogGeneration.current++;
                                        resetFetchedCatalog();
                                      }}>
                                      {t(replacing ? 'channels.editor.returnToAppend' : 'channels.editor.replaceAll')}
                                    </button>
                                  )}
                                </div>
                                <FormControl>
                                  <Textarea
                                    ref={field.ref}
                                    name={field.name}
                                    value={staleDraft && (activeTarget || keyTarget !== 'invalid') ? '' : (field.value ?? []).join('\n')}
                                    onChange={(event) => {
                                      const value = event.target.value;
                                      setKeyTarget(value.trim() ? activeTarget ?? 'invalid' : null);
                                      field.onChange(value ? value.split('\n') : []);
                                      form.clearErrors('credentials.apiKeys');
                                    }}
                                    onBlur={field.onBlur}
                                    placeholder={t(needsFreshKey ? 'channels.editor.enterNewKey'
                                      : canKeepKeys && !replacing ? 'channels.editor.appendPlaceholder'
                                      : 'channels.dialogs.fields.apiKey.placeholder')}
                                    rows={2}
                                    className='field-sizing-fixed min-h-20 resize-y font-mono text-sm'
                                    autoComplete='off'
                                    data-bwignore='true'
                                    data-1p-ignore='true'
                                    data-lpignore='true'
                                    data-form-type='other'
                                    spellCheck={false}
                                    disabled={customGateway && !activeTarget}
                                    data-testid='channel-api-key-input'
                                  />
                                </FormControl>
                                <FormDescription className={replacing ? 'text-destructive' : undefined}>
                                  {needsFreshKey ? t('channels.editor.newTarget')
                                    : replacing ? t(isDuplicate ? 'channels.editor.duplicateReplace' : 'channels.editor.replaceWarning', { count: savedFlatKeys.length })
                                    : isDuplicate && canKeepKeys ? t('channels.editor.duplicateAppend')
                                    : canKeepKeys ? t('channels.editor.appendHint', { keep: keyPlan.retained.length, add: keyPlan.added.length })
                                    : t('channels.editor.keysHint')}
                                </FormDescription>
                                {keyPlan.skipped > 0 && <p role='status' className='text-muted-foreground'>
                                  {t('channels.editor.skippedKeys', { count: keyPlan.skipped })}
                                </p>}
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        )}
                        {showKeyInput && apiKeysCount > 1 && (
                          <FormItem className='wivre-editor-strategy' data-testid='channel-key-strategy'>
                            <ApiKeyStrategyFields
                              value={apiKeyStrategy}
                              switchAfter={apiKeyRoundRobinSwitchAfter}
                              onChange={setApiKeyStrategy}
                              onSwitchAfterChange={setApiKeyRoundRobinSwitchAfter}
                            />
                          </FormItem>
                        )}
                        {isZenmuxType && (
                          <FormField
                            control={form.control}
                            name='credentials.managementApiKey'
                            render={({ field }) => (
                              <FormItem className='min-w-0'>
                                <FormLabel htmlFor='channel-management-key'>
                                  {t('channels.dialogs.fields.managementApiKey.label')}
                                </FormLabel>
                                <div className='space-y-1'>
                                  <Input
                                    id='channel-management-key'
                                    type='password'
                                    placeholder={t('channels.dialogs.fields.managementApiKey.placeholder')}
                                    autoComplete='off'
                                    data-bwignore='true'
                                    data-1p-ignore='true'
                                    data-lpignore='true'
                                    data-form-type='other'
                                    spellCheck={false}
                                    {...field}
                                    value={field.value ?? ''}
                                  />
                                  <p className='text-muted-foreground text-xs'>{t('channels.dialogs.fields.managementApiKey.hint')}</p>
                                </div>
                              </FormItem>
                            )}
                          />
                        )}
                      </ChannelEditorSection>
                    </div>

                    <div id='channel-panel-models'>
                      <ChannelEditorSection
                        name='models'
                        title={t('channels.editor.models')}
                        count={supportedModels.length}
                        action={
                          <Button
                            type='button'
                            variant='outline'
                            size='sm'
                            data-testid='channel-fetch-models'
                            onClick={(event) => {
                              panelTrigger.current = event.currentTarget;
                              void handleFetchModels();
                            }}
                            disabled={!canFetchModels() || fetchModels.isPending || pendingModels || syncChannelModels.isPending}
                          >
                            <RefreshCw className={fetchModels.isPending ? 'animate-spin' : ''} aria-hidden />
                            {t('channels.dialogs.buttons.fetchModels')}
                          </Button>
                        }
                      >
                        {pathRequiresKey && (
                          <p className='text-sm text-muted-foreground' data-testid='catalog-path-hint'>{t('channels.editor.fetchPath')}</p>
                        )}
                        <div className='wivre-editor-model-entry' id='channel-model-entry' tabIndex={-1}
                          onInput={() => { if (issue?.target === 'channel-model-entry') setIssue(null); }}>
                          <Input
                            placeholder={t('channels.dialogs.fields.supportedModels.description')}
                            value={newModel}
                            disabled={pendingModels}
                            autoComplete='off'
                            spellCheck={false}
                            onChange={(event) => setNewModel(event.target.value)}
                            onPaste={(event) => {
                              const data = event.clipboardData.getData('text/plain');
                              if (!/[\n\r\t]/.test(data)) return;
                              // Single-line inputs strip line breaks. Preserve the
                              // list boundaries and any unselected input text.
                              event.preventDefault();
                              const input = event.currentTarget;
                              const left = input.value.slice(0, input.selectionStart ?? input.value.length);
                              const right = input.value.slice(input.selectionEnd ?? input.value.length);
                              setNewModel(left + parseModelIDs(data).join(', ') + right);
                              if (issue?.target === 'channel-model-entry') setIssue(null);
                            }}
                            onKeyDown={handleKeyDown}
                            aria-label={t('channels.dialogs.fields.supportedModels.description')}
                            aria-describedby='channel-model-help'
                            data-testid='channel-model-input'
                          />
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button type='button' onClick={addModel} variant='secondary'
                                disabled={pendingModels || !parseModelIDs(newModel).length} data-testid='channel-add-model'>
                                <Plus aria-hidden />
                                {t(/[,，]/.test(newModel) ? 'channels.dialogs.buttons.batchAdd' : 'channels.dialogs.buttons.add')}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>{t('channels.dialogs.buttons.batchAddTooltip')}</TooltipContent>
                          </Tooltip>
                        </div>

                        <p id='channel-model-help' className={supportedModels.length ? 'sr-only' : 'text-muted-foreground'}>
                          {t('channels.editor.modelEntry')}
                        </p>
                        {fieldError('channel-model-entry')}
                        {supportedModels.length === 0 ? (
                          <p className='sr-only' role='status'>{t('channels.dialogs.fields.supportedModels.required')}</p>
                        ) : (
                          <div className='wivre-editor-selection' data-testid='channel-selected-models'>
                            <div className='wivre-editor-models'>
                              {displayedSupportedModels.map((model) => (
                                <span className='wivre-editor-model' key={model}>
                                  <span>{model}</span>
                                  <ManualModelBadge isManual={isModelManual(model)} />
                                  <button type='button' aria-label={t('channels.editor.removeModel', { model })}
                                    disabled={pendingModels || (showFetchedModelsPanel && !!modelCatalog?.fallback)}
                                    onClick={() => removeModel(model)}>
                                    <X aria-hidden />
                                  </button>
                                </span>
                              ))}
                            </div>
                            <div className='wivre-editor-line'>
                              <button
                                type='button'
                                className='wivre-editor-disclosure'
                                data-testid='channel-manage-models'
                                aria-expanded={showSupportedModelsPanel}
                                aria-controls='channel-model-panel'
                                onClick={(event) => {
                                  if (showSupportedModelsPanel) {
                                    closeSupportedModelsPanel();
                                    return;
                                  }
                                  panelTrigger.current = event.currentTarget;
                                  setShowSupportedModelsPanel(true);
                                  setShowFetchedModelsPanel(false);
                                  setShowApiKeysPanel(false);
                                }}
                                disabled={pendingModels}
                              >
                                <List aria-hidden />
                                {t('channels.dialogs.fields.supportedModels.allModels', { count: supportedModels.length })}
                                <ChevronRight aria-hidden />
                              </button>
                              {!hasSidePanel && undoButton}
                            </div>
                          </div>
                        )}

                        {(!!visibleSuggestions.length || hasCatalog) && (
                          <div className='wivre-editor-suggestions' hidden={showFetchedModelsPanel}>
                            <div className='wivre-editor-line'>
                              <h4>{t(hasCatalog
                                ? 'channels.dialogs.fields.supportedModels.fetchedModelsLabel'
                                : 'channels.dialogs.fields.supportedModels.defaultModelsLabel')}</h4>
                              {hasCatalog ? (
                                <button type='button' className='wivre-editor-disclosure'
                                  data-testid='channel-reopen-catalog'
                                  onClick={(event) => {
                                    panelTrigger.current = event.currentTarget;
                                    setShowSupportedModelsPanel(false);
                                    setShowFetchedModelsPanel(true);
                                  }}>
                                  {t('channels.dialogs.fields.supportedModels.allModels', { count: fetchedModels.length })}
                                  <ChevronRight aria-hidden />
                                </button>
                              ) : suggestions.length > MAX_QUICK_MODELS && (
                                <button
                                  type='button'
                                  aria-expanded={showAllSuggestions}
                                  aria-controls='channel-suggestions'
                                  className='wivre-editor-disclosure'
                                  onClick={() => setShowAllSuggestions((value) => !value)}
                                >
                                  {showAllSuggestions
                                    ? t('channels.editor.less')
                                    : t('channels.dialogs.fields.supportedModels.showMore', { count: suggestions.length - MAX_QUICK_MODELS })}
                                  <ChevronDown aria-hidden />
                                </button>
                              )}
                            </div>
                            <div className='wivre-editor-models' id='channel-suggestions' hidden={!visibleSuggestions.length}>
                              {visibleSuggestions.map((model) => (
                                <button
                                  type='button'
                                  key={model}
                                  className='wivre-editor-suggestion'
                                  onClick={() => {
                                    addSuggestedModel(model);
                                    setNewModel('');
                                  }}
                                  data-testid={`quick-model-${model}`}
                                >
                                  <Plus aria-hidden />{model}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </ChannelEditorSection>

                      <ChannelEditorSection name='model-sync' title={t('channels.editor.testing')}>
                        <FormField
                          control={form.control}
                          name='defaultTestModel'
                          render={({ field }) => (
                            <FormItem className='min-w-0 space-y-1.5'>
                              <FormLabel className='min-h-5 text-sm font-medium'>
                                {t('channels.dialogs.fields.defaultTestModel.label')}
                              </FormLabel>
                              <SelectDropdown
                                defaultValue={field.value}
                                onValueChange={field.onChange}
                                items={supportedModels.map((model) => ({ value: model, label: model }))}
                                placeholder={t('channels.dialogs.fields.defaultTestModel.description')}
                                disabled={supportedModels.length === 0}
                                isControlled={true}
                                data-testid='default-test-model-select'
                              />
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name='autoSyncSupportedModels'
                          render={({ field }) => (
                            <FormItem className='wivre-editor-sync'>
                              {wrapUnsupported(
                                isCodexType || isClaudeCodeType || isCopilotType,
                                <Checkbox
                                  id='channel-auto-sync'
                                  checked={!!field.value}
                                  onCheckedChange={field.onChange}
                                  data-testid='auto-sync-supported-models-checkbox'
                                  disabled={isCodexType || isClaudeCodeType || isCopilotType}
                                  className={isCodexType || isClaudeCodeType || isCopilotType ? 'pointer-events-none' : undefined}
                                />,
                                'inline-flex items-center'
                              )}
                              <div className='wivre-editor-line flex-1'>
                                <div className='space-y-0.5'>
                                  <div className='flex items-center gap-1.5'>
                                    <FormLabel htmlFor='channel-auto-sync' className='cursor-pointer text-sm font-normal'>
                                      {t('channels.dialogs.fields.autoSyncSupportedModels.label')}
                                    </FormLabel>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <button
                                          type='button'
                                          className='text-muted-foreground hover:text-foreground inline-flex items-center'
                                          aria-label={t('channels.dialogs.fields.autoSyncSupportedModels.description')}
                                          data-testid='auto-sync-supported-models-tip'
                                        >
                                          <Info className='h-3.5 w-3.5' />
                                        </button>
                                      </TooltipTrigger>
                                      <TooltipContent>
                                        <p>{t('channels.dialogs.fields.autoSyncSupportedModels.description')}</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </div>
                                </div>
                                {isEdit && field.value && (
                                  <Button
                                    type='button'
                                    size='sm'
                                    variant='outline'
                                    onClick={() => setConfirmSync(true)}
                                    disabled={syncChannelModels.isPending || updateChannelSettings.isPending || fetchModels.isPending || pendingModels || !sameTarget}
                                  >
                                    <Play className={`mr-1 h-3 w-3 ${syncChannelModels.isPending ? 'animate-spin' : ''}`} />
                                    {syncChannelModels.isPending
                                      ? t('channels.dialogs.buttons.syncingNow')
                                      : t('channels.dialogs.buttons.syncNow')}
                                  </Button>
                                )}
                              </div>
                            </FormItem>
                          )}
                        />
                        {watchedAutoSync && (
                          <FormField
                            control={form.control}
                            name='autoSyncModelPattern'
                            render={({ field }) => (
                              <FormItem className='min-w-0'>
                                <FormLabel htmlFor='channel-sync-pattern'>
                                  {t('channels.dialogs.fields.autoSyncModelPattern.label')}
                                </FormLabel>
                                <FormControl>
                                  <Input
                                    id='channel-sync-pattern'
                                    aria-invalid={!!patternError}
                                    placeholder={t('channels.dialogs.fields.autoSyncModelPattern.placeholder')}
                                    {...field}
                                    value={field.value || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      field.onChange(val);
                                      if (val === '') {
                                        setPatternError(null);
                                      } else if (isValidModelPattern(val)) {
                                        setPatternError(null);
                                      } else {
                                        setPatternError(t('channels.dialogs.fields.autoSyncModelPattern.invalid'));
                                      }
                                    }}
                                    className='font-mono text-sm'
                                  />
                                </FormControl>
                                <p className='text-muted-foreground text-xs'>
                                  {t('channels.dialogs.fields.autoSyncModelPattern.description')}
                                </p>
                                {patternError && <p role='alert' className='text-destructive'>{patternError}</p>}
                              </FormItem>
                            )}
                          />
                        )}
                      </ChannelEditorSection>
                    </div>

                    </EditorPage>

                    <EditorPage name='routing' active={activeTab}>
                    <div id='channel-panel-routing'>
                      <ChannelEditorSection name='routing' title={t('channels.editor.routingRules')}>
                        <div className='wivre-editor-pair'>
                          <FormField
                            control={form.control}
                            name='policies.routingTier'
                            render={({ field }) => (
                              <FormItem className='min-w-0'>
                                <PolicyFieldHeader
                                  label={t('channels.dialogs.fields.routingTier.label')}
                                  description={t('channels.dialogs.fields.routingTier.description')}
                                  testId='routing-tier-tip'
                                />
                                <div className='space-y-1'>
                                  <FormControl>
                                    <CompactPolicyMenu
                                      value={field.value ?? 'standard'}
                                      onValueChange={field.onChange}
                                      options={ROUTING_TIER_OPTIONS}
                                      translationPrefix='channels.dialogs.fields.routingTier.options'
                                      testId='routing-tier'
                                    />
                                  </FormControl>
                                  <FormMessage />
                                </div>
                              </FormItem>
                            )}
                          />
                          <FormItem className='min-w-0'>
                            <PolicyFieldHeader
                              label={t('channels.dialogs.bulkOrdering.orderingWeight')}
                              description={t('channels.inline.weightHint')}
                              testId='routing-weight-tip'
                            />
                            <Input
                              {...inputProps('channel-routing-weight')}
                              data-testid='channel-routing-weight'
                              aria-label={t('channels.dialogs.bulkOrdering.orderingWeight')}
                              type='number' inputMode='numeric' min={0} max={100} step={1}
                              value={weightText} onChange={e => setWeightText(e.target.value)}
                            />
                            {fieldError('channel-routing-weight')}
                          </FormItem>
                          <FormField
                            control={form.control}
                            name='policies.stream'
                            render={({ field }) => (
                              <FormItem className='space-y-2'>
                                <FormLabel className='font-medium'>{t('channels.dialogs.fields.streamPolicy.label')}</FormLabel>
                                <div className='space-y-1'>
                                  <SelectDropdown
                                    defaultValue={(field.value as string) || 'unlimited'}
                                    onValueChange={(value) => field.onChange(value)}
                                    placeholder={t('channels.dialogs.fields.streamPolicy.placeholder')}
                                    data-testid='channel-stream-policy-select'
                                    isControlled={true}
                                    items={[
                                      { value: 'unlimited', label: t('channels.dialogs.fields.streamPolicy.options.unlimited') },
                                      { value: 'require', label: t('channels.dialogs.fields.streamPolicy.options.require') },
                                      { value: 'forbid', label: t('channels.dialogs.fields.streamPolicy.options.forbid') },
                                    ]}
                                  />
                                  <FormMessage />
                                </div>
                              </FormItem>
                            )}
                          />
                        </div>
                        <div className='wivre-editor-policies' data-testid='codex-policy-settings'>
                          {capabilities.remoteCompaction && (
                            <FormField
                              control={form.control}
                              name='policies.remoteCompaction'
                              render={({ field }) => (
                                <FormItem className='min-w-0'>
                                  <PolicyFieldHeader
                                    label={t('channels.dialogs.fields.remoteCompactionPolicy.label')}
                                    description={t('channels.dialogs.fields.remoteCompactionPolicy.description')}
                                    testId='remote-compaction-policy-tip'
                                  />
                                  <FormControl>
                                    <CompactPolicyMenu
                                      value={field.value ?? 'auto'}
                                      onValueChange={field.onChange}
                                      options={REMOTE_COMPACTION_POLICY_OPTIONS}
                                      translationPrefix='channels.dialogs.fields.remoteCompactionPolicy.options'
                                      testId='remote-compaction-policy'
                                    />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          )}
                          {capabilities.search && (
                            <FormField
                              control={form.control}
                              name='policies.webSearch'
                              render={({ field }) => (
                                <FormItem className='min-w-0'>
                                  <PolicyFieldHeader
                                    label={t('channels.dialogs.fields.webSearchPolicy.label')}
                                    description={t(isCodexType ? 'channels.dialogs.fields.webSearchPolicy.description' : 'channels.editor.searchRouting')}
                                    testId='web-search-policy-tip'
                                  />
                                  <FormControl>
                                    <CompactPolicyMenu
                                      value={field.value === 'other_channels' || (isCodexType && field.value === 'mcp_only') ? field.value : 'native'}
                                      onValueChange={(value) => {
                                        field.onChange(value);
                                        if (value === 'other_channels') setCodexSearchOnly(false);
                                      }}
                                      options={isCodexType ? WEB_SEARCH_POLICY_OPTIONS : WEB_SEARCH_POLICY_OPTIONS.filter(entry => entry.value !== 'mcp_only')}
                                      translationPrefix='channels.dialogs.fields.webSearchPolicy.options'
                                      testId='web-search-policy'
                                    />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          )}
                          {capabilities.images && (
                            <FormField
                              control={form.control}
                              name='policies.imageGeneration'
                              render={({ field }) => (
                                <FormItem className='min-w-0'>
                                  <PolicyFieldHeader label={t('channels.dialogs.fields.imageGenerationPolicy.label')} description={t('channels.dialogs.fields.imageGenerationPolicy.description')} testId='image-generation-policy-tip' />
                                  <FormControl>
                                    <CompactPolicyMenu value={field.value ?? 'native'} onValueChange={(value) => {
                                      field.onChange(value);
                                      if (value === 'other_channels') setCodexImageOnly(false);
                                    }} options={[{ value: 'native' }, { value: 'other_channels' }]} translationPrefix='channels.dialogs.fields.imageGenerationPolicy.options' testId='image-generation-policy' />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          )}
                          {(capabilities.speedAliases || capabilities.speedTier) && (
                            <FormField
                              control={form.control}
                              name='policies.codexSpeed'
                              render={({ field }) => (
                                <FormItem className='min-w-0'>
                                  <PolicyFieldHeader label={t('channels.dialogs.fields.codexSpeedPolicy.label')} description={t(capabilities.speedTier ? 'channels.editor.tierRouting' : 'channels.dialogs.fields.codexSpeedPolicy.description')} testId='codex-speed-policy-tip' />
                                  <FormControl>
                                    <CompactPolicyMenu
                                      value={capabilities.speedTier && field.value === 'ultrafast' ? 'fast' : field.value ?? 'auto'}
                                      onValueChange={field.onChange}
                                      options={capabilities.speedAliases
                                        ? [{ value: 'auto' }, { value: 'standard' }, { value: 'fast' }, { value: 'ultrafast' }]
                                        : [{ value: 'auto' }, { value: 'standard' }, { value: 'fast' }]}
                                      translationPrefix='channels.dialogs.fields.codexSpeedPolicy.options'
                                      testId='codex-speed-policy'
                                    />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          )}
                          {capabilities.identity && (
                            <FormField
                              control={form.control}
                              name='policies.codexIdentity'
                              render={({ field }) => (
                                <FormItem className='min-w-0'>
                                  <PolicyFieldHeader
                                    label={t('channels.dialogs.fields.codexIdentityPolicy.label')}
                                    description={t('channels.dialogs.fields.codexIdentityPolicy.description')}
                                    testId='codex-identity-policy-tip'
                                  />
                                  <FormControl>
                                    <CompactPolicyMenu
                                      value={field.value ?? 'off'}
                                      onValueChange={field.onChange}
                                      options={CODEX_IDENTITY_POLICY_OPTIONS}
                                      translationPrefix='channels.dialogs.fields.codexIdentityPolicy.options'
                                      testId='codex-identity-policy'
                                    />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          )}
                          {capabilities.memory && (
                            <FormField
                              control={form.control}
                              name='policies.codexMemory'
                              render={({ field }) => (
                                <FormItem className='min-w-0' data-testid='codex-memory-policy-setting'>
                                  <PolicyFieldHeader
                                    label={t('channels.dialogs.fields.codexMemoryPolicy.label')}
                                    description={t('channels.dialogs.fields.codexMemoryPolicy.description')}
                                    testId='codex-memory-policy-tip'
                                  />
                                  <FormControl>
                                    <CompactPolicyMenu
                                      value={field.value ?? 'normal'}
                                      onValueChange={(value) => {
                                        field.onChange(value);
                                      }}
                                      options={[{ value: 'normal' }, { value: 'exclude' }, { value: 'only' }]}
                                      translationPrefix='channels.dialogs.fields.codexMemoryPolicy.options'
                                      testId='codex-memory-policy'
                                    />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          )}
                        </div>
                        {capabilities.dedicatedTools && (
                          <CodexToolSettings
                            searchOnly={codexSearchOnly}
                            imageOnly={codexImageOnly}
                            searchModel={codexSearchModel}
                            imageModel={codexImageModel}
                            models={[...supportedModels, ...fetchedModels]}
                            onSearchOnlyChange={(enabled) => {
                              setCodexSearchOnly(enabled);
                              if (enabled) form.setValue('policies.webSearch', 'native');
                            }}
                            onImageOnlyChange={(enabled) => {
                              setCodexImageOnly(enabled);
                              if (enabled) form.setValue('policies.imageGeneration', 'native');
                            }}
                            onSearchModelChange={setCodexSearchModel}
                            onImageModelChange={(model) => {
                              setCodexImageModel(model);
                              if (model && !supportedModels.includes(model)) {
                                setSupportedModels((prev) => [...new Set([...prev, model])]);
                                setManualModels((prev) => [...new Set([...prev, model])]);
                              }
                            }}
                          />
                        )}
                      </ChannelEditorSection>
                      <EditorAffinity canRead={canReadSystemSettings} mode={globalRetryPolicy?.traceStickyMode}
                        loading={loadingPolicy} failed={policyError} onRouting={() => setSystemRouting(true)} />
                    </div>
                    <div id='channel-panel-quota'>
                      <ChannelEditorSection name='quota' title={t('channels.editor.providerQuota')}>
                        <FormItem className='min-w-0'>
                          <FormLabel htmlFor='channel-quota-routing'>
                            {t('channels.dialogs.fields.quotaRoutingMode.label')}
                          </FormLabel>
                          <div className='space-y-1'>
                            <Select value={quotaRoutingMode} onValueChange={(value) => setQuotaRoutingMode(value as ChannelQuotaRoutingMode)}>
                              <SelectTrigger id='channel-quota-routing' data-testid='channel-quota-routing'>
                                <SelectValue placeholder={t('channels.dialogs.fields.quotaRoutingMode.options.INHERIT')} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value='INHERIT'>
                                  {quotaRoutingSettings?.defaultMode
                                    ? t('channels.dialogs.fields.quotaRoutingMode.options.INHERIT_WITH_MODE', {
                                        mode: t(`channels.dialogs.fields.quotaRoutingMode.options.${quotaRoutingSettings.defaultMode}`),
                                      })
                                    : t('channels.dialogs.fields.quotaRoutingMode.options.INHERIT')}
                                </SelectItem>
                                <SelectItem value='IGNORE_QUOTA'>
                                  {t('channels.dialogs.fields.quotaRoutingMode.options.IGNORE_QUOTA')}
                                </SelectItem>
                                <SelectItem value='REMOVE_ON_EXHAUSTED'>
                                  {t('channels.dialogs.fields.quotaRoutingMode.options.REMOVE_ON_EXHAUSTED')}
                                </SelectItem>
                                <SelectItem value='BACKPRESSURE'>
                                  {t('channels.dialogs.fields.quotaRoutingMode.options.BACKPRESSURE')}
                                </SelectItem>
                              </SelectContent>
                            </Select>
                            <FormDescription className='text-xs'>
                              {t(`channels.dialogs.fields.quotaRoutingMode.descriptions.${quotaRoutingMode}`)}
                            </FormDescription>
                          </div>
                        </FormItem>
                        {isCommandCodeType && (
                          <FormField
                            control={form.control}
                            name='settings.providerQuota.commandCode.authCookie'
                            render={({ field, fieldState }) => (
                              <FormItem className='min-w-0'>
                                <FormLabel htmlFor='channel-commandcode-cookie'>
                                  {t('channels.dialogs.fields.commandCodeQuota.authCookie.label')}
                                </FormLabel>
                                <div className='space-y-1'>
                                  <div className='relative'>
                                    <Input
                                      id='channel-commandcode-cookie'
                                      type={showCommandCodeAuthCookie ? 'text' : 'password'}
                                      value={field.value ?? ''}
                                      onChange={field.onChange}
                                      onBlur={field.onBlur}
                                      placeholder={t('channels.dialogs.fields.commandCodeQuota.authCookie.placeholder')}
                                      autoComplete='off'
                                      data-bwignore='true'
                                      data-1p-ignore='true'
                                      data-lpignore='true'
                                      data-form-type='other'
                                      spellCheck={false}
                                      aria-invalid={!!fieldState.error}
                                      data-testid='channel-commandcode-auth-cookie-input'
                                      className='pr-10 font-mono text-xs'
                                    />
                                    <Button
                                      type='button'
                                      variant='ghost'
                                      size='sm'
                                      className='absolute top-0 right-0 h-full px-3'
                                      aria-label={t(showCommandCodeAuthCookie ? 'channels.editor.hide' : 'channels.editor.reveal')}
                                      aria-pressed={showCommandCodeAuthCookie}
                                      onClick={() => setShowCommandCodeAuthCookie((visible) => !visible)}
                                    >
                                      {showCommandCodeAuthCookie ? <EyeOff className='h-4 w-4' /> : <Eye className='h-4 w-4' />}
                                    </Button>
                                  </div>
                                  <FormDescription className='text-xs'>
                                    {t('channels.dialogs.fields.commandCodeQuota.authCookie.description')}
                                  </FormDescription>
                                  <FormMessage />
                                </div>
                              </FormItem>
                            )}
                          />
                        )}
                        {isOllamaType && (
                          <FormField
                            control={form.control}
                            name='settings.providerQuota.ollama.authCookie'
                            render={({ field, fieldState }) => (
                              <FormItem className='min-w-0'>
                                <FormLabel htmlFor='channel-ollama-cookie'>
                                  {t('channels.dialogs.fields.ollamaQuota.authCookie.label')}
                                </FormLabel>
                                <div className='space-y-1'>
                                  <div className='relative'>
                                    <Input
                                      id='channel-ollama-cookie'
                                      type={showOllamaAuthCookie ? 'text' : 'password'}
                                      value={field.value ?? ''}
                                      onChange={field.onChange}
                                      onBlur={field.onBlur}
                                      placeholder={t('channels.dialogs.fields.ollamaQuota.authCookie.placeholder')}
                                      autoComplete='off'
                                      data-bwignore='true'
                                      data-1p-ignore='true'
                                      data-lpignore='true'
                                      data-form-type='other'
                                      spellCheck={false}
                                      aria-invalid={!!fieldState.error}
                                      data-testid='channel-ollama-auth-cookie-input'
                                      className='pr-10 font-mono text-xs'
                                    />
                                    <Button
                                      type='button'
                                      variant='ghost'
                                      size='sm'
                                      className='absolute top-0 right-0 h-full px-3'
                                      aria-label={t(showOllamaAuthCookie ? 'channels.editor.hide' : 'channels.editor.reveal')}
                                      aria-pressed={showOllamaAuthCookie}
                                      onClick={() => setShowOllamaAuthCookie((visible) => !visible)}
                                    >
                                      {showOllamaAuthCookie ? <EyeOff className='h-4 w-4' /> : <Eye className='h-4 w-4' />}
                                    </Button>
                                  </div>
                                  <FormDescription className='text-xs'>
                                    {t('channels.dialogs.fields.ollamaQuota.authCookie.description')}
                                  </FormDescription>
                                  <FormMessage />
                                </div>
                              </FormItem>
                            )}
                          />
                        )}
                        {canConfigureReserve ? (
                          <>
                            <ChannelQuotaReserveFields
                              value={quotaReserve}
                              onChange={(value) => {
                                setQuotaReserve(value);
                                if (issue?.target.startsWith('quota-reserve-')) setIssue(null);
                              }}
                            />
                            {issue?.message !== t('channels.dialogs.fields.quotaReserve.empty') && fieldError('quota-reserve-fiveHourPercent')}
                            {fieldError('quota-reserve-sevenDayPercent')}
                          </>
                        ) : quotaReserve ? (
                          <div className='space-y-2 border-t pt-4' data-testid='channel-legacy-reserve'>
                            <div className='wivre-editor-line'>
                              <label htmlFor='quota-reserve-enabled'>{t('channels.dialogs.fields.quotaReserve.label')}</label>
                              <Switch
                                checked id='quota-reserve-enabled' data-testid='quota-reserve-enabled'
                                aria-describedby='quota-reserve-unavailable'
                                onCheckedChange={() => {
                                  setQuotaReserve(null);
                                  setIssue(null);
                                }}
                              />
                            </div>
                            <p id='quota-reserve-unavailable' className='text-muted-foreground'>{t('channels.editor.reserveUnavailable')}</p>
                            {fieldError('quota-reserve-enabled')}
                          </div>
                        ) : null}
                      </ChannelEditorSection>
                      <div id='channel-panel-limits'>
                        <EditorLimits draft={limits} onChange={setLimits} />
                      </div>
                    </div>
                    </EditorPage>

                    <EditorPage name='models' active={activeTab}>
                      <div id='channel-panel-aliases'>
                        <EditorAliases models={supportedModels} draft={extras} onChange={setExtras} dialogContent={dialogContent} />
                        {onOpenSettings && <EditorLinks destinations={['price']} onOpen={leaveEditor} />}
                      </div>
                      <div id='channel-panel-transforms'>
                        <EditorTransforms draft={extras} onChange={setExtras} dialogContent={dialogContent}
                          defaultMaxImages={!isEdit && (activeChannelType === 'mistral_vibe' || activeChannelType === 'mistral_studio') ? 20 : undefined} />
                        {onOpenSettings && <EditorLinks destinations={['overrides']} onOpen={leaveEditor} />}
                      </div>
                    </EditorPage>

                    <EditorPage name='transport' active={activeTab}>
                    <div id='channel-panel-runtime'>
                      <ChannelEditorSection name='runtime' title={t('channels.dialogs.httpTransport.label')}>
                        <div className='wivre-editor-pair'>
                          <div className='min-w-0 space-y-1'>
                            <label htmlFor='channel-http-version'>{t('channels.dialogs.httpTransport.protocol')}</label>
                            <Select
                              value={httpProtocol}
                              onValueChange={(value) => {
                                const protocol = value as HTTPProtocolOption;
                                setHTTPProtocol(protocol);
                                if (protocol === 'http1') setHTTP2ConnectionShards(1);
                              }}
                            >
                              <SelectTrigger id='channel-http-version' data-testid='channel-http-protocol-select'>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value='auto'>{t('channels.dialogs.httpTransport.options.auto')}</SelectItem>
                                <SelectItem value='http1'>{t('channels.dialogs.httpTransport.options.http1')}</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className='min-w-0 space-y-1'>
                            <label htmlFor='channel-http-shards'>{t('channels.dialogs.httpTransport.shards')}</label>
                            <Select
                              value={String(httpProtocol === 'http1' ? 1 : http2ConnectionShards)}
                              onValueChange={(value) => setHTTP2ConnectionShards(Number(value))}
                              disabled={httpProtocol === 'http1'}
                            >
                              <SelectTrigger id='channel-http-shards' data-testid='channel-http2-shards-select'>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {HTTP2_CONNECTION_SHARD_OPTIONS.map((shards) => (
                                  <SelectItem key={shards} value={String(shards)}>
                                    {shards}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <p className='text-muted-foreground'>{t('channels.dialogs.httpTransport.description')}</p>
                      </ChannelEditorSection>

                      <ChannelEditorSection name='forwarding' title={t('channels.editor.forwarding')}>
                        <div className='wivre-editor-pair'>
                          <FormItem className='min-w-0 space-y-1.5'>
                            <FormLabel htmlFor='channel-forward-agent'>
                              {t('channels.dialogs.userAgentPassThrough.label')}
                            </FormLabel>
                            <Select
                              value={passThroughUserAgent === null ? 'inherit' : passThroughUserAgent ? 'enabled' : 'disabled'}
                              onValueChange={(value) => setPassThroughUserAgent(value === 'inherit' ? null : value === 'enabled')}
                            >
                              <SelectTrigger id='channel-forward-agent'>
                                <SelectValue placeholder={t('channels.dialogs.userAgentPassThrough.inherit')} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value='inherit'>{userAgentInheritLabel}</SelectItem>
                                <SelectItem value='enabled'>{t('channels.dialogs.userAgentPassThrough.enabled')}</SelectItem>
                                <SelectItem value='disabled'>{t('channels.dialogs.userAgentPassThrough.disabled')}</SelectItem>
                              </SelectContent>
                            </Select>
                          </FormItem>
                          <FormItem className='min-w-0 space-y-1.5'>
                            <FormLabel htmlFor='channel-forward-body'>{t('channels.dialogs.bodyPassThrough.label')}</FormLabel>
                            <Select
                              value={passThroughBody === null ? 'inherit' : passThroughBody ? 'enabled' : 'disabled'}
                              onValueChange={(value) => setPassThroughBody(value === 'inherit' ? null : value === 'enabled')}
                            >
                              <SelectTrigger id='channel-forward-body'>
                                <SelectValue placeholder={t('channels.dialogs.bodyPassThrough.inherit')} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value='inherit'>{passThroughInheritLabel}</SelectItem>
                                <SelectItem value='enabled'>{t('channels.dialogs.bodyPassThrough.enabled')}</SelectItem>
                                <SelectItem value='disabled'>{t('channels.dialogs.bodyPassThrough.disabled')}</SelectItem>
                              </SelectContent>
                            </Select>
                            {passThroughBody === true && (
                              <p className='text-xs leading-relaxed text-amber-600 dark:text-amber-400'>
                                {t('channels.dialogs.bodyPassThrough.warning')}
                              </p>
                            )}
                          </FormItem>
                        </div>
                      </ChannelEditorSection>
                    </div>

                    <div id='channel-panel-reliability'>
                      <ChannelEditorSection name='reliability' title={t('channels.editor.timeouts')}>
                        <FormItem className='min-w-0 space-y-1.5'>
                          <div className='flex min-h-5 items-center gap-1.5'>
                            <FormLabel htmlFor='channel-timeout-mode'>{t('channels.dialogs.responseTimeout.label')}</FormLabel>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type='button'
                                  className='text-muted-foreground hover:text-foreground inline-flex items-center'
                                  aria-label={t('channels.dialogs.responseTimeout.tooltip')}
                                >
                                  <Info className='h-3.5 w-3.5' />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent className='max-w-sm'>
                                <p>{t('channels.dialogs.responseTimeout.tooltip')}</p>
                              </TooltipContent>
                            </Tooltip>
                          </div>
                          <div className='space-y-3'>
                            <Select
                              value={responseTimeoutMode}
                              onValueChange={(value) => setResponseTimeoutMode(value as 'INHERIT' | 'CUSTOM')}
                            >
                              <SelectTrigger id='channel-timeout-mode' data-testid='response-timeout-mode'>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value='INHERIT'>
                                  {globalRetryPolicy
                                    ? t('channels.dialogs.responseTimeout.inheritWithValues', {
                                        stream: formatGlobalTimeoutSeconds(globalRetryPolicy.streamFirstEventTimeoutSeconds),
                                        nonStream: formatGlobalTimeoutSeconds(globalRetryPolicy.nonStreamResponseTimeoutSeconds),
                                      })
                                    : t('channels.dialogs.responseTimeout.inherit')}
                                </SelectItem>
                                <SelectItem value='CUSTOM'>{t('channels.dialogs.responseTimeout.custom')}</SelectItem>
                              </SelectContent>
                            </Select>
                            {responseTimeoutMode === 'CUSTOM' && (
                              <div className='wivre-editor-pair'>
                                <div className='space-y-1'>
                                  <label htmlFor='channel-stream-timeout'>{t('channels.dialogs.responseTimeout.streamFirstEvent.label')}</label>
                                  <div className='flex items-center gap-2'>
                                    <Input
                                      {...inputProps('channel-stream-timeout')}
                                      inputMode='numeric'
                                      type='number'
                                      min={0}
                                      max={RESPONSE_TIMEOUT_MAX_SECONDS}
                                      value={streamFirstEventTimeoutText}
                                      onChange={(event) => setStreamFirstEventTimeoutText(event.target.value)}
                                      placeholder={formatGlobalTimeoutPlaceholder(globalRetryPolicy?.streamFirstEventTimeoutSeconds)}
                                      className='flex-1'
                                      data-testid='response-timeout-stream-first-event'
                                    />
                                    <span className='text-muted-foreground text-sm'>s</span>
                                  </div>
                                  {fieldError('channel-stream-timeout')}
                                  <p className='text-muted-foreground text-xs'>
                                    {t('channels.dialogs.responseTimeout.streamFirstEvent.description')}
                                  </p>
                                </div>
                                <div className='space-y-1'>
                                  <label htmlFor='channel-non-stream-timeout'>{t('channels.dialogs.responseTimeout.nonStream.label')}</label>
                                  <div className='flex items-center gap-2'>
                                    <Input
                                      {...inputProps('channel-non-stream-timeout')}
                                      inputMode='numeric'
                                      type='number'
                                      min={0}
                                      max={RESPONSE_TIMEOUT_MAX_SECONDS}
                                      value={nonStreamResponseTimeoutText}
                                      onChange={(event) => setNonStreamResponseTimeoutText(event.target.value)}
                                      placeholder={formatGlobalTimeoutPlaceholder(globalRetryPolicy?.nonStreamResponseTimeoutSeconds)}
                                      className='flex-1'
                                      data-testid='response-timeout-non-stream'
                                    />
                                    <span className='text-muted-foreground text-sm'>s</span>
                                  </div>
                                  {fieldError('channel-non-stream-timeout')}
                                  <p className='text-muted-foreground text-xs'>
                                    {t('channels.dialogs.responseTimeout.nonStream.description')}
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        </FormItem>
                        {isRealtimeProtocol(selectedApiFormat) && (
                          <div className='wivre-editor-pair'>
                            <FormItem className='min-w-0 space-y-1.5' data-testid='channel-realtime-timeout'>
                              <div className='flex min-h-5 items-center gap-1.5'>
                                <FormLabel htmlFor='channel-realtime-handshake' className='text-sm font-medium'>{t('channels.endpoints.realtime.handshakeTimeout')}</FormLabel>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <button
                                      type='button'
                                      className='text-muted-foreground hover:text-foreground inline-flex items-center'
                                      aria-label={t('channels.endpoints.realtime.handshakeTimeoutHint')}
                                    >
                                      <Info className='h-3.5 w-3.5' />
                                    </button>
                                  </TooltipTrigger>
                                  <TooltipContent className='max-w-sm'>
                                    <p>{t('channels.endpoints.realtime.handshakeTimeoutHint')}</p>
                                  </TooltipContent>
                                </Tooltip>
                              </div>
                              <div className='min-w-0'>
                                <Input
                                  {...inputProps('channel-realtime-handshake')}
                                  type='number'
                                  min={1000}
                                  max={60000}
                                  value={realtimeTimeout}
                                  placeholder={t('channels.endpoints.realtime.handshakeTimeoutPlaceholder')}
                                  onChange={(event) => setRealtimeTimeout(event.target.value)}
                                />
                              </div>
                              {fieldError('channel-realtime-handshake')}
                            </FormItem>
                            <FormItem className='min-w-0 space-y-1.5' data-testid='channel-realtime-client-events-per-second'>
                              <div className='flex min-h-5 items-center gap-1.5'>
                                <FormLabel htmlFor='channel-realtime-events' className='text-sm font-medium'>{t('channels.endpoints.realtime.clientEventsPerSecond')}</FormLabel>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <button
                                      type='button'
                                      className='text-muted-foreground hover:text-foreground inline-flex items-center'
                                      aria-label={t('channels.endpoints.realtime.clientEventsPerSecondHint')}
                                    >
                                      <Info className='h-3.5 w-3.5' />
                                    </button>
                                  </TooltipTrigger>
                                  <TooltipContent className='max-w-sm'>
                                    <p>{t('channels.endpoints.realtime.clientEventsPerSecondHint')}</p>
                                  </TooltipContent>
                                </Tooltip>
                              </div>
                              <div className='min-w-0'>
                                <Input
                                  {...inputProps('channel-realtime-events')}
                                  type='number'
                                  min={256}
                                  max={4096}
                                  step={1}
                                  value={realtimeClientEventsPerSecond}
                                  placeholder={t('channels.endpoints.realtime.clientEventsPerSecondPlaceholder')}
                                  onChange={(event) => setRealtimeClientEventsPerSecond(event.target.value)}
                                />
                              </div>
                              {fieldError('channel-realtime-events')}
                            </FormItem>
                          </div>
                        )}
                      </ChannelEditorSection>

                      <ChannelEditorSection name='retry-rules' title={t('channels.editor.retryRules')}>
                        <div className='wivre-editor-pair'>
                          <FormItem className='min-w-0 space-y-1.5'>
                            <div className='flex min-h-5 items-center gap-1.5'>
                              <FormLabel htmlFor='channel-retry-count' className='text-sm font-medium'>
                                {t('channels.dialogs.maxSingleChannelRetries.label')}
                              </FormLabel>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    type='button'
                                    className='text-muted-foreground hover:text-foreground inline-flex items-center'
                                    aria-label={t('channels.dialogs.maxSingleChannelRetries.tooltip')}
                                  >
                                    <Info className='h-3.5 w-3.5' />
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent className='max-w-sm'>
                                  <p>{t('channels.dialogs.maxSingleChannelRetries.tooltip')}</p>
                                </TooltipContent>
                              </Tooltip>
                            </div>
                            <div className='min-w-0'>
                              <Input
                                {...inputProps('channel-retry-count')}
                                inputMode='numeric'
                                value={maxSingleChannelRetriesText}
                                onChange={(event) => setMaxSingleChannelRetriesText(event.target.value)}
                                placeholder={t('channels.dialogs.maxSingleChannelRetries.placeholder')}
                                className='font-mono text-sm'
                              />
                            </div>
                            {fieldError('channel-retry-count')}
                          </FormItem>
                          <FormItem className='min-w-0 space-y-1.5'>
                            <div className='flex min-h-5 items-center gap-1.5'>
                              <FormLabel htmlFor='channel-retry-status' className='text-sm font-medium'>{t('channels.dialogs.retryableStatusCodes.label')}</FormLabel>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    type='button'
                                    className='text-muted-foreground hover:text-foreground inline-flex items-center'
                                    aria-label={t('channels.dialogs.retryableStatusCodes.tooltip')}
                                  >
                                    <Info className='h-3.5 w-3.5' />
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent className='max-w-sm text-wrap'>
                                  <p>{t('channels.dialogs.retryableStatusCodes.tooltip')}</p>
                                </TooltipContent>
                              </Tooltip>
                            </div>
                            <Input
                              {...inputProps('channel-retry-status')}
                              value={retryableStatusCodesText}
                              onChange={(event) => setRetryableStatusCodesText(event.target.value)}
                              placeholder={t('channels.dialogs.retryableStatusCodes.placeholder')}
                              className='font-mono text-sm'
                            />
                            {fieldError('channel-retry-status')}
                          </FormItem>
                        </div>
                        <FormItem className='min-w-0 space-y-1.5'>
                          <div className='flex min-h-5 items-center gap-1.5'>
                            <FormLabel htmlFor='channel-retry-patterns' className='text-sm font-medium'>{t('channels.dialogs.retryableErrorPatterns.label')}</FormLabel>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type='button'
                                  className='text-muted-foreground hover:text-foreground inline-flex items-center'
                                  aria-label={t('channels.dialogs.retryableErrorPatterns.description')}
                                >
                                  <Info className='h-3.5 w-3.5' />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent className='max-w-sm text-wrap'>
                                <p>{t('channels.dialogs.retryableErrorPatterns.description')}</p>
                              </TooltipContent>
                            </Tooltip>
                          </div>
                          <Textarea
                            {...inputProps('channel-retry-patterns')}
                            value={retryableErrorPatternsText}
                            onChange={(event) => setRetryableErrorPatternsText(event.target.value)}
                            placeholder={t('channels.dialogs.retryableErrorPatterns.placeholder')}
                            className='min-h-[72px] resize-y font-mono text-sm'
                          />
                          {fieldError('channel-retry-patterns')}
                        </FormItem>
                      </ChannelEditorSection>
                      {onOpenSettings && <EditorLinks destinations={['availability']} onOpen={leaveEditor} />}
                    </div>
                    </EditorPage>

                    <EditorPage name='checks' active={activeTab}>
                      <EditorChecks channel={currentRow} changed={hasUpstreamChanges || pendingInput} saving={busy}
                        onConnect={() => selectTab('connect')} onOpen={leaveEditor} onSave={() => saveEditor('checks')}
                        limit={Number(limits.values.maxConcurrent) || null}
                        onFill={value => setLimits(previous => withMaxConcurrent(previous, value))} />
                    </EditorPage>
                  </div>
                </div>
              </form>
            </Form>

            <div ref={panelRef} hidden={!hasSidePanel} className='wivre-editor-side' data-testid='channel-side-panel'>
              <div hidden={!showFetchedModelsPanel} data-editor-view='catalog'>
                <div className='wivre-editor-side-title'>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon'
                    data-editor-back
                    onClick={closeFetchedModelsPanel}
                    aria-label={t('channels.dialogs.buttons.backToChannel')}
                    data-testid='close-fetched-models'
                  >
                    <ChevronLeft aria-hidden />
                  </Button>
                  <h3>{t('channels.dialogs.fields.supportedModels.fetchedModelsLabel')}</h3>
                </div>
                {modelCatalog?.version && (
                  <p className='text-muted-foreground mb-2 text-xs'>
                    {t('channels.messages.codexCatalogVersion', {
                      version: modelCatalog.version.version,
                      source: t(`channels.messages.codexCatalogVersionSources.${modelCatalog.version.source}`),
                    })}
                  </p>
                )}
                {modelCatalog?.provider === 'claudecode' && (
                  <p role='status' data-testid='claude-catalog-source' className='text-muted-foreground mb-2 text-xs'>
                    {modelCatalog.fallback
                      ? t(`channels.messages.claudeCatalogFallback.${modelCatalog.fallbackReason ?? 'UNAVAILABLE'}`)
                      : t('channels.messages.claudeCatalogLive', { count: fetchedModels.length })}
                  </p>
                )}
                {modelCatalog?.provider === 'codex' && modelCatalog.fallback && (
                  <p role='status' className='text-muted-foreground mb-2 text-xs'>
                    {modelCatalog.skippedReason
                      ? t(`channels.messages.codexCatalogFetchSkipped.${modelCatalog.skippedReason}`)
                      : t('channels.messages.codexCatalogFetchFallback')}
                  </p>
                )}

                {/* Search */}
                <div className='relative mb-3'>
                  <Search className='text-muted-foreground absolute top-1/2 left-2 h-4 w-4 -translate-y-1/2' />
                  <Input
                    aria-label={t('channels.dialogs.fields.supportedModels.searchPlaceholder')}
                    placeholder={t('channels.dialogs.fields.supportedModels.searchPlaceholder')}
                    value={fetchedModelsSearch}
                    onChange={(e) => setFetchedModelsSearch(e.target.value)}
                    className='h-8 pl-8 text-sm'
                  />
                </div>

                {/* Filter and Actions */}
                <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
                  <div className='flex flex-col gap-1.5'>
                    <label className='flex cursor-pointer items-center gap-2 text-xs'>
                      <Checkbox
                        checked={showNotAddedModelsOnly}
                        onCheckedChange={(checked) => setShowNotAddedModelsOnly(checked === true)}
                      />
                      {t('channels.dialogs.fields.supportedModels.showNotAddedOnly')}
                    </label>
                    {watchedAutoSync && watchedAutoSyncPattern && !patternError && (
                      <label className='flex cursor-pointer items-center gap-2 text-xs'>
                        <Checkbox checked={applyPatternFilter} onCheckedChange={(checked) => setApplyPatternFilter(checked === true)} />
                        {t('channels.dialogs.fields.supportedModels.filterByPattern')}
                      </label>
                    )}
                  </div>
                  <div className='flex flex-wrap gap-1'>
                    {isBulkSelecting && (
                      <Button type='button' variant='outline' size='sm' onClick={selectAllFilteredModels}>
                        {t('channels.editor.selectNew')}
                      </Button>
                    )}
                    <Button type='button' size='sm' variant='outline' aria-pressed={isBulkSelecting}
                      data-testid='channel-bulk-models' onClick={() => {
                        deselectAllFetchedModels();
                        setIsBulkSelecting(!isBulkSelecting);
                      }}>
                      {t(isBulkSelecting ? 'common.buttons.cancel' : 'channels.editor.bulkModels')}
                    </Button>
                  </div>
                </div>

                {/* Model List */}
                <div ref={fetchedModelsParentRef} className='wivre-editor-results'>
                  {fetchedModels.length !== 0 && filteredFetchedModels.length === 0 && (
                    <p className='text-muted-foreground py-6 text-center'>{t('wivre.noMatch')}</p>
                  )}
                  {fetchedModels.length === 0 && (
                    <p className='text-muted-foreground py-6 text-center text-xs'>{t('channels.dialogs.fetchModels.noModels')}</p>
                  )}
                  <div
                    style={{
                      height: `${fetchedModelsVirtualizer.getTotalSize()}px`,
                      width: '100%',
                      position: 'relative',
                    }}
                  >
                    {fetchedModelsVirtualizer.getVirtualItems().map((virtualItem) => {
                      const model = filteredFetchedModels[virtualItem.index];
                      const isAdded = supportedSet.has(model);
                      const isSelected = selectedFetchedModels.includes(model) || catalogRemovals.includes(model);
                      const pricing = fetchedModelPrices[model];
                      const perMillionLabel = t('channels.dialogs.fetchModels.perMillion');
                      const summaryParts: string[] = [];
                      const addPrice = (itemCode: string, label: string) => {
                        const value = pricing?.items.find((item) => item.itemCode === itemCode)?.pricing.usagePerUnit;
                        if (value !== null && value !== undefined) {
                          summaryParts.push(`${label}: $${value}${perMillionLabel}`);
                        }
                      };
                      addPrice('prompt_tokens', t('channels.dialogs.fetchModels.input'));
                      addPrice('completion_tokens', t('channels.dialogs.fetchModels.output'));
                      addPrice('prompt_cached_tokens', t('channels.dialogs.fetchModels.cacheRead'));
                      const writeItem = pricing?.items.find((item) => item.itemCode === 'prompt_write_cached_tokens');
                      const writeValue = writeItem?.pricing.usagePerUnit;
                      const writeVariants = (writeItem?.promptWriteCacheVariants ?? [])
                        .map((variant) => {
                          const value = variant.pricing.usagePerUnit;
                          if (value === null || value === undefined) return null;
                          const label =
                            variant.variantCode === 'five_min'
                              ? t('channels.dialogs.fetchModels.fiveMin')
                              : t('channels.dialogs.fetchModels.oneHour');
                          return `${label}: $${value}${perMillionLabel}`;
                        })
                        .filter((variant): variant is string => variant !== null);
                      if (writeValue !== null && writeValue !== undefined) {
                        const variantsLabel = writeVariants.length > 0 ? ` (${writeVariants.join(', ')})` : '';
                        summaryParts.push(
                          `${t('channels.dialogs.fetchModels.cacheWrite')}: $${writeValue}${perMillionLabel}${variantsLabel}`
                        );
                      } else if (writeVariants.length > 0) {
                        summaryParts.push(`${t('channels.dialogs.fetchModels.cacheWrite')}: ${writeVariants.join(', ')}`);
                      }
                      const pricingSummary = summaryParts.length > 0 ? summaryParts.join(' · ') : null;
                      return (
                        <div
                          key={virtualItem.key}
                          data-index={virtualItem.index}
                          ref={fetchedModelsVirtualizer.measureElement}
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            transform: `translateY(${virtualItem.start}px)`,
                          }}
                        >
                          <FetchedModelItem
                            model={model}
                            isAdded={isAdded}
                            isSelected={isSelected}
                            bulk={isBulkSelecting}
                            disabled={isAdded && (!isBulkSelecting || modelCatalog?.fallback === true)}
                            onToggle={() => toggleFetchedModelSelection(model)}
                            addedLabel={t('channels.dialogs.fields.supportedModels.added')}
                            willRemoveLabel={t('channels.dialogs.fields.supportedModels.willRemove')}
                            pricingSummary={pricingSummary}
                            noPricingLabel={t('channels.dialogs.fetchModels.noPricing')}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className='mt-2 flex flex-wrap gap-2 border-t pt-2'>
                  {isBulkSelecting ? (
                    <Button type='button' className='flex-1' size='sm' data-testid='channel-apply-models'
                      disabled={!pendingModels} onClick={() => requestModelChange(catalogChange)}>
                      {t('channels.editor.reviewModels', { add: catalogChange.add.length, remove: catalogChange.remove.length })}
                    </Button>
                  ) : (
                    <>
                      {showFetchedModelsPanel && undoButton}
                      {deprecatedModelsCount > 0 && (
                        <Button type='button' variant='outline' size='sm' data-testid='clean-fetched-models'
                          onClick={() => requestModelChange(modelChange(supportedModels, [], deprecatedModels, !!modelCatalog?.fallback))}>
                          <Trash2 aria-hidden />
                          {t('channels.dialogs.buttons.removeDeprecated', { count: deprecatedModelsCount })}
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div hidden={!showApiKeysPanel} id='channel-key-panel' data-editor-view='keys'>
                <div className='wivre-editor-side-title'>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon'
                    data-editor-back
                    onClick={closeApiKeysPanel}
                    data-testid='close-channel-keys'
                    aria-label={t('channels.dialogs.buttons.backToChannel')}
                  >
                    <ChevronLeft aria-hidden />
                  </Button>
                  <h3>{t('channels.editor.savedCount', { count: savedFlatKeys.length })}</h3>
                </div>
                <p className='text-muted-foreground mb-3 text-xs'>{t('channels.editor.keyTiming')}</p>
                {disabledKeysFailed && (
                  <div role='alert' className='mb-2 flex flex-wrap items-center gap-2 text-sm'>
                    {t('channels.editor.keyStatusFailed')}
                    <Button type='button' variant='outline' onClick={() => void reloadDisabledKeys()}>{t('channels.editor.reload')}</Button>
                  </div>
                )}
                {showApiKeysPanel && currentRow && channelPermissions.canWrite && showKeyInput && sameTarget && (
                  <ChannelSavedKeys
                    {...savedKeyFields}
                    onToggle={async (index, enable) => {
                      const mutation = enable ? enableAPIKey : disableAPIKey;
                      await mutation.mutateAsync({ channelID: currentRow.id, key: savedFlatKeys[index] });
                    }}
                  />
                )}
              </div>

              <div hidden={!showSupportedModelsPanel} id='channel-model-panel' data-editor-view='models'>
                <div className='wivre-editor-side-title'>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon'
                    data-editor-back
                    onClick={closeSupportedModelsPanel}
                    data-testid='close-channel-models'
                    aria-label={t('channels.dialogs.buttons.backToChannel')}
                  >
                    <ChevronLeft aria-hidden />
                  </Button>
                  <h3 className='flex-1'>
                    {manualModels.length > 0
                      ? t('channels.dialogs.fields.supportedModels.allModelsWithManual', {
                          autoCount: Math.max(0, supportedModels.length - manualModels.length),
                          manualCount: manualModels.length,
                        })
                      : t('channels.dialogs.fields.supportedModels.allModels', { count: supportedModels.length })}
                  </h3>
                  <Popover open={showClearAllPopover} onOpenChange={setShowClearAllPopover}>
                    <PopoverTrigger asChild>
                      <Button type='button' variant='ghost' size='icon' aria-label={t('channels.dialogs.buttons.clearAll')} disabled={supportedModels.length === 0}>
                        <Trash2 aria-hidden />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className='border-destructive/50 bg-background w-80 max-w-[calc(100vw-2rem)]' align='end'>
                      <div className='space-y-3'>
                        <div className='space-y-1'>
                          <h4 className='leading-none font-medium'>{t('channels.dialogs.fields.supportedModels.clearAllTitle')}</h4>
                          <p className='text-muted-foreground text-sm'>
                            {t('channels.dialogs.fields.supportedModels.clearAllDescription', { count: supportedModels.length })}
                          </p>
                        </div>
                        <div className='flex justify-end gap-2'>
                          <Button type='button' variant='ghost' size='sm' onClick={() => setShowClearAllPopover(false)}>
                            {t('common.buttons.cancel')}
                          </Button>
                          <Button
                            type='button'
                            variant='destructive'
                            size='sm'
                            onClick={() => {
                              handleClearAllSupportedModels();
                              setShowClearAllPopover(false);
                            }}
                          >
                            {t('channels.dialogs.buttons.clearAll')}
                          </Button>
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>

                {/* Search */}
                <div className='relative mb-3'>
                  <Search className='text-muted-foreground absolute top-1/2 left-2 h-4 w-4 -translate-y-1/2' />
                  <Input
                    aria-label={t('channels.modelPreview.search')}
                    placeholder={t('channels.modelPreview.search')}
                    value={supportedModelsSearch}
                    onChange={(e) => setSupportedModelsSearch(e.target.value)}
                    className='h-8 pl-8 text-sm'
                  />
                </div>

                {channelPermissions.canWrite && (
                  <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    className='mb-3 shrink-0'
                    onClick={() => showFields('aliases', true)}
                  >
                    {t('channels.modelPreview.openSettings')}
                  </Button>
                )}
                {modelPreview.isUpdating && (
                  <p role='status' className='text-muted-foreground mb-2 text-xs'>
                    {t('channels.modelPreview.loading')}
                  </p>
                )}
                {modelPreview.isError && (
                  <p role='alert' className='text-destructive mb-2 text-xs'>
                    {t('common.errors.loadFailed')}
                  </p>
                )}

                {/* Model List */}
                <div ref={supportedModelsParentRef} className='wivre-editor-results'>
                  {filteredSupportedModels.length === 0 && (
                    <p className='text-muted-foreground py-6 text-center'>{t('wivre.noMatch')}</p>
                  )}
                  <div
                    style={{
                      height: `${supportedModelsVirtualizer.getTotalSize()}px`,
                      width: '100%',
                      position: 'relative',
                    }}
                  >
                    {supportedModelsVirtualizer.getVirtualItems().map((virtualItem) => {
                      const group = filteredSupportedModels[virtualItem.index];
                      const model = group.model;
                      return (
                        <div
                          key={virtualItem.key}
                          data-index={virtualItem.index}
                          ref={supportedModelsVirtualizer.measureElement}
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            transform: `translateY(${virtualItem.start}px)`,
                          }}
                        >
                          <SupportedModelItem
                            model={model}
                            isManual={isModelManual(model)}
                            onRemove={() => removeModel(model)}
                            removeLabel={t('channels.editor.removeModel', { model })}
                          />
                          {modelPreview.data && !modelPreview.isError && !modelPreview.isUpdating && <ChannelModelAliases group={group} />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {!showDirectory && <DialogFooter layout='inline' pinned>
              <span className='wivre-editor-count' role='status'>
                {t('channels.editor.modelCount', { count: supportedModels.length })}
              </span>
            <Button type='button' variant='outline' onClick={() => leaveEditor('close')} disabled={isSubmitting}>
              {t('common.buttons.cancel')}
            </Button>
            <Button type='submit' form='channel-form'
              disabled={isSubmitting || updatingKeyStatus || (showApiKeysPanel && isFetchingDisabledKeys) || !supportedModels.length || pendingModels || syncChannelModels.isPending}
              data-testid='channel-submit-button'>
              {isSubmitting ? isEdit ? t('common.buttons.editing') : t('common.buttons.creating')
                : isEdit ? t('common.buttons.saveChanges') : t('common.buttons.create')}
            </Button>
          </DialogFooter>}
        </DialogContent>
      </Dialog>
        {systemRouting && canReadSystemSettings && (
          <ChannelsRoutingDialog readOnly={!hasSystemScope('write_settings')}
            onClose={() => setSystemRouting(false)}
            restoreFocus={() => fieldsRef.current?.querySelector<HTMLElement>('[data-testid=editor-affinity-routing]')?.focus()} />
        )}
        <ConfirmDialog
          open={!!leaveFor}
          onOpenChange={next => { if (!next) setLeaveFor(null); }}
          title={t(leaveFor === 'close' ? 'channels.editor.discardTitle' : 'channels.editor.continueTitle')}
          desc={t(leaveFor === 'close' ? 'channels.editor.discardDetail' : currentRow ? 'channels.editor.continueEdit' : 'channels.editor.continueNew')}
          cancelBtnText={t('common.buttons.cancel')}
          confirmText={t(leaveFor === 'close' ? 'channels.editor.discard' : 'channels.editor.saveContinue')}
          destructive={leaveFor === 'close'}
          handleConfirm={() => {
            setLeaveFor(null);
            if (leaveFor === 'close') onOpenChange(false);
            else if (leaveFor) saveEditor(leaveFor);
          }}
        />
      <ConfirmDialog
        open={!!pendingProvider}
        onOpenChange={(next) => { if (!next) setPendingProvider(undefined); }}
        title={t('channels.editor.switchProvider')}
        desc={t('channels.editor.clearNewCredentials')}
        cancelBtnText={t('common.buttons.cancel')}
        confirmText={t('common.buttons.confirm')}
        destructive
        handleConfirm={() => {
          setPendingProvider(undefined);
          if (pendingProvider) chooseBrand(pendingProvider, true);
        }}
      />
      <ConfirmDialog
        open={confirmReplacement}
        onOpenChange={setConfirmReplacement}
        title={replaceSavedSet ? t('channels.editor.replaceTitle', { count: savedFlatKeys.length }) : t('channels.editor.changeService')}
        desc={<>
          {replaceSavedSet && <p>{t('channels.editor.replaceDetail')}</p>}
          {resetsEndpoints && <p>{t('channels.editor.resetEndpoints')}</p>}
        </>}
        cancelBtnText={t('common.buttons.cancel')}
        confirmText={t(replaceSavedSet ? 'channels.editor.replaceAll' : 'common.buttons.saveChanges')}
        disabled={isSubmitting || updatingKeyStatus}
        destructive
        handleConfirm={() => {
          setConfirmReplacement(false);
            void submitForm(replacementDestination)();
        }}
      />
      <ConfirmDialog
        open={confirmSync}
        onOpenChange={setConfirmSync}
        title={t('channels.dialogs.buttons.syncNow')}
        desc={t('channels.editor.syncNowWarning')}
        cancelBtnText={t('common.buttons.cancel')}
        confirmText={t('channels.dialogs.buttons.syncNow')}
        handleConfirm={() => { setConfirmSync(false); void handleSyncNow().catch(() => undefined); }}
      />
      <ConfirmDialog
        open={!!modelConfirmation}
        onOpenChange={(next) => { if (!next) setModelConfirmation(null); }}
        title={t('channels.editor.reviewModels', { add: modelConfirmation?.add.length, remove: modelConfirmation?.remove.length })}
        desc={<div className='max-h-[45dvh] overflow-auto break-all'>
          {modelConfirmation?.add.map((id) => <p key={id}>+ {id}</p>)}
          {modelConfirmation?.remove.map((id) => <p className='text-destructive' key={id}>− {id}</p>)}
        </div>}
        cancelBtnText={t('common.buttons.cancel')}
        confirmText={t('common.buttons.confirm')}
        destructive
        handleConfirm={() => { if (modelConfirmation) applyChange(modelConfirmation); }}
      />
    </>
  );
}
