import { Fragment, useId, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AudioLines, Ban, Check, ChevronDown, CircleHelp, Clock3, Clapperboard, Globe, Image as ImageIcon, ImagePlus, Languages, ListChecks, LoaderCircle, Mic, Network, Play, Search, ShieldCheck, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { instanceKey } from '@/lib/app-path';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useChannels } from '../context/channels-context';
import { endpointInventory } from '../data/endpoint-inventory';
import { RELAY_PROTOCOL_LABEL_KEYS } from '../data/relay-protocols';
import { EndpointInventory } from './endpoint-inventory';
import { useProbeSelection } from '../data/use-probe-selection';
import { useProbeJob } from '../data/use-probe-job';
import { detectChannelProtocols, useChannelDetails } from '../data/channels';
import { runChannelProbe } from '../data/active-probes';
import {
  CHANNEL_TOOLS,
  HTTP_PROBE_FORMATS,
  channelProbePlans,
  isSuccessfulProtocolProbe,
  type ProbeScope,
  describeChannelTools,
  verifyChannelTools,
  type ChannelTool,
  type ChannelToolInfo,
  type Observations,
  type ToolProgress,
} from '../data/channel-tools';
import type { Channel, DetectedChannelEndpoint } from '../data/schema';
import './channel-tools.css';

const icons = {
  search: Globe, alpha_search: Search, image_generation: ImageIcon, image_edit: ImagePlus,
  embeddings: Network, moderations: ShieldCheck, decisions: ListChecks, image_variation: ImageIcon, video: Clapperboard,
  audio_speech: AudioLines, audio_transcriptions: Mic, audio_translations: Languages,
};
const toolNames: Record<ChannelTool, string> = {
  embeddings: 'probe.embeddings',
  moderations: 'probe.moderations',
  image_variation: 'probe.image_variation',
  audio_speech: 'probe.audio_speech',
  audio_transcriptions: 'probe.audio_transcriptions',
  audio_translations: 'probe.audio_translations',
  decisions: 'probe.decisions',
  video: 'probe.video',
  search: 'channels.standaloneTools.search',
  alpha_search: 'channels.standaloneTools.alphaSearch',
  image_generation: 'channels.standaloneTools.generate',
  image_edit: 'channels.standaloneTools.edit',
};
const statusNames = {
  confirmed: 'channels.standaloneTools.confirmed',
  accepted: 'probe.accepted',
  failed: 'channels.standaloneTools.failed',
  disabled: 'channels.standaloneTools.disabled',
  unknown: 'channels.standaloneTools.unknown',
  checking: 'channels.standaloneTools.checking',
};
const reasonNames = {
  channelDisabled: 'channels.standaloneTools.channelDisabled',
  realtime: 'channels.standaloneTools.realtime',
  memoryOnly: 'channels.standaloneTools.memoryOnly',
  routedElsewhere: 'channels.standaloneTools.routedElsewhere',
  mcpOnly: 'channels.standaloneTools.mcpOnly',
  dedicated: 'channels.standaloneTools.dedicated',
  noPermission: 'channels.standaloneTools.noPermission',
  configChanged: 'channels.standaloneTools.configChanged',
  busy: 'channels.standaloneTools.busy',
  probeError: 'probe.error',
  cancelled: 'channels.standaloneTools.cancelled',
};

function useToolAccess() {
  const { user, hasSystemScope } = usePermissions();
  return user?.id && hasSystemScope('read_channels') && hasSystemScope('write_channels') ? user.id : undefined;
}

// Keep only explicit probe outcomes in this tab. The cache contains no
// provider payloads or credentials. A changed channel revision invalidates it.
interface ProtocolResult {
  observedAt: string;
  results: DetectedChannelEndpoint[];
}

interface SavedProbes {
  id: string;
  updatedAt: string;
  lastModel?: string;
  lastSlot?: number;
  byModel: Record<string, Observations['tools']>;
  stopped?: ToolProgress['stopped'] | 'cancelled';
  protocolReports?: Record<string, ProtocolResult>;
}

