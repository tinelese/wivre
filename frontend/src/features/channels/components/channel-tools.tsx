import { useId, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AudioLines, Ban, Check, ChevronDown, CircleHelp, Clock3, Clapperboard, Globe, Image as ImageIcon, ImagePlus, Languages, ListChecks, LoaderCircle, Mic, Network, Play, Search, ShieldCheck, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { instanceKey } from '@/lib/app-path';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useProbeJob } from '../data/use-probe-job';
import { detectChannelProtocols } from '../data/channels';
import { runChannelProbe } from '../data/active-probes';
import {
  CHANNEL_TOOLS,
  batchEligible,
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
interface SavedProbes {
  id: string;
  updatedAt: string;
  lastModel?: string;
  byModel: Record<string, Observations['tools']>;
  stopped?: ToolProgress['stopped'] | 'cancelled';
  protocols?: { model: string; results: DetectedChannelEndpoint[] };
}

function useChannelTools(channel: Channel, userID?: string, selection?: string) {
  const client = useQueryClient();
  const key = instanceKey('tool-probes-v3:' + userID + ':' + channel.id);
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
  const row = { id: data.id, updatedAt: data.updatedAt, tools: data.byModel['model:' + model] ?? {} };
  const tools = describeChannelTools(channel, row, userID ? 'unverified' : 'noPermission', model);

  function save(patch: Partial<SavedProbes>) {
    const next = client.setQueryData<SavedProbes>(queryKey, previous => ({
      ...previous, byModel: previous?.byModel ?? {},
      id: channel.id, updatedAt: channel.updatedAt, lastModel: model, ...patch,
    }));
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* Storage is optional. */ }
  }

  return { data, tools, save, model, models, saved: row.tools };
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
};

function ToolRow({ info, checking, sharedPolicy, expanded, onCheck, busy }: RowProps) {
  const { t, i18n } = useTranslation();
  const state = checking ? 'checking' : info.state;
  const Mark = { confirmed: Check, failed: X, accepted: Clock3, disabled: Ban, checking: LoaderCircle, unknown: null }[state];
  const hasFormat = info.configuredFormats.length + info.customFormats.length > 0;
  return (
    <tr data-tool={info.tool} data-tool-state={state} data-source={info.source}>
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
            {info.reason && <small>{t(info.reason === 'model' ? 'probe.modelError' : 'probe.' + info.reason, { defaultValue: t('probe.error') })}</small>}
          </>
        )}
        {info.source === 'policy' && !sharedPolicy && <small>{t(reasonNames[info.reason])}</small>}
      </td>
      {onCheck && <td className='channel-check-cell'>
        {state !== 'disabled' && <button type='button' aria-label={t('probe.verifyTool', { tool: t(toolNames[info.tool]) })}
          title={t('probe.verify')} data-testid={'verify-tool-' + info.tool} disabled={busy} onClick={onCheck}>
          <Play size={14} aria-hidden />
        </button>}
      </td>}
    </tr>
  );
}

interface PanelProps {
  channel: Channel;
  // Protocol discovery and paid operations share a single model and task.
  protocols?: (results: DetectedChannelEndpoint[]) => ReactNode;
  suggestions?: (tools: ChannelToolInfo[]) => ReactNode;
  locked?: boolean;
}

