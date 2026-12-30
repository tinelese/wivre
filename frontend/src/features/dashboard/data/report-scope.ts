import type { AuthUser } from '@/stores/authStore';

// The gateway reports are system-wide. Only project-specific queries can
// depend on the selected project or its owner's privileges.
export function reportScope(user?: AuthUser, projectId?: string | null) {
  const membership = projectId ? user?.projects?.find(entry => entry.projectID === projectId) : undefined;
  const viewer = user && JSON.stringify([
    user.id, user.isOwner, [...(user.scopes ?? [])].sort(),
    ...(projectId ? [projectId, membership?.isOwner, [...(membership?.effectiveScopes ?? membership?.scopes ?? [])].sort()] : []),
  ]);
  return {
    viewer,
    projectOwner: !!user && !!projectId && (user.isOwner || !!membership?.isOwner),
  };
}
