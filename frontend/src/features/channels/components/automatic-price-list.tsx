import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { Channel } from '../data/schema';
import { groupLabel, quoteFailure, requestChannelPrices, type PriceGroup } from '../data/channel-price-quote';
import {
  providerPriceDrafts, quoteReasonText, referencePriceDraft, validQuoteRate,
  type PriceDraft, type QuoteReason,
} from '../data/provider-prices';
import { useProbeSelection } from '../data/use-probe-selection';
import { type PriceLink, useAutomaticPrices } from '../data/automatic-prices';

export function AutomaticPriceList({ channel, overrides, currency, confirmedRate, onDraft }: {
  channel: Channel;
  overrides: Set<string>;
  currency?: string;
  confirmedRate: string;
  onDraft: (rows: PriceDraft[], skipped?: QuoteReason, exchange?: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const references = useAutomaticPrices(channel.id);
  const { slots, slot, setSlot, selected } = useProbeSelection(channel);
  const [query, setQuery] = useState('');
  const [rate, setRate] = useState(confirmedRate);
  const active = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<{
    model?: string;
    reason: QuoteReason | 'checking';
    groups?: PriceGroup[];
    selected?: string;
    agreed?: PriceDraft[];
  }>();
  useEffect(() => () => active.current?.abort(), []);
  const checking = status?.reason === 'checking';
  const needsConversion = Boolean(currency && currency !== 'USD');
  const normalizeRate = (raw: string) => ['fr', 'es', 'ru'].includes(i18n.language) ? raw.replace(',', '.') : raw;
  const exchange = currency === 'USD' ? '1' : normalizeRate(rate);
  const canQuote = !checking && !!currency && validQuoteRate(exchange);

  // When the model column is hidden only the links query has the IDs. If it
  // fails, the row's saved IDs still allow an independent provider lookup.
  const links = references.data ?? [...new Set(channel.supportedModels)].filter(Boolean).map<PriceLink>(modelID => ({
    modelID, referenceModel: '', provider: '', contextThresholds: [], price: null, source: 'unmatched',
  }));
  const linked = links.filter(row => row.price && !overrides.has(row.modelID)).length;
  const pending = links.filter(row => !row.price && !overrides.has(row.modelID)).length;
  const filter = links.length > 8 ? query.trim().toLowerCase() : '';
  const filtered = filter ? links.filter(row => [row.modelID, row.referenceModel, row.provider]
    .some(value => value?.toLowerCase().includes(filter))) : links;
  const visible = selected ? [...filtered].sort((a, b) => Number(b.modelID === selected) - Number(a.modelID === selected)) : filtered;
  const missing = visible.map(link => link.modelID).filter(id => !overrides.has(id));
  const quote = async (model?: string, group?: PriceGroup) => {
    if (!canQuote || active.current || !missing.length) return;
    const ids = model ? [model] : missing;
    const controller = new AbortController();
    active.current = controller;
    setStatus({ model, reason: 'checking' });
    try {
      const result = await requestChannelPrices(channel, ids, controller.signal, group?.id, slot);
      if (controller.signal.aborted) return;
      const rows = providerPriceDrafts(ids, result.models, overrides, exchange);
      const reason = result.reason ?? 'no_match';
      // Never infer the key's group or choose a cheaper group by position.
      // Offer a partial import for unambiguous models without another request.
      if (result.groups?.length && (!group || !rows.length)) {
        setStatus({ model, reason, groups: result.groups, agreed: rows });
        return;
      }
      if (group && rows.length) {
        if (result.group?.id !== group.id) {
          setStatus({ model, reason: 'changed' });
          return;
        }
        for (const row of rows) row.priceGroup = groupLabel(result.group);
      }
      if (!rows.length) {
        setStatus({ model, reason });
        return;
      }
      setStatus(undefined);
      onDraft(rows, rows.length < ids.length ? reason : undefined, needsConversion ? exchange : undefined);
    } catch (error) {
      if (!controller.signal.aborted) setStatus({ model, reason: quoteFailure(error) });
    } finally {
      active.current = null;
    }
  };

  const feedback = (model?: string) => {
    if (!status || status.model !== model || status.reason === 'checking') return null;
    const groups = status.groups;
    const choice = groups?.find(group => group.id === status.selected);
    const agreed = status.agreed;
    return (
      <div className='min-w-0 basis-full text-sm [overflow-wrap:anywhere]'>
        <p role='status' data-testid='quote-status' data-reason={status.reason}>
          {t(groups?.length ? 'probe.groupHint' : quoteReasonText[status.reason])}
        </p>
        {!!groups?.length && (
          <div className='mt-2 flex min-w-0 flex-wrap items-center gap-2'>
            <select data-testid='quote-group' aria-label={t('probe.chooseGroup')}
              className='border-input bg-background min-h-10 min-w-0 max-w-full flex-1 basis-48 rounded-lg border px-2'
              value={status.selected ?? ''} onChange={event => setStatus({ ...status, selected: event.target.value })}>
              <option value='' disabled>{t('probe.chooseGroup')}</option>
              {groups.map(group => <option key={group.id} value={group.id}>{groupLabel(group)}</option>)}
            </select>
            <Button type='button' variant='outline' data-testid='quote-apply-group' className='h-auto min-h-10 whitespace-normal'
              disabled={!choice || !canQuote} onClick={() => void quote(model, choice)}>
              {t('probe.requestGroup')}
            </Button>
            {!!agreed?.length && <Button type='button' variant='ghost' className='h-auto min-h-10 whitespace-normal'
              data-testid='quote-no-group' onClick={() => onDraft(agreed, 'ambiguous', needsConversion ? exchange : undefined)}>
              {t('probe.agreedOnly', { count: agreed.length })}
            </Button>}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className='min-h-0 flex-auto overflow-y-auto px-1 pb-1' data-testid='price-links' aria-label={t('price.auto.title')}>
      {references.isPending ? <p role='status'>{t('common.loading')}</p> : references.isError ? (
        <div role='alert'>
          {t('price.auto.failed')} <Button type='button' variant='outline' onClick={() => void references.refetch()}>{t('common.buttons.retry')}</Button>
        </div>
      ) : <p className='text-sm font-medium'>{t('price.auto.summary', { linked, pending })}</p>}
      <p className='mt-1 mb-3 text-sm text-muted-foreground'>{t('price.auto.help')}</p>
      <div className='mb-3 flex flex-wrap items-center gap-2 rounded-xl border p-3'>
        <p className='text-muted-foreground min-w-0 flex-1 basis-60 text-xs'>
          {t(!currency ? 'probe.currencyUnknown' : currency === 'USD' ? 'probe.quoteHelp' : 'probe.priceCurrency')}
        </p>
        {slots.length > 1 && <label className='grid min-w-0 gap-1 text-xs'>
          {t('wivre.accessKey')}
          <select className='border-input bg-background min-h-10 min-w-0 rounded-lg border px-2' data-testid='quote-key' value={slot}
            disabled={checking} onChange={event => { setStatus(undefined); setSlot(Number(event.target.value)); }}>
            {slots.map(index => <option key={index} value={index}>{t('probe.slot', { index: index + 1 })}</option>)}
          </select>
        </label>}
        {needsConversion && (
          <label className='inline-flex min-w-0 items-center gap-2 text-sm'>
            <span>1 USD =</span>
            <Input type='text' inputMode='decimal' autoComplete='off' maxLength={32} disabled={checking}
              className='w-28' aria-label={t('price.apply.exchangeRate')} data-testid='quote-exchange-rate'
              value={rate}
              onChange={event => { setRate(event.target.value.trim()); setStatus(undefined); }} />
            <span>{currency}</span>
          </label>
        )}
        <Button type='button' variant='outline' data-testid='probe-price' className='h-auto min-h-10 max-w-full whitespace-normal'
          disabled={!canQuote || !missing.length} onClick={() => void quote()}>
          {t(checking && !status?.model ? 'sources.checking' : 'probe.price')}
        </Button>
        {feedback()}
      </div>
      {links.length > 8 && <Input type='search' value={query} disabled={checking}
        onChange={event => { setQuery(event.target.value); setStatus(undefined); }}
        placeholder={t('price.find')} aria-label={t('price.find')} className='mb-2' />}
      {references.isSuccess && visible.length === 0 && (
        <p role='status' className='py-4 text-sm text-muted-foreground'>{t(filter ? 'price.noResult' : 'price.noModels')}</p>
      )}
      <ul className='divide-y'>
        {visible.map(link => {
          const custom = overrides.has(link.modelID);
          const draft = currency && !custom ? referencePriceDraft(link) : { modelId: link.modelID, price: null };
          const action = draft.price ? 'probe.useReference' : 'probe.enterManually';
          const source = custom ? 'override' : link.source;
          const rate = (code: string) => {
            const unit = link.price?.items.find(item => item.itemCode === code)?.pricing.usagePerUnit;
            if (unit == null) return null;
            if (!currency) return '…';
            return t('currencies.format', {
              val: Number(unit), currency, locale: i18n.language, minimumFractionDigits: 0, maximumFractionDigits: 12,
            });
          };
          const cached = rate('prompt_cached_tokens');
          const write = rate('prompt_write_cached_tokens');
          return (
            <li key={link.modelID} data-source={source} data-selected={selected === link.modelID}
              className='flex flex-wrap items-center gap-2 py-3 data-[selected=true]:bg-accent/50 data-[selected=true]:px-2'>
              <div className='min-w-0 flex-1 basis-48'>
                <strong className='block text-sm font-semibold [overflow-wrap:anywhere]'>{link.modelID}</strong>
                <div className='text-sm text-muted-foreground [overflow-wrap:anywhere]'>
                  {(custom || references.data) && t('price.auto.' + source)}
                  {!custom && link.provider && ' · ' + link.provider}
                  {!custom && link.referenceModel && link.modelID !== link.referenceModel && ' / ' + link.referenceModel}
                </div>
              </div>
              {!custom && link.price && (
                <div className='min-w-0 flex-1 basis-52 text-sm tabular-nums'>
                  {t('price.auto.unit', { input: rate('prompt_tokens') ?? '—', output: rate('completion_tokens') ?? '—' })}
                  {(cached || write) && <p className='text-xs text-muted-foreground'>
                    {[cached && t('price.auto.read', { value: cached }), write && t('price.auto.write', { value: write })].filter(Boolean).join(' · ')}
                  </p>}
                  {(source === 'peak' || source === 'offPeak') && <p className='text-xs text-muted-foreground'>{t('price.auto.changes')}</p>}
                  {link.contextThresholds.length > 0 && <p className='text-xs text-muted-foreground'>
                    {t('price.auto.context', { sizes: link.contextThresholds.map(value => value.toLocaleString(i18n.language)).join(' / ') })}
                  </p>}
                </div>
              )}
              {!custom && currency && <Button type='button' variant='ghost' size='sm' className='h-auto min-h-10 max-w-full whitespace-normal'
                disabled={!canQuote} aria-label={t('probe.price') + ' · ' + link.modelID} onClick={() => void quote(link.modelID)}>
                {t(checking && status?.model === link.modelID ? 'sources.checking' : 'probe.price')}
              </Button>}
              {!custom && <Button type='button' variant='outline' size='sm' className='h-auto min-h-10 max-w-full whitespace-normal'
                data-testid={draft.price ? 'quote-reference' : 'quote-manual'}
                aria-label={t(action) + ' · ' + link.modelID} onClick={() => onDraft([draft])}>
                {t(action)}
              </Button>}
              {feedback(link.modelID)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
