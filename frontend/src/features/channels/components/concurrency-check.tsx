import { useId, useState } from 'react';
import { Activity, CircleDollarSign, LoaderCircle, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { Channel } from '../data/schema';
import { applicableLimit, type BillingProvider, type ProbeResult } from '../data/probe-evidence';
import { useMeasurement } from '../data/use-probe-job';
import { useProbeSelection } from '../data/use-probe-selection';
import { ChargeBreakdown, SavedRates } from './charge-breakdown';
import './channel-measurement.css';

type Props = {
  channel: Channel;
  locked?: boolean;
  currentValue?: number | null;
  fill?: (count: number) => void;
  onPrices?: () => void;
};

export function ConcurrencyCheck(props: Props) {
  return <ChannelMeasurement kind='concurrency' {...props} />;
}

export function ChargeCheck(props: Pick<Props, 'channel' | 'onPrices' | 'locked'>) {
  return <ChannelMeasurement kind='billing' {...props} />;
}

function ConcurrencyEvidence({ result }: { result: ProbeResult }) {
  const { t } = useTranslation();
  if (!result.target || !result.requests && !result.succeeded && !result.declared) return null;
  return (
    <>
      <dl className='probe-totals'>
        <div><dt>{t('probe.review.limit')}</dt><dd data-testid='declared-limit'>{result.declared || '—'}</dd></div>
        <div><dt>{t('probe.review.measured')}</dt><dd data-testid='stream-overlap'>{result.measured || '—'}</dd></div>
        <div><dt>{t('probe.succeeded')}</dt><dd>{result.succeeded ?? 0} / {result.target}</dd></div>
      </dl>
      {!!result.limited && <p data-testid='limited-count'>HTTP 429 · {t('probe.review.limited', { count: result.limited })}</p>}
      {result.queued && <p data-testid='queue-detected'>{t('probe.review.queued')}</p>}
      {!result.declared && <p data-testid='unknown-limit'>{t('probe.review.unknown')}</p>}
      {!!(result.observed || result.overlap) && <details className='probe-diagnostics'>
        <summary>{t('probe.review.client')}</summary>
        <p>{t('probe.inFlight')} · {result.observed || '—'}　{t('probe.beforeByte')} · {result.overlap || '—'}</p>
        <p>{t('probe.review.timing')}</p>
      </details>}
    </>
  );
}

function ProbeFeedback({ result }: { result: ProbeResult }) {
  const { t } = useTranslation();
  const { reason, statusCode } = result;
  if (statusCode === 401 || statusCode === 403) return <p role='alert'>HTTP {statusCode} · {t('probe.review.auth')}</p>;
  if (!reason || reason === 'queued' || reason === 'timing') return null;
  if (reason === 'concurrency_unknown') {
    return result.declared ? <p>{t('probe.timing')}</p> : null;
  }
  const label = reason === 'target' ? 'probe.targetError' : reason === 'model' ? 'probe.modelError' : 'probe.' + reason;
  return <p role='status'>{t(label, { defaultValue: t('probe.error') })}
    {statusCode && statusCode >= 300 && !result.limited ? ' · HTTP ' + statusCode : ''}</p>;
}

function ChannelMeasurement({ channel, fill, currentValue, kind, onPrices, locked }: Props & { kind: 'concurrency' | 'billing' }) {
  const { t, i18n } = useTranslation();
  const hint = useId();
  const inputs = useProbeSelection(channel);
  const { job, permitted, run, active, evidence, cancel } = useMeasurement(channel, kind);
  const prior = active ?? evidence?.input;
  const [provider, setProvider] = useState<BillingProvider>();
  const [width, setWidth] = useState<number>();
  const [filled, setFilled] = useState(false);
  const { models, slots, formats } = inputs;
  const slot = active?.slot ?? inputs.slot;
  const model = active?.model ?? inputs.model;
  const apiFormat = active?.apiFormat ?? inputs.apiFormat;
  const target = active?.kind === 'concurrency' ? active.target : width ?? (prior?.kind === 'concurrency' ? prior.target : 5);
  const relay = active?.kind === 'billing' ? active.provider : provider ?? (prior?.kind === 'billing' ? prior.provider : 'auto');
  const match = evidence?.input;
  const result = !active && match && match.slot === slot && match.model === model && match.apiFormat === apiFormat &&
    (match.kind === 'billing' ? match.provider === relay : match.target === target) ? evidence?.result : undefined;
  const declared = result ? applicableLimit(result) : undefined;
  const cost = kind === 'billing';
  const local = cost && relay === 'local';
  const busy = !!job || !!locked;

  if (!permitted || !slots.length) return null;
  if (!model) return <p>{t('channels.standaloneTools.noModels')}</p>;

  function begin() {
    if (busy || !slots.includes(slot) || !model) return;
    setFilled(false);
    if (kind === 'billing') run({ kind, model, slot, provider: relay, apiFormat });
    else run({ kind, model, slot, target, apiFormat });
  }

  const mode = local ? t('probe.review.local') : relay === 'auto' ? t('probe.review.auto') : relay === 'newapi' ? 'New API' : 'Sub2API';
  return (
    <section className='channel-measurement' data-testid={'probe-' + kind} aria-busy={!!active}>
      <header>
        {cost ? <CircleDollarSign aria-hidden size={18} /> : <Activity aria-hidden size={18} />}
        <h4>{t(cost ? 'probe.checkCharge' : 'probe.sameKey')}</h4>
        {evidence && result && <time dateTime={evidence.measuredAt}>
          {new Date(evidence.measuredAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}
        </time>}
      </header>
      <div className='channel-measurement-controls' data-cost={cost}>
        <label>{t('probe.model')}
          <select className='channel-check-model' aria-label={t('probe.model')} title={model} value={model} disabled={busy}
            onChange={event => { setFilled(false); inputs.setModel(event.target.value); }}>
            {models.map(id => <option key={id} value={id}>{id}</option>)}
          </select>
        </label>
        <label>{t('wivre.accessKey')}
          <select data-testid='probe-key' aria-label={t('wivre.accessKey')} value={slot} disabled={busy}
            onChange={event => { setFilled(false); inputs.setSlot(Number(event.target.value)); }}>
            {slots.map(index => <option key={index} value={index}>{t('probe.slot', { index: index + 1 })}</option>)}
          </select>
        </label>
        {!cost && <label>{t('probe.target')}
          <select aria-label={t('probe.target')} value={target} disabled={busy}
            onChange={event => { setFilled(false); setWidth(Number(event.target.value)); }}>
            {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{t('probe.parallel', { count: i + 1 })}</option>)}
          </select>
        </label>}
      </div>
      {(cost || formats.length > 1) && (
        <details className='probe-options'>
          <summary data-testid='probe-options'>
            {cost && mode}
            {cost && formats.length > 1 && ' · '}
            {formats.length > 1 && (apiFormat || t('probe.review.autoRoute'))}
          </summary>
          <div>
            {cost && <label>{t('probe.billingSource')}
              <select aria-label={t('probe.billingSource')} value={relay} disabled={busy}
                onChange={event => setProvider(event.target.value as BillingProvider)}>
                <option value='auto'>{t('probe.review.auto')}</option>
                <option value='local'>{t('probe.review.local')}</option>
                <option value='newapi'>New API</option>
                <option value='sub2api'>Sub2API</option>
              </select>
            </label>}
            {formats.length > 1 && <label>{t('channels.endpoints.apiFormat')}
              <select data-testid='probe-api-format' value={apiFormat ?? ''} disabled={busy}
                onChange={event => { setFilled(false); inputs.setFormat(event.target.value); }}>
                <option value=''>{t('probe.review.autoRoute')}</option>
                {formats.map(format => <option key={format} value={format}>{format}</option>)}
              </select>
            </label>}
          </div>
        </details>
      )}
      {cost && !result?.usage && !active && <SavedRates channelID={channel.id} model={model} />}
      <div className='probe-action'>
        <p id={hint}>{t(cost ? local ? 'probe.review.localHint' : 'probe.review.chargeHint' : 'probe.review.capacityHint', { count: target })}</p>
        <Button type='button' size='sm' variant={active ? 'outline' : 'default'} disabled={busy && !active}
          aria-describedby={hint} data-testid={'start-' + kind} onClick={active ? cancel : begin}>
          {active && <LoaderCircle className='animate-spin' aria-hidden />}
          {t(active ? 'common.buttons.cancel' : cost ? local ? 'probe.review.runLocal' : 'probe.measure' : 'probe.capacity')}
        </Button>
      </div>
      {active && <p role='status'>{t('probe.background')}</p>}
      {job && !active && <p role='status'>{t('channels.standaloneTools.busy')}</p>}
      {result && <div className='channel-measurement-result' aria-live='polite' data-reason={result.reason} data-success={result.success}>
        {result.apiFormat && <p>{t('channels.endpoints.apiFormat')} · <code>{result.apiFormat}</code></p>}
        <ProbeFeedback result={result} />
        {cost ? <ChargeBreakdown result={result} local={local} /> : <ConcurrencyEvidence result={result} />}
        {!local && cost && (result.reason === 'billing_unavailable' || result.reason === 'configuration') && !result.requests && <Button type='button'
          variant='outline' size='sm' data-testid='switch-to-local' disabled={busy} onClick={() => setProvider('local')}>
          {t('probe.review.switchLocal')}
        </Button>}
        {!cost && fill && !!declared && (filled && currentValue === declared ? <p>{t('probe.filled')}</p>
          : currentValue !== declared && <Button type='button' variant='outline' size='sm' disabled={busy} data-testid='apply-declared'
            onClick={() => { fill(declared); setFilled(true); }}>
            {t('probe.apply', { count: declared })}
          </Button>)}
      </div>}
      {cost && onPrices && <button type='button' className='probe-price-link' disabled={busy} data-testid='review-prices'
        onClick={() => { if (inputs.selected !== model) inputs.setModel(model); onPrices(); }}>
        {t('probe.review.prices')}<ChevronRight size={15} aria-hidden />
      </button>}
    </section>
  );
}
