import { useEffect, useRef, useState } from 'react';
import { Activity, CircleDollarSign, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { Channel } from '../data/schema';
import { availableKeySlots, type BillingProvider } from '../data/active-probes';
import { useMeasurement } from '../data/use-probe-job';
import './channel-measurement.css';

type Props = {
  channel: Channel;
  clearAutomatic?: () => void;
  currentValue?: number | null;
  fill?: (count: number, automatic: boolean) => boolean;
};

export function ConcurrencyCheck(props: Props) {
  return <ChannelMeasurement kind='concurrency' {...props} />;
}

export function ChargeCheck({ channel }: { channel: Channel }) {
  return <ChannelMeasurement kind='billing' channel={channel} />;
}

function ChannelMeasurement({ channel, fill, clearAutomatic, currentValue, kind }: Props & { kind: 'concurrency' | 'billing' }) {
  const { t, i18n } = useTranslation();
  const slots = availableKeySlots(channel);
  const { job, permitted, run, active, evidence, cancel } = useMeasurement(channel, kind);
  const prior = active ?? evidence?.input;
  const [keyIndex, setKeyIndex] = useState<number>();
  const [selection, setSelection] = useState<string>();
  const [provider, setProvider] = useState<BillingProvider>();
  const [width, setWidth] = useState<number>();
  const [filled, setFilled] = useState(false);
  const request = useRef<{ before?: string } | null>(null);
  const slot = active?.slot ?? keyIndex ?? prior?.slot ?? slots[0];
  const models = channel.supportedModels;
  const model = [active?.model, selection, prior?.model, channel.defaultTestModel].find(id => !!id && models.includes(id)) ?? models[0];
  const target = active?.kind === 'concurrency' ? active.target : width ?? (prior?.kind === 'concurrency' ? prior.target : 5);
  const relay = active?.kind === 'billing' ? active.provider : provider ?? (prior?.kind === 'billing' ? prior.provider : undefined);
  const match = evidence?.input;
  const result = !active && match && match.slot === slot && match.model === model &&
    (match.kind === 'billing' ? match.provider === relay : match.target === target) ? evidence?.result : undefined;
  const suggested = result?.declared ?? result?.observed;
  const measured = result?.billing;
  const cost = kind === 'billing';

  // A provider declaration can populate an untouched single-key draft.
  // A measured overlap is only evidence, so applying it is always explicit.
  useEffect(() => {
    if (!request.current || !result || !evidence || request.current.before === evidence.measuredAt) return;
    request.current = null;
    if (fill && result.success && result.declared && !result.limited && slots.length === 1) {
      setFilled(fill(result.declared, true));
    }
  }, [result, evidence, slots.length, fill]);

  if (!permitted || !model || !slots.length) return null;

  function changed() {
    request.current = null;
    setFilled(false);
    clearAutomatic?.();
  }

  function begin() {
    if (job || !slots.includes(slot) || !model) return;
    if (kind === 'billing') {
      if (!relay) return;
      run({ kind, model, slot, provider: relay });
    } else {
      changed();
      request.current = { before: evidence?.measuredAt };
      run({ kind, model, slot, target });
    }
  }

  return <section className='channel-measurement' data-testid={'probe-' + kind} aria-busy={!!active}>
    <header>
      {cost ? <CircleDollarSign aria-hidden size={17} /> : <Activity aria-hidden size={17} />}
      <h4>{t(cost ? 'probe.checkCharge' : 'probe.sameKey')}</h4>
      {evidence && result && <time dateTime={evidence.measuredAt}>
        {new Date(evidence.measuredAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}
      </time>}
    </header>
    <div className='channel-measurement-controls'>
      <select className='channel-check-model' aria-label={t('probe.model')} title={model} value={model} disabled={!!active}
        onChange={event => { changed(); setSelection(event.target.value); }}>
        {models.map(id => <option key={id} value={id}>{id}</option>)}
      </select>
      <select aria-label={t('wivre.accessKey')} value={slot} disabled={!!active}
        onChange={event => { changed(); setKeyIndex(Number(event.target.value)); }}>
        {slots.map(index => <option key={index} value={index}>{t('probe.slot', { index: index + 1 })}</option>)}
      </select>
      {cost ? <select aria-label={t('probe.billingSource')} value={relay ?? ''} disabled={!!active}
        onChange={event => { changed(); setProvider(event.target.value as BillingProvider); }}>
        <option value='' disabled>{t('probe.billingSource')}</option>
        <option value='newapi'>New API</option>
        <option value='sub2api'>Sub2API</option>
      </select> : <select aria-label={t('probe.target')} value={target} disabled={!!active}
        onChange={event => { changed(); setWidth(Number(event.target.value)); }}>
        {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{t('probe.parallel', { count: i + 1 })}</option>)}
      </select>}
      <Button type='button' size='sm' variant='outline' disabled={!!job && !active || (!active && cost && !relay)}
        data-testid={'start-' + kind} onClick={active ? cancel : begin}>
        {active && <LoaderCircle className='animate-spin' aria-hidden />}
        {t(active ? 'common.buttons.cancel' : cost ? 'probe.measure' : 'probe.capacity')}
      </Button>
    </div>
    <p>{t(cost ? 'probe.chargeHint' : 'probe.capacityHint', { count: target })}</p>
    {active && <p role='status'>{t('probe.background')}</p>}
    {job && !active && <p role='status'>{t('channels.standaloneTools.busy')}</p>}
    {result && <div className='channel-measurement-result' role='status' data-reason={result.reason} data-success={result.success}>
      {result.declared && <strong>{t('probe.declared', { count: result.declared })}</strong>}
      {!!result.target && <dl>
        <div><dt>{t('probe.succeeded')}</dt><dd>{result.succeeded ?? 0} / {result.target}</dd></div>
        <div><dt>{t('probe.inFlight')}</dt><dd>{result.observed || '—'}</dd></div>
        <div><dt>{t('probe.beforeByte')}</dt><dd>{result.overlap || '—'}</dd></div>
        {!!result.limited && <div><dt>HTTP 429</dt><dd>{result.limited}</dd></div>}
      </dl>}
      {!!result.observed && !result.declared && <p>{t('probe.observed', { count: result.observed })}</p>}
      {result.success && measured && <>
        <strong data-testid='measured-charge'>{measured.amount} {measured.unit === 'quota' ? t('probe.credits') : 'USD'}</strong>
        <p data-source={measured.source}>{t('probe.' + measured.source)}</p>
      </>}
      {result.reason && <p>{t(result.reason === 'target' ? 'probe.targetError' : result.reason === 'model' ? 'probe.modelError' : 'probe.' + result.reason, { defaultValue: t('probe.error') })}
        {result.statusCode && !result.limited ? ' · HTTP ' + result.statusCode : ''}</p>}
      {fill && (filled && currentValue === suggested ? <p>{t('probe.filled')}</p> : !!suggested && result.success &&
        <Button type='button' variant='outline' size='sm' onClick={() => setFilled(fill(suggested, false))}>
          {t('probe.apply', { count: suggested })}
        </Button>)}
    </div>}
  </section>;
}
