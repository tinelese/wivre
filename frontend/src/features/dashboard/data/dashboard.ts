import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { graphqlRequest } from '@/gql/graphql';
import { useReportIdentity, useReportViewer } from './report-viewer';
import { useSelectedProjectId } from '@/stores/projectStore';

// Dashboard queries poll on these intervals. Keep staleTime in step with the
// interval so remounting a collapsed section (or returning focus to the tab)
// does not re-run the same expensive aggregates before their data is due.
const DASHBOARD_STATS_REFETCH_MS = 30_000;
const DASHBOARD_AGGREGATE_REFETCH_MS = 60_000;
const DASHBOARD_SLOW_REFETCH_MS = 5 * 60_000;

// Schema definitions
export const requestStatsSchema = z.object({
  requestsToday: z.number(),
  requestsThisWeek: z.number(),
  requestsLastWeek: z.number(),
  requestsThisMonth: z.number(),
});

export const dashboardStatsSchema = z.object({
  totalRequests: z.number(),
  requestVolume: requestStatsSchema,
  completedRequests: z.number(),
  failedRequests: z.number(),
  averageResponseTime: z.number().nullable(),
});

export const requestsByChannelSchema = z.object({
  channelName: z.string(),
  count: z.number(),
  pricedRecords: z.number(),
  cost: z.number(),
});

export const requestsByModelSchema = z.object({
  modelId: z.string(),
  count: z.number(),
  pricedRecords: z.number(),
  cost: z.number(),
});

export const requestsByAPIKeySchema = z.object({
  apiKeyId: z.string(),
  apiKeyName: z.string(),
  count: z.number(),
  pricedRecords: z.number(),
  cost: z.number(),
});

