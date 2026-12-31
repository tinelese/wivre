import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent, ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, Pencil, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { createStore, useStore, type StoreApi } from 'zustand';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useUpdateChannel } from '../data/channels';
import type { Channel, ChannelConnection } from '../data/schema';
import { planInlineEdit, withSavedField, type InlineDraft, type InlineField } from './channel-inline-edit';

type Drafts = Partial<Record<string, InlineDraft & { detail: boolean }>>;
const readOnly = createStore<Drafts>(() => ({}));
const DraftContext = createContext<StoreApi<Drafts>>(readOnly);

// The list and inspector share a single in-memory draft per channel/field.
// A failed edit survives paging, filters, or moving a cell to another line.
// Subscribe only the affected cells so typing doesn't re-render the list.
export function ChannelListEdits({ canWrite, children }: { canWrite: boolean; children: ReactNode }) {
  const [store] = useState(() => createStore<Drafts>(() => ({})));
  return <DraftContext.Provider value={canWrite ? store : readOnly}>{children}</DraftContext.Provider>;
}

interface InlineCellProps {
  channel: Channel;
  field: InlineField;
  detail?: boolean;
}

export function ChannelInlineCell({ channel, field, detail = false }: InlineCellProps) {
  const { t } = useTranslation();
  const store = useContext(DraftContext);
  const trigger = useRef<HTMLButtonElement>(null);
  const isRemark = field === 'remark';
  const testId = `channel-${detail ? 'detail-' : ''}${isRemark ? 'remark' : 'weight'}`;
  const label = t(isRemark ? 'channels.columns.remark' : 'channels.columns.orderingWeight');
  const initial = String(channel[field] ?? '');
  const canEdit = store !== readOnly && channel[field] !== undefined && !!channel.updatedAt;
  const draftKey = channel.id + ':' + field;
  const draft = useStore(store, (drafts) => drafts[draftKey]);

  function setDraft(next: InlineDraft | undefined) {
    if (!canEdit) return;
    if (next) {
      store.setState({ [draftKey]: { ...next, detail } });
    } else {
      store.setState((previous) => {
        const remaining = { ...previous };
        delete remaining[draftKey];
        return remaining;
      }, true);
    }
  }

  function open() {
    if (canEdit && !draft?.saving) setDraft(draft ?? { original: initial, value: initial });
  }

  if (canEdit && draft?.detail === detail) {
    return (
      <InlineEditor
        channel={channel}
        field={field}
        testId={testId}
        accessibleName={label + ' · ' + channel.name}
        draft={draft}
        setDraft={setDraft}
        restoreFocus={() => requestAnimationFrame(() => {
          if (document.activeElement === document.body) trigger.current?.focus({ preventScroll: true });
        })}
      />
    );
  }

  const title = t('channels.inline.edit', { field: label });
  return (
    <div className='channel-inline' data-field={field} data-detail={detail}>
      <span
        data-testid={testId}
        className='channel-inline-value'
        data-empty={!initial}
        title={initial || (canEdit ? title : undefined)}
        onDoubleClick={canEdit ? open : undefined}
      >
        {initial || (canEdit && isRemark ? t('channels.inline.addRemark') : '—')}
      </span>
      {canEdit && (
        <button
          ref={trigger}
          type='button'
          data-testid={testId + '-edit'}
          aria-label={title + ' · ' + channel.name}
          aria-keyshortcuts='F2'
          title={title}
          disabled={draft?.saving}
          onClick={open}
          onKeyDown={(event) => { if (event.key === 'F2') open(); }}
        >
          <Pencil aria-hidden size={13} />
        </button>
      )}
    </div>
  );
}

interface InlineEditorProps extends InlineCellProps {
  testId: string;
  accessibleName: string;
  draft: InlineDraft;
  setDraft: (draft?: InlineDraft) => void;
  restoreFocus: () => void;
}

