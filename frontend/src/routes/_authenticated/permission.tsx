import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/_authenticated/permission')({
  beforeLoad: () => {
    throw redirect({ to: '/roles', replace: true });
  },
});
