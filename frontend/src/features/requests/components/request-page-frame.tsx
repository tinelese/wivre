import { type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowUpRight, Copy } from 'lucide-react';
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
