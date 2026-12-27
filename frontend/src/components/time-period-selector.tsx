import { useTranslation } from 'react-i18next';
import { FilterOption, SegmentedFilter } from '@/components/ui/segmented-filter';

export type TimePeriod = 'allTime' | 'month' | 'week' | 'day';
export type FastestTimeWindow = 'month' | 'week' | 'day';

const DEFAULT_PERIODS: readonly TimePeriod[] = ['allTime', 'month', 'week', 'day'];

interface TimePeriodSelectorProps<T extends string = TimePeriod> {
  value: T;
  onChange: (value: T) => void;
  periods?: readonly T[];
}

export function TimePeriodSelector<T extends string>({ value, onChange, periods }: TimePeriodSelectorProps<T>) {
  const effectivePeriods = periods ?? DEFAULT_PERIODS as readonly T[];
  const { t } = useTranslation();

  return (
    <SegmentedFilter aria-label={t('home.period')} className='wivre-period' value={value} onValueChange={(v) => onChange(v as T)}>
      {effectivePeriods.map(period => (
        <FilterOption key={period} value={period}>
          {t('dashboard.stats.' + (period === 'allTime' ? 'all' : period))}
        </FilterOption>
      ))}
    </SegmentedFilter>
  );
}
