import { useParams, useRouter } from '@tanstack/react-router';
import { useRequest } from '../data';
import { RequestDetailView } from './request-detail-content';
import { RequestPageFrame } from './request-page-frame';

export default function RequestDetailGlobalPage() {
  const { requestId } = useParams({ from: '/_authenticated/requests/$requestId' });
  const router = useRouter();
  const query = useRequest(requestId, { projectId: null });
  const back = () => {
    if (router.history.canGoBack()) router.history.back();
    else void router.navigate({ to: '/' });
  };
  return (
    <RequestPageFrame request={query.data} id={requestId} onBack={back}>
      <RequestDetailView query={query} requestId={requestId} projectId={null} />
    </RequestPageFrame>
  );
}
