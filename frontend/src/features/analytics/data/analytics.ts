import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { GraphQLRequestError, graphqlRequest } from '@/gql/graphql';
import { useReportViewer } from '@/features/dashboard/data/report-viewer';

export type Dimension = 'channel' | 'model' | 'apiKey' | 'user';
export type Measure = 'totalTokens' | 'requestCount' | 'cost';

// --- Zod Schemas ---

export const analyticsFilterSchema = z.object({
  startTime: z.string().nullable().optional(), // RFC3339 timestamp (inclusive)
  endTime: z.string().nullable().optional(), // RFC3339 timestamp (inclusive)
  projectIDs: z.array(z.string()).optional(),
  channelIDs: z.array(z.string()).optional(),
  modelIDs: z.array(z.string()).optional(),
  apiKeyIDs: z.array(z.string()).optional(),
  userIDs: z.array(z.string()).optional(),
});

export type AnalyticsFilter = z.infer<typeof analyticsFilterSchema>;

export const analyticsOverviewSchema = z.object({
  totalTokens: z.number(),
  totalInputTokens: z.number(),
  totalCachedInputTokens: z.number(),
  totalUncachedInputTokens: z.number(),
  totalOutputTokens: z.number(),
  totalRequests: z.number(),
  requestVolume: z.object({ total: z.number(), completed: z.number(), failed: z.number() }).nullable(),
  timezone: z.string(),
  pricedRecords: z.number(),
  totalCost: z.number(),
});

export type AnalyticsOverview = z.infer<typeof analyticsOverviewSchema>;

export const analyticsDailyStatSchema = z.object({
  date: z.string(),
  inputTokens: z.number(),
  cachedInputTokens: z.number(),
  uncachedInputTokens: z.number(),
  outputTokens: z.number(),
  totalTokens: z.number(),
  requestCount: z.number(),
  pricedRecords: z.number(),
  cost: z.number(),
});

export type AnalyticsDailyStat = z.infer<typeof analyticsDailyStatSchema>;

export const analyticsDimensionStatSchema = z.object({
  id: z.string(),
  name: z.string(),
  requestCount: z.number(),
  inputTokens: z.number(),
  cachedInputTokens: z.number(),
  outputTokens: z.number(),
  totalTokens: z.number(),
  pricedRecords: z.number(),
  cost: z.number(),
  tokensPerSecond: z.number().nullable(),
  ttftMs: z.number().nullable(),
});

export type AnalyticsDimensionStat = z.infer<typeof analyticsDimensionStatSchema>;

export const analyticsMetadataSchema = z.object({
  earliestTime: z.string().nullable().optional(),
  earliestActivityTime: z.string().nullable().optional(),
});

export type AnalyticsMetadata = z.infer<typeof analyticsMetadataSchema>;

// --- GraphQL Queries ---

const ANALYTICS_METADATA_QUERY = `
  query GetAnalyticsMetadata {
    analyticsMetadata {
      earliestTime
      earliestActivityTime
    }
  }
`;

const ANALYTICS_OVERVIEW_QUERY = `
  query GetAnalyticsOverview($filter: AnalyticsFilter) {
    analyticsOverview(filter: $filter) {
      totalTokens
      totalInputTokens
      totalCachedInputTokens
      totalUncachedInputTokens
      totalOutputTokens
      totalRequests
      requestVolume { total completed failed }
      timezone
      pricedRecords
      totalCost
    }
  }
`;

const ANALYTICS_DAILY_STATS_QUERY = `
  query GetAnalyticsDailyStats($filter: AnalyticsFilter) {
    analyticsDailyStats(filter: $filter) {
      date
      inputTokens
      cachedInputTokens
      uncachedInputTokens
      outputTokens
      totalTokens
      requestCount
      pricedRecords
      cost
    }
  }
`;

const ANALYTICS_DIMENSION_STATS_QUERY = `
  query GetAnalyticsDimensionStats($filter: AnalyticsFilter, $dimension: String!) {
    analyticsDimensionStats(filter: $filter, dimension: $dimension) {
      id
      name
      requestCount
      inputTokens
      cachedInputTokens
      outputTokens
      totalTokens
      pricedRecords
      cost
      tokensPerSecond
      ttftMs
    }
  }
`;

// --- Helper: convert filter to GraphQL input ---

