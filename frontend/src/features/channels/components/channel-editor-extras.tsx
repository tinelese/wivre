import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, ChevronDown, Lightbulb, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDebounce } from '@/hooks/use-debounce';
import { AutoCompleteSelect } from '@/components/auto-complete-select';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { TagsAutocompleteInput } from '@/components/ui/tags-autocomplete-input';
import {
  aliasChanges,
  aliasPreviewSettings,
  imageLimit,
  mappingInputId,
  modelPrefixes,
  transformChanges,
  transformFlags,
  type EditorExtras,
  type ExtrasError,
} from '../data/channel-editor-extras';
import { filterChannelModelGroups, groupChannelModelEntries } from '../data/channel-model-aliases';
import type { ModelMapping } from '../data/schema';
import { useChannelModelPreview } from '../data/use-channel-model-preview';
import { ChannelModelAliases } from './channel-model-preview';
import './channel-editor-extras.css';

type Props = {
  draft: EditorExtras;
  onChange: (draft: EditorExtras) => void;
  dialogContent?: HTMLElement | null;
};

const efforts = ['none', 'low', 'medium', 'high', 'xhigh', 'max'];

function preventImplicitSubmit(event: KeyboardEvent<HTMLElement>) {
  if (event.target instanceof HTMLInputElement && event.key === 'Enter' &&
      !event.ctrlKey && !event.metaKey && !event.nativeEvent.isComposing) {
    event.preventDefault();
  }
}

function Toggle({ label, checked, onChange, description }: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
}) {
  const id = useId();
  return (
    <label className='wivre-extra-toggle' htmlFor={id} title={description}>
      <Checkbox id={id} checked={checked} onCheckedChange={next => onChange(next === true)} />
      <span>{label}</span>
    </label>
  );
}

type Field = { id: string; 'aria-label': string; 'aria-invalid': boolean; 'aria-describedby'?: string };

// Closed rows only need the selected label, even if its upstream model was
// removed. The menu itself lists only models currently selected in the editor.
function UpstreamModel({ models, value, onChange, field, dialogContent }: {
  models: string[];
  value: string;
  onChange: (value: string) => void;
  field: Field;
  dialogContent?: HTMLElement | null;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState(value);
  const [limit, setLimit] = useState(60);
  const query = useDebounce(search.trim().toLowerCase(), 130);
  const pending = open && query !== search.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!open) return value ? [value] : [];
    return query ? models.filter(model => model.toLowerCase().includes(query)) : models;
  }, [models, open, query, value]);
  const options = useMemo(() => matches.slice(0, limit).map(model => ({ label: model, value: model })), [matches, limit]);
  return (
    <AutoCompleteSelect
      portalContainer={dialogContent}
      inputProps={{ ...field, autoComplete: 'off', spellCheck: false, title: value }}
      placeholder={t('channels.editor.upstreamModel')}
      emptyMessage={t('channels.modelPreview.empty')}
      selectedValue={value}
      onSelectedValueChange={onChange}
      searchValue={search}
      onSearchValueChange={setSearch}
      onOpenChange={visible => {
        setOpen(visible);
        if (!visible) setLimit(60);
      }}
      items={options}
      isLoading={pending}
      hasMore={limit < matches.length}
      onLoadMore={() => setLimit(current => current + 60)}
    />
  );
}