function useChannelTools(channel: Channel, userID?: string, selection?: string, slot?: number, summary = false) {
  const client = useQueryClient();
  const key = instanceKey('tool-probes-v5:' + userID + ':' + channel.id);
  const queryKey = [key, channel.updatedAt];
  const { data } = useQuery<SavedProbes>({
    queryKey, enabled: false,
    initialData: () => {
      try {
        const saved: SavedProbes = JSON.parse(sessionStorage.getItem(key) ?? 'null');
        if (saved?.id === channel.id && saved.updatedAt === channel.updatedAt && saved.byModel) return saved;
      } catch { /* Storage is optional. */ }
      return { id: channel.id, updatedAt: channel.updatedAt, byModel: {} };
    },
  });
  const models = channel.supportedModels;
  const model = [selection, data.lastModel, channel.defaultTestModel].find(id => id && models.includes(id)) ?? models[0];
  const effectiveSlot = summary ? data.lastSlot : slot;
  const toolKey = JSON.stringify([model, effectiveSlot ?? 'auto']);
  const row = { id: data.id, updatedAt: data.updatedAt, tools: data.byModel[toolKey] ?? {} };
  const tools = describeChannelTools(channel, row, userID ? 'unverified' : 'noPermission', model);

  function save(patch: Partial<SavedProbes>) {
    const next = client.setQueryData<SavedProbes>(queryKey, previous => ({
      ...previous, byModel: previous?.byModel ?? {},
      id: channel.id, updatedAt: channel.updatedAt, lastModel: model, lastSlot: slot, ...patch,
    }));
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* Storage is optional. */ }
  }

  return { data, tools, save, model, models, toolKey, saved: row.tools };
}

function ToolIcon({ info }: { info: ChannelToolInfo }) {
  const Icon = icons[info.tool];
  const Mark = info.state === 'confirmed' ? Check : info.state === 'failed' ? X : info.state === 'disabled' ? Ban : null;
  return (
    <span aria-hidden className='channel-tool-icon' data-tool={info.tool} data-tool-state={info.state}>
      <Icon size={16} />
      {Mark && <span><Mark size={10} /></span>}
    </span>
  );
}

type RowProps = {
  expanded: boolean;
  info: ChannelToolInfo;
  checking: boolean;
  sharedPolicy: boolean;
  onCheck?: () => void;
  busy: boolean;
  included: boolean;
};

