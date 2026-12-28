import { type ReactNode, useState, useId } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowUpRight, Copy, Eye, EyeOff } from 'lucide-react';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { usePermissions } from '@/hooks/usePermissions';
import { copyTextToClipboard } from '@/lib/clipboard';
import { extractNumberID } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { Request } from '../data';
import './request-page.css';

export function RequestPageFrame({ request, id, onBack, children }: {
  request?: Request | null;
  id: string;
  onBack: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const recordId = request?.id ?? id;
  const copy = async () => {
    try {
      await copyTextToClipboard(recordId);
      toast.success(t('requests.actions.copied'));
    } catch {
      toast.error(t('common.errors.copyFailed'));
    }
  };

  return (
    <main className='wivre-detail-page'>
      <div className='wivre-record-header' data-testid='request-heading'>
        <Button variant='outline' size='icon' onClick={onBack} aria-label={t('common.back')} title={t('common.back')}>
          <ArrowLeft aria-hidden />
        </Button>
        <div>
          <h1>{t('requests.detail.title')} #{extractNumberID(recordId) || recordId}</h1>
          {request && (
            <time dateTime={new Date(request.createdAt).toISOString()}>
              {format(new Date(request.createdAt), 'yyyy-MM-dd HH:mm:ss')}
            </time>
          )}
        </div>
        <Button variant='outline' onClick={() => void copy()} title={t('requests.actions.copyRequestId')} aria-label={t('requests.actions.copyRequestId')}>
          <Copy aria-hidden /><span>{t('requests.actions.copyRequestId')}</span>
        </Button>
      </div>
      {children}
    </main>
  );
}

export function ChannelReference({ channel }: { channel?: { id?: string; name?: string } | null }) {
  const { t } = useTranslation();
  const { channelPermissions } = usePermissions();
  if (!channel?.name) return <>{t('requests.columns.unknown')}</>;
  if (!channel.id || !channelPermissions.canRead) return <>{channel.name}</>;
  return (
    <Link className='wivre-channel-reference' to='/channels' search={{ channel: channel.id }}>
      {channel.name}<ArrowUpRight aria-hidden />
    </Link>
  );
}

// Do not mount potentially large or sensitive viewers before a deliberate
// reveal. The caller keys the disclosure by record, never by row position.
export function PayloadDisclosure({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation();
  const id = useId();
  return (
    <section className='wivre-payload'>
      <div>
        <span>{t('requests.detail.private')}</span>
        <Button variant='outline' data-testid='request-disclosure' aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
          {t(open ? 'requests.detail.conceal' : 'requests.detail.reveal')}
        </Button>
      </div>
      <div id={id} hidden={!open} className='wivre-payload-body space-y-5'>{open && children}</div>
    </section>
  );
}
