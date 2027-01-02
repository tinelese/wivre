'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { createLimits, limitsPatch, withMaxConcurrent } from '../data/channel-editor-limits';
import { useUpdateChannelSettings } from '../data/channels';
import type { Channel } from '../data/schema';
import { EditorLimits } from './channel-editor-limits';
import { ConcurrencyCheck } from './concurrency-check';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentRow: Channel;
}

export function ChannelsRateLimitDialog({ open, onOpenChange, currentRow }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='flex max-h-[90dvh] flex-col gap-3 overflow-hidden p-4 sm:max-w-2xl sm:p-6' data-testid='channel-rate-dialog'>
        <RateLimitPanel key={currentRow.id} channel={currentRow} close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function RateLimitPanel({ channel, close }: { channel: Channel; close: () => void }) {
  const { t } = useTranslation();
  // Keep the opening revision with its draft. The settings mutation can
  // merge unrelated edits while protecting a newer rate limit.
  const [snapshot] = useState(channel);
  const [draft, setDraft] = useState(() => createLimits(snapshot.settings));
  const [source, setSource] = useState<'empty' | 'automatic' | 'manual'>(() =>
    draft.initial.maxConcurrent === '' ? 'empty' : 'manual'
  );
  const { patch, error } = limitsPatch(draft);
  const update = useUpdateChannelSettings(snapshot);
  const changed = 'rateLimit' in patch;
  const pending = update.isPending;

  function save() {
    if (!changed || pending || error) return;
    update.mutate({ id: snapshot.id, expectedUpdatedAt: snapshot.updatedAt, patch }, {
      onSuccess: () => {
        toast.success(t('channels.messages.updateSuccess'));
        close();
      },
    });
  }

  return (
    <>
      <DialogHeader className='text-left'>
        <DialogTitle>{t('channels.dialogs.rateLimit.title')}</DialogTitle>
        <DialogDescription className='line-clamp-2 [overflow-wrap:anywhere]'>
          {t('channels.dialogs.rateLimit.description', { name: snapshot.name })}
        </DialogDescription>
      </DialogHeader>
      <div className='min-h-0 space-y-4 overflow-y-auto p-1'>
        <ConcurrencyCheck
          channel={snapshot}
          currentValue={draft.values.maxConcurrent === '' ? null : Number(draft.values.maxConcurrent)}
          clearAutomatic={() => {
            if (source !== 'automatic' || pending) return;
            setSource('empty');
            setDraft(previous => ({ ...previous, values: { ...previous.values, maxConcurrent: '' } }));
          }}
          fill={(count, automatic) => {
            if (pending || (automatic && source !== 'empty')) return false;
            setSource(automatic ? 'automatic' : 'manual');
            setDraft(previous => withMaxConcurrent(previous, count));
            return true;
          }}
        />
        <fieldset disabled={pending} className='min-w-0 text-sm [&_h4]:font-semibold [&_input]:min-h-11 [&_label]:font-medium'>
          <EditorLimits
            draft={draft}
            onChange={next => {
              if (next.values.maxConcurrent !== draft.values.maxConcurrent) setSource('manual');
              setDraft(next);
            }}
          />
        </fieldset>
      </div>
      <DialogFooter pinned layout='inline' className='justify-end'>
        <Button type='button' variant='outline' onClick={close}>{t('common.buttons.cancel')}</Button>
        <Button type='button' onClick={save} disabled={pending || !!error || !changed}>
          {pending ? t('common.buttons.saving') : t('common.buttons.save')}
        </Button>
      </DialogFooter>
    </>
  );
}