export const tokensByAPIKeySchema = z.object({
  apiKeyId: z.string(),
  apiKeyName: z.string(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cachedTokens: z.number(),
  reasoningTokens: z.number(),
  totalTokens: z.number(),
});

export const tokensByChannelSchema = z.object({
  channelId: z.string(),
  channelName: z.string(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cachedTokens: z.number(),
  reasoningTokens: z.number(),
  totalTokens: z.number(),
});

export const tokensByModelSchema = z.object({
  modelId: z.string(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cachedTokens: z.number(),
  reasoningTokens: z.number(),
  totalTokens: z.number(),
});

export const costByChannelSchema = z.object({
  channelName: z.string(),
  pricedRecords: z.number(),
  cost: z.number(),
});

export const costByModelSchema = z.object({
  modelId: z.string(),
  pricedRecords: z.number(),
  cost: z.number(),
});

export const costByAPIKeySchema = z.object({
  apiKeyId: z.string(),
  apiKeyName: z.string(),
  pricedRecords: z.number(),
  cost: z.number(),
});

export const dailyRequestStatsSchema = z.object({
  date: z.string(),
  count: z.number(),
  tokens: z.number(),
  pricedRecords: z.number(),
  cost: z.number(),
});

export const hourlyRequestStatsSchema = z.object({
  hour: z.number(),
  count: z.number(),
});

export const topProjectsSchema = z.object({
  projectId: z.string(),
  projectName: z.string(),
  projectDescription: z.string(),
  requestCount: z.number(),
});

export const channelSuccessRateSchema = z.object({
  channelId: z.string(),
  channelName: z.string(),
  channelType: z.string(),
  channelDisabled: z.boolean(),
  successCount: z.number(),
  failedCount: z.number(),
  totalCount: z.number(),
  successRate: z.number(),
});

export const modelPerformanceStatSchema = z.object({
  date: z.string(),
  modelId: z.string(),
  throughput: z.number().nullable(),
  ttftMs: z.number().nullable(),
  requestCount: z.number(),
});

export const channelPerformanceStatSchema = z.object({
  date: z.string(),
  channelId: z.string(),
  channelName: z.string(),
  throughput: z.number().nullable(),
  ttftMs: z.number().nullable(),
  requestCount: z.number(),
});

export type RequestStats = z.infer<typeof requestStatsSchema>;
export type DashboardStats = z.infer<typeof dashboardStatsSchema>;
export type RequestsByChannel = z.infer<typeof requestsByChannelSchema>;
export type RequestsByModel = z.infer<typeof requestsByModelSchema>;
export type RequestsByAPIKey = z.infer<typeof requestsByAPIKeySchema>;
export type TokensByAPIKey = z.infer<typeof tokensByAPIKeySchema>;
export type TokensByChannel = z.infer<typeof tokensByChannelSchema>;
export type TokensByModel = z.infer<typeof tokensByModelSchema>;
export type CostByChannel = z.infer<typeof costByChannelSchema>;
export type CostByModel = z.infer<typeof costByModelSchema>;
export type CostByAPIKey = z.infer<typeof costByAPIKeySchema>;
export type DailyRequestStats = z.infer<typeof dailyRequestStatsSchema>;
export type HourlyRequestStats = z.infer<typeof hourlyRequestStatsSchema>;
export type TopProjects = z.infer<typeof topProjectsSchema>;
export type ChannelSuccessRate = z.infer<typeof channelSuccessRateSchema>;
export type ModelPerformanceStat = z.infer<typeof modelPerformanceStatSchema>;
export type ChannelPerformanceStat = z.infer<typeof channelPerformanceStatSchema>;

export const tokenStatsSchema = z.object({
  totalInputTokensToday: z.number(),
  totalOutputTokensToday: z.number(),
  totalCachedTokensToday: z.number(),
  totalInputTokensThisWeek: z.number(),
  totalOutputTokensThisWeek: z.number(),
  totalCachedTokensThisWeek: z.number(),
  totalInputTokensThisMonth: z.number(),
  totalOutputTokensThisMonth: z.number(),
  totalCachedTokensThisMonth: z.number(),
  totalInputTokensAllTime: z.number(),
  totalOutputTokensAllTime: z.number(),
  totalCachedTokensAllTime: z.number(),
  lastUpdated: z.string().nullable(),
});

export type TokenStats = z.infer<typeof tokenStatsSchema>;

// GraphQL queries
const DASHBOARD_STATS_QUERY = `
  query GetDashboardStats {
    dashboardOverview {
      totalRequests
      completedRequests
      requestVolume {
        requestsToday
        requestsThisWeek
        requestsLastWeek
        requestsThisMonth
      }
      failedRequests
      averageResponseTime
    }
  }
`;

const REQUESTS_BY_CHANNEL_QUERY = `
  query GetRequestsByChannel($timeWindow: String) {
    requestStatsByChannel(timeWindow: $timeWindow) {
      channelName
      count
      pricedRecords
      cost
    }
  }
`;

const REQUESTS_BY_MODEL_QUERY = `
  query GetRequestsByModel($timeWindow: String) {
    requestStatsByModel(timeWindow: $timeWindow) {
      modelId
      count
      pricedRecords
      cost
    }
  }
`;

const REQUESTS_BY_API_KEY_QUERY = `
  query GetRequestsByAPIKey($timeWindow: String) {
    requestStatsByAPIKey(timeWindow: $timeWindow) {
      apiKeyId
      apiKeyName
      count
      pricedRecords
      cost
    }
  }
`;

const TOKENS_BY_API_KEY_QUERY = `
  query GetTokensByAPIKey($timeWindow: String) {
    tokenStatsByAPIKey(timeWindow: $timeWindow) {
      apiKeyId
      apiKeyName
      inputTokens
      outputTokens
      cachedTokens
      reasoningTokens
      totalTokens
    }
  }
`;

const TOKENS_BY_CHANNEL_QUERY = `
  query GetTokensByChannel($timeWindow: String) {
    tokenStatsByChannel(timeWindow: $timeWindow) {
      channelId
      channelName
      inputTokens
      outputTokens
      cachedTokens
      reasoningTokens
      totalTokens
    }
  }
`;

const TOKENS_BY_MODEL_QUERY = `
  query GetTokensByModel($timeWindow: String) {
    tokenStatsByModel(timeWindow: $timeWindow) {
      modelId
      inputTokens
      outputTokens
      cachedTokens
      reasoningTokens
      totalTokens
    }
  }
`;

const COST_BY_CHANNEL_QUERY = `
  query GetCostByChannel($timeWindow: String) {
    costStatsByChannel(timeWindow: $timeWindow) {
      channelName
      pricedRecords
      cost
    }
  }
`;

const COST_BY_MODEL_QUERY = `
  query GetCostByModel($timeWindow: String) {
    costStatsByModel(timeWindow: $timeWindow) {
      modelId
      pricedRecords
      cost
    }
  }
`;

const COST_BY_API_KEY_QUERY = `
  query GetCostByAPIKey($timeWindow: String) {
    costStatsByAPIKey(timeWindow: $timeWindow) {
      apiKeyId
      apiKeyName
      pricedRecords
      cost
    }
  }
`;

const DAILY_REQUEST_STATS_QUERY = `
  query GetDailyRequestStats {
    dailyRequestStats {
      date
      count
      tokens
      pricedRecords
      cost
    }
  }
`;

const HOURLY_REQUEST_STATS_QUERY = `
  query GetHourlyRequestStats($date: String) {
    hourlyRequestStats(date: $date) {
      hour
      count
    }
  }
`;

const TOP_PROJECTS_QUERY = `
  query GetTopProjects {
    topRequestsProjects {
      projectId
      projectName
      projectDescription
      requestCount
    }
  }
`;

const CHANNEL_SUCCESS_RATES_QUERY = `
  query GetChannelSuccessRates($timeWindow: String, $limit: Int) {
    channelSuccessRates(timeWindow: $timeWindow, limit: $limit) {
      channelId
      channelName
      channelType
      channelDisabled
      successCount
      failedCount
      totalCount
      successRate
    }
  }
`;

export const usageStatsByUserSchema = z.object({
  userId: z.string(),
  userName: z.string(),
  requestCount: z.number(),
  totalTokens: z.number(),
  pricedRecords: z.number(),
  totalCost: z.number(),
});

export type UsageStatsByUser = z.infer<typeof usageStatsByUserSchema>;

const USAGE_STATS_BY_USER_QUERY = `
  query GetUsageStatsByUser($timeWindow: String) {
    usageStatsByUser(timeWindow: $timeWindow) {
      userId
      userName
      requestCount
      totalTokens
      pricedRecords
      totalCost
    }
  }
`;

export function useUsageStatsByUser(timeWindow?: string) {
  const selectedProjectId = useSelectedProjectId();

  const { viewer, projectOwner } = useReportIdentity(selectedProjectId);
  return useQuery({
    queryKey: ['usageStatsByUser', timeWindow, selectedProjectId, viewer],
    enabled: !!viewer && projectOwner,
    queryFn: async ({ signal }) => {
      const headers = selectedProjectId ? { 'X-Project-ID': selectedProjectId } : undefined;
      const data = await graphqlRequest<{ usageStatsByUser: UsageStatsByUser[] }>(USAGE_STATS_BY_USER_QUERY, { timeWindow }, headers, { signal });
      return data.usageStatsByUser.map((item) => usageStatsByUserSchema.parse(item));
    },
    refetchInterval: DASHBOARD_AGGREGATE_REFETCH_MS,
    staleTime: DASHBOARD_AGGREGATE_REFETCH_MS,
    refetchOnWindowFocus: false,
  });
}

const MODEL_PERFORMANCE_STATS_QUERY = `
  query ModelPerformanceStats {
    modelPerformanceStats {
      date
      modelId
      throughput
      ttftMs
      requestCount
    }
  }
`;

const CHANNEL_PERFORMANCE_STATS_QUERY = `
  query ChannelPerformanceStats {
    channelPerformanceStats {
      date
      channelId
      channelName
      throughput
      ttftMs
      requestCount
    }
  }
`;

// (removed) Old usageLogs-based token stats query is deprecated in favor of backend tokenStats aggregation

// Backend-provided token stats aggregation
const TOKEN_STATS_AGGR_QUERY = `
  query GetTokenStats {
    tokenStats {
      totalInputTokensToday
      totalOutputTokensToday
      totalCachedTokensToday
      totalInputTokensThisWeek
      totalOutputTokensThisWeek
      totalCachedTokensThisWeek
      totalInputTokensThisMonth
      totalOutputTokensThisMonth
      totalCachedTokensThisMonth
      totalInputTokensAllTime
      totalOutputTokensAllTime
      totalCachedTokensAllTime
      lastUpdated
    }
  }
`;

// Query hooks
export function useDashboardStats() {
  const { viewer, error, refetch } = useReportIdentity();
  const stats = useQuery({
    queryKey: ['dashboardStats', viewer],
    enabled: !!viewer,
    queryFn: async ({ signal }) => {
      const data = await graphqlRequest<{ dashboardOverview: DashboardStats }>(DASHBOARD_STATS_QUERY, undefined, undefined, { signal });
      return dashboardStatsSchema.parse(data.dashboardOverview);
    },
    refetchInterval: DASHBOARD_STATS_REFETCH_MS,
    staleTime: DASHBOARD_STATS_REFETCH_MS,
    refetchOnWindowFocus: false,
  });
  return !viewer && error ? { ...stats, error, refetch } : stats;
}

// All calendar comparisons share the same cache and cancellation policy.
// A period change starts an empty result for the new interval until it loads.
function useReportRows<T>(
  field: string,
  query: string,
  schema: z.ZodType<T>,
  variables?: Record<string, unknown>,
  refresh = DASHBOARD_SLOW_REFETCH_MS,
) {
  const viewer = useReportViewer();
  return useQuery({
    queryKey: [field, variables, viewer],
    enabled: !!viewer,
    queryFn: async ({ signal }) => {
      const data = await graphqlRequest<Record<string, unknown[]>>(query, variables, undefined, { signal });
      return data[field].map(item => schema.parse(item));
    },
    refetchInterval: refresh,
    staleTime: refresh,
    refetchOnWindowFocus: false,
  });
}

export function useRequestsByChannel(timeWindow?: string) {
  return useReportRows('requestStatsByChannel', REQUESTS_BY_CHANNEL_QUERY, requestsByChannelSchema,
    { timeWindow }, DASHBOARD_AGGREGATE_REFETCH_MS);
}

export function useRequestsByModel(timeWindow?: string) {
  return useReportRows('requestStatsByModel', REQUESTS_BY_MODEL_QUERY, requestsByModelSchema,
    { timeWindow }, DASHBOARD_AGGREGATE_REFETCH_MS);
}

export function useRequestsByAPIKey(timeWindow?: string) {
  return useReportRows('requestStatsByAPIKey', REQUESTS_BY_API_KEY_QUERY, requestsByAPIKeySchema,
    { timeWindow }, DASHBOARD_AGGREGATE_REFETCH_MS);
}

export function useTokensByChannel(timeWindow?: string) {
  return useReportRows('tokenStatsByChannel', TOKENS_BY_CHANNEL_QUERY, tokensByChannelSchema,
    { timeWindow }, DASHBOARD_AGGREGATE_REFETCH_MS);
}

export function useTokensByModel(timeWindow?: string) {
  return useReportRows('tokenStatsByModel', TOKENS_BY_MODEL_QUERY, tokensByModelSchema,
    { timeWindow }, DASHBOARD_AGGREGATE_REFETCH_MS);
}

export function useTokensByAPIKey(timeWindow?: string) {
  return useReportRows('tokenStatsByAPIKey', TOKENS_BY_API_KEY_QUERY, tokensByAPIKeySchema,
    { timeWindow }, DASHBOARD_AGGREGATE_REFETCH_MS);
}

export function useCostByChannel(timeWindow?: string) {
  return useReportRows('costStatsByChannel', COST_BY_CHANNEL_QUERY, costByChannelSchema,
    { timeWindow }, DASHBOARD_AGGREGATE_REFETCH_MS);
}

export function useCostByModel(timeWindow?: string) {
  return useReportRows('costStatsByModel', COST_BY_MODEL_QUERY, costByModelSchema,
    { timeWindow }, DASHBOARD_AGGREGATE_REFETCH_MS);
}

export function useCostByAPIKey(timeWindow?: string) {
  return useReportRows('costStatsByAPIKey', COST_BY_API_KEY_QUERY, costByAPIKeySchema,
    { timeWindow }, DASHBOARD_AGGREGATE_REFETCH_MS);
}

export function useDailyRequestStats() {
  return useReportRows('dailyRequestStats', DAILY_REQUEST_STATS_QUERY, dailyRequestStatsSchema);
}

export function useHourlyRequestStats(date?: string) {
  return useReportRows('hourlyRequestStats', HOURLY_REQUEST_STATS_QUERY, hourlyRequestStatsSchema, { date });
}

export function useTopProjects() {
  return useReportRows('topRequestsProjects', TOP_PROJECTS_QUERY, topProjectsSchema);
}

export function useTokenStats() {
  const viewer = useReportViewer();
  return useQuery({
    queryKey: ['tokenStats', viewer],
    enabled: !!viewer,
    queryFn: async ({ signal }) => {
      const data = await graphqlRequest<{ tokenStats: TokenStats }>(TOKEN_STATS_AGGR_QUERY, undefined, undefined, { signal });
      return tokenStatsSchema.parse(data.tokenStats);
    },
    refetchInterval: DASHBOARD_SLOW_REFETCH_MS,
    staleTime: DASHBOARD_SLOW_REFETCH_MS,
    refetchOnWindowFocus: false,
  });
}

export function useChannelSuccessRates(limit?: number, timeWindow = 'day') {
  return useReportRows('channelSuccessRates', CHANNEL_SUCCESS_RATES_QUERY, channelSuccessRateSchema, { timeWindow, limit });
}

export function useModelPerformanceStats() {
  return useReportRows('modelPerformanceStats', MODEL_PERFORMANCE_STATS_QUERY, modelPerformanceStatSchema);
}

export function useChannelPerformanceStats() {
  return useReportRows('channelPerformanceStats', CHANNEL_PERFORMANCE_STATS_QUERY, channelPerformanceStatSchema);
}
