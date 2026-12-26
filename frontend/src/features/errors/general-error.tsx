import { StatusPage } from './status-page';

export default function GeneralError({ className, minimal = false }: { className?: string; minimal?: boolean }) {
  return <StatusPage code={500} className={className} minimal={minimal} />;
}
