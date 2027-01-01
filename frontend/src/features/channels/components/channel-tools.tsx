import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Check, CircleHelp, Globe, Image as ImageIcon, ImagePlus, LoaderCircle, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { instanceKey } from '@/lib/app-path';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { runChannelProbe } from '../data/active-probes';
import { describeChannelTools, type ChannelTool, type ChannelToolInfo, type Observations } from '../data/channel-tools';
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
};
const reasonNames = {
  channelDisabled: 'channels.standaloneTools.channelDisabled',
  realtime: 'channels.standaloneTools.realtime',
  memoryOnly: 'channels.standaloneTools.memoryOnly',
  routedElsewhere: 'channels.standaloneTools.routedElsewhere',
  mcpOnly: 'channels.standaloneTools.mcpOnly',
  dedicated: 'channels.standaloneTools.dedicated',
  unverified: 'channels.standaloneTools.unverified',
  noPermission: 'channels.standaloneTools.noPermission',
  configChanged: 'channels.standaloneTools.configChanged',
};

// Keep only explicit probe outcomes in this tab. The cache contains no
// provider payloads or credentials. A changed channel revision invalidates it.
interface SavedProbes {
  id: string;
  updatedAt: string;
  lastModel?: string;
  byModel: Record<string, Observations['tools']>;
}

function useChannelTools(channel: Channel, selection?: string) {
  const { user, hasSystemScope } = usePermissions();
  const canVerify = Boolean(user?.id) && hasSystemScope('read_channels') && hasSystemScope('write_channels');
  const client = useQueryClient();
  const key = instanceKey('tool-probes-v2:' + user?.id + ':' + channel.id);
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
  const verify = useMutation({
    retry: false,
    onError: () => { /* Show the inline error once, next to the control. */ },
    mutationFn: ({ tool, model }: { tool: ChannelTool; model: string }) => runChannelProbe(channel, tool, model),
    onSuccess(result, { tool, model }) {
      const next = client.setQueryData<SavedProbes>(queryKey, previous => ({
        id: channel.id, updatedAt: channel.updatedAt,
        lastModel: model,
        byModel: {
          ...previous?.byModel,
          ['model:' + model]: {
            ...previous?.byModel['model:' + model],
            [tool]: {
              source: 'probe', format: 'openai/' + tool, modelID: model,
              state: result.success ? 'confirmed' : 'failed',
              statusCode: result.statusCode ?? null, observedAt: new Date().toISOString(), reason: result.reason,
            },
          },
        },
      }));
      try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* In-memory display still works. */ }
    },
  });
  const models = channel.supportedModels;
  const model = [selection, data?.lastModel, channel.defaultTestModel].find(id => id && models.includes(id)) ?? models[0];
  const row = data && { id: data.id, updatedAt: data.updatedAt, tools: data.byModel['model:' + model] ?? {} };
  const tools = describeChannelTools(channel, row, canVerify ? 'unverified' : 'noPermission', model);
  return { tools, canVerify, verify, model, models };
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

