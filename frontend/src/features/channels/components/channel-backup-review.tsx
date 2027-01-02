import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { usePermissions } from '@/hooks/usePermissions';
import { restoreBackupFile } from '@/features/system/data/system';
import { restoreOnlyChannels, type channelSnapshot } from '../data/channel-snapshot';

type Snapshot = ReturnType<typeof channelSnapshot>;

export function ChannelBackupReview({ snapshot, onBack, onClose }: {
  snapshot: Snapshot;
  onBack: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { isOwner } = usePermissions();
  const queryClient = useQueryClient();
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const { rows, prices } = snapshot;
  const active = rows.some(row => row.status === 'enabled' && !row.missing);
  const blocked = !isOwner || !window.isSecureContext || failed || (active && !confirmed);
  async function submit() {
    if (blocked || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      const result = await restoreBackupFile({ file: snapshot.file, input: restoreOnlyChannels });
      if (!result.success) throw new Error();
      toast.success(t('channels.messages.bulkImportSuccess', { created: rows.length }));
      onClose();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries();
    }
  }
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent data-testid='channel-backup' showCloseButton={!busy} className='wivre-channel-exchange flex min-w-0 flex-col gap-4 overflow-hidden p-4 sm:max-w-2xl sm:p-6'>
        <DialogHeader className='shrink-0 pr-7 text-start'>
          <DialogTitle>{t('channels.backup.title')} · {rows.length}</DialogTitle>
          <DialogDescription>{t('channels.backup.summary', { prices })}</DialogDescription>
        </DialogHeader>
        <div className='wivre-exchange-body space-y-3'>
          {rows.some(row => row.unknownDisabled) && <p role='status'>{t('channels.backup.keyState')}</p>}
          {(['enabled', 'disabled', 'archived'] as const).map(status => {
            const group = rows.filter(row => row.status === status);
            return group.length ? (
              <details key={status} open className='wivre-import-group' data-status={status} data-testid={'backup-group-' + status}>
                <summary>{t('channels.status.' + status)} · {group.length}</summary>
                {group.map(row => (
                  <div key={row.line} className='space-y-1 px-3 py-2'>
                    <div className='flex flex-wrap justify-between gap-x-2'>
                      <span><strong>{row.name}</strong> · {row.type}</span>
                      <span className='text-muted-foreground text-xs'>
                        {[row.count > 0 && t('channels.dialogs.bulkImport.fieldLabels.apiKey') + ' × ' + row.count,
                          row.oauth && 'OAuth', row.account && t('channels.transfer.serviceAccount'),
                          row.missing && t('channels.transfer.noAuth'),
                          row.missing && status === 'enabled' && t('channels.status.disabled')].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                    <p dir='ltr' className='text-muted-foreground font-mono text-xs'>{row.host}</p>
                  </div>
                ))}
              </details>
            ) : null;
          })}
        </div>
        {failed && <p className='text-destructive text-sm' role='alert'>{t('channels.transfer.interrupted')}</p>}
        {active && <label className='wivre-import-confirm'>
          <input type='checkbox' data-testid='backup-confirm' disabled={busy} checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          {t('channels.transfer.activate')}
        </label>}
        <DialogFooter pinned divided>
          <Button variant='outline' disabled={busy} onClick={onBack}><ArrowLeft aria-hidden />{t('common.back')}</Button>
          <Button data-testid='backup-submit' disabled={busy || blocked} onClick={submit}>
            {busy && <Loader2 className='animate-spin' aria-hidden />}
            {t('channels.dialogs.bulkImport.importButton', { count: rows.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
