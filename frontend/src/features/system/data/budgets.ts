import { useQuery } from '@tanstack/react-query';
import { graphqlRequest } from '@/gql/graphql';
import type { BudgetRow } from './quotas';

const channels = `
  query BudgetChannels($input: QueryChannelInput!) {
    queryChannels(input: $input) {
      pageInfo { hasNextPage endCursor }
      edges {
        node {
          id name
          settings { usageBudget { metric period limit currency } }
          budgetUsage { used resetAt incomplete exhausted }
        }
      }
    }
  }
`;

type BudgetPage = {
  queryChannels: {
    edges: { node: BudgetRow }[];
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
  };
};

export function useBudgetChannels(enabled: boolean) {
  return useQuery({
    queryKey: ['channel-budgets'],
    enabled,
    queryFn: async () => {
      const rows: BudgetRow[] = [];
      let after: string | null = null;
      for (;;) {
        const response: BudgetPage = await graphqlRequest<BudgetPage>(channels, {
          input: { first: 100, after, where: { statusIn: ['enabled', 'disabled'] } },
        });
        const { edges, pageInfo } = response.queryChannels;
        for (const { node } of edges) rows.push(node);
        if (!pageInfo.hasNextPage || !pageInfo.endCursor || after === pageInfo.endCursor) break;
        after = pageInfo.endCursor;
      }
      return rows;
    },
  });
}