function InlineEditor({ channel, field, testId, accessibleName, draft, setDraft, restoreFocus }: InlineEditorProps) {
  const { t } = useTranslation();
  const { mutateAsync } = useUpdateChannel();
  const queryClient = useQueryClient();
  const id = useId();
  const editor = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const composing = useRef(false);
  const focusOnMount = useRef(!draft.saving && !draft.error);
  const isRemark = field === 'remark';
  const plan = planInlineEdit(channel, field, draft);
  const conflict = plan.kind === 'conflict';

  useEffect(() => {
    if (!focusOnMount.current) return;
    const input = editor.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input,textarea');
    input?.focus();
    if (!isRemark) input?.select();
  }, [isRemark]);

  function close(focus: boolean) {
    busy.current = true;
    setDraft(undefined);
    if (focus) restoreFocus();
  }

  async function save(reason: 'blur' | 'keyboard' | 'button') {
    if (busy.current || draft.saving || composing.current) return;
    if (reason === 'blur' && draft.error) return;
    const change = conflict && reason === 'button' ? planInlineEdit(channel, field, draft, true) : plan;
    if (change.kind === 'unchanged') {
      close(reason !== 'blur');
      return;
    }
    if (change.kind === 'invalid') {
      setDraft({ ...draft, error: 'invalid' });
      return;
    }
    if (change.kind !== 'write') return;
    busy.current = true;
    setDraft({ ...draft, saving: true, error: undefined });
    try {
      const saved = await mutateAsync(change.variables);
      const update = (entry: Channel) => withSavedField(entry, field, change.variables.expectedUpdatedAt, saved);
      // Refetching runs in the background. Echo the confirmed value now so
      // reopening the editor immediately cannot start from stale text.
      queryClient.setQueriesData<ChannelConnection>({ queryKey: ['channels'] }, (page) => {
        const index = page?.edges?.findIndex(({ node }) => node.id === saved.id) ?? -1;
        if (!page || index < 0) return undefined;
        const edge = page.edges[index];
        const node = update(edge.node);
        if (node === edge.node) return undefined;
        const edges = page.edges.slice();
        edges[index] = { ...edge, node };
        return { ...page, edges };
      });
      queryClient.setQueryData<Channel>(['channel', saved.id], (entry) => {
        if (!entry) return undefined;
        const updated = update(entry);
        return entry === updated ? undefined : updated;
      });
      close(reason !== 'blur' && !!editor.current?.contains(document.activeElement));
    } catch {
      busy.current = false;
      setDraft({ ...draft, error: 'failed' });
      // A failed precondition can precede the next poll. Show the latest
      // value without altering the operator's draft.
      void queryClient.invalidateQueries({ queryKey: ['channels'] });
      void queryClient.invalidateQueries({ queryKey: ['channel', channel.id] });
    }
  }

  function keyDown(event: KeyboardEvent) {
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (!busy.current && !draft.saving) close(true);
    } else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement) && !(isRemark && event.shiftKey)) {
      event.preventDefault();
      void save('keyboard');
    }
  }

  const error = draft.error === 'invalid'
    ? t('channels.dialogs.bulkOrdering.errors.invalidWeight', { min: 0, max: 100 })
    : conflict ? t('channels.inline.changed', { value: String(channel[field] ?? '') || '—' })
    : draft.error ? t('channels.inline.failed') : undefined;
  const feedback = error || (!isRemark ? t('channels.inline.weightHint') : undefined);
  const inputProps = {
    'data-testid': testId + '-input',
    'aria-label': accessibleName,
    'aria-invalid': !!error,
    'aria-describedby': feedback ? id : undefined,
    value: draft.value,
    readOnly: !!draft.saving,
    onCompositionStart: () => { composing.current = true; },
    onCompositionEnd: () => { composing.current = false; },
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setDraft({ ...draft, value: event.currentTarget.value, error: undefined });
    },
  };
  const saveLabel = t(draft.saving ? 'common.buttons.saving' : conflict ? 'channels.inline.saveMine' : 'common.buttons.save');

  return (
    <div
      ref={editor}
      className='channel-inline-editor'
      data-field={field}
      aria-busy={!!draft.saving}
      onKeyDown={keyDown}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        // A breakpoint change can remove and re-mount the editor. Only
        // persist a real focus change, not the removal of the previous node.
        queueMicrotask(() => {
          if (editor.current?.isConnected && !editor.current.contains(document.activeElement)) void save('blur');
        });
      }}
    >
      <div className='channel-inline-form'>
        {isRemark
          ? <Textarea {...inputProps} rows={2} title={t('channels.inline.shortcuts')} />
          : <Input {...inputProps} type='number' min={0} max={100} step={1} inputMode='numeric' />}
        <div>
          <button
            type='button'
            data-testid={testId + '-cancel'}
            disabled={draft.saving}
            title={t('common.buttons.cancel')}
            aria-label={t('common.buttons.cancel') + ' · ' + accessibleName}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => close(true)}
          >
            <X aria-hidden size={15} />
          </button>
          <button
            key={conflict ? 'replace-' + channel.updatedAt : 'save'}
            type='button'
            data-testid={testId + '-save'}
            disabled={draft.saving}
            title={saveLabel}
            aria-label={saveLabel + ' · ' + accessibleName}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => void save('button')}
          >
            {draft.saving ? <Loader2 className='animate-spin' aria-hidden size={15} /> : <Check aria-hidden size={15} />}
            {conflict && <span>{saveLabel}</span>}
          </button>
        </div>
      </div>
      {feedback && <p id={id} role={error ? 'alert' : undefined}>{feedback}</p>}
    </div>
  );
}
