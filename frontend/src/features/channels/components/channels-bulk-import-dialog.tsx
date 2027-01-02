import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { graphqlRequest } from '@/gql/graphql';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, FileCheck2, FileUp, Loader2, ShieldCheck, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { isAndroidWebView } from '@/lib/browser-renderer';
import { usePermissions } from '@/hooks/usePermissions';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  channelImportBatch,
  channelImportBatchSize,
  existingNameIssues,
  inspectChannelInput,
  readEnvelope,
  readChannelFile,
  supportsImportKey,
  validImportKey,
  type ChannelPreview,
  type ImportIssue,
  type ImportRow,
} from '../data/channel-import';
import { useAllChannelNames } from '../data/channels';
import { channelSnapshot, backupMaxBytes } from '../data/channel-snapshot';
import { ChannelBackupReview } from './channel-backup-review';
import { ChannelTransfer, RecipientKey } from './channel-transfer';
import './channel-import.css';

interface ChannelsBulkImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  prefill?: string;
}

export function ChannelsBulkImportDialog({ isOpen, onClose, prefill }: ChannelsBulkImportDialogProps) {
  const { channelPermissions, isOwner } = usePermissions();
  // Dismissal and lost permissions must also discard pasted data, files and keys.
  return isOpen && channelPermissions.canBulkImport
    ? <ImportSession key={isOwner ? 'owner' : 'writer'} onClose={onClose} prefill={prefill} isOwner={isOwner} />
    : null;
}

