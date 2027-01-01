import assert from 'node:assert/strict';
import test from 'node:test';
import { affinityStatusKey, createLimits, limitFields, limitsPatch, withMaxConcurrent } from './channel-editor-limits.ts';

const change = (draft, fields) => ({ ...draft, values: { ...draft.values, ...fields } });

test('new, unchanged, normalized and reverted limits produce no patch', () => {
  for (const settings of [undefined, null, {}, { rateLimit: null }, { rateLimit: { rpm: null, tpm: 0, maxConcurrent: 8 } }]) {
    assert.deepEqual(limitsPatch(createLimits(settings)), { patch: {} });
  }
  const original = createLimits({ rateLimit: { rpm: 120 } });
  assert.deepEqual(limitsPatch(change(original, { rpm: '00120' })), { patch: {} });
  const edited = change(original, { rpm: '40' });
  assert.deepEqual(limitsPatch(change(edited, { rpm: '120' })), { patch: {} });
  assert.deepEqual(limitsPatch(change(createLimits(), { rpm: '0' })), { patch: { rateLimit: { rpm: 0 } } });
});

test('editing replaces the limits group without dropping its other configured values', () => {
  const settings = { rateLimit: { rpm: 0, tpm: 1200, maxConcurrent: 4, queueSize: 9, queueTimeoutMs: 6000 }, apiKeyStrategy: 'sticky' };
  const draft = createLimits(settings);
  assert.deepEqual(limitsPatch(change(draft, { tpm: '', queueSize: '0' })), {
    patch: { rateLimit: { ...settings.rateLimit, tpm: null, queueSize: 0 } },
  });
  assert.deepEqual(limitsPatch(change(draft, createLimits().values)), { patch: { rateLimit: null } });
  assert.deepEqual(limitsPatch(draft), { patch: {} });
});

test('a measured concurrency result changes only the draft and rejects unusable measurements', () => {
  const draft = change(createLimits({ rateLimit: { maxConcurrent: 3 } }), { rpm: '120', queueTimeoutMs: '15' });
  for (const invalid of [0, -1, 1.5, NaN, Infinity, null]) assert.equal(withMaxConcurrent(draft, invalid), draft);
  const filled = withMaxConcurrent(draft, 7);
  assert.equal(draft.values.maxConcurrent, '3');
  assert.equal(filled.values.maxConcurrent, '7');
  assert.deepEqual(limitsPatch(filled), { patch: { rateLimit: { rpm: 120, maxConcurrent: 7, queueTimeoutMs: 15 } } });
});

test('only positive queue lengths require positive concurrency', () => {
  for (const maxConcurrent of ['', '0']) {
    const result = limitsPatch(change(createLimits(), { maxConcurrent, queueSize: '2' }));
    assert.deepEqual(result, { patch: {}, error: { id: 'channel-limit-maxConcurrent', message: 'channels.editor.limits.needsConcurrency' } });
  }
  assert.deepEqual(limitsPatch(change(createLimits(), { queueSize: '0' })), { patch: { rateLimit: { queueSize: 0 } } });
  const legacy = createLimits({ rateLimit: { queueSize: 1 } });
  assert.deepEqual(limitsPatch(legacy), { patch: {} });
});

test('the first invalid field returns a focus target without partially applying the draft', () => {
  for (const field of limitFields) {
    for (const value of ['-', '-3', '1e2', '1.8', '1,5', ' ', '0x12', '9007199254740992']) {
      const result = limitsPatch(change(createLimits(), { [field]: value }));
      assert.deepEqual(result, { patch: {}, error: { id: 'channel-limit-' + field, message: 'channels.editor.limits.invalid' } });
    }
  }
  assert.equal(limitsPatch(change(createLimits(), { queueTimeoutMs: '9223372036855' })).error.id, 'channel-limit-queueTimeoutMs');
});

test('the affinity summary never infers reuse from missing, stale or unauthorized data', () => {
  const permitted = { canRead: true, mode: 'PREFER_PREVIOUS_CHANNEL' };
  assert.equal(affinityStatusKey(permitted), 'channels.editor.affinity.reuse');
  assert.equal(affinityStatusKey({ ...permitted, mode: 'DISABLED' }), 'channels.editor.affinity.choose');
  for (const mode of [undefined, null, 'UNKNOWN']) {
    assert.equal(affinityStatusKey({ canRead: true, mode }), 'channels.editor.affinity.unavailable');
  }
  assert.equal(affinityStatusKey({ ...permitted, loading: true }), 'common.loading');
  assert.equal(affinityStatusKey({ ...permitted, failed: true }), 'common.errors.loadFailed');
  assert.equal(affinityStatusKey({ ...permitted, canRead: false }), 'channels.editor.affinity.restricted');
});
