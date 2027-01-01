import { useLayoutEffect, useRef, useState, type ComponentType, type KeyboardEvent } from 'react';
import { Check, Network, Puzzle, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import type { PluginProvider } from '@/features/plugins/data/plugins';
import { getDefaultBaseURL } from '../data/config_channels';
import type { ChannelType } from '../data/schema';
import { matchesProvider, providerHost } from './channel-editor-state';

type ProviderIcon = ComponentType<{ size?: number; className?: string }>;
type Preset = { key: string; plugin: string; provider: PluginProvider };
type Provider = { key: string; label: string; icon: ProviderIcon; channelTypes: ChannelType[] };
type Entry = {
  key: string;
  name: string;
  detail?: string;
  icon: ProviderIcon;
  disabled?: boolean;
  preset?: Preset;
  aliases: (string | undefined)[];
};

const direct = ['openai', 'anthropic', 'gemini', 'xai', 'deepseek', 'minimax', 'zai', 'xiaomi'];
const gateways = ['openrouter', 'siliconflow', 'zenmux', 'vercel', 'aihubmix', 'nanogpt', 'opencode_go'];
const accounts = ['codex', 'claudecode', 'antigravity', 'xai_subscription', 'github_copilot'];
const aliases: Record<string, string> = {
  gemini: 'Google',
  antigravity: 'Google Gemini OAuth',
  xai_subscription: 'Grok OAuth',
  claudecode: 'Claude Code OAuth Anthropic',
  codex: 'OpenAI Codex OAuth auth.json ChatGPT',
  github_copilot: 'GitHub Copilot OAuth',
  xiaomi: 'xiaomi mimo 小米',
  siliconflow: '硅基流动',
  moonshot: 'Kimi 月之暗面',
  zhipu: 'GLM 智谱',
  zai: 'Z.ai GLM',
  bailian: '阿里云 百炼 Qwen DashScope',
  volcengine: '火山引擎 豆包 Ark',
  doubao: '豆包',
};
const names: Record<string, string> = {
  openai: 'OpenAI', anthropic: 'Claude', xai: 'Grok', claudecode: 'Claude Code', antigravity: 'Gemini OAuth', xai_subscription: 'Grok OAuth',
};

export function providerTitle(key: string, label?: string) {
  return names[key] || label || key;
}

type Props = {
  providers: Provider[];
  presets: Preset[];
  current?: string;
  editing: boolean;
  hasCredentials: boolean;
  onSelect: (key: string) => void;
  onPreset: (preset: Preset) => void;
};

// The creation screen and the in-place switcher use exactly the same
// directory. Search and focus stay local so a keystroke never re-renders
// the credential fields, runs a query or changes the selection.
export function ChannelProviderPicker({ providers, presets, current, editing, hasCredentials, onSelect, onPreset }: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const entries = new Map<string, Entry>(providers.map(({ key, label, icon, channelTypes }): [string, Entry] => {
    const hosts = channelTypes.map((type) => providerHost(getDefaultBaseURL(type)));
    return [key, {
      key, name: providerTitle(key, label), icon, detail: hosts[0],
      aliases: [key, label, aliases[key], ...hosts],
    }];
  }));
  const custom: Entry = {
    key: 'custom', name: t('channels.editor.customGateway'), detail: 'New API · Sub2API',
    icon: Network, aliases: ['custom gateway relay proxy local localhost openai compatible newapi sub2api 自定义 中转 聚合 本地 兼容'],
  };
  const group = (keys: string[]) => keys.flatMap((key) => {
    const entry = entries.get(key);
    entries.delete(key);
    return entry ? [entry] : [];
  });
  const primary = group(direct);
  const relays = group(gateways);
  const signIn = group(accounts);
  const installed = presets.map(({ key, plugin, provider }): Entry => ({
    key, name: provider.name, detail: plugin + ' · ' + provider.protocol, icon: Puzzle,
    preset: { key, plugin, provider }, disabled: hasCredentials,
    aliases: [key, plugin, provider.protocol, providerHost(provider.baseURL)],
  }));
  const groups = [
    { id: 'direct', title: t('channels.editor.providerAPIs'), items: primary },
    { id: 'gateways', title: t('channels.editor.gateways'), items: [custom, ...relays] },
    { id: 'accounts', title: t('channels.editor.accounts'), items: editing ? [] : signIn },
    { id: 'plugins', title: t('channels.pluginProvider.label'), items: installed },
    { id: 'other', title: t('channels.editor.moreServices'), items: [...entries.values()] },
  ].map(({ id, title, items }) => ({
    id, title, items: items.filter((item) => matchesProvider(query, [item.name, item.detail, ...item.aliases])),
  })).filter(({ items }) => items.length);
  const matches = groups.flatMap(({ items }) => items);
  const enabled = matches.filter(({ disabled }) => !disabled);
  const tabStop = enabled.find(({ key }) => key === current) ?? enabled[0];

  useLayoutEffect(() => {
    if (!current || !list.current) return;
    const pane = list.current;
    const selected = pane.querySelector<HTMLElement>('[aria-selected=true]');
    if (!selected) return;
    // Popover sizing is available after the positioner measures its
    // boundary. Center within this list without moving the dialog body.
    const frame = requestAnimationFrame(() => {
      if (selected.isConnected && !search.current?.value) {
        pane.scrollTop = Math.max(0, selected.offsetTop - (pane.clientHeight - selected.clientHeight) / 2);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [current]);

  function choose(item: Entry) {
    if (item.disabled) return;
    if (item.preset) onPreset(item.preset);
    else onSelect(item.key);
  }

  function move(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    const key = event.key;
    const fromSearch = event.target === search.current;
    if (fromSearch && key === 'Enter') {
      event.preventDefault();
      if (matches.length === 1 && enabled.length === 1) choose(enabled[0]);
      return;
    }
    if (fromSearch && key !== 'ArrowDown' && key !== 'ArrowUp') return;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
    const choices = [...(list.current?.querySelectorAll<HTMLButtonElement>('[role=option]:enabled') ?? [])];
    if (!choices.length) return;
    event.preventDefault();
    const index = choices.indexOf(event.target as HTMLButtonElement);
    if (key === 'Home' || (fromSearch && key === 'ArrowDown')) return choices[0].focus();
    if (key === 'End' || fromSearch) return choices[choices.length - 1].focus();
    if (index < 0) return;
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const next = choices[index + (key === 'ArrowLeft' ? -1 : 1)];
      return next?.focus();
    }
    // Keep the same column when the layout moves between one and four
    // columns. A short final row falls back to its last enabled option.
    const active = choices[index];
    const direction = key === 'ArrowUp' ? -1 : 1;
    const candidates = choices.filter((button) => (button.offsetTop - active.offsetTop) * direction > 0);
    const row = direction === 1 ? candidates[0] : candidates[candidates.length - 1];
    if (!row) {
      if (direction === -1) search.current?.focus();
      return;
    }
    const nearest = candidates.filter((button) => button.offsetTop === row.offsetTop)
      .sort((a, b) => Math.abs(a.offsetLeft - active.offsetLeft) - Math.abs(b.offsetLeft - active.offsetLeft))[0];
    nearest.focus();
  }

  return (
    <div className='wivre-provider-directory' onKeyDown={move}>
      <div className='wivre-provider-search'>
        <Search aria-hidden />
        <Input
          ref={search}
          type='search'
          value={query}
          autoComplete='off'
          spellCheck={false}
          data-testid='provider-search'
          placeholder={t('channels.editor.findProvider')}
          aria-label={t('channels.editor.search')}
          onChange={(event) => {
            setQuery(event.target.value);
            if (list.current) list.current.scrollTop = 0;
          }}
        />
      </div>
      <div ref={list} className='wivre-provider-list'>
        {!matches.length ? (
          <div className='wivre-provider-empty'>
            <p role='status'>{t('wivre.noMatch')}</p>
            <button type='button' className='wivre-editor-disclosure' data-testid='provider-custom' onClick={() => choose(custom)}>
              <Network aria-hidden />{custom.name}
            </button>
          </div>
        ) : (
          <div className='wivre-provider-groups' role='listbox' aria-label={t('channels.dialogs.fields.provider.label')}>
            {groups.map(({ id, title, items }) => (
              <div role='group' key={id} aria-label={title} data-provider-group={id}>
                <h4 aria-hidden>{title}</h4>
                {id === 'plugins' && <p className='text-muted-foreground'>{t('channels.pluginProvider.hint')}</p>}
                <div className='wivre-provider-options'>
                  {items.map((entry) => {
                    const Icon = entry.icon;
                    return (
                      <button
                        key={entry.key}
                        type='button'
                        role='option'
                        className='wivre-provider-option'
                        title={[entry.name, entry.detail].filter(Boolean).join(' · ')}
                        data-testid={entry.preset ? undefined : 'provider-' + entry.key}
                        data-preset={entry.preset?.key}
                        disabled={entry.disabled}
                        tabIndex={entry.key === tabStop?.key ? 0 : -1}
                        aria-selected={entry.key === current}
                        onClick={() => choose(entry)}
                      >
                        <Icon size={21} />
                        <span>
                          <strong>{entry.name}</strong>
                          {entry.detail && <small>{entry.detail}</small>}
                        </span>
                        {entry.key === current && <Check className='wivre-provider-selected' aria-hidden />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