function ChannelToolDetails({ channel }: { channel: Channel }) {
  const { t, i18n } = useTranslation();
  const [selection, setSelection] = useState('');
  const { tools, canVerify, verify, model, models } = useChannelTools(channel, selection);
  const first = tools[0];
  const sharedReason =
    first.source !== 'probe' && tools.every((info) => info.source !== 'probe' && info.reason === first.reason)
      ? first.reason
      : undefined;
  return (
    <section className='channel-tool-details' data-testid='channel-tool-details' aria-label={t('channels.standaloneTools.title')}>
      <div className='channel-tool-heading'>
        <h3>{t('channels.standaloneTools.title')}</h3>
        {canVerify && models.length > 0 && (
          <select className='min-h-10 max-w-full truncate rounded-lg border bg-background px-2 text-sm'
            data-testid='tool-model' aria-label={t('probe.model')} value={model}
            disabled={verify.isPending} onChange={event => { setSelection(event.target.value); verify.reset(); }}>
            {models.map(id => <option key={id} value={id}>{id}</option>)}
          </select>
        )}
      </div>
      {canVerify && <p>{t('channels.standaloneTools.description')}</p>}
      {verify.isError && <p role='alert'>{t('probe.error')}</p>}
      {sharedReason && <p role='status'>{t(reasonNames[sharedReason])}</p>}
      <ul aria-live='polite' aria-busy={verify.isPending}>
        {tools.map((info) => (
          <li key={info.tool} data-tool={info.tool} data-tool-state={info.state} data-source={info.source}>
            <ToolIcon info={info} />
            <div>
              <div className='channel-tool-heading'>
                <span>{t(toolNames[info.tool])}</span>
                <strong>{t(statusNames[info.state])}</strong>
              </div>
              {info.source === 'probe' ? (
                <p>
                  {t('channels.standaloneTools.observed', { model: info.modelID })}
                  {' · '}
                  <time dateTime={info.observedAt}>
                    {new Date(info.observedAt).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' })}
                  </time>
                  {!info.configuredFormats.includes(info.format) && !info.customFormats.includes(info.format) && <code> · {info.format}</code>}
                  {info.statusCode !== null && <code> · HTTP {info.statusCode}</code>}
                  {info.reason && <span> · {t('probe.' + info.reason)}</span>}
                </p>
              ) : !sharedReason ? (
                <p>{t(reasonNames[info.reason])}</p>
              ) : null}
              {canVerify && info.state !== 'disabled' && (
                <Button type='button' size='sm' variant='outline' className='mt-2 min-h-10'
                  aria-label={t('probe.verifyTool', { tool: t(toolNames[info.tool]) })}
                  data-testid={'verify-' + info.tool} disabled={!model || verify.isPending}
                  onClick={() => verify.mutate({ tool: info.tool, model })}>
                  {verify.isPending && verify.variables.tool === info.tool && <LoaderCircle className='animate-spin' aria-hidden />}
                  {t('probe.verify')}
                </Button>
              )}
              {info.configuredFormats.length > 0 && (
                <p className='channel-tool-formats'>
                  <span>{t('channels.standaloneTools.configuredFormats')}</span>
                  {info.configuredFormats.map((format) => <code key={format}>{format}</code>)}
                </p>
              )}
              {info.customFormats.length > 0 && (
                <p className='channel-tool-formats'>
                  <span>{t('channels.standaloneTools.customFormats')}</span>
                  {info.customFormats.map((format) => <code key={format}>{format}</code>)}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ChannelToolsPanel({ channel }: { channel: Channel }) {
  return <ChannelToolDetails key={channel.updatedAt} channel={channel} />;
}

export function ChannelToolsCell({ channel }: { channel: Channel }) {
  const { t } = useTranslation();
  const { tools, model } = useChannelTools(channel);
  const uniform = tools.every((tool) => tool.state === tools[0].state) ? tools[0].state : undefined;
  const label = [channel.name, ...(model && tools.some(info => info.source === 'probe') ? [model] : []), ...tools.map((info) => t(toolNames[info.tool]) + ' · ' + t(statusNames[info.state]))].join(' / ');
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type='button' className='channel-tool-trigger' data-testid='channel-row-tools' aria-label={label} title={label}>
          {uniform === 'unknown' || uniform === 'disabled' ? (
            <span data-tool-summary={uniform} className='inline-flex items-center gap-1.5 text-xs text-muted-foreground'>
              {uniform === 'unknown' ? <CircleHelp size={15} aria-hidden /> : <Ban size={15} aria-hidden />}
              {t(statusNames[uniform])}
            </span>
          ) : tools.map((info) => <ToolIcon key={info.tool} info={info} />)}
        </button>
      </PopoverTrigger>
      <PopoverContent className='channel-tool-popover' aria-label={t('channels.standaloneTools.title')}>
        <h2>{channel.name}</h2>
        <ChannelToolsPanel channel={channel} />
      </PopoverContent>
    </Popover>
  );
}
