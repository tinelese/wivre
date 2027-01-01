import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { validQuoteRate } from '../data/provider-prices';
import { type PriceLink, useAutomaticPrices } from '../data/automatic-prices';

export function AutomaticPriceList({ channel, overrides, currency, onQuote, checking, onCustomize }: {
  channel: string;
  overrides: Set<string>;
  currency?: string;
  onQuote: (models: string[], exchange: string) => void;
  checking: boolean;
  onCustomize: (link: PriceLink) => void;
}) {
  const { t, i18n } = useTranslation();
  const references = useAutomaticPrices(channel);
  const [query, setQuery] = useState('');
  const [rate, setRate] = useState({ currency, value: '' });
  const needsConversion = Boolean(currency && currency !== 'USD');
  const normalizeRate = (raw: string) => ['fr', 'es', 'ru'].includes(i18n.language) ? raw.replace(',', '.') : raw;
  const exchange = currency === 'USD' ? '1' : rate.currency === currency ? normalizeRate(rate.value) : '';
  const canQuote = !checking && !!currency && validQuoteRate(exchange);
  if (references.isPending) return <p role='status'>{t('common.loading')}</p>;
  if (references.isError) return <div role='alert'>
    {t('price.auto.failed')} <Button type='button' variant='outline' onClick={() => void references.refetch()}>{t('common.buttons.retry')}</Button>
  </div>;

  const links = references.data;
  const linked = links.filter(row => row.price && !overrides.has(row.modelID)).length;
  const pending = links.filter(row => !row.price && !overrides.has(row.modelID)).length;
  const filter = links.length > 8 ? query.trim().toLowerCase() : '';
  const visible = filter ? links.filter(row => [row.modelID, row.referenceModel, row.provider]
    .some(value => value?.toLowerCase().includes(filter))) : links;
  return (
    <section className='min-h-0 flex-1 overflow-y-auto pr-1' data-testid='price-links' aria-label={t('price.auto.title')}>
      <p className='text-sm font-medium'>{t('price.auto.summary', { linked, pending })}</p>
      <p className='mt-1 mb-3 text-sm text-muted-foreground'>{t('price.auto.help')}</p>
      <div className='mb-3 flex flex-wrap items-center gap-2 rounded-xl border p-3'>
        <p className='text-muted-foreground min-w-0 flex-1 basis-60 text-xs'>
          {t(!currency ? 'probe.currencyUnknown' : currency === 'USD' ? 'probe.priceHint' : 'probe.priceCurrency')}
        </p>
        {needsConversion && (
          <label className='inline-flex min-w-0 items-center gap-2 text-sm'>
            <span>1 USD =</span>
            <Input type='text' inputMode='decimal' autoComplete='off' maxLength={32} disabled={checking}
              className='w-28' aria-label={t('price.apply.exchangeRate')} data-testid='quote-exchange-rate'
              value={rate.currency === currency ? rate.value : ''}
              onChange={event => setRate({ currency, value: event.target.value.trim() })} />
            <span>{currency}</span>
          </label>
        )}
        <Button type='button' variant='outline' data-testid='probe-price'
          disabled={!canQuote || !visible.some(link => !overrides.has(link.modelID))}
          onClick={() => onQuote(visible.map(link => link.modelID), exchange)}>
          {t(checking ? 'sources.checking' : 'probe.price')}
        </Button>
      </div>
      {links.length > 8 && <Input type='search' value={query} onChange={event => setQuery(event.target.value)}
        placeholder={t('price.find')} aria-label={t('price.find')} className='mb-2' />}
      {visible.length === 0 && <p role='status' className='py-4 text-sm text-muted-foreground'>{t(filter ? 'price.noResult' : 'price.noModels')}</p>}
      <ul className='divide-y'>
        {visible.map(link => {
          const custom = overrides.has(link.modelID);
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
            <li key={link.modelID} data-source={source} className='flex flex-wrap items-center gap-2 py-3'>
              <div className='min-w-0 flex-1 basis-48'>
                <strong className='block text-sm font-semibold [overflow-wrap:anywhere]'>{link.modelID}</strong>
                <div className='text-sm text-muted-foreground [overflow-wrap:anywhere]'>
                  {t('price.auto.' + source)}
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
              {!custom && currency && <Button type='button' variant='ghost' size='sm' className='min-h-10'
                disabled={!canQuote} aria-label={t('probe.price') + ' · ' + link.modelID} onClick={() => onQuote([link.modelID], exchange)}>
                {t('probe.price')}
              </Button>}
              {!custom && <Button type='button' variant='outline' size='sm' className='min-h-10'
                aria-label={t('price.auto.customize') + ' · ' + link.modelID} onClick={() => onCustomize(link)}>
                {t('price.auto.customize')}
              </Button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
