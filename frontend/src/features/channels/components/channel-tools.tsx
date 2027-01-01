import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Check, ChevronDown, CircleHelp, Globe, Image as ImageIcon, ImagePlus, LoaderCircle, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { instanceKey } from '@/lib/app-path';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { runChannelProbe } from '../data/active-probes';
import {
  describeChannelTools,
  verifyChannelTools,
  type ChannelTool,
  type ChannelToolInfo,
  type Observations,
  type ToolProgress,
} from '../data/channel-tools';
import type { Channel } from '../data/schema';
import './channel-tools.css';

const icons = { search: Globe, alpha_search: Search, image_generation: ImageIcon, image_edit: ImagePlus };
const toolNames: Record<ChannelTool, string> = {
  search: 'channels.standaloneTools.search',
  alpha_search: 'channels.standaloneTools.alphaSearch',
  image_generation: 'channels.standaloneTools.generate',
  image_edit: 'channels.standaloneTools.edit',
};
const statusNames = {
  confirmed: 'channels.standaloneTools.confirmed',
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
}

function useChannelTools(channel: Channel, userID?: string, selection?: string) {
  const client = useQueryClient();
  const key = instanceKey('tool-probes-v2:' + userID + ':' + channel.id);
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

  function save({ results, stopped }: ToolProgress) {
    // Replace this model's entire batch, so previously verified rows cannot
    // survive a cancelled or partially failed recheck as new evidence.
    const next = client.setQueryData<SavedProbes>(queryKey, previous => ({
      id: channel.id, updatedAt: channel.updatedAt, lastModel: model,
      byModel: stopped === 'configChanged' || stopped === 'noPermission'
        ? {}
        : { ...previous?.byModel, ['model:' + model]: results },
    }));
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* In-memory display still works. */ }
  }

  return { tools, save, model, models };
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

function ToolRow({ info, checking, sharedPolicy, expanded }: { expanded: boolean; info: ChannelToolInfo; checking: boolean; sharedPolicy: boolean }) {
  const { t, i18n } = useTranslation();
  const state = checking ? 'checking' : info.state;
  const Mark = { confirmed: Check, failed: X, disabled: Ban, checking: LoaderCircle, unknown: null }[state];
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
            {info.reason && <small>{t('probe.' + info.reason, { defaultValue: t('probe.error') })}</small>}
          </>
        )}
        {info.source === 'policy' && !sharedPolicy && <small>{t(reasonNames[info.reason])}</small>}
      </td>
    </tr>
  );
}

