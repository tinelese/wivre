import { StatusPage } from './status-page';

export default function ForbiddenError() {
  return <StatusPage code={403} />;
}
