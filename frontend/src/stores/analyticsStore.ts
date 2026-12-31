import { create } from 'zustand';
import type { AnalyticsFilter } from '@/features/analytics/data/analytics';
import {
  customBounds, defaultPeriod, periodStart, type AnalyticsPeriod, type RollingPeriod,
} from '@/features/analytics/utils/date-range';

interface AnalyticsFilterState {
  filter: AnalyticsFilter;
  period: AnalyticsPeriod;
  selectPeriod: (period: RollingPeriod) => void;
  selectAllTime: (earliest: string) => void;
  selectDates: (startTime: string | null, endTime: string | null) => void;
  refreshPeriod: () => void;
  setProjectIDs: (ids: string[]) => void;
  setChannelIDs: (ids: string[]) => void;
  setModelIDs: (ids: string[]) => void;
  setAPIKeyIDs: (ids: string[]) => void;
  setUserIDs: (ids: string[]) => void;
  resetFilter: () => void;
}

function rolling(period: RollingPeriod, filter: AnalyticsFilter = {}) {
  return { period, filter: { ...filter, startTime: periodStart(period, new Date()), endTime: null } };
}

// The preset and both bounds commit atomically, including resets and route
// re-entry. No consumer should see an unbounded default or an old end date.
export const useAnalyticsFilterStore = create<AnalyticsFilterState>((set) => ({
  ...rolling(defaultPeriod),
  selectPeriod: period => set(({ filter }) => rolling(period, filter)),
  selectAllTime: earliest => set(({ filter }) => ({
    period: 'allTime', filter: { ...filter, startTime: earliest, endTime: null },
  })),
  selectDates: (startTime, endTime) => set(state => {
    if (!startTime && !endTime) return rolling(defaultPeriod, state.filter);
    if (startTime === state.filter.startTime && endTime === state.filter.endTime) return state;
    return { period: 'custom', filter: { ...state.filter, ...customBounds(startTime, endTime) } };
  }),
  refreshPeriod: () => set(state => {
    if (state.period === 'custom' || state.period === 'allTime') return state;
    const next = rolling(state.period, state.filter);
    return next.filter.startTime === state.filter.startTime ? state : next;
  }),
  setProjectIDs: ids => set(({ filter }) => ({ filter: { ...filter, projectIDs: ids.length ? ids : undefined } })),
  setChannelIDs: ids => set(({ filter }) => ({ filter: { ...filter, channelIDs: ids.length ? ids : undefined } })),
  setModelIDs: ids => set(({ filter }) => ({ filter: { ...filter, modelIDs: ids.length ? ids : undefined } })),
  setAPIKeyIDs: ids => set(({ filter }) => ({ filter: { ...filter, apiKeyIDs: ids.length ? ids : undefined } })),
  setUserIDs: ids => set(({ filter }) => ({ filter: { ...filter, userIDs: ids.length ? ids : undefined } })),
  resetFilter: () => set(rolling(defaultPeriod)),
}));