function MappingRows({ rows, onChange, models, error, dialogContent }: {
  rows: ModelMapping[];
  onChange: (rows: ModelMapping[]) => void;
  models?: string[];
  error?: ExtrasError;
  dialogContent?: HTMLElement | null;
}) {
  const { t } = useTranslation();
  const list = useId();
  const page = models ? 'aliases' : 'transforms';
  const selected = useMemo(() => new Set(models), [models]);
  const source = t(models ? 'channels.editor.clientModel' : 'channels.editor.clientEffort');
  const target = t(models ? 'channels.editor.upstreamModel' : 'channels.editor.upstreamEffort');

  // Restore focus immediately after the new row mounts. A delayed callback
  // must never steal focus from another field the user has already selected.
  const focusAfterEdit = useRef<number | null>(null);
  useLayoutEffect(() => {
    const index = focusAfterEdit.current;
    focusAfterEdit.current = null;
    if (index === null) return;
    const id = index < 0 ? 'channel-' + page + '-add' : mappingInputId(page, index, 'from');
    document.getElementById(id)?.focus();
  }, [rows.length, page]);

  return (
    <div className='wivre-extra-mappings'>
      <div className='wivre-editor-section-header'>
        <h3 tabIndex={-1}>
          {t(models ? 'channels.dialogs.settings.modelMapping.title' : 'channels.dialogs.fields.transformOptions.reasoningEffortMapping.label')}
          {rows.length > 0 && <span className='wivre-editor-section-count'>{rows.length}</span>}
        </h3>
        <Button type='button' variant='outline' size='sm' id={'channel-' + page + '-add'}
          data-testid={'editor-add-' + page} disabled={models?.length === 0}
          onClick={() => {
            focusAfterEdit.current = rows.length;
            onChange([...rows, { from: '', to: '' }]);
          }}>
          <Plus size={15} aria-hidden />{t('channels.dialogs.settings.modelMapping.addMappingButton')}
        </Button>
      </div>
      {!rows.length && <p className='wivre-extra-note'>
        {models?.length === 0 ? t('channels.editor.selectAliasModels') : models
          ? t('channels.editor.aliasHint') : t('channels.editor.effortHint')}
      </p>}
      {!models && <datalist id={list}>{efforts.map(level => <option key={level} value={level} />)}</datalist>}
      {rows.map((row, index) => {
        const stale = !!models && !!row.to && !selected.has(row.to);
        const suggestion = models && !stale ? row.to.split('/').at(-1)?.trim() : undefined;
        const input = (name: keyof ModelMapping): Field => {
          const id = mappingInputId(page, index, name);
          const invalid = error?.id === id;
          return {
            id,
            'aria-label': (name === 'from' ? source : target) + ' ' + (index + 1),
            'aria-invalid': invalid,
            'aria-describedby': invalid || (stale && name === 'to') ? id + '-message' : undefined,
          };
        };
        const from = input('from');
        const to = input('to');
        const rowError = error?.id === from.id || error?.id === to.id ? error : undefined;
        const change = (name: keyof ModelMapping, value: string) =>
          onChange(rows.map((entry, i) => i === index ? { ...entry, [name]: value } : entry));

        return (
          <div className='wivre-extra-row' key={index} data-testid={'editor-' + page + '-row'}>
            <div className='wivre-extra-field'>
              <label htmlFor={from.id}>{source}</label>
              <div className='wivre-extra-source'>
                <Input {...from} list={models ? undefined : list} value={row.from} autoComplete='off' spellCheck={false}
                  placeholder={models ? t('channels.dialogs.settings.modelMapping.originalModel') : 'xhigh'}
                  onChange={event => change('from', event.target.value)}
                  onKeyDown={event => {
                    if (models && event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      document.getElementById(to.id)?.focus();
                    }
                  }} />
                {suggestion && row.from !== suggestion && <button type='button' className='wivre-extra-suggest'
                  title={t('channels.dialogs.settings.modelMapping.useSuggestion', { alias: suggestion })}
                  aria-label={t('channels.dialogs.settings.modelMapping.useSuggestion', { alias: suggestion })}
                  onClick={() => change('from', suggestion)}><Lightbulb aria-hidden size={15} /></button>}
              </div>
            </div>
            <ArrowRight className='wivre-extra-direction' aria-hidden size={15} />
            <div className='wivre-extra-field'>
              <label htmlFor={to.id}>{target}</label>
              {models ? <UpstreamModel value={row.to} onChange={value => change('to', value)}
                models={models} field={to} dialogContent={dialogContent} />
                : <Input {...to} list={list} value={row.to} autoComplete='off' spellCheck={false}
                  placeholder='max' onChange={event => change('to', event.target.value)} />}
            </div>
            <button className='wivre-extra-remove' type='button' aria-label={t('channels.editor.removeMapping', { index: index + 1 })}
              title={t('common.buttons.remove')} onClick={() => {
                focusAfterEdit.current = Math.min(index, rows.length - 2);
                onChange(rows.filter((_, i) => i !== index));
              }}>
              <X size={16} aria-hidden />
            </button>
            {stale && !to['aria-invalid'] && <p className='wivre-extra-note' id={to.id + '-message'}>{t('channels.editor.inactiveAlias')}</p>}
            {rowError && <p className='wivre-extra-error' id={rowError.id + '-message'}>{t(rowError.message)}</p>}
          </div>
        );
      })}
    </div>
  );
}

