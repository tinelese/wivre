import { useTranslation } from 'react-i18next';
import { useGeneralSettings } from '@/features/system/data/system';
import { useAutomaticPrices } from '../data/automatic-prices';
import { useChannelModelPrices } from '../data/channels';
import { costComparison, previewRates, tokenRows, type ProbeResult } from '../data/probe-evidence';

function useCostFormat() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'zh' ? 'zh-CN' : i18n.language;
  return (raw?: string, unit?: string) => {
    if (raw == null || raw === '' || !Number.isFinite(Number(raw))) return '—';
    if (unit === 'quota') return raw + ' ' + t('probe.credits');
    if (!unit || !/^[A-Z]{3}$/.test(unit)) return raw + ' · ' + t('probe.review.unknownUnit');
    // Preserve tiny charges: never print a rounded zero for a positive amount.
    const digits = raw.split('.')[1]?.length ?? 0;
    if (digits > 12 || /e/i.test(raw) || raw.replace(/[^0-9]/g, '').length > 15) return raw + ' ' + unit;
    return t('currencies.format', { val: Number(raw), currency: unit, locale, minimumFractionDigits: 0, maximumFractionDigits: 12 });
  };
}

// This preview only reads saved prices and bundled references. A probe
// result always uses the server's snapshot, even if prices change later.
export function SavedRates({ channelID, model }: { channelID: string; model: string }) {
  const { t } = useTranslation();
  const format = useCostFormat();
  const { data: settings } = useGeneralSettings();
  const prices = useChannelModelPrices(channelID);
  const override = prices.data?.find(price => price.modelID === model);
  const references = useAutomaticPrices(prices.isSuccess && !override ? channelID : undefined);
  const link = references.data?.find(row => row.modelID === model);
  if (prices.isPending || (!override && prices.isSuccess && references.isPending)) return <p role='status'>{t('common.loading')}</p>;
  if (prices.isError || !override && references.isError) return <p role='alert'>{t('price.auto.failed')}</p>;
  const price = override?.price ?? link?.price;
  if (!price) return <p data-testid='no-local-rate'>{t('probe.review.unpriced')}</p>;
  const currency = settings?.currencyCode;
  const rows = previewRates(price);
  const source = override ? 'override' : link?.source;
  const varied = price.schedule?.overrides?.length || link?.contextThresholds.length || price.items.some(item =>
    item.pricing.mode !== 'usage_per_unit' || !!item.promptWriteCacheVariants?.length);
  return (
    <div className='probe-rates' data-testid='local-rate-preview'>
      <p>{t('probe.review.rate')} · {source && t('price.auto.' + source)} {currency && ' · ' + currency}</p>
      <dl>
        {rows.map(row => <div key={row.itemCode}>
          <dt>{t(row.label)}</dt>
          <dd>{currency ? format(row.rate, currency) : '—'}</dd>
        </div>)}
      </dl>
      {!!varied && <p>{t('probe.review.complex')}</p>}
    </div>
  );
}

const billingNotes = {
  newapi_log: 'probe.newapi_log',
  newapi_window: 'probe.review.window',
  sub2api_window: 'probe.sub2api_window',
  usage_window: 'probe.review.window',
};

export function ChargeBreakdown({ result, local }: { result: ProbeResult; local: boolean }) {
  const { t, i18n } = useTranslation();
  const format = useCostFormat();
  const { ledger, exact, difference } = costComparison(result);
  const { usage, expectedCost, expectedUnit, priceSource, priceReason, costItems } = result;
  const compare = !local && !!ledger;
  const unit = expectedUnit;
  if (!usage && !ledger && !priceReason && expectedCost == null) return null;
  return (
    <>
      <dl className='probe-totals'>
        <div>
          <dt>{t('probe.review.expected')}</dt>
          <dd data-testid='gateway-cost' data-amount={expectedCost}>{format(expectedCost, unit)}</dd>
        </div>
        {!local && <div>
          <dt>{t(compare && !exact ? 'probe.review.estimate' : 'probe.review.charge')}</dt>
          <dd data-testid='measured-charge' data-amount={ledger?.amount} data-exact={exact}>
            {format(ledger?.amount, ledger?.unit)}
          </dd>
        </div>}
        {difference != null && <div>
          <dt>{t(exact ? 'probe.review.delta' : 'probe.review.estimatedDelta')}</dt>
          <dd data-testid='charge-difference' data-amount={difference}>{format(difference, unit)}</dd>
        </div>}
      </dl>
      {ledger && <p data-source={ledger.source}>
        {ledger.source === 'newapi_window' && 'New API · '}{t(billingNotes[ledger.source])}
      </p>}
      {usage && <>
        <div className='probe-usage-heading'>
          <strong>{t('probe.review.usage')}</strong>
          <span>{priceSource && t('price.auto.' + (priceSource === 'channel' ? 'override' : priceSource))}{unit && ' · ' + unit}</span>
        </div>
        <table className='probe-usage-table' aria-label={t('probe.review.usage')} data-testid='measured-usage'>
          <thead>
            <tr>
              <th scope='col'>{t('probe.review.item')}</th>
              <th scope='col'>Tokens</th>
              <th scope='col'>{t('probe.review.perMillion')}</th>
              <th scope='col'>{t('probe.review.subtotal')}</th>
            </tr>
          </thead>
          <tbody>
            {tokenRows.map(row => {
              const entries = costItems?.filter(item => item.itemCode === row.itemCode) ?? [];
              // Distinct cache TTLs may have different prices. Keep split
              // subtotals separate, and show the measured aggregate once.
              return (
                <tr key={row.itemCode} data-code={row.itemCode}>
                  <th scope='row'>{t(row.label)}</th>
                  <td data-label='Tokens'>{usage[row.usage]?.toLocaleString(i18n.language) ?? '—'}</td>
                  <td data-label={t('probe.review.perMillion')}>{entries.length ? entries.map((item, index) =>
                    <span key={index}>{item.variant && (item.variant === 'five_min' ? '5 min · ' : '1 h · ')}{format(item.pricePerMillion, unit)}</span>) : '—'}</td>
                  <td data-label={t('probe.review.subtotal')}>{entries.length ? entries.map((item, index) =>
                    <span key={index}>{entries.length > 1 && item.quantity.toLocaleString(i18n.language) + ' · '}{format(item.subtotal, unit)}</span>) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </>}
      {priceReason && <p data-price-reason={priceReason}>
        {t(priceReason === 'unit' ? 'probe.review.unit' : priceReason === 'usage' ? 'probe.review.noUsage' : 'probe.review.unpriced')}
      </p>}
      {local && usage && expectedCost != null && <p>{t('probe.review.localOnly')}</p>}
    </>
  );
}
