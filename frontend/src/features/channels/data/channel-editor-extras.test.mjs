import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aliasPreviewSettings,
  createExtras,
  extrasDirty,
  extrasPatch,
  modelPrefixes,
  transformFlags,
} from './channel-editor-extras.ts';

const upstream = ['vendor/Real-A', 'vendor/Real-B'];
const first = { from: 'small', to: upstream[0] };
const stale = { from: 'legacy', to: 'not-selected' };
const effort = { from: 'xhigh', to: 'max' };

test('fresh, missing, null and empty settings produce no writes', () => {
  for (const initial of [undefined, null, {}, {
    autoTrimedModelPrefixes: null, modelMappings: null,
    transformOptions: { reasoningEffortMapping: null, maxImages: null, imagePruneBatchSize: null },
  }]) {
    const draft = createExtras(initial);
    assert.equal(extrasDirty(draft), false);
    assert.deepEqual(extrasPatch(draft, []), { patch: {} });
  }
});

test('the draft and preview contain no credentials and never mutate the original settings', () => {
  const saved = {
    proxy: { username: 'private', password: 'private' },
    headerOverrideOperations: [{ op: 'set', value: 'private' }],
    modelMappings: [first], autoTrimedModelPrefixes: ['vendor'],
    syncModelPrices: true, transformOptions: { reasoningEffortMapping: [effort] },
  };
  const before = structuredClone(saved);
  const draft = createExtras(saved);
  draft.modelMappings[0].from = ' alias ';
  draft.modelMappings.push({ from: '', to: upstream[1] });
  draft.transformOptions.reasoningEffortMapping[0].to = 'high';
  draft.autoTrimedModelPrefixes.push('org');
  assert.deepEqual(saved, before);
  assert.ok(!JSON.stringify(draft).includes('private'));
  assert.deepEqual(aliasPreviewSettings(draft), {
    modelMappings: [{ from: 'alias', to: upstream[0] }], autoTrimedModelPrefixes: ['vendor', 'org'],
    extraModelPrefix: '', hideOriginalModels: false, hideMappedModels: false, lowercaseModelId: false,
  });
});

test('stale and duplicate saved rows are not revalidated when unrelated options change', () => {
  const draft = createExtras({
    modelMappings: [first, stale, stale], syncModelPrices: true,
    transformOptions: { reasoningEffortMapping: [effort, effort], forceArrayStop: true },
  });
  assert.deepEqual(extrasPatch(draft, []), { patch: {} });
  draft.syncModelPrices = false;
  assert.deepEqual(extrasPatch(draft, []), { patch: { syncModelPrices: false } });
  draft.syncModelPrices = true;
  assert.equal(extrasDirty(draft), false);

  draft.transformOptions.forceArrayStop = false;
  assert.deepEqual(extrasPatch(draft, []), {
    patch: { transformOptions: { reasoningEffortMapping: [effort, effort], forceArrayStop: false } },
  });
});

test('unchanged legacy targets survive removal or insertion of a sibling mapping', () => {
  const draft = createExtras({ modelMappings: [first, stale] });
  draft.modelMappings.shift();
  draft.modelMappings.push({ from: ' large ', to: ' vendor/Real-B ' });
  assert.deepEqual(extrasPatch(draft, upstream), {
    patch: { modelMappings: [stale, { from: 'large', to: 'vendor/Real-B' }] },
  });
  draft.modelMappings[0].from = 'edited';
  assert.equal(extrasPatch(draft, upstream).error.id, 'channel-aliases-0-to');
  draft.modelMappings = [first, stale, stale];
  assert.equal(extrasPatch(draft, upstream).error.id, 'channel-aliases-2-to');
});

test('new aliases need a selected upstream and a unique client name', () => {
  for (const [row, field, reason] of [
    [{ from: ' ', to: upstream[0] }, 'from', 'validationRequired'],
    [{ from: 'client', to: '' }, 'to', 'validationRequired'],
    [{ from: 'client', to: 'vendor/real-a' }, 'to', 'targetInvalid'],
    [{ from: ' small ', to: upstream[1] }, 'from', 'duplicateAlias'],
  ]) {
    const draft = createExtras({ modelMappings: [first] });
    draft.modelMappings.push(row);
    draft.lowercaseModelId = true;
    assert.equal(extrasDirty(draft), true);
    assert.deepEqual(extrasPatch(draft, upstream), {
      patch: {},
      error: { id: 'channel-aliases-1-' + field, page: 'aliases', message: 'channels.dialogs.settings.modelMapping.' + reason },
    });
  }
  const draft = createExtras();
  draft.modelMappings.push(first);
  assert.deepEqual(extrasPatch(draft, upstream).patch.modelMappings, [first]);
  assert.equal(extrasPatch(draft, []).error.id, 'channel-aliases-0-to');
});

