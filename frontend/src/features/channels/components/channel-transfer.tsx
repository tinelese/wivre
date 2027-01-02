import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Copy, Download, Eye, EyeOff, FileLock2, KeyRound, Loader2, LockKeyhole } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api-client';
import { copyTextToClipboard } from '@/lib/clipboard';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  channelTransferMaxRows,
  saveChannelTransfer,
  transferCode,
  transferExport,
  transferPreview,
  transferRecipient,
  type ChannelEnvelope,
  type TransferExport,
  type TransferPreview,
} from '../data/channel-transfer';
import './channel-import.css';

const statuses = ['enabled', 'disabled', 'archived'] as const;

function transferError(cause: unknown, fallback: string) {
  const status = cause && typeof cause === 'object' && 'status' in cause ? cause.status : 0;
  return status === 403 ? 'owner' : status === 409 ? 'conflict' : fallback;
}

async function openTransfer(file: ChannelEnvelope, code: string, controller: AbortController, confirm?: string) {
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    const value = await apiRequest<unknown>('/admin/channel-transfer', {
      method: 'POST', requireAuth: true, signal: controller.signal,
      body: { document: file, code: file.wrappedKey ? '' : code, confirm },
    });
    return transferPreview.parse(value);
  } finally {
    clearTimeout(timeout);
  }
}

