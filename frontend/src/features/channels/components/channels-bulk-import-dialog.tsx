import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { graphqlRequest } from '@/gql/graphql';
import { ArrowLeft, ChevronLeft, ChevronRight, Copy, Download, FileText, Loader2, Upload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { isAndroidWebView } from '@/lib/browser-renderer';
import { copyTextToClipboard } from '@/lib/clipboard';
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
  channelImportMaxBytes,
  channelImportTemplate,
  existingNameIssues,
  parseChannelImport,
  readChannelFile,
  supportsImportKey,
  validImportKey,
  type ChannelImportFormat,
  type ChannelPreview,
  type ImportIssue,
  type ImportRow,
} from '../data/channel-import';
import { useAllChannelNames } from '../data/channels';
import { channelSnapshot, backupMaxBytes } from '../data/channel-snapshot';
import { ChannelBackupReview } from './channel-backup-review';
import { ChannelTransfer, readEnvelope } from './channel-transfer';

interface ChannelsBulkImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

function downloadTemplate(format: ChannelImportFormat) {
  const type = format === 'csv' ? 'text/csv' : 'application/json';
  const url = URL.createObjectURL(new Blob([channelImportTemplate(format)], { type: type + ';charset=utf-8' }));
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = 'wivre-channels.' + format;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export function ChannelsBulkImportDialog({ isOpen, onClose }: ChannelsBulkImportDialogProps) {
  const { channelPermissions } = usePermissions();
  // Unmount the entire session (including pasted data, files and password
  // inputs) on dismissal or a change in the user's write permission.
  return isOpen && channelPermissions.canBulkImport ? <ImportSession onClose={onClose} /> : null;
}

function ImportSession({ onClose }: Pick<ChannelsBulkImportDialogProps, 'onClose'>) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  // The Android document bridge only accepts opens and saves on the backup
  // page. Offer a text workflow there without widening its permissions.
  const pasteOnly = isAndroidWebView(navigator.userAgent);
  const { refetch } = useAllChannelNames({ enabled: false });
  const [format, setFormat] = useState<ChannelImportFormat>('wivchannels');
  const [source, setSource] = useState<string | File>('');
  const [reveal, setReveal] = useState(false);
  const { isOwner } = usePermissions();
  const [snapshot, setSnapshot] = useState<ReturnType<typeof channelSnapshot>>();
  const [transfer, setTransfer] = useState<ReturnType<typeof readEnvelope>>();
  const [preview, setPreview] = useState<ChannelPreview>();
  const [busy, setBusy] = useState<'reading' | 'checking' | 'writing'>();
  const [confirmed, setConfirmed] = useState(0);
  const [incomplete, setIncomplete] = useState<number>();
  const fileInput = useRef<HTMLInputElement>(null);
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

  const getTemplate = async () => {
    if (!pasteOnly) return downloadTemplate(format);
    try {
      await copyTextToClipboard(channelImportTemplate(format));
      toast.success(t('common.success.copiedToClipboard'));
    } catch {
      toast.error(t('common.errors.copyFailed'));
    }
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
    if (busy) return;
    setReveal(false);
    setBusy('reading');
    try {
      if (format === 'wivchannels' && typeof source !== 'string' && source.name.toLowerCase().endsWith('.json')) {
        if (!isOwner || !window.isSecureContext) {
          toast.error(t(!isOwner ? 'channels.transfer.owner' : 'channels.transfer.secure'));
          return;
        }
        if (source.size > backupMaxBytes) {
          toast.error(t('channels.backup.invalid'));
          return;
        }
        try {
          const parsed = channelSnapshot(new TextDecoder('utf-8', { fatal: true }).decode(await source.arrayBuffer()));
          if (session.current?.signal.aborted) return;
          const issues = await freshIssues(parsed.rows);
          if (session.current?.signal.aborted) return;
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
      const raw = typeof source === 'string' ? source : await readChannelFile(source, format);
      if (typeof raw !== 'string') {
        setPreview({ rows: [], issues: [raw] });
        return;
      }
      const envelope = format === 'wivchannels' ? readEnvelope(raw) : undefined;
      if (envelope) {
        setTransfer(envelope);
        return;
      }
      const parsed = parseChannelImport(raw, format);
      if (parsed.rows.length && !session.current?.signal.aborted) {
        parsed.issues.push(...(await freshIssues(parsed.rows)));
        parsed.issues.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
      }
      setPreview(parsed);
    } finally {
      setBusy(undefined);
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
        className='flex max-h-[calc(100dvh-1.5rem)] flex-col gap-3 overflow-hidden p-4 sm:max-w-3xl sm:gap-4 sm:p-6'
      >
        <DialogHeader className='shrink-0 pr-7 text-start [overflow-wrap:anywhere]'>
          <DialogTitle>{t('channels.dialogs.bulkImport.title')}</DialogTitle>
          <DialogDescription>{t('channels.import.disabled')}</DialogDescription>
        </DialogHeader>

        {incomplete !== undefined ? (
          <Alert variant='destructive' data-testid='channel-import-incomplete'>
            <AlertDescription>{t('channels.import.incomplete', { created: confirmed, total: incomplete })}</AlertDescription>
          </Alert>
        ) : preview ? (
          <Review
            configOnly={format === 'wivchannels'}
            preview={preview}
            writing={!!busy}
            invalidKey={invalidKey}
            onChange={(line, apiKey) => setPreview({
              ...preview, rows: preview.rows.map(row => row.line === line ? { ...row, apiKey } : row),
            })}
          />
        ) : (
          <div className='min-h-0 min-w-0 space-y-4 overflow-y-auto px-1 pb-1 text-sm [overflow-wrap:anywhere]'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div className='bg-muted flex max-w-full flex-wrap gap-1 rounded-lg p-1' role='group' aria-label={t('channels.import.format')}>
                {(['wivchannels', 'csv'] as const).map(option => (
                  <Button
                    key={option}
                    data-testid={'channel-import-format-' + option}
                    size='sm'
                    variant={format === option ? 'default' : 'ghost'}
                    aria-pressed={format === option}
                    disabled={!!busy}
                    className='h-auto min-h-10 max-w-full whitespace-normal'
                    onClick={() => {
                      if (option !== format) {
                        setSource('');
                        setReveal(false);
                        setFormat(option);
                      }
                    }}
                  >
                    {option === 'wivchannels' ? (isOwner && !pasteOnly ? 'Wivre · .wivchannels / .json' : 'Wivre · .wivchannels') : 'CSV'}
                  </Button>
                ))}
              </div>
              <Button
                variant='ghost'
                data-testid='channel-import-template'
                className='h-auto min-h-10 max-w-full whitespace-normal'
                onClick={getTemplate}
              >
                {pasteOnly ? (
                  <><Copy aria-hidden='true' /> {t('channels.import.copyTemplate')}</>
                ) : (
                  <><Download aria-hidden='true' /> {t('channels.import.template')}</>
                )}
              </Button>
            </div>
            <div className='space-y-1'>
              <p>{format === 'wivchannels' ? (isOwner && !pasteOnly ? t('channels.backup.hint') : t('channels.import.wivreHint')) : t('channels.import.csvHint')}</p>
              <details className='text-muted-foreground'>
                <summary className='cursor-pointer py-1'>{t('channels.dialogs.bulkImport.formatTitle')}</summary>
                <pre className='bg-muted mt-1 rounded-md p-3 text-xs leading-relaxed whitespace-pre-wrap'>
                  {channelImportTemplate(format)}
                </pre>
              </details>
            </div>
            {!pasteOnly && (
              <input
                ref={fileInput}
                type='file'
                accept={format === 'wivchannels' && isOwner ? '.wivchannels,.json' : '.' + format}
                hidden
                data-testid='channel-import-file'
                aria-label={t('channels.import.choose')}
                disabled={!!busy}
                onChange={event => {
                  const file = event.currentTarget.files?.[0];
                  if (file) {
                    setSource(file);
                    setReveal(false);
                  }
                  event.currentTarget.value = '';
                }}
              />
            )}
            <div className='flex flex-wrap items-center gap-2'>
              {!pasteOnly && (
                <Button
                  variant='outline'
                  className='h-auto min-h-11 max-w-full whitespace-normal'
                  onClick={() => fileInput.current?.click()}
                  disabled={!!busy}
                >
                  <Upload aria-hidden='true' /> {t('channels.import.choose')}
                </Button>
              )}
              <span className='text-muted-foreground text-xs'>{format === 'wivchannels' && isOwner && !pasteOnly && 'JSON ≤ 32 MiB · '}{t('channels.import.limits')}</span>
            </div>
            {typeof source === 'string' ? (
              <div className='space-y-2'>
                <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-1'>
                  <label className='font-medium' htmlFor='channel-import-text'>
                    {pasteOnly ? t('channels.import.pasteOnly') : t('channels.import.paste')}
                  </label>
                  <label className='flex cursor-pointer items-center gap-2 text-xs'>
                    <input type='checkbox' checked={reveal} onChange={event => setReveal(event.target.checked)} disabled={!!busy} />
                    {t('channels.import.reveal')}
                  </label>
                </div>
                <Textarea
                  id='channel-import-text'
                  data-testid='channel-import-input'
                  className={'h-36 max-h-64 field-sizing-fixed resize-y font-mono text-sm [overflow-wrap:anywhere]' +
                    (source && !reveal ? ' [-webkit-text-security:disc] not-supports-[-webkit-text-security:disc]:text-transparent' : '')}
                  value={source}
                  disabled={!!busy}
                  onChange={event => {
                    if (event.target.value.length > channelImportMaxBytes) {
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
                  placeholder={format === 'wivchannels' ? '{ "format": "wivre.channels", "version": 1, "channels": […] }' : 'type,name,baseURL,apiKey,supportedModels,defaultTestModel'}
                />
              </div>
            ) : (
              <div className='bg-muted flex items-center gap-2 rounded-lg px-3 py-1'>
                <FileText aria-hidden='true' className='size-4 shrink-0' />
                <span className='min-w-0 flex-1'>{source.name}</span>
                <Button size='icon-lg' variant='ghost' aria-label={t('channels.import.removeFile')} onClick={() => setSource('')} disabled={!!busy}>
                  <X aria-hidden='true' />
                </Button>
              </div>
            )}
            <p className='text-muted-foreground text-xs leading-relaxed'>{t('channels.import.local')}</p>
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
    <div className='flex min-h-0 min-w-0 flex-1 flex-col gap-2 text-sm [overflow-wrap:anywhere]' data-testid='channel-import-review'>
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