function ToolRow({ info, checking, sharedPolicy, expanded, onCheck, busy, included }: RowProps) {
  const { t, i18n } = useTranslation();
  const state = checking ? 'checking' : info.state;
  const Mark = { confirmed: Check, failed: X, accepted: Clock3, disabled: Ban, checking: LoaderCircle, unknown: null }[state];
  const hasFormat = info.configuredFormats.length + info.customFormats.length > 0;
  return (
    <tr data-tool={info.tool} data-tool-state={state} data-source={info.source} data-included={included}>
      <th scope='row'>
        {t(toolNames[info.tool])}
        {expanded && info.configuredFormats.length > 0 && (
          <small>{t('channels.standaloneTools.configuredFormats')} · <code>{info.configuredFormats.join(', ')}</code></small>
        )}
        {expanded && info.customFormats.length > 0 && (
          <small>{t('channels.standaloneTools.customFormats')} · <code>{info.customFormats.join(', ')}</code></small>
        )}
        {expanded && info.source === 'probe' && !hasFormat && <small><code>{info.format}</code></small>}
      </th>
      <td>
        <strong>
          {Mark && <Mark size={14} aria-hidden className={checking ? 'animate-spin' : undefined} />}
          {t(statusNames[state])}
        </strong>
        {!checking && info.source === 'probe' && (
          <>
            {(expanded || state === 'failed') && <small>
              {expanded && <time dateTime={info.observedAt}>
                {new Date(info.observedAt).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' })}
              </time>}
              {info.statusCode !== null && <span>{expanded && ' · '}HTTP {info.statusCode}</span>}
            </small>}
            {info.statusCode === 401 || info.statusCode === 403 ? <small>{t('probe.review.auth')}</small> : info.reason && <small>{t(info.reason === 'model' ? 'probe.modelError' : 'probe.' + info.reason, { defaultValue: t('probe.error') })}</small>}
          </>
        )}
        {info.source === 'policy' && !sharedPolicy && <small>{t(reasonNames[info.reason])}</small>}
      </td>
      {onCheck && <td className='channel-check-cell'>
        {state !== 'disabled' && <button type='button' aria-label={t('probe.verifyTool', { tool: t(toolNames[info.tool]) })}
          title={t('probe.verifyTool', { tool: t(toolNames[info.tool]) })} data-testid={'verify-tool-' + info.tool} disabled={busy} onClick={onCheck}>
          <Play size={14} aria-hidden />
        </button>}
      </td>}
    </tr>
  );
}

const reasonLabels: Record<string, string> = {
  not_found: 'channels.endpoints.detect.reasons.notFound',
  auth_error: 'channels.endpoints.detect.reasons.authError',
  rate_limited: 'channels.endpoints.detect.reasons.rateLimited',
  server_error: 'channels.endpoints.detect.reasons.serverError',
  unreachable: 'channels.endpoints.detect.reasons.unreachable',
  invalid_request: 'channels.endpoints.detect.reasons.invalidRequest',
};

const scopeLabels = {
  common: 'probe.scope.common',
  tools: 'probe.scope.tools',
  protocols: 'probe.scope.protocols',
  all: 'probe.scope.all',
};

interface PanelProps {
  channel: Channel;
  protocols?: (results: DetectedChannelEndpoint[]) => ReactNode;
  suggestions?: (tools: ChannelToolInfo[]) => ReactNode;
  locked?: boolean;
  compact?: boolean;
  onConfigure?: () => void;
}

function ProtocolReport({ channel, report, running }: { channel: Channel; report?: ProtocolResult; running: boolean }) {
  const { t, i18n } = useTranslation();
  const configured = new Set(endpointInventory(channel).filter(row => !row.inactive).map(row => row.endpoint.apiFormat));
  return (
    <div className='channel-protocol-results' data-testid='protocol-report' aria-busy={running}>
      <div className='channel-result-heading'>
        <h4>{t('probe.scope.protocols')}</h4>
        {report && <time dateTime={report.observedAt}>
          {new Date(report.observedAt).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' })}
        </time>}
      </div>
      <div className='channel-protocol-items'>
        {HTTP_PROBE_FORMATS.map(format => {
          const result = report?.results.find(item => item.apiFormat === format);
          const passed = result && isSuccessfulProtocolProbe(result);
          const reason = !result ? 'channels.standaloneTools.probeUnverified'
            : passed ? 'channels.endpoints.detect.supported'
            : result.reason === 'supported' && result.statusCode ? 'probe.rejected'
            : reasonLabels[result.reason] ?? 'channels.standaloneTools.probeUnverified';
          return (
            <div key={format} data-format={format} data-passed={!!passed}>
              <div>
                <strong>{t(RELAY_PROTOCOL_LABEL_KEYS[format])}</strong>
                <small>{t(configured.has(format) ? 'channels.endpoints.detect.configured' : 'channels.endpoints.detect.notConfigured')}</small>
              </div>
              <span>
                {t(running ? 'channels.standaloneTools.checking' : reason)}
                {!!result?.statusCode && !running && <small>HTTP {result.statusCode}</small>}
              </span>
            </div>
          );
        })}
      </div>
      <p>{t('probe.scope.httpHint')}</p>
    </div>
  );
}

function ChannelToolDetails({ channel, userID, protocols, suggestions, locked, compact, onConfigure }: PanelProps & { userID?: string }) {
  const { t } = useTranslation();
  const notice = useId();
  const [expanded, setExpanded] = useState(false);
  const selection = useProbeSelection(channel);
  const [videoConsent, setVideoConsent] = useState('');
  const [more, setMore] = useState(false);
  const task = useProbeJob(channel);
  const running = task.job?.kind === 'tools' || task.job?.kind === 'protocols' ? task.job : undefined;
  const [scope, setScope] = useState<ProbeScope>(running?.scope ?? 'common');
  const slot = running ? running.slot : selection.slot;
  const { tools, save, model, models, saved, data, toolKey } = useChannelTools(channel, userID, running?.model || selection.selected, slot);
  const current = running?.kind === 'tools' ? running.current : undefined;
  const stopped = data.lastModel === model && data.lastSlot === slot ? data.stopped : undefined;
  const primary = tools.slice(0, CHANNEL_TOOLS.length);
  const extra = tools.slice(CHANNEL_TOOLS.length);
  const first = tools[0];
  const sharedPolicy = first.source === 'policy' && tools.every(info => info.source === 'policy' && info.reason === first.reason)
    ? first.reason : undefined;
  const blocked = data.stopped === 'configChanged' || data.stopped === 'noPermission';
  const allowHTTP = channel.status !== 'archived' && !channel.settings?.realtime?.enabled;
  const plans = channelProbePlans(tools, allowHTTP);
  const plan = plans.find(candidate => candidate.scope === (running?.scope ?? scope)) ?? plans[0];
  const canVerify = !!userID && !!model && !blocked && !locked && !!plan;
  const commonOnly = plan?.scope === 'common' && compact;
  const visible = !commonOnly || more || expanded || extra.some(info => info.tool === current) ? tools : primary;
  const total = visible.filter(info => info.state !== 'disabled').length;
  const completed = visible.filter(info => info.source === 'probe').length;
  const verified = visible.filter(info => info.state === 'confirmed').length;
  const { id, updatedAt } = channel;
  const modelKey = 'model:' + model;
  const report = userID && !blocked ? data.protocolReports?.[modelKey] : undefined;
  const showProtocol = allowHTTP && (plan?.discover || !!report);
  const showTools = plan?.scope !== 'protocols' || !!sharedPolicy;
  const chooseKey = showTools && selection.slots.length > 1;

  function verify(list: ChannelToolInfo[], discover = false) {
    if (!canVerify || task.job || !(list.length || discover)) return;
    setVideoConsent('');
    const baseline = { ...saved };
    for (const info of list) delete baseline[info.tool];
    const byModel = { ...data.byModel, [toolKey]: baseline };
    const protocolReports = { ...data.protocolReports };
    if (discover) delete protocolReports[modelKey];
    const initial = discover ? { kind: 'protocols' as const, scope: plan.scope, slot, model }
      : { kind: 'tools' as const, scope: plan.scope, slot, model, current: list[0].tool, total: list.length, completed: 0 };
    task.start(initial, async ({ signal, update }) => {
      save({ byModel, protocolReports, stopped: undefined });
      if (discover) {
        try {
          const results = await detectChannelProtocols({ channelID: id, model }, signal);
          if (signal.aborted) return;
          if (!results.length) { save({ stopped: 'probeError' }); return; }
          const observation = { results, observedAt: new Date().toISOString() };
          save({ protocolReports: { ...protocolReports, [modelKey]: observation } });
        } catch {
          if (!signal.aborted) save({ stopped: 'probeError' });
          return;
        }
      }
      if (signal.aborted || !list.length) return;
      await verifyChannelTools({
        tools: list, model, signal,
        probe: (tool, modelID, abort) => runChannelProbe({ id, updatedAt }, tool, modelID, slot, abort),
        onProgress(progress) {
          if (signal.aborted) return;
          const { stopped, results, current } = progress;
          const revoked = stopped === 'configChanged' || stopped === 'noPermission';
          save({
            byModel: revoked ? {} : { ...byModel, [toolKey]: { ...baseline, ...results } },
            stopped, ...(revoked ? { protocolReports: undefined } : {}),
          });
          if (current) update({ kind: 'tools', scope: plan.scope, slot, current, model, total: list.length, completed: Object.keys(results).length });
        },
      });
    }, () => save({ stopped: 'cancelled' }));
  }

  function verifyAll() {
    if (plan) verify(plan.tools, plan.discover);
  }

  return (
    <section className='channel-tool-details' data-testid='channel-tool-details' aria-label={t('probe.discovery')}>
      <div className='channel-tool-heading'>
        <h3>{compact ? channel.name : t('probe.discovery')}</h3>
        <span role='status' data-testid='tool-progress'>
          {running?.kind === 'tools'
            ? t('channels.standaloneTools.progress', { completed: running.completed, total: running.total })
            : running ? t('channels.endpoints.detect.detecting')
            : compact && !showProtocol && completed > 0 && t('channels.standaloneTools.verifiedCount', { verified, total })}
        </span>
        <button type='button' className='channel-tool-more' aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          data-testid='tool-detail-toggle'>
          {t('channels.dialogs.bulkTest.detailsColumn')}<ChevronDown aria-hidden size={13} />
        </button>
      </div>
      {(canVerify || running) && (
        <>
          <div className='channel-tool-controls' data-key-picker={chooseKey}>
            <label>
              {t('probe.model')}
              <select data-testid='tool-model' aria-label={t('probe.model')} title={model} value={model}
                disabled={!!task.job}
                onChange={event => { selection.setModel(event.target.value); setVideoConsent(''); }}>
                {models.map(id => <option key={id} value={id}>{id}</option>)}
              </select>
            </label>
            {chooseKey && <label>
              {t('wivre.accessKey')}
              <select data-testid='tool-slot' value={slot} disabled={!!task.job} onChange={event => {
                selection.setSlot(Number(event.target.value));
                setVideoConsent('');
              }}>
                {selection.slots.map(index => <option key={index} value={index}>{t('probe.slot', { index: index + 1 })}</option>)}
              </select>
            </label>}
            <label>
              {t('probe.scope.label')}
              <select data-testid='probe-scope' aria-label={t('probe.scope.label')} title={plan && t(scopeLabels[plan.scope])} value={plan?.scope}
                disabled={!!running}
                onChange={event => { setScope(event.target.value as ProbeScope); setVideoConsent(''); setMore(false); }}>
                {plans.map(candidate => (
                  <option key={candidate.scope} value={candidate.scope}>{t(scopeLabels[candidate.scope])} · {candidate.limit}</option>
                ))}
              </select>
            </label>
            <Button type='button' size='sm' variant={running ? 'outline' : 'default'}
              disabled={!!task.job && !running || !running && !canVerify}
              data-testid={running ? 'cancel-tools' : 'verify-all-tools'}
              aria-describedby={notice} onClick={running ? task.cancel : verifyAll}>
              {running ? t('common.buttons.cancel') : t('probe.scope.run')}
            </Button>
          </div>
          <div id={notice}>
            {plan?.discover && <p>{t('channels.endpoints.detect.description')} {t('probe.review.protocolKey')}</p>}
            <p data-testid='tool-cost-notice'>{t('channels.standaloneTools.description', { limit: plan?.limit })}</p>
          </div>
          {running && <p role='status'>{t('probe.background')}</p>}
          {task.job && !running && <p role='status'>{t('probe.busy')}</p>}
        </>
      )}
      {locked && model && !running && <p>{t('channels.standaloneTools.observed', { model })}</p>}
      {stopped && <p role={stopped === 'cancelled' ? 'status' : 'alert'}>{t(reasonNames[stopped])}</p>}
      {sharedPolicy && <p>{t(reasonNames[sharedPolicy])}</p>}
      {!userID && total > 0 && <p>{t(reasonNames.noPermission)}</p>}
      {userID && !model && total > 0 && <p>{t('channels.standaloneTools.noModels')}</p>}
      {expanded && (
        <>
          <div className='channel-result-heading'>
            <h4>{t('channels.columns.endpointProtocols')}</h4>
            {onConfigure && <button type='button' className='channel-tool-secondary' onClick={onConfigure}>
              {t('channels.endpoints.title')}
            </button>}
          </div>
          <EndpointInventory channel={channel} />
        </>
      )}
      {showProtocol && (
        <>
          <ProtocolReport channel={channel} report={report} running={running?.kind === 'protocols'} />
          {report && !task.job && protocols?.(report.results)}
        </>
      )}
      {showTools && (
        <>
          {(!compact || showProtocol || expanded) && <div className='channel-result-heading'>
            <h4>{t('channels.standaloneTools.title')}</h4>
            {(!compact || showProtocol) && completed > 0 && <span>{t('channels.standaloneTools.verifiedCount', { verified, total })}</span>}
          </div>}
          <table aria-busy={!!running} aria-label={t('channels.standaloneTools.title')}>
            <thead className='sr-only'>
              <tr>
                <th scope='col'>{t('channels.standaloneTools.tool')}</th>
                <th scope='col'>{t('common.columns.status')}</th>
                {canVerify && <th scope='col'>{t('probe.verify')}</th>}
              </tr>
            </thead>
            <tbody>
              {visible.map((info, index) => (
                <Fragment key={info.tool}>
                  {canVerify && (plan.scope === 'common' ? index === CHANNEL_TOOLS.length : info.tool === 'video') && (
                    <tr className='channel-tool-divider'><th colSpan={3}>{t('probe.scope.single')}</th></tr>
                  )}
                  <ToolRow info={info} expanded={expanded} checking={current === info.tool}
                    sharedPolicy={!!sharedPolicy} busy={!!task.job} included={!!plan?.tools.includes(info)}
                    onCheck={canVerify ? () => {
                      if (info.tool === 'video') setVideoConsent(model);
                      else verify([info]);
                    } : undefined} />
                </Fragment>
              ))}
            </tbody>
          </table>
          {!task.job && suggestions?.(tools)}
          {extra.length > 0 && commonOnly && !expanded && <button type='button' className='channel-tool-secondary'
            aria-expanded={!!more} disabled={!!task.job} onClick={() => setMore(value => !value)} data-testid='more-tools'>
            {t(more ? 'probe.showCommon' : 'probe.showExtras', { count: extra.length })}
          </button>}
        </>
      )}
      {!!videoConsent && videoConsent === model && canVerify && !task.job && <div role='alert' className='channel-video-confirm'>
        <p>{t('probe.videoCost')}</p>
        <Button size='sm' type='button' variant='outline' onClick={() => setVideoConsent('')}>{t('common.buttons.cancel')}</Button>
        <Button size='sm' type='button' onClick={() => verify(tools.filter(info => info.tool === 'video'))}>{t('probe.sendVideo')}</Button>
      </div>}
      {(expanded || report || completed > 0 && !compact) && <p>{t('channels.standaloneTools.retention')}</p>}
    </section>
  );
}

export function ChannelToolsPanel(props: PanelProps) {
  const userID = useToolAccess();
  return <ChannelToolDetails key={JSON.stringify([userID, props.channel.id, props.channel.updatedAt])} {...props} userID={userID} />;
}

// The lightweight row omits the key list. Keep the details toggle mounted
// for keyboard focus while the authorized projection loads, and detach it
// on close so a row never retains credentials just to display its summary.
function CompactTools({ channel, onConfigure }: Pick<PanelProps, 'channel' | 'onConfigure'>) {
  const { t } = useTranslation();
  const userID = useToolAccess();
  const details = useChannelDetails(channel.id, { enabled: !!userID });
  const pending = !!userID && (!details.data || details.isError || details.isFetching);
  return (
    <>
      {pending && (details.isError ? (
        <button type='button' onClick={() => void details.refetch()}>{t('channels.editor.reload')}</button>
      ) : <p role='status'>{t('common.loading')}</p>)}
      <ChannelToolsPanel channel={details.data ?? channel} locked={pending} compact onConfigure={onConfigure} />
    </>
  );
}

export function ChannelToolsCell({ channel }: { channel: Channel }) {
  const { t } = useTranslation();
  const userID = useToolAccess();
  const { setOpen, setCurrentRow } = useChannels();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const openedByPointer = useRef(false);
  const { tools, model } = useChannelTools(channel, userID, undefined, undefined, true);
  const { job } = useProbeJob(channel);
  const summary = tools.slice(0, CHANNEL_TOOLS.length);
  const uniform = summary.every((tool) => tool.state === tools[0].state) ? tools[0].state : undefined;
  const label = [channel.name, ...(job ? [t(statusNames.checking)] : []), ...(model && tools.some(info => info.source === 'probe') ? [model] : []), ...tools.map((info) => t(toolNames[info.tool]) + ' · ' + t(statusNames[info.state]))].join(' / ');
  return (
    <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
      <PopoverTrigger asChild>
        <button type='button' className='channel-tool-trigger' data-testid='channel-row-tools' aria-label={label} title={label}
          onClick={event => { openedByPointer.current = event.detail > 0; }}>
          {job ? <span role='status' className='inline-flex items-center gap-1.5 text-xs text-primary'>
            <LoaderCircle size={14} className='animate-spin' aria-hidden />
            {job.kind === 'tools' ? job.completed + ' / ' + job.total : t(statusNames.checking)}
          </span> : uniform === 'unknown' || uniform === 'disabled' ? (
            <span data-tool-summary={uniform} className='inline-flex items-center gap-1.5 text-xs text-muted-foreground'>
              {uniform === 'unknown' ? <CircleHelp size={15} aria-hidden /> : <Ban size={15} aria-hidden />}
              {t(statusNames[uniform])}
            </span>
          ) : summary.map((info) => <ToolIcon key={info.tool} info={info} />)}
        </button>
      </PopoverTrigger>
      <PopoverContent
        className='channel-tool-popover'
        aria-label={t('channels.standaloneTools.title')}
        onOpenAutoFocus={event => {
          // Keep focus inside for Escape and Tab without highlighting Details on a tap.
          if (!openedByPointer.current || !(event.target instanceof HTMLElement)) return;
          event.preventDefault();
          event.target.focus({ preventScroll: true });
        }}
      >
        <CompactTools channel={channel} onConfigure={userID && channel.type !== 'xai_subscription' ? () => {
          setPopoverOpen(false);
          setCurrentRow(channel);
          setOpen('endpoints');
        } : undefined} />
      </PopoverContent>
    </Popover>
  );
}
