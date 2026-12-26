import { StatusPage } from './status-page';

export default function UnauthorisedError() {
  return <StatusPage code={401} />;
}
