import assert from 'node:assert/strict';
import test from 'node:test';
import { saveAndroidBackup } from './save-backup.ts';

function device(respond) {
  const messages = [];
  return {
    messages,
    onmessage: null,
    postMessage(value) {
      const id = value.slice(0, 22);
      assert.match(id, /^[\w-]{21}:$/);
      messages.push(value.slice(22));
      const reply = respond(messages.at(-1));
      queueMicrotask(() => {
        this.onmessage?.({ data: 'old:failed' });
        this.onmessage?.({ data: id + reply });
      });
    },
  };
}

test('backup writes bounded slices preserving non-BMP characters before verified close', async () => {
  const data = 'a'.repeat(32767) + '🌊世界' + 'b'.repeat(65433);
  const port = device(op => (op === 'E' ? 'saved' : 'next'));
  const result = saveAndroidBackup(port, data);
  assert.equal(await saveAndroidBackup(port, 'other'), 'unverified');
  assert.equal(await result, 'saved');
  assert.equal(port.messages[0], 'B' + data.length);
  assert.equal(port.messages.at(-1), 'E');
  const chunks = port.messages.slice(1, -1);
  assert.ok(chunks.length > 2 && chunks.every(s => s.startsWith('D') && s.length <= 32769));
  assert.equal(chunks.map(s => Buffer.from(s.slice(1)).toString()).join(''), data);
  assert.equal(port.onmessage, null);
});

test('cancel, failed write, premature success and failed readback never claim success', async () => {
  const cancelled = device(() => 'cancelled');
  assert.equal(await saveAndroidBackup(cancelled, '{}'), 'cancelled');
  assert.deepEqual(cancelled.messages, ['B2']);
  for (const op of ['B', 'D', 'E']) {
    const port = device(s => (s.startsWith(op) ? (op === 'B' ? 'saved' : 'failed') : 'next'));
    assert.equal(await saveAndroidBackup(port, '{}'), 'unverified');
    assert.equal(port.messages.at(-1), 'X');
    assert.equal(port.onmessage, null);
  }
  assert.equal(await saveAndroidBackup({ postMessage() { throw Error('closed'); } }, '{}'), 'unverified');
});
