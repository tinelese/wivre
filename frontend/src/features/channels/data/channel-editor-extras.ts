import type { ChannelSettings, ModelMapping, TransformOptions } from './schema';

const aliasFlags = ['hideOriginalModels', 'hideMappedModels', 'lowercaseModelId', 'syncModelPrices'] as const;
export const transformFlags = [
  'forceArrayInstructions', 'forceArrayInputs', 'forceArrayStop', 'replaceDeveloperRoleWithSystem',
] as const;

type AliasFields = Record<(typeof aliasFlags)[number], boolean> & {
  extraModelPrefix: string;
  autoTrimedModelPrefixes: string[];
  modelMappings: ModelMapping[];
};

export type EditorExtras = AliasFields & {
  readonly saved: AliasFields & { transformOptions: TransformOptions };
  transformOptions: Record<(typeof transformFlags)[number], boolean> & {
    reasoningEffortMapping: ModelMapping[];
    maxImages: string;
    imagePruneBatchSize: string;
  };
};

export interface ExtrasError {
  id: string;
  message: string;
  page: 'aliases' | 'transforms';
}

type Changes = { patch: Partial<ChannelSettings>; error?: ExtrasError };

const copyRows = (rows: ModelMapping[]) => rows.map(({ from, to }) => ({ from, to }));

export function createExtras(settings?: ChannelSettings | null): EditorExtras {
  // Keep only the editable subset. Never copy proxy credentials or header overrides into this draft.
  const options = { ...settings?.transformOptions };
  if (options.reasoningEffortMapping) options.reasoningEffortMapping = copyRows(options.reasoningEffortMapping);
  const aliases = {
    extraModelPrefix: settings?.extraModelPrefix ?? '',
    autoTrimedModelPrefixes: [...(settings?.autoTrimedModelPrefixes ?? [])],
    modelMappings: copyRows(settings?.modelMappings ?? []),
    hideOriginalModels: settings?.hideOriginalModels ?? false,
    hideMappedModels: settings?.hideMappedModels ?? false,
    lowercaseModelId: settings?.lowercaseModelId ?? false,
    syncModelPrices: settings?.syncModelPrices ?? false,
  };
  return {
    ...aliases,
    saved: {
      ...aliases,
      modelMappings: copyRows(aliases.modelMappings),
      autoTrimedModelPrefixes: [...aliases.autoTrimedModelPrefixes],
      transformOptions: options,
    },
    transformOptions: {
      forceArrayInstructions: options.forceArrayInstructions ?? false,
      forceArrayInputs: options.forceArrayInputs ?? false,
      forceArrayStop: options.forceArrayStop ?? false,
      replaceDeveloperRoleWithSystem: options.replaceDeveloperRoleWithSystem ?? false,
      reasoningEffortMapping: copyRows(options.reasoningEffortMapping ?? []),
      maxImages: String(options.maxImages ?? ''),
      imagePruneBatchSize: String(options.imagePruneBatchSize ?? ''),
    },
  };
}

export function modelPrefixes(models: string[]) {
  const prefixes = new Set<string>();
  for (const model of models) {
    for (let i = model.indexOf('/'); i >= 0; i = model.indexOf('/', i + 1)) {
      if (i) prefixes.add(model.slice(0, i));
    }
  }
  return [...prefixes].sort();
}

export function mappingInputId(page: ExtrasError['page'], index: number, field: keyof ModelMapping) {
  return 'channel-' + page + '-' + index + '-' + field;
}

// Removing a row shifts all subsequent indices. Match exact saved rows as a
// multiset so stale targets survive a sibling edit but cannot be added again.
function prepareRows(rows: ModelMapping[], saved: ModelMapping[]) {
  const counts = new Map<string, number>();
  const key = (row: ModelMapping) => JSON.stringify([row.from, row.to]);
  for (const row of saved) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
  const edited = new Set<number>();
  const normalized = rows.map((row, index) => {
    const id = key(row);
    const remaining = counts.get(id) ?? 0;
    if (remaining) {
      counts.set(id, remaining - 1);
      return row;
    }
    edited.add(index);
    return { from: row.from.trim(), to: row.to.trim() };
  });
  return { normalized, edited };
}

export function aliasPreviewSettings(draft: EditorExtras) {
  const { normalized } = prepareRows(draft.modelMappings, draft.saved.modelMappings);
  return {
    extraModelPrefix: draft.extraModelPrefix,
    autoTrimedModelPrefixes: draft.autoTrimedModelPrefixes,
    modelMappings: normalized.filter(row => row.from && row.to),
    hideOriginalModels: draft.hideOriginalModels,
    hideMappedModels: draft.hideMappedModels,
    lowercaseModelId: draft.lowercaseModelId,
  };
}

function sameRows(left: ModelMapping[], right: ModelMapping[]) {
  return left.length === right.length && left.every((row, i) => row.from === right[i].from && row.to === right[i].to);
}