test('explicit removals and false values survive in a sparse settings patch', () => {
  const draft = createExtras({
    modelMappings: [first], autoTrimedModelPrefixes: ['vendor'], extraModelPrefix: 'public',
    hideOriginalModels: true, hideMappedModels: true, lowercaseModelId: false,
    transformOptions: { reasoningEffortMapping: [effort], forceArrayInputs: true, maxImages: 20 },
  });
  draft.hideOriginalModels = false;
  draft.lowercaseModelId = true;
  draft.extraModelPrefix = '';
  draft.modelMappings = [];
  draft.autoTrimedModelPrefixes = [];
  draft.transformOptions.reasoningEffortMapping = [];
  assert.deepEqual(extrasPatch(draft, upstream), { patch: {
    hideOriginalModels: false, lowercaseModelId: true, extraModelPrefix: '', modelMappings: [], autoTrimedModelPrefixes: [],
    transformOptions: { reasoningEffortMapping: [], forceArrayInputs: true, maxImages: 20 },
  } });
  assert.deepEqual(modelPrefixes(['a/b/c', 'other', 'z/model', 'a/name', 'a/b/c']), ['a', 'a/b', 'z']);
});

test('changing any request transformation preserves all untouched siblings', () => {
  const initial = { reasoningEffortMapping: [effort], maxImages: 16, imagePruneBatchSize: 3 };
  assert.equal(transformFlags.length, 4);
  for (const field of transformFlags) {
    const draft = createExtras({ transformOptions: initial });
    draft.transformOptions[field] = true;
    assert.deepEqual(extrasPatch(draft, []), { patch: { transformOptions: { ...initial, [field]: true } } });
    draft.transformOptions[field] = false;
    assert.equal(extrasDirty(draft), false);
  }
});

test('effort remapping trims input, allows custom levels and identifies the invalid field', () => {
  const draft = createExtras({ transformOptions: { reasoningEffortMapping: [effort] } });
  draft.transformOptions.reasoningEffortMapping.push({ from: ' high ', to: ' intense ' });
  assert.deepEqual(extrasPatch(draft, []).patch.transformOptions.reasoningEffortMapping,
    [effort, { from: 'high', to: 'intense' }]);
  draft.transformOptions.reasoningEffortMapping[1].from = ' xhigh ';
  assert.deepEqual(extrasPatch(draft, []).error, {
    page: 'transforms', id: 'channel-transforms-1-from', message: 'channels.editor.effortDuplicate',
  });
  draft.transformOptions.reasoningEffortMapping[1].to = ' ';
  assert.equal(extrasPatch(draft, []).error.id, 'channel-transforms-1-to');
});

test('image limits accept only positive whole numbers and clearing the cap clears its batch', () => {
  const draft = createExtras({ transformOptions: { forceArrayStop: true, maxImages: 20, imagePruneBatchSize: 5 } });
  const options = draft.transformOptions;
  for (const invalid of ['-1', '0', '1.5', '1e3', 'NaN', '9007199254740992']) {
    options.maxImages = invalid;
    assert.equal(extrasPatch(draft, []).error.id, 'channel-max-images');
    assert.equal(extrasDirty(draft), true);
    options.maxImages = '20';
    options.imagePruneBatchSize = invalid;
    assert.equal(extrasPatch(draft, []).error.id, 'channel-image-batch');
  }
  options.imagePruneBatchSize = '21';
  assert.equal(extrasPatch(draft, []).error.message, 'channels.dialogs.fields.transformOptions.imagePruneBatchSize.exceedsMax');
  options.imagePruneBatchSize = ' ';
  assert.deepEqual(extrasPatch(draft, []).patch.transformOptions,
    { forceArrayStop: true, maxImages: 20, imagePruneBatchSize: null });
  options.imagePruneBatchSize = '05';
  assert.equal(extrasDirty(draft), false);
  options.maxImages = '';
  assert.deepEqual(extrasPatch(draft, []).patch.transformOptions,
    { forceArrayStop: true, maxImages: null, imagePruneBatchSize: null });
});
