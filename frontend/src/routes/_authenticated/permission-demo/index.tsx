import { createFileRoute, redirect } from '@tanstack/react-router';
import PermissionDemo from '@/features/permission-demo';

export const Route = createFileRoute('/_authenticated/permission-demo/')({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw redirect({ to: '/roles', replace: true });
  },
  component: import.meta.env.DEV ? PermissionDemo : () => null,
});