function mappingChanges(
  page: ExtrasError['page'], rows: ModelMapping[], saved: ModelMapping[], models?: string[]
): { rows?: ModelMapping[]; error?: ExtrasError } {
  if (sameRows(rows, saved)) return {};
  const { normalized, edited } = prepareRows(rows, saved);
  if (sameRows(normalized, saved)) return {};
  const sources = new Map<string, number>();
  for (const row of normalized) sources.set(row.from, (sources.get(row.from) ?? 0) + 1);
  const supported = models && new Set(models);
  for (const index of edited) {
    const { from, to } = normalized[index];
    const fail = (field: keyof ModelMapping, message: string) => ({ error: { page, message, id: mappingInputId(page, index, field) } });
    if (!from || !to) return fail(!from ? 'from' : 'to', page === 'aliases'
      ? 'channels.dialogs.settings.modelMapping.validationRequired' : 'channels.editor.effortRequired');
    if (supported && !supported.has(to)) return fail('to', 'channels.dialogs.settings.modelMapping.targetInvalid');
    if ((sources.get(from) ?? 0) > 1) return fail('from', page === 'aliases'
      ? 'channels.dialogs.settings.modelMapping.duplicateAlias' : 'channels.editor.effortDuplicate');
  }
  return { rows: normalized };
}

export function aliasChanges(draft: EditorExtras, models?: string[]): Changes {
  const { saved } = draft;
  const patch: Partial<ChannelSettings> = {};
  for (const key of aliasFlags) {
    if (draft[key] !== saved[key]) patch[key] = draft[key];
  }
  if (draft.extraModelPrefix !== saved.extraModelPrefix) patch.extraModelPrefix = draft.extraModelPrefix;
  const prefixes = draft.autoTrimedModelPrefixes;
  if (prefixes.length !== saved.autoTrimedModelPrefixes.length || prefixes.some((prefix, i) => prefix !== saved.autoTrimedModelPrefixes[i])) {
    patch.autoTrimedModelPrefixes = prefixes;
  }
  const changes = mappingChanges('aliases', draft.modelMappings, saved.modelMappings, models);
  if (changes.error) return { patch: {}, error: changes.error };
  if (changes.rows) patch.modelMappings = changes.rows;
  return { patch };
}

// Empty disables the limit. Keep malformed input in the draft so it can be
// corrected instead of silently turning pruning off.
export function imageLimit(text: string) {
  const raw = text.trim();
  if (!raw) return null;
  const value = Number(raw);
  return /^\d+$/.test(raw) && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

export function transformChanges(draft: EditorExtras): Changes {
  const options = draft.transformOptions;
  const saved = draft.saved.transformOptions;
  const changes: TransformOptions = {};
  for (const key of transformFlags) {
    if (options[key] !== (saved[key] ?? false)) changes[key] = options[key];
  }
  const efforts = mappingChanges('transforms', options.reasoningEffortMapping, saved.reasoningEffortMapping ?? []);
  if (efforts.error) return { patch: {}, error: efforts.error };
  if (efforts.rows) changes.reasoningEffortMapping = efforts.rows;

  if (options.maxImages !== String(saved.maxImages ?? '') ||
      options.imagePruneBatchSize !== String(saved.imagePruneBatchSize ?? '')) {
    const fail = (id: string, message: string): Changes => ({ patch: {}, error: { page: 'transforms', id, message } });
    const max = imageLimit(options.maxImages);
    if (max === undefined) return fail('channel-max-images', 'channels.dialogs.fields.transformOptions.maxImages.invalid');
    const batch = max === null ? null : imageLimit(options.imagePruneBatchSize);
    if (batch === undefined) return fail('channel-image-batch', 'channels.dialogs.fields.transformOptions.imagePruneBatchSize.invalid');
    if (max !== null && batch !== null && batch > max) {
      return fail('channel-image-batch', 'channels.dialogs.fields.transformOptions.imagePruneBatchSize.exceedsMax');
    }
    if (max !== (saved.maxImages ?? null)) changes.maxImages = max;
    if (batch !== (saved.imagePruneBatchSize ?? null)) changes.imagePruneBatchSize = batch;
  }
  // The settings mutation replaces transformOptions as one object.
  return { patch: Object.keys(changes).length ? { transformOptions: { ...saved, ...changes } } : {} };
}

export function extrasPatch(draft: EditorExtras, models: string[]): Changes {
  const aliases = aliasChanges(draft, models);
  if (aliases.error) return aliases;
  const transforms = transformChanges(draft);
  if (transforms.error) return transforms;
  return { patch: { ...aliases.patch, ...transforms.patch } };
}

export function extrasDirty(draft: EditorExtras) {
  // A partial input must participate in discard confirmation too.
  const aliases = aliasChanges(draft);
  if (aliases.error || Object.keys(aliases.patch).length) return true;
  const transforms = transformChanges(draft);
  return !!transforms.error || Object.keys(transforms.patch).length > 0;
}
