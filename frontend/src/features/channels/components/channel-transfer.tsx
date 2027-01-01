import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, LockKeyhole } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { apiRequest } from '@/lib/api-client';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { channelStatusSchema } from '../data/schema';

const envelope = z.object({
  format: z.literal('wivre.channels'), version: z.literal(2),
  nonce: z.string().regex(/^[a-zA-Z0-9_-]{16}$/), sealed: z.string().min(22).regex(/^[a-zA-Z0-9_-]+$/),
}).strict();
type Envelope = z.infer<typeof envelope>;

export function readEnvelope(text: string) {
  if (text.length > 5 * 1024 * 1024) return;
  try {
    return envelope.safeParse(JSON.parse(text.replace(/^\uFEFF/, ''))).data;
  } catch {
    return;
  }
}

const response = z.object({
  revision: z.string().length(64),
  created: z.number().int().nonnegative(),
  rows: z.array(z.object({
    name: z.string(), type: z.string(), baseURL: z.string(), status: channelStatusSchema,
    keyCount: z.number().int().nonnegative(), hasOAuth: z.boolean(), hasServiceAccount: z.boolean(),
    supportedModels: z.array(z.string()), defaultTestModel: z.string(),
    tags: z.array(z.string()), orderingWeight: z.number(),
  }).strict()).min(1).max(1000),
}).strict();

type Preview = z.infer<typeof response>;
const statuses = ['enabled', 'disabled', 'archived'] as const;

// Keep the transfer code out of the query cache, URL, storage, errors and
// the rendered preview. The server only returns non-secret channel metadata.
export function ChannelTransfer({ file, onBack, onClose }: {
  file: Envelope;
  onBack: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { isOwner } = usePermissions();
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [canOpen, setCanOpen] = useState(false);
  const code = useRef('');
  const request = useRef<AbortController | undefined>(undefined);
  const activating = preview?.rows.some(row => row.status === 'enabled');
  const writing = !!preview && busy;
  const blocked = !isOwner ? 'owner' : !window.isSecureContext ? 'secure' : '';
  const clear = () => {
    request.current?.abort();
    code.current = '';
  };
  useEffect(() => clear, []);
  useEffect(() => {
    if (blocked) clear();
  }, [blocked]);

  async function submit() {
    if (blocked || busy || !canOpen || (activating && !acknowledged) || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const value = await apiRequest<unknown>('/admin/channel-transfer', {
        method: 'POST', requireAuth: true, signal: controller.signal,
        body: { document: file, code: code.current, confirm: preview?.revision },
      });
      if (controller.signal.aborted) return;
      const result = response.parse(value);
      if (!preview) {
        if (result.created !== 0) throw new Error();
        setPreview(result);
        return;
      }
      if (result.revision !== preview.revision || result.created !== preview.rows.length) throw new Error();
      code.current = '';
      toast.success(t('channels.messages.bulkImportSuccess', { created: result.created }));
      onClose();
    } catch (cause) {
      if (controller.signal.aborted) return;
      const status = cause && typeof cause === 'object' && 'status' in cause ? cause.status : 0;
      setError(status === 403 ? 'owner' : status === 409 ? 'conflict' : preview ? 'interrupted' : 'invalid');
      if (preview || status === 409) {
        code.current = '';
        setCanOpen(false);
      }
    } finally {
      request.current = undefined;
      setBusy(false);
      if (preview) {
        void queryClient.invalidateQueries({ queryKey: ['channels'] });
        void queryClient.invalidateQueries({ queryKey: ['allChannelSummarys'] });
      }
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !writing) onClose(); }}>
      <DialogContent showCloseButton={!writing} className='flex max-h-[calc(100dvh-1.5rem)] min-w-0 flex-col gap-3 overflow-hidden p-4 sm:max-w-2xl sm:p-6' data-testid='channel-transfer'>
        <DialogHeader className='shrink-0 pr-7 text-start'>
          <DialogTitle className='flex items-center gap-2'><LockKeyhole size={19} aria-hidden />{t('channels.transfer.title')}</DialogTitle>
          <DialogDescription>{t(preview ? 'channels.transfer.review' : 'channels.transfer.hint')}</DialogDescription>
        </DialogHeader>
        <div className='min-h-0 space-y-3 overflow-y-auto px-1 pb-1 text-sm [overflow-wrap:anywhere]'>
          {!blocked && (preview ? statuses.map(status => {
            const rows = preview.rows.filter(row => row.status === status);
            if (!rows.length) return null;
            return (
              <details key={status} open className='divide-y rounded-xl border' data-testid={'transfer-' + status}>
                <summary className='bg-muted/40 cursor-pointer rounded-t-xl px-3 py-2.5 font-medium'>{t('channels.status.' + status)} · {rows.length}</summary>
                {rows.map(row => (
                  <div key={row.name} className='space-y-1 px-3 py-2.5'>
                    <div className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
                      <p><strong>{row.name}</strong> · {row.type}</p>
                      <span className='text-muted-foreground text-xs' data-testid='transfer-auth'>
                        {[
                          row.keyCount > 0 && t('channels.dialogs.bulkImport.fieldLabels.apiKey') + ' × ' + row.keyCount,
                          row.hasOAuth && 'OAuth',
                          row.hasServiceAccount && t('channels.transfer.serviceAccount'),
                        ].filter(Boolean).join(' · ') || t('channels.transfer.noAuth')}
                      </span>
                    </div>
                    <p dir='ltr' className='text-muted-foreground font-mono text-xs'>{row.baseURL}</p>
                    <details>
                      <summary className='cursor-pointer py-1 text-xs'>{t('channels.dialogs.bulkImport.fieldLabels.supportedModels')} · {row.supportedModels.length}</summary>
                      <p className='text-xs'>{row.supportedModels.join(', ')}</p>
                    </details>
                  </div>
                ))}
              </details>
            );
          }) : (
            <label className='block space-y-2'>
              <span>{t('channels.transfer.code')}</span>
              <Input type='password' autoComplete='new-password' autoCapitalize='none' spellCheck={false}
                data-testid='transfer-code' maxLength={80} disabled={busy}
                onChange={event => {
                  code.current = event.target.value.trim();
                  setCanOpen(/^[\w-]{43}$/.test(code.current));
                  setError('');
                }} />
            </label>
          ))}
          {!!(blocked || error) && <p role='alert' className='text-destructive'>{t('channels.transfer.' + (blocked || error))}</p>}
        </div>
        {activating && !blocked && (
          <label className='flex items-start gap-2 text-sm'>
            <input type='checkbox' className='mt-1 size-4 shrink-0' data-testid='transfer-activate'
              checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} disabled={busy} />
            {t('channels.transfer.activate')}
          </label>
        )}
        <DialogFooter pinned divided className='[&_button]:h-auto [&_button]:max-w-full [&_button]:whitespace-normal'>
          {!writing && <Button variant='outline' onClick={onBack}><ArrowLeft aria-hidden />{t('common.back')}</Button>}
          <Button disabled={!!blocked || busy || !canOpen || (!!activating && !acknowledged)} onClick={submit} data-testid='transfer-submit'>
            {busy && <Loader2 className='animate-spin' aria-hidden />}
            {preview ? t('channels.dialogs.bulkImport.importButton', { count: preview.rows.length }) : t('channels.dialogs.bulkImport.previewButton')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