// 时间范围以 RFC3339 时间戳传递，后端按绝对时刻过滤，精确到毫秒
export function toGraphQLFilter(filter: AnalyticsFilter | null): Record<string, unknown> | null {
  if (!filter) return null;

  const result: Record<string, unknown> = {};

  if (filter.startTime) result.startTime = filter.startTime;
  if (filter.endTime) result.endTime = filter.endTime;
  if (filter.projectIDs && filter.projectIDs.length > 0) result.projectIDs = filter.projectIDs;
  if (filter.channelIDs && filter.channelIDs.length > 0) result.channelIDs = filter.channelIDs;
  if (filter.modelIDs && filter.modelIDs.length > 0) result.modelIDs = filter.modelIDs;
  if (filter.apiKeyIDs && filter.apiKeyIDs.length > 0) result.apiKeyIDs = filter.apiKeyIDs;
  if (filter.userIDs && filter.userIDs.length > 0) result.userIDs = filter.userIDs;

  return Object.keys(result).length > 0 ? result : null;
}

// --- React Query Hooks ---

export function isAccessDenied(error: unknown) {
  return error instanceof GraphQLRequestError && error.status === 403;
}

export function useAnalyticsMetadata(open: boolean) {
  const viewer = useReportViewer();
  return useQuery({
    queryKey: ['analyticsMetadata', viewer],
    enabled: !!viewer && open,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const data = await graphqlRequest<{ analyticsMetadata: AnalyticsMetadata }>(
        ANALYTICS_METADATA_QUERY, undefined, undefined, { signal }
      );
      return analyticsMetadataSchema.parse(data.analyticsMetadata);
    },
    // Recheck an empty gateway on the next open after its first request.
    staleTime: query => query.state.data?.earliestActivityTime || query.state.data?.earliestTime ? 5 * 60_000 : 0,
  });
}

// An explicitly closed interval is a snapshot. Allow one final refresh
// for in-flight requests, then stop polling once the interval is historical.
function pollingInterval(filter: AnalyticsFilter | null) {
  return ({ state }: { state: { error: unknown } }): number | false => {
    if (isAccessDenied(state.error)) return false;
    return filter?.endTime && Date.parse(filter.endTime) < Date.now() - 60_000 ? false : 60_000;
  };
}

export function useAnalyticsOverview(filter: AnalyticsFilter | null) {
  const viewer = useReportViewer();
  return useQuery({
    queryKey: ['analyticsOverview', filter, viewer],
    enabled: !!viewer,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const gqlFilter = toGraphQLFilter(filter);
      const data = await graphqlRequest<{ analyticsOverview: AnalyticsOverview }>(
        ANALYTICS_OVERVIEW_QUERY,
        { filter: gqlFilter }, undefined, { signal }
      );
      return analyticsOverviewSchema.parse(data.analyticsOverview);
    },
    refetchInterval: pollingInterval(filter),
    staleTime: 60_000,
  });
}

export function useAnalyticsDailyStats(filter: AnalyticsFilter | null) {
  const viewer = useReportViewer();
  return useQuery({
    queryKey: ['analyticsDailyStats', filter, viewer],
    enabled: !!viewer,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const gqlFilter = toGraphQLFilter(filter);
      const data = await graphqlRequest<{ analyticsDailyStats: AnalyticsDailyStat[] }>(
        ANALYTICS_DAILY_STATS_QUERY,
        { filter: gqlFilter }, undefined, { signal }
      );
      return data.analyticsDailyStats.map((item) => analyticsDailyStatSchema.parse(item));
    },
    refetchInterval: pollingInterval(filter),
    staleTime: 60_000,
  });
}

export function useAnalyticsDimensionStats(filter: AnalyticsFilter | null, dimension: Dimension) {
  const viewer = useReportViewer();
  return useQuery({
    queryKey: ['analyticsDimensionStats', filter, dimension, viewer],
    enabled: !!viewer,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const gqlFilter = toGraphQLFilter(filter);
      const data = await graphqlRequest<{ analyticsDimensionStats: AnalyticsDimensionStat[] }>(
        ANALYTICS_DIMENSION_STATS_QUERY,
        { filter: gqlFilter, dimension }, undefined, { signal }
      );
      return data.analyticsDimensionStats.map((item) => analyticsDimensionStatSchema.parse(item));
    },
    refetchInterval: pollingInterval(filter),
    staleTime: 60_000,
  });
}