function ChannelToolDetails({ channel, userID, protocols, suggestions, locked }: PanelProps & { userID?: string }) {
  const { t } = useTranslation();
  const notice = useId();
  const [expanded, setExpanded] = useState(false);
  const [selection, setSelection] = useState('');
  const [videoConsent, setVideoConsent] = useState('');
  const [more, setMore] = useState(false);
  const task = useProbeJob(channel);
  const running = task.job?.kind === 'tools' || task.job?.kind === 'protocols' ? task.job : undefined;
  const { tools, save, model, models, saved, data } = useChannelTools(channel, userID, running?.model || selection);
  const current = running?.kind === 'tools' ? running.current : undefined;
  const stopped = data.lastModel === model ? data.stopped : undefined;
  const primary = tools.slice(0, CHANNEL_TOOLS.length);
  const extra = tools.slice(CHANNEL_TOOLS.length);
  const visible = more || protocols || current && extra.some(info => info.tool === current) ? tools : primary;
  const total = visible.filter(info => info.state !== 'disabled').length;
  const completed = visible.filter(info => info.source === 'probe').length;
  const verified = visible.filter(info => info.state === 'confirmed').length;
  const first = tools[0];
  const sharedPolicy = first.source === 'policy' && tools.every(info => info.source === 'policy' && info.reason === first.reason)
    ? first.reason : undefined;
  const blocked = stopped === 'configChanged' || stopped === 'noPermission';
  const canVerify = !!userID && !!model && !blocked && !locked && (total > 0 || !!protocols && channel.status !== 'archived' && !channel.settings?.realtime?.enabled);
  const canDiscover = canVerify && !!protocols;
  const group = visible.filter(info => info.state !== 'disabled' && batchEligible(info.tool));
  const { id, updatedAt } = channel;

  function verify(list: ChannelToolInfo[], discover = false) {
    if (!canVerify || task.job || !(list.length || discover)) return;
    setVideoConsent('');
    const baseline = { ...saved };
    for (const info of list) delete baseline[info.tool];
    const pending: Partial<SavedProbes> = { stopped: undefined };
    if (discover) pending.protocols = undefined;
    const initial = discover ? { kind: 'protocols' as const, model }
      : { kind: 'tools' as const, model, current: list[0].tool, total: list.length, completed: 0 };
    task.start(initial, async ({ signal, update }) => {
      save(pending);
      if (discover) {
        try {
          const results = await detectChannelProtocols({ channelID: id, model }, signal);
          if (signal.aborted) return;
          save({ protocols: { model, results } });
        } catch {
          if (!signal.aborted) save({ stopped: 'probeError' });
          return;
        }
      }
      if (signal.aborted || !list.length) return;
      await verifyChannelTools({
        tools: list, model, signal,
        probe: (tool, modelID, abort) => runChannelProbe({ id, updatedAt }, tool, modelID, 0, abort),
        onProgress(progress) {
          if (signal.aborted) return;
          const { stopped, results, current } = progress;
          const revoked = stopped === 'configChanged' || stopped === 'noPermission';
          const byModel = revoked ? {} : { ...data.byModel, ['model:' + model]: { ...baseline, ...results } };
          save({ byModel, stopped, ...(revoked ? { protocols: undefined } : {}) });
          if (current) update({ kind: 'tools', current, model, total: list.length, completed: Object.keys(results).length });
        },
      });
    }, () => save({ stopped: 'cancelled' }));
  }

  function verifyAll() {
    verify(group, canDiscover);
  }

  return (
    <section className='channel-tool-details' data-testid='channel-tool-details' aria-label={t('channels.standaloneTools.title')}>
      <div className='channel-tool-heading'>
        <h3>{protocols ? t('probe.discovery') : channel.name}</h3>
        <span role='status' data-testid='tool-progress'>
          {running?.kind === 'tools'
            ? t('channels.standaloneTools.progress', { completed: running.completed, total: running.total })
            : running ? t('channels.endpoints.detect.detecting') : completed > 0 && t('channels.standaloneTools.verifiedCount', { verified, total })}
        </span>
        <button type='button' className='channel-tool-more' aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          data-testid='tool-detail-toggle'>
          {t('channels.dialogs.bulkTest.detailsColumn')}<ChevronDown aria-hidden size={13} />
        </button>
      </div>
      {canVerify && (
        <>
          <div className='channel-tool-controls'>
            <select data-testid='tool-model' aria-label={t('probe.model')} title={model} value={model}
              disabled={!!running}
              onChange={event => { setSelection(event.target.value); setVideoConsent(''); }}>
              {models.map(id => <option key={id} value={id}>{id}</option>)}
            </select>
            <Button type='button' size='sm' variant={running ? 'outline' : 'default'}
              disabled={!!task.job && !running || !running && !group.length && !canDiscover}
              data-testid={running ? 'cancel-tools' : 'verify-all-tools'}
              aria-describedby={notice} onClick={running ? task.cancel : verifyAll}>
              {t(running ? 'common.buttons.cancel' : canDiscover ? 'probe.discoverAll' : 'channels.standaloneTools.verifyAll')}
            </Button>
          </div>
          <p id={notice} data-testid='tool-cost-notice'>{t('channels.standaloneTools.description', { limit: group.length + (canDiscover ? 3 : 0) })}</p>
          {running && <p role='status'>{t('probe.background')}</p>}
          {canDiscover && <button type='button' className='channel-tool-secondary' disabled={!!task.job}
            data-testid='verify-protocols' onClick={() => verify([], true)}>{t('channels.standaloneTools.detectProtocols')}</button>}
        </>
      )}
      {stopped && <p role={stopped === 'cancelled' ? 'status' : 'alert'}>{t(reasonNames[stopped])}</p>}
      {sharedPolicy && <p>{t(reasonNames[sharedPolicy])}</p>}
      {!userID && total > 0 && <p>{t(reasonNames.noPermission)}</p>}
      {userID && !model && total > 0 && <p>{t('channels.standaloneTools.noModels')}</p>}
      {canDiscover && data.protocols?.model === model && protocols?.(data.protocols.results)}
      <table aria-busy={!!running} aria-label={t('channels.standaloneTools.title')}>
        <thead className='sr-only'>
          <tr>
            <th scope='col'>{t('channels.standaloneTools.tool')}</th>
            <th scope='col'>{t('common.columns.status')}</th>
            {canVerify && <th scope='col'>{t('probe.verify')}</th>}
          </tr>
        </thead>
        <tbody>
          {visible.map(info => <ToolRow key={info.tool} info={info} expanded={expanded} checking={current === info.tool}
            sharedPolicy={!!sharedPolicy} busy={!!task.job} onCheck={canVerify ? () => {
              if (info.tool === 'video') setVideoConsent(model);
              else verify([info]);
            } : undefined} />)}
        </tbody>
      </table>
      {canDiscover && !task.job && suggestions?.(tools)}
      {extra.length > 0 && !protocols && <button type='button' className='channel-tool-secondary'
        aria-expanded={!!more} disabled={!!task.job} onClick={() => setMore(value => !value)} data-testid='more-tools'>
        {t(more ? 'probe.showCommon' : 'probe.showExtras', { count: extra.length })}
      </button>}
      {!!videoConsent && videoConsent === model && canVerify && !task.job && <div role='alert' className='channel-video-confirm'>
        <p>{t('probe.videoCost')}</p>
        <Button size='sm' type='button' variant='outline' onClick={() => setVideoConsent('')}>{t('common.buttons.cancel')}</Button>
        <Button size='sm' type='button' onClick={() => verify(tools.filter(info => info.tool === 'video'))}>{t('probe.sendVideo')}</Button>
      </div>}
      {expanded && completed > 0 && <p>{t('channels.standaloneTools.retention')}</p>}
    </section>
  );
}

export function ChannelToolsPanel(props: PanelProps) {
  const userID = useToolAccess();
  return <ChannelToolDetails key={JSON.stringify([userID, props.channel.id, props.channel.updatedAt])} {...props} userID={userID} />;
}

export function ChannelToolsCell({ channel }: { channel: Channel }) {
  const { t } = useTranslation();
  const userID = useToolAccess();
  const openedByPointer = useRef(false);
  const { tools, model } = useChannelTools(channel, userID);
  const { job } = useProbeJob(channel);
  const summary = tools.slice(0, CHANNEL_TOOLS.length);
  const uniform = summary.every((tool) => tool.state === tools[0].state) ? tools[0].state : undefined;
  const label = [channel.name, ...(job ? [t(statusNames.checking)] : []), ...(model && tools.some(info => info.source === 'probe') ? [model] : []), ...tools.map((info) => t(toolNames[info.tool]) + ' · ' + t(statusNames[info.state]))].join(' / ');
  return (
    <Popover>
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
        <ChannelToolsPanel channel={channel} />
      </PopoverContent>
    </Popover>
  );
}
