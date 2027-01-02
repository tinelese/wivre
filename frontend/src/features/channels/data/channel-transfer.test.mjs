import assert from 'node:assert/strict';
import test from 'node:test';
import { loadChannelSchema } from './load-channel-schema.mjs';

await loadChannelSchema();
const { inspectChannelInput, readEnvelope } = await import('./channel-import.ts');
const {
  channelTransferMaxBytes, encryptedChannelJSON, saveChannelTransfer, transferCode, transferExport, transferRecipient,
} = await import('./channel-transfer.ts');

const file = { format: 'wivre.channels', nonce: 'A'.repeat(16), sealed: 'B'.repeat(64) };
const wrappedKey = 'C'.repeat(512);
const code = 'D'.repeat(43);

test('new, recipient-bound and old encrypted documents preserve exactly their original fields for the gateway', () => {
  for (const document of [file, { ...file, wrappedKey }, { ...file, version: 2 }]) {
    const text = '\uFEFF  ' + JSON.stringify(document);
    assert.deepEqual(readEnvelope(text), document);
    assert.deepEqual(inspectChannelInput(text), { kind: 'encrypted', file: document });
  }
});

test('a malformed encrypted document cannot become a snapshot, configuration or website import', () => {
  const invalid = [
    { nonce: '' }, { sealed: 'too-short' }, { wrappedKey: 'short' }, { wrappedKey: wrappedKey + '=' },
    { version: 2, wrappedKey }, { version: 1 }, { version: 3 }, { version: null }, { format: 'wrong' },
    { code }, { credentials: {} }, { confirm: 'A'.repeat(64) }, { channels: [] }, { sealed: file.sealed + '=' },
  ].map(extra => JSON.stringify({ ...file, ...extra }));
  invalid.push(JSON.stringify(file).replace('"nonce":', '"non\\u0063e":"duplicate","nonce":'));
  for (const text of invalid) {
    assert.equal(readEnvelope(text), undefined);
    const result = inspectChannelInput(text);
    assert.equal(result.kind, 'configuration');
    assert.deepEqual(result.preview.rows, []);
    assert.ok(result.preview.issues.length);
    assert.ok(!JSON.stringify(result).includes(file.sealed));
  }
});

test('the download boundary accepts only encrypted JSON and never saves the separate transfer code', () => {
  const result = { document: file, count: 3, code };
  assert.deepEqual(transferExport.parse(result), result);
  assert.deepEqual(JSON.parse(encryptedChannelJSON(result.document)), file);
  for (const invalid of [result, { ...file, code }, { ...file, version: 2 }, { ...file, wrappedKey }]) {
    assert.throws(() => encryptedChannelJSON(invalid));
  }
  for (const invalid of [{ count: 0 }, { count: 1001 }, { code: 'bad' }, { document: { ...file, version: 2 } }]) {
    assert.equal(transferExport.safeParse({ ...result, ...invalid }).success, false);
  }
  assert.equal(transferCode.safeParse(code + '=').success, false);
  assert.equal(transferRecipient.safeParse({ publicKey: wrappedKey }).success, true);
  assert.equal(transferRecipient.safeParse({ publicKey: wrappedKey, privateKey: 'wrong' }).success, false);
  assert.equal(transferRecipient.safeParse({ publicKey: 'not a public key' }).success, false);
});

test('the maximum size includes the entire JSON envelope on import and export', () => {
  const oversized = { ...file, sealed: 'a'.repeat(channelTransferMaxBytes) };
  assert.equal(transferExport.safeParse({ document: oversized, code, count: 1 }).success, false);
  assert.throws(() => encryptedChannelJSON(oversized));
  assert.equal(readEnvelope(JSON.stringify(oversized)), undefined);
  assert.deepEqual(inspectChannelInput(JSON.stringify(oversized)).preview.issues, [{ reason: 'size' }]);
});

function stubGlobal(t, name, value) {
  const old = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, name, old);
    else delete globalThis[name];
  });
}

test('Android uses only the channel transfer bridge and saves the encrypted document across chunk boundaries', async t => {
  stubGlobal(t, 'navigator', { userAgent: 'Android; wv' });
  stubGlobal(t, 'window', { WivreBackup: { postMessage() { assert.fail('backup bridge used'); } } });
  assert.equal(await saveChannelTransfer(file), 'unavailable');
  const parts = [];
  window.WivreChannelTransfer = {
    postMessage(message) {
      const type = message[22];
      if (type === 'D') parts.push(message.slice(23));
      queueMicrotask(() => this.onmessage?.({ data: message.slice(0, 22) + (type === 'E' ? 'saved' : 'next') }));
    },
  };
  const document = { ...file, sealed: file.sealed.repeat(1600) };
  assert.equal(await saveChannelTransfer(document), 'saved');
  assert.ok(parts.length > 2);
  assert.deepEqual(JSON.parse(parts.join('')), document);
});
