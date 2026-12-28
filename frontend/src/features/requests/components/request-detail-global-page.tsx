import { useParams, useRouter } from '@tanstack/react-router';
import { useRequest } from '../data';
import { RequestDetailContent } from './request-detail-content';
import { RequestPageFrame } from './request-page-frame';

export default function RequestDetailGlobalPage() {
  const { requestId } = useParams({ from: '/_authenticated/requests/$requestId' });
  const router = useRouter();
  const { data: request } = useRequest(requestId, { projectId: null });
  const back = () => {
    if (router.history.canGoBack()) router.history.back();
    else void router.navigate({ to: '/requests' });
  };
  return (
    <RequestPageFrame request={request} id={requestId} onBack={back}>
      <RequestDetailContent key={requestId} requestId={requestId} projectId={null} />
    </RequestPageFrame>
  );
}