// A website can supply an encrypted file, never a code or a confirmation.
// In particular, automatic preview has no path to the committing request.
export function ChannelTransfer({ file, onBack, onClose }: {
  file: ChannelEnvelope;
  onBack: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { isOwner } = usePermissions();
  const [preview, setPreview] = useState<TransferPreview>();
  const [error, setError] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [canOpen, setCanOpen] = useState(!!file.wrappedKey);
  const code = useRef('');
  const review = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | undefined>(undefined);
  const activating = preview?.rows.some(row => row.status === 'enabled');
  const writing = !!preview && busy;
  const blocked = !isOwner ? 'owner' : !window.isSecureContext ? 'secure' : '';

  const loadPreview = useCallback(async () => {
    if (blocked || request.current || (!file.wrappedKey && !transferCode.safeParse(code.current).success)) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const result = await openTransfer(file, code.current, controller);
      if (request.current !== controller) return;
      if (result.created !== 0) throw new Error();
      setAcknowledged(false);
      setPreview(result);
    } catch (cause) {
      if (request.current !== controller) return;
      const problem = transferError(cause, 'invalid');
      setError(problem);
      if (problem === 'conflict' || problem === 'owner') {
        code.current = '';
        setCanOpen(false);
      }
    } finally {
      if (request.current === controller) {
        request.current = undefined;
        setBusy(false);
      }
    }
  }, [blocked, file]);

  useEffect(() => {
    // Deferring also cancels the transient mount during a Strict Mode check.
    const timer = file.wrappedKey && !blocked ? setTimeout(loadPreview, 0) : undefined;
    return () => {
      clearTimeout(timer);
      request.current?.abort();
      request.current = undefined;
      code.current = '';
    };
  }, [blocked, file, loadPreview]);

  useEffect(() => {
    if (!preview && !error) return;
    review.current?.scrollTo(0, 0);
    review.current?.focus({ preventScroll: true });
  }, [preview, error]);

  async function confirmImport() {
    if (blocked || busy || !preview || !canOpen || (activating && !acknowledged) || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const result = await openTransfer(file, code.current, controller, preview.revision);
      if (request.current !== controller) return;
      if (result.revision !== preview.revision || result.created !== preview.rows.length) throw new Error();
      toast.success(t('channels.messages.bulkImportSuccess', { created: result.created }));
      onClose();
    } catch (cause) {
      if (request.current === controller) setError(transferError(cause, 'interrupted'));
    } finally {
      code.current = '';
      setCanOpen(false);
      setBusy(false);
      request.current = undefined;
      void queryClient.invalidateQueries({ queryKey: ['channels'] });
      void queryClient.invalidateQueries({ queryKey: ['allChannelSummarys'] });
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !writing) onClose(); }}>
      <DialogContent
        showCloseButton={!writing}
        className='wivre-channel-exchange flex min-w-0 flex-col gap-4 overflow-hidden p-4 sm:max-w-2xl sm:p-6'
        data-testid='channel-transfer'
      >
        <DialogHeader className='shrink-0 pr-7 text-start'>
          <DialogTitle className='flex items-center gap-2'>
            <LockKeyhole size={19} aria-hidden />{t('channels.transfer.title')}
          </DialogTitle>
          <DialogDescription>
            {t(preview ? 'channels.transfer.review' : file.wrappedKey ? 'channels.transfer.targeted' : 'channels.transfer.hint')}
          </DialogDescription>
        </DialogHeader>
        <div
          ref={review}
          role='region'
          aria-label={t('channels.dialogs.bulkImport.previewTitle')}
          tabIndex={-1}
          className='wivre-exchange-body focus-visible:outline-ring space-y-3 rounded-md focus-visible:outline-2'
        >
          {!!(blocked || error) && <p role='alert' className='text-destructive'>{t('channels.transfer.' + (blocked || error))}</p>}
          {!blocked && preview && statuses.map(status => {
            const rows = preview.rows.filter(row => row.status === status);
            if (!rows.length) return null;
            return (
              <details key={status} open className='wivre-import-group' data-status={status} data-testid={'transfer-' + status}>
                <summary>{t('channels.status.' + status)} · {rows.length}</summary>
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
                    <details className='space-y-1 text-xs'>
                      <summary className='cursor-pointer py-1'>{t('channels.dialogs.bulkImport.fieldLabels.supportedModels')} · {row.supportedModels.length}</summary>
                      <p>{row.supportedModels.join(', ')}</p>
                      <p>{t('channels.dialogs.fields.defaultTestModel.label')} · {row.defaultTestModel}</p>
                      {!!row.tags.length && <p>{t('channels.columns.tags')} · {row.tags.join(', ')}</p>}
                      <p>{t('channels.columns.orderingWeight')} · {row.orderingWeight}</p>
                    </details>
                  </div>
                ))}
              </details>
            );
          })}
          {!blocked && !preview && !file.wrappedKey && (
            <label className='block space-y-2'>
              <span>{t('channels.transfer.code')}</span>
              <Input
                type='password'
                autoComplete='new-password'
                autoCapitalize='none'
                autoCorrect='off'
                spellCheck={false}
                data-testid='transfer-code'
                maxLength={80}
                disabled={busy}
                onChange={event => {
                  code.current = event.target.value.trim();
                  setCanOpen(transferCode.safeParse(code.current).success);
                  setError('');
                }}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void loadPreview();
                  }
                }}
              />
            </label>
          )}
        </div>
        {activating && !blocked && (
          <label className='wivre-import-confirm'>
            <input type='checkbox' data-testid='transfer-activate' checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} disabled={busy} />
            {t('channels.transfer.activate')}
          </label>
        )}
        <DialogFooter pinned divided>
          {!writing && <Button variant='outline' onClick={onBack}><ArrowLeft aria-hidden />{t('common.back')}</Button>}
          <Button
            key={preview ? 'confirm' : 'preview'}
            disabled={!!blocked || busy || !canOpen || (!!activating && !acknowledged)}
            onClick={preview ? confirmImport : loadPreview}
            data-testid='transfer-submit'
          >
            {busy && <Loader2 className='animate-spin' aria-hidden />}
            {preview ? t('channels.dialogs.bulkImport.importButton', { count: preview.rows.length }) : t('channels.dialogs.bulkImport.previewButton')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RecipientKey({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation();
  const { isOwner } = usePermissions();
  const request = useRef<AbortController | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [manualCopy, setManualCopy] = useState('');
  useEffect(() => () => request.current?.abort(), []);
  if (!isOwner) return null;

  async function copyRecipient() {
    if (disabled || !window.isSecureContext || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const result = await apiRequest<unknown>('/admin/channel-transfer/recipient', {
        method: 'POST', requireAuth: true, body: {}, signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const { publicKey } = transferRecipient.parse(result);
      try {
        await copyTextToClipboard(publicKey);
        setManualCopy('');
        toast.success(t('common.success.copiedToClipboard'));
      } catch {
        setManualCopy(publicKey);
        toast.error(t('common.errors.copyFailed'));
      }
    } catch {
      if (!controller.signal.aborted) toast.error(t('channels.transfer.recipientFailed'));
    } finally {
      request.current = undefined;
      setBusy(false);
    }
  }

  return (
    <div className='wivre-import-recipient'>
      <div className='min-w-0 flex-1'>
        <h3 className='font-medium'>{t('channels.transfer.website')}</h3>
        <p className='text-muted-foreground mt-1 text-xs leading-relaxed'>
          {t(window.isSecureContext ? 'channels.transfer.websiteHint' : 'channels.transfer.secure')}
        </p>
      </div>
      <Button
        data-testid='channel-import-recipient'
        variant='outline'
        className='h-auto max-w-full whitespace-normal'
        onClick={copyRecipient}
        disabled={busy || disabled || !window.isSecureContext}
      >
        {busy ? <Loader2 className='animate-spin' aria-hidden /> : <KeyRound aria-hidden />}
        {t('channels.transfer.copyRecipient')}
      </Button>
      {manualCopy && (
        <Input
          className='basis-full font-mono'
          readOnly
          onFocus={event => event.currentTarget.select()}
          value={manualCopy}
          aria-label={t('channels.transfer.copyRecipient')}
        />
      )}
    </div>
  );
}

interface ExportProps {
  isOpen: boolean;
  onClose: () => void;
  channelIDs?: string[];
}

export function ChannelTransferExportDialog({ isOpen, onClose, channelIDs }: ExportProps) {
  const { isOwner } = usePermissions();
  return isOpen && isOwner ? <ExportSession onClose={onClose} channelIDs={channelIDs} /> : null;
}

function ExportSession({ onClose, channelIDs }: Omit<ExportProps, 'isOpen'>) {
  const { t } = useTranslation();
  // Freeze the scope shown to the user even if the table refreshes underneath.
  const [ids] = useState(() => [...new Set(channelIDs ?? [])]);
  const [all, setAll] = useState(false);
  const [result, setResult] = useState<TransferExport>();
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [saveStatus, setSaveStatus] = useState<Awaited<ReturnType<typeof saveChannelTransfer>>>();
  const request = useRef<AbortController | undefined>(undefined);
  const codeInput = useRef<HTMLInputElement>(null);
  const blocked = !window.isSecureContext ? 'channels.transfer.secure'
    : ids.length > channelTransferMaxRows ? 'channels.import.error.limit' : '';
  const ready = !blocked && !generating && (ids.length > 0 || all);
  useEffect(() => () => request.current?.abort(), []);

  async function generate() {
    if (!ready || request.current || result) return;
    const controller = new AbortController();
    request.current = controller;
    setGenerating(true);
    setError('');
    try {
      const value = await apiRequest<unknown>('/admin/channel-transfer/export', {
        method: 'POST', requireAuth: true, signal: controller.signal,
        body: { ids, all: ids.length === 0 && all },
      });
      if (controller.signal.aborted) return;
      const exported = transferExport.parse(value);
      if (ids.length && exported.count !== ids.length) throw new Error();
      setResult(exported);
    } catch {
      if (!controller.signal.aborted) setError('channels.transfer.exportFailed');
    } finally {
      request.current = undefined;
      setGenerating(false);
    }
  }

  async function copyCode() {
    if (!result) return;
    try {
      await copyTextToClipboard(result.code);
      toast.success(t('common.success.copiedToClipboard'));
    } catch {
      codeInput.current?.focus();
      codeInput.current?.select();
      toast.error(t('common.errors.copyFailed'));
    }
  }

  async function save() {
    if (!result || saving) return;
    setSaving(true);
    setSaveStatus(undefined);
    try {
      setSaveStatus(await saveChannelTransfer(result.document));
    } catch {
      setSaveStatus('unverified');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={next => { if (!next && !saving) onClose(); }}>
      <DialogContent
        data-testid='channel-export'
        showCloseButton={!saving}
        className='wivre-channel-exchange flex min-w-0 flex-col gap-4 overflow-hidden p-4 sm:max-w-xl sm:p-6'
      >
        <DialogHeader className='shrink-0 pr-7 text-start'>
          <DialogTitle className='flex items-center gap-2'>
            <FileLock2 size={20} aria-hidden />{t('channels.transfer.export')}
          </DialogTitle>
          <DialogDescription>
            {result ? t('channels.transfer.ready', { count: result.count }) : t('channels.transfer.exportHint')}
          </DialogDescription>
        </DialogHeader>
        <div className='wivre-exchange-body space-y-4'>
          {!!(blocked || error) && <p className='text-destructive' role='alert'>{t(blocked || error)}</p>}
          {!blocked && !result && (ids.length ? (
            <p className='bg-muted/60 rounded-lg border px-3 py-3 font-medium'>
              {t('channels.transfer.selection', { count: ids.length })}
            </p>
          ) : (
            <label className='wivre-import-confirm'>
              <input
                type='checkbox'
                checked={all}
                data-testid='channel-export-all'
                onChange={event => setAll(event.target.checked)}
                disabled={generating}
              />
              {t('channels.transfer.all')}
            </label>
          ))}
          {result && (
            <>
              <div className='space-y-2'>
                <div className='flex flex-wrap items-center justify-between gap-1'>
                  <label htmlFor='channel-export-code' className='font-medium'>{t('channels.transfer.code')}</label>
                  <Button data-testid='channel-export-copy' variant='outline' onClick={copyCode} className='h-auto max-w-full whitespace-normal'>
                    <Copy aria-hidden />{t('channels.transfer.copyCode')}
                  </Button>
                </div>
                <div className='relative'>
                  <Input
                    id='channel-export-code'
                    data-testid='channel-export-code'
                    type={reveal ? 'text' : 'password'}
                    dir='ltr'
                    ref={codeInput}
                    value={result.code}
                    className='h-11 pr-12 font-mono'
                    autoComplete='off'
                    autoCapitalize='none'
                    spellCheck={false}
                    readOnly
                    onFocus={event => event.currentTarget.select()}
                  />
                  <Button
                    className='absolute top-0.5 right-0.5'
                    variant='ghost'
                    size='icon-lg'
                    aria-label={t('channels.transfer.revealCode')}
                    aria-pressed={reveal}
                    onClick={() => setReveal(value => !value)}
                  >
                    {reveal ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                  </Button>
                </div>
                <p className='text-muted-foreground text-xs leading-relaxed'>{t('channels.transfer.storeCode')}</p>
              </div>
              {saveStatus && (
                <p role='status' className={saveStatus === 'unverified' || saveStatus === 'unavailable' ? 'text-destructive' : undefined}>
                  {t('channels.transfer.save.' + saveStatus)}
                </p>
              )}
            </>
          )}
        </div>
        <DialogFooter divided pinned>
          <Button variant='outline' data-testid='channel-export-close' disabled={saving} onClick={onClose}>
            {t(result ? 'common.buttons.close' : 'common.buttons.cancel')}
          </Button>
          {result ? (
            <Button onClick={save} data-testid='channel-export-download' disabled={saving}>
              {saving ? <Loader2 className='animate-spin' aria-hidden /> : <Download aria-hidden />}
              {t('channels.transfer.download')}
            </Button>
          ) : (
            <Button onClick={generate} data-testid='channel-export-submit' disabled={!ready}>
              {generating ? <Loader2 className='animate-spin' aria-hidden /> : <LockKeyhole aria-hidden />}
              {t('channels.transfer.generate')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
