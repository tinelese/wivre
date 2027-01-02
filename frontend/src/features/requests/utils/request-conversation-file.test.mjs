import assert from 'node:assert/strict';
import test from 'node:test';
import { escapeShellValue } from './curl-shell.ts';
import { nonStreamingCurl, safeRequestHeaders, saveRequestJson } from './request-conversation-file.ts';

test('replay retains only protocol headers and leaves nested stream settings intact', () => {
  assert.deepEqual(safeRequestHeaders({
    'Content-Type': ['application/json'], 'Anthropic-Version': '2023-06-01',
    AUTHORIZATION: 'hidden', Cookie: ['hidden'], 'x-custom-secret': 'hidden',
    Accept: 'text/plain\r\nCookie: hidden',
  }), { 'Content-Type': 'application/json', 'Anthropic-Version': '2023-06-01' });
  const data = { text: "it's a 'test'", options: { stream: true }, str: '{"stream":false}' };
  const command = (body) => "curl 'https://example.com'  -d '" + escapeShellValue(JSON.stringify(body)) + "'";
  assert.equal(nonStreamingCurl(command({ ...data, stream: true })), command(data));
  assert.equal(nonStreamingCurl(command(data)), null);
  assert.equal(nonStreamingCurl("npx wscat -c 'wss://example.com'"), null);
});

function stubGlobal(t, name, value) {
  const old = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, name, old);
    else delete globalThis[name];
  });
}

test('plain HTTP browser exports the whole selected JSON field, including long Unicode and scalar strings', async (t) => {
  let download;
  let removed = false;
  const anchor = {
    click() { download = { name: this.download, url: this.href }; },
    remove() { removed = true; },
  };
  stubGlobal(t, 'navigator', { userAgent: 'browser' });
  stubGlobal(t, 'document', { createElement: () => anchor, body: { appendChild() {} } });
  let blob;
  stubGlobal(t, 'URL', {
    createObjectURL(value) { blob = value; return 'blob:viewer'; },
    revokeObjectURL() { blob = null; },
  });
  const revoke = [];
  stubGlobal(t, 'setTimeout', (callback, delay) => {
    assert.ok(delay >= 10000);
    revoke.push(callback);
  });
  for (const body of [{ prompt: '🌊世界'.repeat(100000), end: 'last' }, 'a JSON scalar']) {
    assert.equal(await saveRequestJson(body, 'request-body-18.json'), 'requested');
    assert.equal(download.name, 'request-body-18.json');
    assert.ok(removed);
    assert.equal(download.url, 'blob:viewer');
    assert.deepEqual(JSON.parse(await blob.text()), body);
    revoke.shift()();
    assert.equal(blob, null);
  }
});

test('Android request exports cannot silently fall back to the backup bridge or blob URLs', async (t) => {
  stubGlobal(t, 'navigator', { userAgent: 'Android; wv' });
  stubGlobal(t, 'window', { WivreBackup: { postMessage() { assert.fail('backup bridge used'); } } });
  assert.equal(await saveRequestJson({}, 'request.json'), 'unavailable');
  const parts = [];
  window.WivreRequestLog = {
    postMessage(message) {
      const type = message[22];
      if (type === 'D') parts.push(message.slice(23));
      queueMicrotask(() => this.onmessage?.({ data: message.slice(0, 22) + (type === 'E' ? 'saved' : 'next') }));
    },
  };
  const response = [{ data: '中文🌊'.repeat(30000) }];
  assert.equal(await saveRequestJson(response, 'response.json'), 'saved');
  assert.ok(parts.length > 2);
  assert.deepEqual(JSON.parse(parts.join('')), response);
});
