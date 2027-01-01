import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { TimePeriod } from '@/components/time-period-selector';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { displayCost, knownCost } from '@/utils/recorded-cost';
import { formatNumber, formatRate } from '@/utils/format-number';
import { amountFormatter } from '@/features/analytics/utils/format-currency';
import { ReportWindow, useReportWindow } from './components/report-window';
import {
  useRequestsByChannel, useRequestsByModel, useRequestsByAPIKey,
  useTokensByChannel, useTokensByModel, useTokensByAPIKey,
  type RequestsByChannel, type RequestsByModel, type RequestsByAPIKey,
  type TokensByChannel, type TokensByModel, type TokensByAPIKey,
} from './data/dashboard';

type RecordRow = RequestsByChannel | RequestsByModel | RequestsByAPIKey;
type TokenRow = TokensByChannel | TokensByModel | TokensByAPIKey;
type WindowQuery<T> = {
  data?: T[];
  isLoading: boolean;
  isError: boolean;
  refetch: () => Promise<unknown>;
};

function nameOf(row: RecordRow | TokenRow) {
  if ('channelName' in row) return row.channelName;
  if ('modelId' in row) return row.modelId;
  return row.apiKeyName;
}

// The gateway returns separate top tens, ranked by record count and by
// input + output. Their populations need not coincide with each other.
function Comparison({ records, tokens, currencyCode, recordsPeriod, tokensPeriod, setRecordsPeriod, setTokensPeriod }: ComparisonProps & {
  records: WindowQuery<RecordRow>;
  tokens: WindowQuery<TokenRow>;
}) {
  const { t, i18n } = useTranslation();
  const share = (n: number, total: number) => total > 0 ? ' · ' + formatRate(n / total * 100, i18n.language) : '';
  const fmt = (n: number) => n.toLocaleString(i18n.language);
  const currency = amountFormatter(t, i18n.language, currencyCode);
  const counts = (records.data ?? []).map((row, i) => ({
    ...row, name: nameOf(row), rank: i + 1, cost: knownCost(row.cost, row.pricedRecords),
  }));
  const parts = (tokens.data ?? []).map((row, i) => ({ ...row, name: nameOf(row), rank: i + 1 }));
  const recordCount = counts.reduce((sum, row) => sum + row.count, 0);
  const totalCost = counts.reduce((sum, row) => sum + (row.cost ?? 0), 0);
  const tokenCount = parts.reduce((sum, row) => sum + row.totalTokens, 0);
  const recordFields = [
    ['count', 'analytics.chart.requestCount', 'var(--chart-1)'],
    ['cost', 'analytics.chart.cost', 'var(--chart-5)'],
  ] as const;
  const tokenFields = [
    ['inputTokens', 'dashboard.stats.inputTokens', 'var(--chart-1)'],
    ['outputTokens', 'dashboard.stats.outputTokens', 'var(--chart-2)'],
    ['cachedTokens', 'dashboard.stats.cachedTokens', 'var(--chart-3)'],
  ] as const;
  function recordInfo(row: typeof counts[number]) {
    return <>
      <span>{fmt(row.count)} {t('dashboard.stats.requests')}{share(row.count, recordCount)}</span>
      <span>{displayCost(row.cost, row.pricedRecords, row.count, currency, t)}{row.cost != null && share(row.cost, totalCost)}</span>
      <small>{t('usageCost.coverage', { priced: fmt(row.pricedRecords), total: fmt(row.count) })}</small>
    </>;
  }
  function tokenInfo(row: typeof parts[number]) {
    return <>
      <span>{t('home.recentTokens', { count: row.totalTokens, value: fmt(row.totalTokens) })}{share(row.totalTokens, tokenCount)}</span>
      <small>{t('analytics.periodTokens', { input: fmt(row.inputTokens), output: fmt(row.outputTokens),
        cached: fmt(row.cachedTokens), reasoning: fmt(row.reasoningTokens) })}</small>
    </>;
  }

  return (
    <div className='usage-calendar-compare'>
      <p>{t('analytics.periodPopulation')}</p>
      {(['records', 'tokens'] as const).map(kind => {
        const byRecords = kind === 'records';
        const title = t(byRecords ? 'analytics.recordsAndCost' : 'analytics.tokenBreakdown');
        const chartData: Array<typeof counts[number] | typeof parts[number]> = byRecords ? counts : parts;
        const query = byRecords ? records : tokens;
        const fields = byRecords ? recordFields : tokenFields;
        return (
          <section key={kind} data-testid={'analysis-period-' + kind}>
            <header>
              <h3>{title}</h3>
              <ReportWindow value={byRecords ? recordsPeriod : tokensPeriod} label={title}
                change={byRecords ? setRecordsPeriod : setTokensPeriod} />
            </header>
            {query.isError ? (
              <p role='alert'>{t('common.loadError')} <Button variant='outline' onClick={() => void query.refetch()}>{t('analytics.retry')}</Button></p>
            ) : query.isLoading ? <Skeleton className='h-56' /> : !chartData.length ? <p>{t('analytics.overview.empty')}</p> : (
              <>
                <ul className='usage-chart-key'>
                  {fields.map(([key, label, color]) => <li key={key}><i aria-hidden style={{ background: color }} />{t(label)}</li>)}
                </ul>
                <div className='usage-period-chart'>
                  <ResponsiveContainer width='100%' height='100%'>
                    <BarChart data={chartData} margin={{ top: 8, left: 0, right: 6, bottom: 0 }}>
                      <CartesianGrid strokeDasharray='3 3' stroke='var(--border)' vertical={false} />
                      <XAxis dataKey='rank' tickLine={false} fontSize={12} />
                      <YAxis width={44} tickLine={false} axisLine={false} tickFormatter={n => formatNumber(n)} fontSize={11} />
                      {byRecords && <YAxis yAxisId='cost' orientation='right' width={52} tickLine={false} axisLine={false}
                        fontSize={11} tickFormatter={n => n.toLocaleString(i18n.language, { maximumSignificantDigits: 3 })} />}
                      <Tooltip filterNull={false} cursor={{ fill: 'var(--muted)' }} content={({ active, payload }) => {
                        const item = payload?.[0]?.payload as typeof counts[number] | typeof parts[number] | undefined;
                        if (!active || !item) return null;
                        return <div className='wivre-trend-tooltip grid gap-1'>
                          <strong>{item.name}</strong>{'count' in item ? recordInfo(item) : tokenInfo(item)}
                        </div>;
                      }} />
                      {fields.map(([key, label, color]) => (
                        <Bar key={key} dataKey={key} name={t(label)} fill={color} yAxisId={key === 'cost' ? 'cost' : 0}
                          radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <ol className='usage-period-list'>
                  {chartData.map(item => (
                    <li key={item.rank}>
                      <strong>{item.rank}. {item.name}</strong>
                      <div>{'count' in item ? recordInfo(item) : tokenInfo(item)}</div>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}

interface ComparisonProps {
  currencyCode?: string;
  recordsPeriod: TimePeriod;
  tokensPeriod: TimePeriod;
  setRecordsPeriod: (value: TimePeriod) => void;
  setTokensPeriod: (value: TimePeriod) => void;
}

function Channels(props: ComparisonProps) {
  const records = useRequestsByChannel(props.recordsPeriod);
  const tokens = useTokensByChannel(props.tokensPeriod);
  return <Comparison {...props} records={records} tokens={tokens} />;
}

function Models(props: ComparisonProps) {
  const records = useRequestsByModel(props.recordsPeriod);
  const tokens = useTokensByModel(props.tokensPeriod);
  return <Comparison {...props} records={records} tokens={tokens} />;
}

function Keys(props: ComparisonProps) {
  const records = useRequestsByAPIKey(props.recordsPeriod);
  const tokens = useTokensByAPIKey(props.tokensPeriod);
  return <Comparison {...props} records={records} tokens={tokens} />;
}

export default function PeriodReports({ view, currencyCode }: {
  view: 'channel' | 'model' | 'apiKey';
  currencyCode?: string;
}) {
  const [recordsPeriod, setRecordsPeriod] = useReportWindow(view + '-records', 'allTime');
  const [tokensPeriod, setTokensPeriod] = useReportWindow(view + '-tokens', 'allTime');
  const Report = { channel: Channels, model: Models, apiKey: Keys }[view];
  return <Report currencyCode={currencyCode} recordsPeriod={recordsPeriod} tokensPeriod={tokensPeriod}
    setRecordsPeriod={setRecordsPeriod} setTokensPeriod={setTokensPeriod} />;
}
