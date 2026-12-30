import { useMemo, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { CartesianGrid, ResponsiveContainer, XAxis, YAxis, Tooltip, LineChart, Line } from 'recharts';
import { formatNumber } from '@/utils/format-number';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { performanceSeries, type PerformanceDataPoint } from '../data/performance';

const colors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)'];

interface PerformanceChartProps {
  data: PerformanceDataPoint[] | undefined;
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<unknown>;
  onTotalRequestsChange?: (total: number | null) => void;
  emptyMessage: string;
  label: string;
}

export function PerformanceChart({ data, isLoading, error, refetch, onTotalRequestsChange, emptyMessage, label }: PerformanceChartProps) {
  const { t, i18n } = useTranslation();
  const [active, setActive] = useState<string | null>(null);
  const [metric, setMetric] = useState<'throughput' | 'ttftMs'>('throughput');
  const { series, samples, chart } = useMemo(() => performanceSeries(data ?? []), [data]);
  const chartData = useMemo(() => chart(metric), [chart, metric]);
  const selected = series.some(item => item.id === active) ? active : null;
  const rate = t('dashboard.stats.throughput');
  const first = t('analytics.firstToken');
  const unit = metric === 'throughput' ? rate : 'ms';
  const fmt = (n: number | null, suffix: string) =>
    n == null ? '—' : n.toLocaleString(i18n.language, { maximumFractionDigits: 2 }) + ' ' + suffix;

  useEffect(() => {
    onTotalRequestsChange?.(error || !data ? null : samples);
  }, [data, error, samples, onTotalRequestsChange]);

  if (isLoading) return <Skeleton className='h-64 w-full' />;
  if (error) return <p role='alert'>{t('common.loadError')} <Button variant='outline' onClick={() => void refetch()}>{t('analytics.retry')}</Button></p>;
  if (!series.length) return <p className='py-10 text-center text-sm text-muted-foreground'>{emptyMessage}</p>;
  const measured = series.some(item => (selected === null || selected === item.id)
    && chartData.some(day => day[item.key] != null));

  return (
    <div className='usage-performance-chart'>
      <div className='usage-chart-switch' role='group' aria-label={label}>
        <button type='button' aria-pressed={metric === 'throughput'} onClick={() => setMetric('throughput')}>{rate}</button>
        <button type='button' aria-pressed={metric === 'ttftMs'} onClick={() => setMetric('ttftMs')}>{first} (ms)</button>
      </div>
      {!measured ? <p className='py-10 text-center text-sm text-muted-foreground'>{t('analytics.noMeasurements')}</p> : (
        <div className='usage-period-chart'>
          <ResponsiveContainer width='100%' height='100%'>
            <LineChart data={chartData} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray='3 3' stroke='var(--border)' vertical={false} />
              <XAxis dataKey='date' tickFormatter={(date: string) => date.slice(5).replace('-', '/')}
                tickLine={false} fontSize={12} minTickGap={14} />
              <YAxis width={46} axisLine={false} tickLine={false} fontSize={11} tickFormatter={n => formatNumber(n)} />
              <Tooltip content={({ active: hovering, label: day, payload }) => {
                if (!hovering || !payload?.length) return null;
                return (
                  <div className='wivre-trend-tooltip'>
                    <strong>{day}</strong>
                    <dl>{payload.filter(item => typeof item.value === 'number').sort((a, b) =>
                      (metric === 'throughput' ? -1 : 1) * (Number(a.value) - Number(b.value))
                    ).map(item => (
                      <div key={String(item.dataKey)}><dt>{item.name}</dt><dd>{fmt(Number(item.value), unit)}</dd></div>
                    ))}</dl>
                  </div>
                );
              }} />
              {series.map((item, index) => (
                <Line key={item.id} dataKey={item.key} name={item.name} stroke={colors[index % colors.length]}
                  type='linear' strokeWidth={2} dot={{ r: 2 }} activeDot={{ r: 4 }} connectNulls={false}
                  isAnimationActive={false} hide={selected != null && selected !== item.id} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className='text-xs text-muted-foreground'>{t('analytics.weighted')}</p>
      <div className='usage-performance-legend'>
        {series.map((item, index) => (
          <button type='button' key={item.id} aria-pressed={selected === item.id}
            onClick={() => setActive(selected === item.id ? null : item.id)}>
            <span><i aria-hidden style={{ background: colors[index % colors.length] }} />{item.name}</span>
            <small>{fmt(item.throughput, rate)} · TTFT {fmt(item.ttftMs, 'ms')}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