function AliasPreview({ draft, models }: { draft: EditorExtras; models: string[] }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const query = useDebounce(search, 160);
  const preview = useChannelModelPreview(models, aliasPreviewSettings(draft), models.length > 0);
  const groups = useMemo(() => filterChannelModelGroups(
    groupChannelModelEntries(models, preview.data ?? []), query
  ), [models, preview.data, query]);

  return (
    <div className='wivre-extra-preview' aria-busy={preview.isUpdating}>
      <p className='wivre-extra-note'>{t('channels.modelPreview.description')}</p>
      <Input value={search} placeholder={t('channels.modelPreview.search')} aria-label={t('channels.modelPreview.search')}
        onChange={event => setSearch(event.target.value)} />
      <div className='wivre-extra-results' tabIndex={0}>
        {preview.isError ? <p role='alert' className='wivre-extra-error'>{t('common.errors.loadFailed')}</p>
          : preview.isUpdating ? <p role='status'>{t('channels.modelPreview.loading')}</p>
          : !groups.length ? <p>{t('channels.modelPreview.empty')}</p>
          : groups.map(group => (
            <div key={group.model}>
              <strong dir='auto'>{group.model}</strong>
              <ChannelModelAliases group={group} />
            </div>
          ))}
      </div>
    </div>
  );
}

const aliasOptions = [
  ['hideOriginalModels', 'channels.dialogs.settings.modelMapping.hideOriginalModels.label'],
  ['hideMappedModels', 'channels.editor.onlyMappedAliases'],
  ['lowercaseModelId', 'channels.dialogs.settings.lowercaseModelId.title'],
  ['syncModelPrices', 'channels.dialogs.settings.syncModelPrices.title'],
] as const;

export function EditorAliases({ draft, onChange, models, dialogContent }: Props & { models: string[] }) {
  const { t } = useTranslation();
  const [previewOpen, setPreviewOpen] = useState(false);
  const prefixes = useMemo(() => modelPrefixes(models), [models]);
  const trimmed = draft.autoTrimedModelPrefixes;
  const selected = new Set(trimmed);
  const available = prefixes.filter(prefix => !selected.has(prefix));
  const { error } = aliasChanges(draft, models);
  const setPrefixes = (next: string[]) => onChange({ ...draft, autoTrimedModelPrefixes: next });

  return (
    <section className='wivre-editor-extras' data-testid='editor-aliases' aria-label={t('channels.dialogs.settings.modelMapping.title')}
      onKeyDown={preventImplicitSubmit}>
      <MappingRows models={models} rows={draft.modelMappings} error={error} dialogContent={dialogContent}
        onChange={modelMappings => onChange({ ...draft, modelMappings })} />
      <div className='wivre-extra-rule'>
        <div className='wivre-extra-field'>
          <label htmlFor='channel-extra-prefix'>{t('channels.dialogs.settings.extraModelPrefix.title')}</label>
          <Input id='channel-extra-prefix' placeholder={t('channels.dialogs.settings.extraModelPrefix.placeholder')}
            value={draft.extraModelPrefix} autoComplete='off' spellCheck={false}
            onChange={event => onChange({ ...draft, extraModelPrefix: event.target.value })} />
        </div>
        <fieldset className='wivre-extra-field'>
          <legend>{t('channels.dialogs.settings.autoTrimedModelPrefixes.title')}</legend>
          <TagsAutocompleteInput value={trimmed} onChange={setPrefixes} suggestions={prefixes}
            placeholder={t('channels.dialogs.settings.autoTrimedModelPrefixes.placeholder')} />
          {(available.length > 0 || trimmed.length > 0) && (
            <div className='wivre-extra-actions'>
              {available.length > 0 && <button type='button' onClick={() => setPrefixes([...trimmed, ...available])}>
                {t('channels.dialogs.settings.autoTrimedModelPrefixes.autoExtractAll')} ({available.length})
              </button>}
              {trimmed.length > 0 && <button type='button' onClick={() => setPrefixes([])}>
                {t('channels.dialogs.settings.autoTrimedModelPrefixes.clearAll')}
              </button>}
            </div>
          )}
        </fieldset>
      </div>
      <div className='wivre-extra-toggles'>
        {aliasOptions.map(([key, label]) => (
          <Toggle key={key} label={t(label)} checked={draft[key]} onChange={value => onChange({ ...draft, [key]: value })} />
        ))}
      </div>
      {draft.syncModelPrices && <p className='wivre-extra-note' role='status'>
        {t('channels.dialogs.settings.syncModelPrices.description')}
      </p>}
      <details className='wivre-extra-disclosure' onToggle={event => setPreviewOpen(event.currentTarget.open)}>
        <summary><ChevronDown size={15} aria-hidden />{t('channels.modelPreview.title')}</summary>
        {previewOpen && <AliasPreview draft={draft} models={models} />}
      </details>
    </section>
  );
}

