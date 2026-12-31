import { useMemo, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { graphqlRequest } from '@/gql/graphql';
import { formatUserName } from '@/lib/utils';
import { useDebounce } from '@/hooks/use-debounce';
import { useReportViewer } from '@/features/dashboard/data/report-viewer';
import { isAccessDenied } from './analytics';

// Only fetch display fields. In particular the API key picker needs neither
// credentials nor project profiles, and the user picker never needs roles.
const sources = {
  project: `query AnalyticsProjects($first: Int!, $after: Cursor, $where: ProjectWhereInput) {
    options: projects(first: $first, after: $after, where: $where, orderBy: {field: CREATED_AT, direction: DESC}) {
      edges { node { id name } }
      pageInfo { hasNextPage endCursor }
    }
  }`,
  user: `query AnalyticsUsers($first: Int!, $after: Cursor, $where: UserWhereInput) {
    options: users(first: $first, after: $after, where: $where, orderBy: {field: CREATED_AT, direction: DESC}) {
      edges { node { id firstName lastName email } }
      pageInfo { hasNextPage endCursor }
    }
  }`,
  apiKey: `query AnalyticsKeyOptions($first: Int!, $after: Cursor, $where: APIKeyWhereInput) {
    options: apiKeys(first: $first, after: $after, where: $where, orderBy: {field: CREATED_AT, direction: DESC}) {
      edges { node { id name } }
      pageInfo { hasNextPage endCursor }
    }
  }`,
};

const named = z.object({ id: z.string(), name: z.string() });
const person = z.object({ id: z.string(), firstName: z.string(), lastName: z.string(), email: z.string() });
const connection = z.object({
  edges: z.array(z.object({ node: z.union([named, person]) })),
  pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullish() }),
});

export function useDirectoryOptions(kind: keyof typeof sources, selected: string[], projectId?: string) {
  const viewer = useReportViewer(projectId);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const term = useDebounce(search.trim(), 300);
  const scope = ['analyticsOptions', viewer, kind, projectId] as const;
  const enabled = !!viewer && (kind !== 'apiKey' || !!projectId);
  const match = kind === 'user' ? {
    or: [{ firstNameContainsFold: term }, { lastNameContainsFold: term }, { emailContainsFold: term }],
  } : { nameContainsFold: term };

  async function load(signal: AbortSignal, where: object, after?: string) {
    const data = await graphqlRequest<{ options: unknown }>(sources[kind], {
      first: 100, after,
      where: {
        ...where,
        ...(kind === 'apiKey' && { typeNotIn: ['noauth'], statusIn: ['enabled', 'disabled', 'archived'] }),
      },
    }, projectId ? { 'X-Project-ID': projectId } : undefined, { signal });
    const { edges, pageInfo } = connection.parse(data.options);
    return {
      items: edges.map(({ node }) => ({
        value: node.id,
        label: 'name' in node ? node.name : formatUserName(node.firstName, node.lastName) || node.email,
      })),
      next: pageInfo.hasNextPage ? pageInfo.endCursor ?? undefined : undefined,
    };
  }

  const query = useInfiniteQuery({
    queryKey: [...scope, 'search', term],
    enabled: enabled && open,
    queryFn: ({ signal, pageParam }) => load(signal, term ? match : {}, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.next,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const items = useMemo(() => query.data?.pages.flatMap(page => page.items) ?? [], [query.data]);
  const loaded = new Set(items.map(item => item.value));
  const missing = selected.filter(id => !loaded.has(id));
  const selectedQuery = useQuery({
    queryKey: [...scope, 'selected', missing],
    enabled: enabled && missing.length > 0 && !query.isLoading,
    queryFn: async ({ signal }) => {
      const found = [];
      for (let i = 0; i < missing.length; i += 100) {
        const page = await load(signal, { idIn: missing.slice(i, i + 100) });
        found.push(...page.items);
      }
      return found;
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  // A denied refresh may retain an earlier successful page in the cache.
  // Keep the clear action available without listing stale directory entries.
  const forbidden = isAccessDenied(query.error) || isAccessDenied(selectedQuery.error);
  return {
    forbidden,
    options: forbidden ? [] : [...(selectedQuery.data ?? []), ...items],
    onOpenChange: setOpen,
    isLoading: query.isLoading || search.trim() !== term,
    error: query.isError || selectedQuery.isError,
    retry: () => {
      if (query.isError) void query.refetch();
      if (selectedQuery.isError) void selectedQuery.refetch();
    },
    searchValue: search,
    onSearchValueChange: setSearch,
    hasMore: !forbidden && !!query.hasNextPage,
    isLoadingMore: query.isFetchingNextPage,
    onLoadMore: query.fetchNextPage,
  };
}

const channels = z.array(named.extend({
  allModelEntries: z.array(z.object({ actualModel: z.string(), requestModel: z.string() })),
}));

export function useChannelOptions(enabled: boolean) {
  const viewer = useReportViewer();
  return useQuery({
    queryKey: ['analyticsChannelOptions', viewer],
    enabled: !!viewer && enabled,
    queryFn: async ({ signal }) => {
      const response = await graphqlRequest<{ allChannelSummarys: unknown }>(`
        query AnalyticsChannelOptions {
          allChannelSummarys(includeArchived: true) { id name allModelEntries { actualModel requestModel } }
        }`, undefined, undefined, { signal });
      const data = channels.parse(response.allChannelSummarys);
      const models = new Set(data.flatMap(row => row.allModelEntries.flatMap(entry =>
        [entry.actualModel, entry.requestModel].filter(Boolean))));
      return {
        channel: data.map(row => ({ value: row.id, label: row.name })),
        model: [...models].sort().map(name => ({ value: name, label: name })),
      };
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}
