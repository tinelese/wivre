import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SystemRoutingFields } from '@/features/system/components/system-routing-fields';
import { useRetryPolicy, useUpdateRetryPolicy } from '@/features/system/data/system';
import { editRouting, mergeRouting, type RoutingDraft } from '../data/system-routing';

interface ChannelsRoutingDialogProps {
  readOnly: boolean;
  onClose: () => void;
  restoreFocus: () => void;
}

export function ChannelsRoutingDialog({ readOnly, onClose, restoreFocus }: ChannelsRoutingDialogProps) {
  const { t } = useTranslation();
  const { data: policy, isLoading, isError, isFetching, refetch } = useRetryPolicy();
  const update = useUpdateRetryPolicy();
  const [draft, setDraft] = useState<RoutingDraft>();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<'conflict' | 'save'>();
  const canSave = useRef(false);

  // A permission refresh or a page change during the pre-save read must cancel
  // the write. Read-only viewers always see the saved settings.
  useEffect(() => {
    canSave.current = !readOnly;
    return () => { canSave.current = false; };
  }, [readOnly]);

  async function save() {
    if (!canSave.current || !draft || saving) return;
    setSaving(true);
    setFailure(undefined);
    try {
      const latest = await refetch();
      if (!canSave.current || !latest.isSuccess) return;
      const input = mergeRouting(latest.data, draft);
      if (input === 'conflict') {
        setFailure('conflict');
        return;
      }
      if (input === 'unchanged' || (await update.mutateAsync(input))) onClose();
      else setFailure('save');
    } catch {
      setFailure('save');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent
        data-testid='channel-routing-dialog'
        aria-describedby={undefined}
        className='flex min-w-0 flex-col gap-3 p-4 wrap-anywhere sm:max-w-2xl sm:p-6'
        showCloseButton={!saving}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreFocus();
        }}
      >
        <DialogHeader className='shrink-0 pr-9 text-left'>
          <DialogTitle className='leading-snug'>{t('channels.loadBalancingStrategy')}</DialogTitle>
        </DialogHeader>
        <div className='min-h-0 min-w-0 space-y-3 overflow-y-auto overscroll-contain p-1
          [&_[data-slot=select-trigger][data-size=default]]:h-auto [&_[data-slot=select-trigger]]:text-left
          [&_[data-slot=select-trigger]]:whitespace-normal [&_[data-slot=select-trigger]_[data-slot=select-value]]:line-clamp-none'>
          {isLoading ? (
            <p role='status' className='text-muted-foreground flex items-center justify-center gap-2 py-6 text-sm'>
              <Loader2 aria-hidden className='size-4 animate-spin' /> {t('common.loading')}
            </p>
          ) : isError || !policy ? (
            <div role='alert' className='flex flex-wrap items-center justify-between gap-2 text-sm'>
              {t('common.errors.loadFailed')}
              <Button type='button' variant='outline' disabled={isFetching} onClick={() => void refetch()}>
                {t('common.buttons.retry')}
              </Button>
            </div>
          ) : (
            <>
              {readOnly && <p className='text-sm font-medium'>{t('wivre.setting.readOnly')}</p>}
              <SystemRoutingFields
                policy={readOnly ? policy : { ...policy, ...draft?.changes }}
                readOnly={readOnly}
                disabled={saving}
                onChange={(changes) => {
                  setFailure(undefined);
                  setDraft((previous) => editRouting(policy, previous, changes));
                }}
              />
            </>
          )}
        </div>
        {!readOnly && failure === 'conflict' && (
          <div role='alert' className='flex flex-wrap items-center justify-between gap-2 text-sm'>
            {t('channels.routing.conflict')}
            <Button
              type='button'
              variant='outline'
              className='h-auto min-h-11 max-w-full whitespace-normal'
              onClick={() => { setDraft(undefined); setFailure(undefined); }}
            >
              {t('channels.routing.useLatest')}
            </Button>
          </div>
        )}
        {!readOnly && failure === 'save' && (
          <p role='alert' className='text-destructive text-sm'>{t('common.errors.systemUpdateFailed')}</p>
        )}
        <DialogFooter pinned divided layout='inline' className='flex-wrap justify-end'>
          <Button type='button' variant='outline' disabled={saving} onClick={onClose}>
            {readOnly ? t('common.close') : t('common.buttons.cancel')}
          </Button>
          {!readOnly && (
            <Button
              type='button'
              data-testid='channel-routing-save'
              disabled={!draft || saving || isError || failure === 'conflict'}
              onClick={() => void save()}
            >
              {saving && <Loader2 aria-hidden className='size-4 animate-spin' />}
              {saving ? t('common.buttons.saving') : t('common.buttons.save')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
