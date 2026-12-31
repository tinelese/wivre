import { useState } from 'react';
import { Ban, Eye, EyeOff, RotateCcw, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { maskChannelKey } from '../data/channel-key-edits';

type Confirmation =
  | { action: 'remove'; indexes: number[] }
  | { action: 'enable' | 'disable'; index: number };

interface SavedKeysProps {
  keys: readonly string[];
  removed: ReadonlySet<number>;
  disabled: ReadonlySet<string>;
  canWrite: boolean;
  replacing: boolean;
  canRemoveLast: boolean;
  busy: boolean;
  onRemove: (indexes: number[]) => boolean;
  onRestore: (index: number) => void;
  onToggle?: (index: number, enable: boolean) => Promise<void>;
}

// The side panel reuses the inline list and adds search, batch selection and
// immediate status changes. Neither view writes an existing key into an input.
export function ChannelSavedKeys({ keys, removed, disabled, canWrite, replacing, canRemoveLast, busy, onRemove, onRestore, onToggle }: SavedKeysProps) {
  const { t } = useTranslation();
  const [revealed, setRevealed] = useState<number | null>(null);
  const [selected, setSelected] = useState(new Set<number>());
  const [confirm, setConfirm] = useState<Confirmation>();
  const [search, setSearch] = useState('');
  if (!canWrite) return null;
  const needle = search.trim().toLowerCase();
  const enabled = keys.filter((key, index) => !disabled.has(key) && !removed.has(index)).length;
  const canRemoveSelected = canRemoveLast || keys.some((key, index) => !disabled.has(key) && !removed.has(index) && !selected.has(index));
  const rows = keys.map((key, index) => ({ index, label: maskChannelKey(key) }))
    .filter(({ label, index }) => !needle || label.toLowerCase().includes(needle) || String(index + 1) === needle);
  const manager = !!onToggle;
  function requestConfirmation(value: Confirmation) {
    setRevealed(null);
    setConfirm(value);
  }

  async function applyConfirmation() {
    if (!confirm || busy || !canWrite || replacing) return;
    if (confirm.action === 'remove') {
      if (onRemove(confirm.indexes)) setSelected(new Set());
    } else if (onToggle) {
      try {
        await onToggle(confirm.index, confirm.action === 'enable');
      } catch {
        // The mutation reports the failure and retains the current list.
      }
    }
    setConfirm(undefined);
  }

  return (
    <>
      {manager && (
        <Input
          type='search'
          aria-label={t('channels.editor.filterKeys')}
          placeholder={t('channels.editor.filterKeys')}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setRevealed(null);
          }}
          autoComplete='off'
          className='mb-2'
        />
      )}
      <ul className={manager ? 'wivre-editor-results wivre-saved-keys' : 'wivre-saved-keys wivre-inline-keys'}
        aria-label={t('channels.editor.savedCount', { count: keys.length })}>
        {!rows.length && <li role='status' className='text-muted-foreground p-2 text-sm'>{t('wivre.noMatch')}</li>}
        {rows.map(({ index, label }) => {
          const isDisabled = disabled.has(keys[index]);
          const isRemoved = removed.has(index);
          const visible = revealed === index && canWrite;
          const lastEnabled = !isDisabled && enabled <= 1;
          const preventRemoval = !isRemoved && lastEnabled && !canRemoveLast;
          return (
            <li key={index} data-testid='channel-key-row' data-removed={isRemoved || replacing}>
              {manager && canWrite && (
                <Checkbox
                  checked={selected.has(index)}
                  aria-label={t('common.columns.selectRow') + ' ' + (index + 1)}
                  disabled={busy || isRemoved || replacing}
                  onCheckedChange={(checked) => {
                    const next = new Set(selected);
                    if (checked) next.add(index);
                    else next.delete(index);
                    setSelected(next);
                  }}
                />
              )}
              <span className='text-muted-foreground text-xs tabular-nums'>{index + 1}</span>
              <code className='text-sm' data-testid='channel-key-mask'>{label}</code>
              {isDisabled && <Badge variant='secondary'>{t('channels.dialogs.fields.apiKey.disabled')}</Badge>}
              {(isRemoved || replacing) && <span className='text-destructive text-xs'>{t('channels.editor.pendingRemoval')}</span>}
              {canWrite && (
                <div className='wivre-editor-key-actions'>
                  <button type='button' aria-pressed={visible} data-testid='channel-toggle-key'
                    title={t(visible ? 'channels.editor.hide' : 'channels.editor.showSaved')}
                    aria-label={t(visible ? 'channels.editor.hide' : 'channels.editor.showSaved') + ' ' + (index + 1)}
                    onClick={() => setRevealed(visible ? null : index)}>
                    {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                  </button>
                  {manager && !isRemoved && !replacing && (
                    <button type='button' disabled={busy || lastEnabled}
                      aria-label={t(isDisabled ? 'channels.dialogs.keyManagement.enable' : 'channels.dialogs.keyManagement.disable')}
                      title={lastEnabled ? t('channels.dialogs.fields.apiKey.mustKeepOneEnabled')
                        : t(isDisabled ? 'channels.dialogs.keyManagement.enable' : 'channels.dialogs.keyManagement.disable')}
                      onClick={() => requestConfirmation({ action: isDisabled ? 'enable' : 'disable', index })}>
                      {isDisabled ? <RotateCcw aria-hidden /> : <Ban aria-hidden />}
                    </button>
                  )}
                  {!replacing && (
                    <button type='button' disabled={busy || preventRemoval}
                      data-testid={isRemoved ? 'channel-undo-key' : 'channel-remove-key'}
                      aria-label={t(isRemoved ? 'channels.editor.restoreKey' : 'channels.dialogs.keyManagement.delete') + ' ' + (index + 1)}
                      title={preventRemoval ? t('channels.dialogs.fields.apiKey.mustKeepOneEnabled')
                        : t(isRemoved ? 'channels.editor.restoreKey' : 'channels.dialogs.keyManagement.delete')}
                      onClick={() => isRemoved ? onRestore(index) : requestConfirmation({ action: 'remove', indexes: [index] })}>
                      {isRemoved ? <RotateCcw aria-hidden /> : <Trash2 aria-hidden />}
                    </button>
                  )}
                </div>
              )}
              {visible && <code className='wivre-editor-secret' data-testid='channel-saved-key'>{keys[index]}</code>}
            </li>
          );
        })}
      </ul>
      {manager && canWrite && keys.length > 1 && (
        <div className='mt-2 flex flex-wrap gap-2 border-t pt-2'>
          <Button type='button' variant='destructive' size='sm' disabled={!selected.size || !canRemoveSelected || busy || replacing}
            title={selected.size && !canRemoveSelected ? t('channels.dialogs.fields.apiKey.mustKeepOneEnabled') : undefined}
            onClick={() => requestConfirmation({ action: 'remove', indexes: [...selected] })}>
            {t('channels.dialogs.fields.apiKey.removeSelected', { count: selected.size })}
          </Button>
          <Button type='button' variant='outline' size='sm' disabled={!selected.size} onClick={() => setSelected(new Set())}>
            {t('channels.dialogs.fields.apiKey.clearSelection')}
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(open) => { if (!open) setConfirm(undefined); }}
        title={t(confirm?.action === 'remove' ? 'channels.dialogs.keyManagement.delete'
          : confirm?.action === 'enable' ? 'channels.dialogs.keyManagement.enable' : 'channels.dialogs.keyManagement.disable')}
        desc={confirm?.action === 'remove'
          ? t('channels.dialogs.fields.apiKey.confirmRemoveSelected', { count: confirm.indexes.length })
          : t(confirm?.action === 'enable' ? 'channels.dialogs.fields.apiKey.confirmEnable' : 'channels.dialogs.fields.apiKey.confirmDisable')}
        cancelBtnText={t('common.buttons.cancel')}
        confirmText={t('common.buttons.confirm')}
        disabled={busy}
        destructive={confirm?.action !== 'enable'}
        handleConfirm={() => void applyConfirmation()}
      />
    </>
  );
}
