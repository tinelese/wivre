import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('./device-lan.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 } }).outputText;
const { deviceLANStatus, deviceLANState, observeDeviceLAN } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const device = { location: new URL('http://127.0.0.1:18090/'), navigator: { userAgent: 'browser' } };
const desktop = { ...device, __WIVRE_VIEW__: true, __WIVRE_LOCALE__: 'zh', __WIVRE_LAN__: false };
const android = { ...device, navigator: { userAgent: 'Android; wv WivreLocal/1' }, __WIVRE_LAN__: true };

test('only local native hosts with an explicit LAN status show the management shortcut', () => {
  assert.equal(deviceLANState(desktop), false);
  assert.equal(deviceLANState({ ...desktop, location: new URL('http://[::1]:19500/studio/') }), false);
  assert.equal(deviceLANState(android), true);
  for (const other of [
    device, { ...device, __WIVRE_LAN__: true }, { ...desktop, __WIVRE_LAN__: undefined },
    { ...desktop, __WIVRE_LOCALE__: undefined }, { ...desktop, location: new URL('https://127.0.0.1:18090/') },
    { ...desktop, location: new URL('http://127.0.0.1.example.org:18090/') },
    { ...android, location: new URL('http://127.0.0.1:80/') }, { ...android, location: new URL('https://gateway.example/') },
  ]) assert.equal(deviceLANState(other), undefined);
});

test('network changes update the live label until the shortcut leaves the page', t => {
  globalThis.window = Object.assign(new EventTarget(), desktop);
  t.after(() => { delete globalThis.window; });
  const states = [];
  const unsubscribe = observeDeviceLAN(() => states.push(deviceLANState(window)));
  for (const on of [true, false]) {
    window.__WIVRE_LAN__ = on;
    window.dispatchEvent(new Event('wivre:lan'));
  }
  unsubscribe();
  window.dispatchEvent(new Event('wivre:lan'));
  assert.deepEqual(states, [true, false]);
});

test('display pending and failed sharing without enabling the shortcut on a remote host', () => {
  assert.equal(deviceLANStatus(android), 'on');
  assert.equal(deviceLANStatus(desktop), 'off');
  for (const status of ['starting', 'failed', 'interrupted']) {
    assert.equal(deviceLANStatus({ ...desktop, __WIVRE_LAN_STATE__: status }), status);
    assert.equal(deviceLANStatus({ ...device, __WIVRE_LAN_STATE__: status }), undefined);
  }
  assert.equal(deviceLANStatus({ ...desktop, __WIVRE_LAN_STATE__: 'on' }), 'off');
});
