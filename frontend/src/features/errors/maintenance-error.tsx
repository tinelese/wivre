import { StatusPage } from './status-page';

export default function MaintenanceError() {
  return <StatusPage code={503} />;
}
