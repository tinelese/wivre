import { useId, useMemo, useState } from 'react';
import { ChevronDown, Coins, Database, Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useGeneralSettings } from '@/features/system/data/system';
import { extractNumberID } from '@/lib/utils';
import { displayCost } from '@/utils/recorded-cost';
import { useRequestUsage, type DetailUsage } from '../data';
import { useRequestBodyActions } from '../utils/request-conversation-export';
import { DetailLoadError } from './request-detail-executions';

type UsageQuery = ReturnType<typeof useRequestUsage>;

export function useDetailUsage(requestId: string, projectId: string | null | undefined, ready: boolean) {
  const query = useRequestUsage(requestId, projectId, ready);
  const rows = useMemo(() => {
    const records = new Map<string, DetailUsage>();
    for (const page of query.data?.pages ?? []) {
      for (const { node } of page.edges) {
        if (node.requestID === requestId) records.set(node.id, node);
      }
    }
    return Array.from(records.values());
  }, [query.data, requestId]);
  const total = query.data?.pages[0]?.totalCount ?? rows.length;
  return { rows, total, query };
}

function useCostFormat() {
  const { t, i18n } = useTranslation();
  const { data: settings } = useGeneralSettings();
  const locale = i18n.language === 'zh' ? 'zh-CN' : i18n.language === 'en' ? 'en-US' : i18n.language;
  const currency = settings?.currencyCode ?? 'USD';
  return (val: number) => {
    if (val !== 0 && Math.abs(val) < 1e-12) return String(val) + ' ' + currency;
    return t('currencies.format', { val, currency, locale, minimumFractionDigits: 6, maximumFractionDigits: 12 });
  };
}

