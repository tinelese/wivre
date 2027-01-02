import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowRight, Cable, ChevronRight, ListChecks, Network, Route, Shapes } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { useProbeJob } from '../data/use-probe-job';
import { availableKeySlots } from '../data/active-probes';
import type { Channel } from '../data/schema';
import { ChannelToolsPanel } from './channel-tools';
import { ChargeCheck, ConcurrencyCheck } from './concurrency-check';
import type { ChannelEditorSectionName } from './channel-editor-sections';

const sections = [
  ['connect', Cable, 'channels.editor.tabConnect'],
  ['routing', Route, 'channels.editor.tabRouting'],
  ['models', Shapes, 'channels.editor.tabModels'],
  ['transport', Network, 'channels.editor.tabTransport'],
  ['checks', ListChecks, 'channels.editor.tabChecks'],
] as const;

export type EditorTab = typeof sections[number][0];
export type EditorDestination = 'price' | 'overrides' | 'availability' | 'test' | 'testHistory' | 'endpoints' | 'checks';

export function editorTabFor(section: ChannelEditorSectionName): EditorTab {
  switch (section) {
    case 'connection':
    case 'models':
      return 'connect';
    case 'routing':
    case 'quota':
    case 'limits':
      return 'routing';
    case 'runtime':
    case 'reliability':
      return 'transport';
    case 'aliases':
    case 'transforms':
      return 'models';
  }
}

type EditorTabsProps = { value: EditorTab; onChange: (next: EditorTab) => void };

export function EditorTabs({ value, onChange }: EditorTabsProps) {
  const { t } = useTranslation();

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const count = sections.length;
    let next: number;
    switch (event.key) {
      case 'Home': next = 0; break;
      case 'End': next = count - 1; break;
      case 'ArrowRight': next = (index + 1) % count; break;
      case 'ArrowLeft': next = (index + count - 1) % count; break;
      default: return;
    }
    event.preventDefault();
    const tab = sections[next][0];
    onChange(tab);
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>('#editor-tab-' + tab)?.focus();
  }

  return (
    <div role='tablist' className='wivre-editor-tabs' aria-label={t('channels.editor.sections')}>
      {sections.map(([tab, Icon, label], index) => (
        <button type='button' key={tab} id={'editor-tab-' + tab} role='tab'
          aria-controls={'editor-page-' + tab} aria-selected={tab === value} tabIndex={tab === value ? 0 : -1}
          data-testid={'channel-editor-' + tab} onClick={() => onChange(tab)} onKeyDown={event => navigate(event, index)}>
          <Icon size={16} aria-hidden /><span>{t(label)}</span>
        </button>
      ))}
    </div>
  );
}

export function EditorPage({ name, active, children }: { name: EditorTab; active: EditorTab; children: ReactNode }) {
  const [keepChecks, setKeepChecks] = useState(false);
  useEffect(() => {
    if (name === 'checks' && active === name) setKeepChecks(true);
  }, [name, active]);
  return (
    <div role='tabpanel' id={'editor-page-' + name} aria-labelledby={'editor-tab-' + name}
      className='wivre-editor-main' hidden={name !== active}>
      {/* Mount checks on first visit and keep the user's selected request count and key. */}
      {(name === 'connect' || name === active || keepChecks) && children}
    </div>
  );
}

const destinations = {
  price: 'channels.actions.modelPrice',
  overrides: 'channels.dialogs.settings.overrides.title',
  availability: 'channels.dialogs.availability.title',
  test: 'channels.actions.test',
  testHistory: 'channels.actions.testHistory',
  endpoints: 'channels.endpoints.title',
  checks: 'probe.discovery',
} as const;

type EditorLinksProps = {
  destinations: EditorDestination[];
  onOpen: (name: EditorDestination) => void;
};

export function EditorLinks({ destinations: names, onOpen }: EditorLinksProps) {
  const { t } = useTranslation();
  return (
    <div className='wivre-editor-links'>
      {names.map(name => (
        <button type='button' key={name} onClick={() => onOpen(name)} data-testid={'editor-open-' + name}>
          {t(destinations[name])}<ChevronRight size={15} aria-hidden />
        </button>
      ))}
    </div>
  );
}

interface EditorChecksProps {
  channel?: Channel;
  changed: boolean;
  saving: boolean;
  onConnect: () => void;
  onOpen: EditorLinksProps['onOpen'];
  onSave: () => void;
  limit: number | null;
  onFill: (value: number) => void;
}

export function EditorChecks({ channel, changed, saving, onConnect, onOpen, onSave, limit, onFill }: EditorChecksProps) {
  const { t } = useTranslation();
  if (!channel || changed) {
    return (
      <div className='wivre-editor-verify-draft' data-testid='editor-save-first'>
        <ListChecks size={26} aria-hidden />
        <h3>{t('probe.discovery')}</h3>
        <p>{t(channel ? 'channels.editor.verifyDirty' : 'channels.editor.verifyNew')}</p>
        <div>
          <Button type='button' variant='outline' onClick={onConnect}>{t('channels.editor.tabConnect')}</Button>
          <Button type='button' onClick={onSave} disabled={saving} data-testid='editor-save-verify'>
            {t('channels.editor.saveVerify')}<ArrowRight size={15} aria-hidden />
          </Button>
        </div>
      </div>
    );
  }

  return <SavedChecks channel={channel} saving={saving} limit={limit} onFill={onFill} onOpen={onOpen} />;
}

function SavedChecks({ channel, saving, limit, onFill, onOpen }: Pick<EditorChecksProps, 'saving' | 'limit' | 'onFill' | 'onOpen'> & { channel: Channel }) {
  const { t } = useTranslation();
  const { job } = useProbeJob(channel);
  const running = job?.kind === 'protocols' ? 'tools' : job?.kind;
  const [pane, setPane] = useState<string>(running ?? 'billing');
  const available = availableKeySlots(channel).length > 0;
  const selected = available ? pane : 'tools';
  const links: EditorDestination[] = [];
  if (selected !== 'billing') links.push('price');
  if (channel.type !== 'xai_subscription') links.push('endpoints');
  links.push('test', 'testHistory');
  return (
    <div id='channel-panel-measurements'>
      <Tabs className='probe-workspace' value={selected} onValueChange={setPane}>
        {available && (
          <TabsList aria-label={t('channels.editor.tabChecks')}>
            <TabsTrigger value='billing' data-testid='checks-billing'>{t('probe.review.costTab')}{running === 'billing' && '…'}</TabsTrigger>
            <TabsTrigger value='concurrency' data-testid='checks-concurrency'>{t('probe.review.parallelTab')}{running === 'concurrency' && '…'}</TabsTrigger>
            <TabsTrigger value='tools' data-testid='checks-tools'>{t('probe.discovery')}{running === 'tools' && '…'}</TabsTrigger>
          </TabsList>
        )}
        {available && (
          <>
            <TabsContent value='billing'>
              <ChargeCheck channel={channel} locked={saving} onPrices={() => onOpen('price')} />
            </TabsContent>
            <TabsContent value='concurrency' forceMount hidden={selected !== 'concurrency'}>
              <ConcurrencyCheck channel={channel} locked={saving} currentValue={limit} fill={onFill} />
            </TabsContent>
          </>
        )}
        <TabsContent value='tools' forceMount hidden={selected !== 'tools'}>
          <ChannelToolsPanel channel={channel} locked={saving} />
          {!available && <p className='text-muted-foreground mt-2 text-sm'>{t('channels.editor.noMeasurementKey')}</p>}
        </TabsContent>
      </Tabs>
      <EditorLinks destinations={links} onOpen={onOpen} />
    </div>
  );
}
