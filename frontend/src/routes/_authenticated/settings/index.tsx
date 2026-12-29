import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/_authenticated/settings/')({
  beforeLoad: () => { throw redirect({to:'/settings/profile',hash:'directory',search:{oidc_link:undefined},replace:true}); },
});