function CostItems({ row, amount }: { row: DetailUsage; amount: (val: number) => string }) {
  const { t, i18n } = useTranslation();
  const entries = row.costItems;
  const fromLibrary = row.costPriceReferenceID?.startsWith('model_library:');
  const format = (value: number) => value.toLocaleString(i18n.language);
  return (
    <div className='wivre-charge-record'>
      <div>
        <strong>{row.modelID}</strong>
        <span>{t('usageLogs.source.' + row.source)}</span>
        <span>{row.format}</span>
        <span>#{extractNumberID(row.id)}</span>
        <span>{row.totalCost == null ? t('usageCost.noPrice') : amount(row.totalCost)}</span>
      </div>
      {fromLibrary && <p>{t('usageLogs.modelLibraryPriceHint')}</p>}
      {!!entries?.length && (
        <table aria-label={t('price.items')}>
          <thead><tr>
            <th scope='col'>{t('price.items')}</th>
            <th scope='col'>{t('requests.detail.quantity')}</th>
            <th scope='col'>{t('requests.detail.subtotal')}</th>
          </tr></thead>
          <tbody>
            {entries.map((item, index) => (
              <tr key={index}>
                <th scope='row'>
                  {t('price.itemCodes.' + item.itemCode, { defaultValue: item.itemCode })}
                  {!!item.tierBreakdown?.length && (
                    <details>
                      <summary>{t('price.tiers')} · {item.tierBreakdown.length}</summary>
                      {item.tierBreakdown.map((tier, i) => (
                        <p key={i}>
                          {tier.upTo != null && <span>{t('price.upTo')} {format(tier.upTo)} · </span>}
                          {format(tier.units)} · {amount(tier.subtotal)}
                        </p>
                      ))}
                    </details>
                  )}
                </th>
                <td>{format(item.quantity)}</td>
                <td>{amount(item.subtotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Breakdown({ rows, total, query, requestId, amount }: {
  rows: DetailUsage[]; total: number; query: UsageQuery; requestId: string; amount: (value: number) => string;
}) {
  const { t, i18n } = useTranslation();
  const { downloadBody } = useRequestBodyActions();
  const items: [string, keyof DetailUsage][] = [
    [t('requests.columns.input'), 'promptTokens'],
    [t('requests.columns.output'), 'completionTokens'],
    [t('requests.columns.reasoning'), 'completionReasoningTokens'],
    [t('requests.columns.readCache'), 'promptCachedTokens'],
    [t('requests.columns.writeCache'), 'promptWriteCachedTokens'],
    [t('requests.columns.writeCache') + ' · ' + t('price.variantCodes.five_min'), 'promptWriteCachedTokens5m'],
    [t('requests.columns.writeCache') + ' · ' + t('price.variantCodes.one_hour'), 'promptWriteCachedTokens1h'],
    [t('requests.detail.inputAudio'), 'promptAudioTokens'],
    [t('requests.detail.outputAudio'), 'completionAudioTokens'],
    [t('requests.detail.predictionAccepted'), 'completionAcceptedPredictionTokens'],
    [t('requests.detail.predictionRejected'), 'completionRejectedPredictionTokens'],
  ];
  const comparable = rows.filter(row => row.promptCachedTokens != null && row.promptTokens > 0);
  const denominator = comparable.reduce((sum, row) => sum + row.promptTokens, 0);
  const cached = comparable.reduce((sum, row) => sum + (row.promptCachedTokens ?? 0), 0);
  return (
    <>
      <dl>
        {items.map(([label, key]) => {
          const values = rows.map(row => row[key]).filter((value): value is number => typeof value === 'number');
          const sum = values.reduce((a, b) => a + b, 0);
          if (!sum && key !== 'promptTokens' && key !== 'completionTokens') return null;
          return (
            <div key={key}>
              <dt>{label}</dt><dd>{sum.toLocaleString(i18n.language)}</dd>
            </div>
          );
        })}
        {denominator > 0 && cached <= denominator && (
          <div><dt>{t('requests.metricColors.metrics.cacheHitRate')}</dt>
            <dd>{(cached / denominator).toLocaleString(i18n.language, { style: 'percent', maximumFractionDigits: 1 })}</dd>
          </div>
        )}
      </dl>
      <div className='wivre-detail-toolbar'>
        <span>{t('usageCost.coverage', { priced: rows.filter(row => row.totalCost != null).length, total: rows.length })}</span>
        {query.hasNextPage ? (
          <Button variant='outline' size='sm' disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
            {t('pagination.nextPage')} · {rows.length} / {total}
          </Button>
        ) : rows.length === total && (
          <Button variant='outline' size='sm' onClick={() => void downloadBody(rows, `request-${extractNumberID(requestId)}-usage.json`)}>
            <Download aria-hidden />{t('requests.actions.download')}
          </Button>
        )}
      </div>
      <div className='wivre-charge-rows'>
        {rows.map(row => <CostItems key={row.id} row={row} amount={amount} />)}
      </div>
    </>
  );
}

export function UsageSummary({ requestId, usage }: { requestId: string; usage: ReturnType<typeof useDetailUsage> }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const id = useId();
  const amount = useCostFormat();
  const { rows, total, query } = usage;
  const priced = rows.filter(row => row.totalCost != null);
  const cost = priced.reduce((sum, row) => sum + (row.totalCost ?? 0), 0);
  const tokens = rows.reduce((sum, row) => sum + row.totalTokens, 0);
  if (!rows.length && !query.isError) return null;

  return (
    <section className='wivre-detail-usage' aria-label={t('requests.detail.tabs.usage')}>
      {rows.length > 0 && (
        <>
          <button type='button' className='wivre-usage-toggle' data-testid='usage-breakdown'
            aria-controls={id} aria-expanded={open} onClick={() => setOpen(!open)}>
            <span><Database aria-hidden />{t('requests.columns.tokens')} <strong>{tokens.toLocaleString(i18n.language)}</strong></span>
            <span><Coins aria-hidden />{t('requests.columns.cost')} <strong>{displayCost(cost, priced.length, rows.length, amount, t)}</strong></span>
            {rows.length < total && <span>{t('pagination.showing', { start: 1, end: rows.length, total })}</span>}
            <ChevronDown aria-hidden />
          </button>
          <div id={id} hidden={!open}>
            {open && <Breakdown rows={rows} total={total} query={query} requestId={requestId} amount={amount} />}
          </div>
        </>
      )}
      {query.isError && <DetailLoadError retry={() => void query.refetch()} busy={query.isFetching} />}
    </section>
  );
}