function ChannelToolDetails({ channel, userID }: { channel: Channel; userID?: string }) {
  const { t } = useTranslation();
  const notice = useId();
  const [expanded, setExpanded] = useState(false);
  const [selection, setSelection] = useState('');
  const { tools, save, model, models } = useChannelTools(channel, userID, selection);
  const controller = useRef<AbortController | null>(null);
  const [current, setCurrent] = useState<ChannelTool>();
  const [stopped, setStopped] = useState<ToolProgress['stopped'] | 'cancelled'>();
  const total = tools.filter(info => info.state !== 'disabled').length;
  const completed = tools.filter(info => info.source === 'probe').length;
  const verified = tools.filter(info => info.state === 'confirmed').length;
  const first = tools[0];
  const sharedPolicy = first.source === 'policy' && tools.every(info => info.source === 'policy' && info.reason === first.reason)
    ? first.reason : undefined;
  const blocked = stopped === 'configChanged' || stopped === 'noPermission';
  const canVerify = userID && model && total > 0 && !blocked;

  // The panel is keyed by user, channel and revision. Closing it, losing
  // permission or receiving a new revision stops the queue immediately.
  useLayoutEffect(() => () => controller.current?.abort(), []);

  function cancel() {
    controller.current?.abort();
    controller.current = null;
    setCurrent(undefined);
    setStopped('cancelled');
  }

  function verifyAll() {
    if (!canVerify || controller.current) return;
    const run = new AbortController();
    controller.current = run;
    setStopped(undefined);
    void verifyChannelTools({
      tools, model, signal: run.signal,
      probe: (tool, id, signal) => runChannelProbe(channel, tool, id, 0, signal),
      onProgress(progress) {
        if (run.signal.aborted) return;
        save(progress);
        setCurrent(progress.current);
        setStopped(progress.stopped);
        if (!progress.current) controller.current = null;
      },
    });
  }

  return (
    <section className='channel-tool-details' data-testid='channel-tool-details' aria-label={t('channels.standaloneTools.title')}>
      <div className='channel-tool-heading'>
        <h3>{channel.name}</h3>
        <span role='status' data-testid='tool-progress'>
          {current
            ? t('channels.standaloneTools.progress', { completed, total })
            : completed > 0 && t('channels.standaloneTools.verifiedCount', { verified, total })}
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
              onChange={event => {
                if (controller.current) cancel();
                setSelection(event.target.value);
                setStopped(undefined);
              }}>
              {models.map(id => <option key={id} value={id}>{id}</option>)}
            </select>
            <Button type='button' size='sm' variant={current ? 'outline' : 'default'}
              data-testid={current ? 'cancel-tools' : 'verify-all-tools'}
              aria-describedby={notice} onClick={current ? cancel : verifyAll}>
              {t(current ? 'common.buttons.cancel' : 'channels.standaloneTools.verifyAll')}
            </Button>
          </div>
          <p id={notice} data-testid='tool-cost-notice'>{t('channels.standaloneTools.description', { limit: total })}</p>
        </>
      )}
      {stopped && <p role={stopped === 'cancelled' ? 'status' : 'alert'}>{t(reasonNames[stopped])}</p>}
      {sharedPolicy && <p>{t(reasonNames[sharedPolicy])}</p>}
      {!userID && total > 0 && <p>{t(reasonNames.noPermission)}</p>}
      {userID && !model && total > 0 && <p>{t('channels.standaloneTools.noModels')}</p>}
      <table aria-busy={Boolean(current)} aria-label={t('channels.standaloneTools.title')}>
        <thead className='sr-only'>
          <tr>
            <th scope='col'>{t('channels.standaloneTools.tool')}</th>
            <th scope='col'>{t('common.columns.status')}</th>
          </tr>
        </thead>
        <tbody>
          {tools.map(info => <ToolRow key={info.tool} info={info} expanded={expanded} checking={current === info.tool} sharedPolicy={Boolean(sharedPolicy)} />)}
        </tbody>
      </table>
      {expanded && completed > 0 && <p>{t('channels.standaloneTools.retention')}</p>}
    </section>
  );
}

export function ChannelToolsPanel({ channel }: { channel: Channel }) {
  const userID = useToolAccess();
  return <ChannelToolDetails key={JSON.stringify([userID, channel.id, channel.updatedAt])} channel={channel} userID={userID} />;
}

export function ChannelToolsCell({ channel }: { channel: Channel }) {
  const { t } = useTranslation();
  const userID = useToolAccess();
  const openedByPointer = useRef(false);
  const { tools, model } = useChannelTools(channel, userID);
  const uniform = tools.every((tool) => tool.state === tools[0].state) ? tools[0].state : undefined;
  const label = [channel.name, ...(model && tools.some(info => info.source === 'probe') ? [model] : []), ...tools.map((info) => t(toolNames[info.tool]) + ' · ' + t(statusNames[info.state]))].join(' / ');
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type='button' className='channel-tool-trigger' data-testid='channel-row-tools' aria-label={label} title={label}
          onClick={event => { openedByPointer.current = event.detail > 0; }}>
          {uniform === 'unknown' || uniform === 'disabled' ? (
            <span data-tool-summary={uniform} className='inline-flex items-center gap-1.5 text-xs text-muted-foreground'>
              {uniform === 'unknown' ? <CircleHelp size={15} aria-hidden /> : <Ban size={15} aria-hidden />}
              {t(statusNames[uniform])}
            </span>
          ) : tools.map((info) => <ToolIcon key={info.tool} info={info} />)}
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
