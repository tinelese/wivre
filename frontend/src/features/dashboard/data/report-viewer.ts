import { useMe } from '@/features/auth/data/auth';
import { reportScope } from './report-scope';

// The authenticated layout and RouteGuard own the live account query. Observe
// the same token-specific value without fetching on each chart mount.
export function useReportIdentity(projectId?: string | null) {
  const { data, error, refetch } = useMe(false);
  return { ...reportScope(data, projectId), error, refetch };
}

export function useReportViewer(projectId?: string) {
  return useReportIdentity(projectId).viewer;
}