export function EditorTransforms({ draft, onChange, defaultMaxImages }: Props & { defaultMaxImages?: number }) {
  const { t } = useTranslation();
  const { transformOptions: options } = draft;
  const { error } = transformChanges(draft);
  const max = imageLimit(options.maxImages);
  const setOptions = (next: Partial<EditorExtras['transformOptions']>) =>
    onChange({ ...draft, transformOptions: { ...options, ...next } });
  const imageFields = [
    { key: 'maxImages', id: 'channel-max-images' },
    { key: 'imagePruneBatchSize', id: 'channel-image-batch' },
  ] as const;

  return (
    <section className='wivre-editor-extras' data-testid='editor-transforms' aria-label={t('channels.dialogs.transformOptions.title')}
      onKeyDown={preventImplicitSubmit}>
      <div>
        <div className='wivre-editor-section-header'>
          <h3 tabIndex={-1}>{t('channels.dialogs.transformOptions.title')}</h3>
        </div>
        <div className='wivre-extra-toggles'>
          {transformFlags.map(key => (
            <Toggle key={key} checked={options[key]} label={t('channels.dialogs.fields.transformOptions.' + key + '.label')}
              description={t('channels.dialogs.fields.transformOptions.' + key + '.description')}
              onChange={value => setOptions({ [key]: value })} />
          ))}
        </div>
      </div>
      <MappingRows rows={options.reasoningEffortMapping} error={error}
        onChange={reasoningEffortMapping => setOptions({ reasoningEffortMapping })} />
      <div className='wivre-extra-rule'>
        {imageFields.map(({ key, id }) => {
          const waitForLimit = key === 'imagePruneBatchSize' && !max;
          const invalid = error?.id === id;
          return (
            <div className='wivre-extra-field' key={key}>
              <label htmlFor={id}>{t('channels.dialogs.fields.transformOptions.' + key + '.label')}</label>
              <Input id={id} inputMode='numeric' autoComplete='off' value={options[key]} disabled={waitForLimit}
                aria-invalid={invalid} aria-describedby={invalid ? id + '-message' : undefined}
                placeholder={waitForLimit ? '—' : key === 'maxImages' && !defaultMaxImages
                  ? t('channels.dialogs.fields.transformOptions.maxImages.placeholder')
                  : t('channels.editor.autoBatch', { count: key === 'maxImages' ? defaultMaxImages : Math.max(1, Math.floor((max ?? 1) / 4)) })}
                onChange={event => setOptions({ [key]: event.target.value })} />
              {invalid && <p id={id + '-message'} className='wivre-extra-error'>{t(error.message)}</p>}
            </div>
          );
        })}
      </div>
      <details className='wivre-extra-disclosure'>
        <summary><ChevronDown size={15} aria-hidden />{t('channels.editor.transformHelp')}</summary>
        {transformFlags.map(key => <p key={key}>{t('channels.dialogs.fields.transformOptions.' + key + '.description')}</p>)}
        <p>{t('channels.dialogs.fields.transformOptions.reasoningEffortMapping.description')}</p>
        {!defaultMaxImages && <p>{t('channels.dialogs.fields.transformOptions.maxImages.description')}</p>}
        <p>{t('channels.dialogs.fields.transformOptions.imagePruneBatchSize.description')}</p>
      </details>
    </section>
  );
}
