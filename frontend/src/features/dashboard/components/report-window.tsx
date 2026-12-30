import { createContext, useContext, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TimePeriod } from '@/components/time-period-selector';

const periods = ['day', 'week', 'month', 'allTime'] as const;
const labels = { day: 'today', week: 'thisWeek', month: 'thisMonth', allTime: 'all' };

const ReportWindows = createContext<{
  periods: Partial<Record<string, TimePeriod>>;
  change: (id: string, value: TimePeriod) => void;
} | null>(null);

// Keep each chart's choice when it unmounts, without retaining any query
// observers. The workspace boundary discards choices on a viewer change.
export function ReportWindowProvider({ children }: { children: ReactNode }) {
  const [values, setValues] = useState<Partial<Record<string, TimePeriod>>>({});
  function change(id: string, value: TimePeriod) {
    setValues(previous => ({ ...previous, [id]: value }));
  }
  return <ReportWindows.Provider value={{ periods: values, change }}>{children}</ReportWindows.Provider>;
}

export function useReportWindow(id: string, fallback: TimePeriod) {
  const context = useContext(ReportWindows);
  if (!context) throw new Error('A report window needs a workspace');
  return [context.periods[id] ?? fallback, (value: TimePeriod) => context.change(id, value)] as const;
}

export function ReportWindow({ value, label, change, includeAll = true }: {
  value: TimePeriod;
  label: string;
  change: (period: TimePeriod) => void;
  includeAll?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <select className='usage-window' aria-label={t('analytics.periodFor', { label })} value={value}
      onChange={event => change(event.target.value as TimePeriod)}>
      {periods.filter(period => includeAll || period !== 'allTime').map(period => (
        <option key={period} value={period}>{t('dashboard.stats.' + labels[period])}</option>
      ))}
    </select>
  );
}