function ImportSession({ onClose, prefill, isOwner }: Omit<ChannelsBulkImportDialogProps, 'isOpen'> & { isOwner: boolean }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { refetch } = useAllChannelNames({ enabled: false });
  const [settingsOnly, setSettingsOnly] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [source, setSource] = useState<string | File>('');
  const [reveal, setReveal] = useState(false);
  const [snapshot, setSnapshot] = useState<ReturnType<typeof channelSnapshot>>();
  const [transfer, setTransfer] = useState(() => prefill === undefined ? undefined : readEnvelope(prefill));
  const [invalidLink, setInvalidLink] = useState(prefill !== undefined && !transfer);
  const [preview, setPreview] = useState<ChannelPreview>();
  const [busy, setBusy] = useState<'reading' | 'checking' | 'writing'>();
  const [confirmed, setConfirmed] = useState(0);
  const [incomplete, setIncomplete] = useState<number>();
  const fileInput = useRef<HTMLInputElement>(null);
  const chooseFile = (file?: File) => {
    if (!file || busy) return;
    setSource(file);
    setInvalidLink(false);
    setReveal(false);
  };
  const session = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    session.current = controller;
    return () => controller.abort();
  }, []);

  const closeSession = () => {
    session.current?.abort();
    onClose();
  };

  const freshIssues = async (rows: Pick<ImportRow, 'line' | 'name'>[]): Promise<ImportIssue[]> => {
    // Include archived channels and bypass the normal five-minute names cache.
    try {
      const result = await refetch();
      if (result.isError || !result.data) return [{ reason: 'names' }];
      return existingNameIssues(rows, result.data);
    } catch {
      return [{ reason: 'names' }];
    }
  };

  const handlePreview = async () => {
    if (busy || !session.current) return;
    const { signal } = session.current;
    setReveal(false);
    setBusy('reading');
    try {
      const raw = typeof source === 'string' ? source : await readChannelFile(source);
      if (signal.aborted) return;
      if (typeof raw !== 'string') {
        setPreview({ rows: [], issues: [raw] });
        return;
      }
      const input = inspectChannelInput(raw);
      if (input.kind === 'encrypted') {
        setTransfer(input.file);
        return;
      }
      if (input.kind === 'snapshot') {
        if (!isOwner || !window.isSecureContext) {
          toast.error(t(!isOwner ? 'channels.transfer.owner' : 'channels.transfer.secure'));
          return;
        }
        try {
          const parsed = channelSnapshot(raw);
          const issues = await freshIssues(parsed.rows);
          if (signal.aborted) return;
          if (issues.length) setPreview({ rows: [], issues });
          else {
            setSource('');
            setSnapshot(parsed);
          }
        } catch {
          toast.error(t('channels.backup.invalid'));
        }
        return;
      }
      const { preview } = input;
      if (preview.rows.length) {
        preview.issues.push(...(await freshIssues(preview.rows)));
        if (signal.aborted) return;
        preview.issues.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
      }
      setSettingsOnly(input.settingsOnly);
      setPreview(preview);
    } finally {
      if (!signal.aborted) setBusy(undefined);
    }
  };

  const invalidKey = preview?.rows.find(row => !validImportKey(row.type, row.apiKey));
  const allowImport = preview && !preview.issues.length && !!preview.rows.length && !invalidKey && !busy;

  const handleImport = async () => {
    if (!allowImport || !preview || !session.current) return;
    const controller = session.current;
    const { signal } = controller;
    setBusy('checking');
    let created = 0;
    let attempted = false;
    try {
      const conflicts = await freshIssues(preview.rows);
      if (signal.aborted) return;
      if (conflicts.length) {
        setPreview({ ...preview, issues: conflicts });
        return;
      }

      setBusy('writing');
      // Keep confidential input out of the shared query and mutation caches.
      // Small, sequential transactions bound request size and let us report
      // precisely how many writes were acknowledged before an interruption.
      for (let i = 0; i < preview.rows.length; i += channelImportBatchSize) {
        if (signal.aborted) return;
        const batch = preview.rows.slice(i, i + channelImportBatchSize);
        const { query, variables } = channelImportBatch(batch);
        attempted = true;
        const timeout = setTimeout(() => controller.abort(), 60_000);
        const data = await graphqlRequest<Record<string, { id: string; name: string; status: string }>>(
          query, variables, undefined, { signal }
        ).finally(() => clearTimeout(timeout));
        for (const [index, row] of batch.entries()) {
          const saved = data['row' + index];
          if (!saved?.id || saved.name !== row.name || saved.status !== (row.status === 'archived' ? 'archived' : 'disabled')) throw new Error('Unconfirmed import');
        }
        created += batch.length;
        setConfirmed(created);
      }
      if (!signal.aborted) {
        toast.success(t('channels.messages.bulkImportSuccess', { created }));
        onClose();
      }
    } catch {
      // No automatic retries. The server may have committed a batch before
      // the response was lost. Never echo raw server diagnostics or secrets.
      setSource('');
      setPreview(undefined);
      setIncomplete(preview.rows.length);
    } finally {
      setBusy(undefined);
      if (attempted) {
        void queryClient.invalidateQueries({ queryKey: ['channels'] });
        void queryClient.invalidateQueries({ queryKey: ['allChannelSummarys'] });
      }
    }
  };

  if (snapshot) return <ChannelBackupReview snapshot={snapshot} onBack={() => setSnapshot(undefined)} onClose={onClose} />;
  if (transfer) return <ChannelTransfer file={transfer} onClose={onClose} onBack={() => setTransfer(undefined)} />;

  const writing = busy === 'writing';
  const ready = typeof source === 'string' ? !!source.trim() : true;
  return (
    <Dialog open onOpenChange={next => { if (!next && !writing) closeSession(); }}>
      <DialogContent
        data-testid='channel-import'
        showCloseButton={!writing}
        className={'wivre-channel-exchange flex min-w-0 flex-col gap-4 overflow-hidden p-4 sm:p-6 ' +
          (preview ? 'sm:max-w-3xl' : 'sm:max-w-xl')}
      >
        <DialogHeader className='shrink-0 pr-7 text-start [overflow-wrap:anywhere]'>
          <DialogTitle>{t('channels.dialogs.bulkImport.title')}</DialogTitle>
          <DialogDescription>{t(preview || !isOwner ? 'channels.import.disabled' : 'channels.import.intro')}</DialogDescription>
        </DialogHeader>

        {incomplete !== undefined ? (
          <Alert variant='destructive' data-testid='channel-import-incomplete'>
            <AlertDescription>{t('channels.import.incomplete', { created: confirmed, total: incomplete })}</AlertDescription>
          </Alert>
        ) : preview ? (
          <Review
            configOnly={settingsOnly}
            preview={preview}
            writing={!!busy}
            invalidKey={invalidKey}
            onChange={(line, apiKey) => setPreview({
              ...preview, rows: preview.rows.map(row => row.line === line ? { ...row, apiKey } : row),
            })}
          />
        ) : (
          <div className='wivre-exchange-body space-y-4'>
            {invalidLink && <p className='text-destructive' role='alert'>{t('channels.transfer.invalid')}</p>}
            <input
              ref={fileInput}
              type='file'
              accept={isAndroidWebView(navigator.userAgent) ? '.json,application/json,.csv,text/csv' : '.json,application/json,.csv,text/csv,.wivchannels'}
              hidden
              data-testid='channel-import-file'
              aria-label={t('channels.import.choose')}
              disabled={!!busy}
              onChange={event => {
                chooseFile(event.currentTarget.files?.[0]);
                event.currentTarget.value = '';
              }}
            />
            <div
              className='wivre-import-drop'
              data-dragging={dragging}
              data-selected={typeof source !== 'string'}
              onDragOver={event => {
                event.preventDefault();
                if (!busy) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={event => {
                event.preventDefault();
                setDragging(false);
                if (event.dataTransfer.files.length > 1) {
                  toast.error(t('channels.import.oneFile'));
                  return;
                }
                chooseFile(event.dataTransfer.files[0]);
              }}
            >
              <button
                type='button'
                className='wivre-import-picker'
                data-testid='channel-import-choose'
                aria-label={t(typeof source === 'string' ? 'channels.import.choose' : 'channels.import.replaceFile')}
                aria-describedby='channel-import-file-hint'
                onClick={() => fileInput.current?.click()}
                disabled={!!busy}
              >
                {typeof source === 'string' ? (
                  <>
                    <FileUp aria-hidden />
                    <span>
                      <strong>{t('channels.import.choose')}</strong>
                      <small id='channel-import-file-hint'>{t('channels.import.drop')}</small>
                    </span>
                  </>
                ) : (
                  <>
                    <FileCheck2 aria-hidden />
                    <span>
                      <strong id='channel-import-file-hint' dir='auto'>{source.name}</strong>
                      <small>{t('channels.import.replaceFile')}</small>
                    </span>
                  </>
                )}
              </button>
              {typeof source !== 'string' && (
                <Button size='icon-lg' variant='ghost' aria-label={t('channels.import.removeFile')} onClick={() => setSource('')} disabled={!!busy}>
                  <X aria-hidden />
                </Button>
              )}
            </div>
            {typeof source === 'string' && (
              <div className='space-y-2'>
                <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-1'>
                  <label className='font-medium' htmlFor='channel-import-text'>{t('channels.import.paste')}</label>
                  <label className='flex cursor-pointer items-center gap-2 text-xs'>
                    <input type='checkbox' checked={reveal} onChange={event => setReveal(event.target.checked)} disabled={!!busy} />
                    {t('channels.import.reveal')}
                  </label>
                </div>
                <Textarea
                  id='channel-import-text'
                  data-testid='channel-import-input'
                  className={'h-24 max-h-52 field-sizing-fixed resize-y font-mono text-sm [overflow-wrap:anywhere]' +
                    (source && !reveal ? ' [-webkit-text-security:disc] not-supports-[-webkit-text-security:disc]:text-transparent' : '')}
                  value={source}
                  disabled={!!busy}
                  onChange={event => {
                    setInvalidLink(false);
                    if (event.target.value.length > backupMaxBytes) {
                      setPreview({ rows: [], issues: [{ reason: 'size' }] });
                      setSource('');
                      setReveal(false);
                    } else {
                      setSource(event.target.value);
                    }
                  }}
                  autoComplete='off'
                  autoCapitalize='none'
                  autoCorrect='off'
                  spellCheck={false}
                  placeholder={t(isOwner ? 'channels.import.placeholder' : 'channels.dialogs.bulkImport.inputLabel')}
                />
              </div>
            )}
            {isOwner && <RecipientKey disabled={!!busy} />}
            <p className='text-muted-foreground flex gap-2 text-xs leading-relaxed'>
              <ShieldCheck aria-hidden className='mt-0.5 size-4 shrink-0' />
              {t('channels.import.local')}
            </p>
          </div>
        )}

        <DialogFooter pinned divided className='[&_button]:h-auto [&_button]:max-w-full [&_button]:whitespace-normal'>
          {!writing && (
            <Button variant='outline' className={preview ? 'max-sm:hidden' : undefined} onClick={closeSession} data-testid='channel-import-cancel'>
              {incomplete !== undefined ? t('common.buttons.close') : t('common.buttons.cancel')}
            </Button>
          )}
          {incomplete === undefined && (preview ? (
            <>
              {!busy && (
                <Button variant='outline' onClick={() => setPreview(undefined)} data-testid='channel-import-back'>
                  <ArrowLeft aria-hidden='true' /> {t('common.back')}
                </Button>
              )}
              <Button onClick={handleImport} disabled={!allowImport} data-testid='channel-import-submit'>
                {busy ? (
                  <><Loader2 className='animate-spin' aria-hidden='true' /> {confirmed} / {preview.rows.length}</>
                ) : t('channels.dialogs.bulkImport.importButton', { count: preview.rows.length })}
              </Button>
            </>
          ) : (
            <Button onClick={handlePreview} disabled={!ready || !!busy} data-testid='channel-import-preview'>
              {busy && <Loader2 className='animate-spin' aria-hidden='true' />}
              {t('channels.dialogs.bulkImport.previewButton')}
              {!busy && <ArrowRight aria-hidden />}
            </Button>
          ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const pageSize = 20;

function Review({ preview, invalidKey, writing, onChange, configOnly }: {
  configOnly: boolean;
  preview: ChannelPreview;
  invalidKey?: ImportRow;
  writing: boolean;
  onChange: (line: number, apiKey: string) => void;
}) {
  const { t } = useTranslation();
  const [offset, setOffset] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const { rows, issues } = preview;
  const last = Math.min(offset + pageSize, rows.length);
  const changePage = (next: number) => {
    setOffset(next);
    scroller.current?.scrollTo(0, 0);
  };
  const blocked = !!issues.length;
  return (
    <div className='wivre-import-review flex min-h-0 min-w-0 flex-1 flex-col gap-2 text-sm [overflow-wrap:anywhere]' data-testid='channel-import-review'>
      <div className='flex flex-wrap items-center justify-between gap-1'>
        <div role='status' className='flex flex-wrap items-center gap-2'>
          <strong>{t('channels.dialogs.bulkImport.previewTitle')}</strong>
          {!blocked && <Badge variant='secondary'>{t('channels.dialogs.bulkImport.validRecords', { count: rows.length })}</Badge>}
          {blocked && <Badge variant='destructive'>{t('channels.dialogs.bulkImport.errors', { count: issues.length })}</Badge>}
        </div>
        {rows.length > pageSize && (
          <div className='flex items-center gap-1 text-xs'>
            <Button size='icon-lg' variant='ghost' disabled={!offset} aria-label={t('pagination.previousPage')} onClick={() => changePage(offset - pageSize)}>
              <ChevronLeft aria-hidden='true' />
            </Button>
            {offset + 1}–{last} / {rows.length}
            <Button size='icon-lg' variant='ghost' disabled={last === rows.length} aria-label={t('pagination.nextPage')} onClick={() => changePage(last)}>
              <ChevronRight aria-hidden='true' />
            </Button>
          </div>
        )}
      </div>
      <div className='min-h-0 space-y-3 overflow-y-auto px-1 pb-1' ref={scroller}>
        {blocked || invalidKey ? (
          <Alert variant='destructive' data-testid='channel-import-error'>
            <AlertDescription>
              <strong>{t('channels.dialogs.bulkImport.status.blockedHint')}</strong>
              <ul className='space-y-1'>
                {(blocked ? issues : [{ line: invalidKey?.line, reason: 'key' }]).map(({ line, reason }) => (
                  <li key={reason + '-' + line}>
                    {line && <strong>{t('channels.import.row', { line })} · </strong>}
                    {t('channels.import.error.' + reason)}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : (
          <p className='text-muted-foreground'>{configOnly ? t('channels.backup.noCredentials') : t('channels.import.checkDestination')}</p>
        )}
        {rows.slice(offset, last).map(row => (
          <article key={row.line} className='min-w-0 space-y-2 rounded-lg border p-3' data-testid={'channel-import-row-' + row.line}>
            <div className='flex flex-wrap items-center gap-2'>
              <span className='text-muted-foreground text-xs'>{t('channels.import.row', { line: row.line })}</span>
              <strong className='min-w-0'>{row.name}</strong>
              <Badge variant='outline' className='min-w-0 whitespace-normal'>{row.type}</Badge>
              {row.status && (
                <span className='text-muted-foreground text-xs'>{t('channels.import.original')} · {t('channels.status.' + row.status)}</span>
              )}
            </div>
            <p className='font-mono text-xs' dir='ltr'>{row.baseURL}</p>
            <div className='text-muted-foreground space-y-1 text-xs'>
              <p>{t('channels.dialogs.fields.defaultTestModel.label')} · {row.defaultTestModel}</p>
              <details>
                <summary className='cursor-pointer'>{t('channels.dialogs.bulkImport.fieldLabels.supportedModels')} ({row.supportedModels.length})</summary>
                <p className='pt-1'>{row.supportedModels.join(', ')}</p>
              </details>
              {!!row.tags?.length && <p>{t('channels.columns.tags')} · {row.tags.join(', ')}</p>}
              {row.orderingWeight !== undefined && <p>{t('channels.columns.orderingWeight')} · {row.orderingWeight}</p>}
            </div>
            {!blocked && (supportsImportKey(row.type) ? (
              <label className='block space-y-1'>
                <span className='text-xs font-medium'>{t('channels.import.optionalKey')}</span>
                <Input
                  type='password'
                  autoComplete='new-password'
                  autoCapitalize='none'
                  autoCorrect='off'
                  spellCheck={false}
                  data-testid={'channel-import-key-' + row.line}
                  aria-label={t('channels.import.row', { line: row.line }) + ' · ' + t('channels.import.optionalKey')}
                  aria-invalid={!validImportKey(row.type, row.apiKey)}
                  value={row.apiKey}
                  onChange={event => onChange(row.line, event.target.value)}
                  disabled={writing}
                />
              </label>
            ) : (
              <p className='text-muted-foreground text-xs'>{t('channels.import.configureLater')}</p>
            ))}
          </article>
        ))}
      </div>
    </div>
  );
}
