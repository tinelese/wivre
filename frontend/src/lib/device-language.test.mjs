import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

test('fresh profiles follow the OS, and only device sessions ignore a generated English default', async (t) => {
  const code = ts.transpileModule(readFileSync(new URL('./device-language.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 } })
    .outputText.replace(/^import .*;/m, 'const instanceKey = key => "wivre:/local:" + key;');
  const values = new Map([['i18nextLng', 'en']]);
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  for (const [name, value] of Object.entries({ window: {}, navigator: { languages: ['zh-Hans-CN','en'] }, localStorage: storage, sessionStorage: storage })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, name, original) : delete globalThis[name]);
  }
  const lang = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  assert.equal(lang.startupLanguage(), 'zh');
  assert.equal(lang.accountLanguage('en'), 'en');
  assert.equal(lang.accountLanguage('zh-CN'), 'zh');
  values.set('wivre:/local:device_session','1');
  assert.equal(lang.accountLanguage('en'), 'zh');
  lang.saveLanguagePreference('en');
  assert.equal(lang.accountLanguage('zh'), 'en');
  lang.saveLanguagePreference('system');
  assert.equal(lang.accountLanguage('en'), 'zh');
  window.__WIVRE_LOCALE__ = 'en-US';
  assert.equal(lang.accountLanguage('zh'), 'en');
  const native = new EventTarget();
  const changes = [];
  native.addEventListener('wivre:chrome', () => changes.push(native.__WIVRE_CHOICE__));
  globalThis.window = Object.assign(native, { __WIVRE_VIEW__: true, __WIVRE_LOCALE__: 'zh', __WIVRE_PREFERRED__: 'en' });
  values.set('wivre:/local:interface_language', 'zh');
  let effective = '';
  lang.bindDesktopLanguage(code => { effective = code; });
  lang.saveLanguagePreference('en');
  lang.saveLanguagePreference('en');
  lang.saveLanguagePreference('system');
  assert.equal(lang.startupLanguage(), 'zh');
  assert.deepEqual(changes, ['zh', 'en', 'system']);
  native.dispatchEvent(new CustomEvent('wivre:language', {detail:{choice:'en',system:'zh'}}));
  assert.equal(effective, 'en');
  assert.equal(lang.startupLanguage(), 'en');
  native.dispatchEvent(new CustomEvent('wivre:language', {detail:{choice:'system',system:'zh'}}));
  assert.equal(effective, 'zh');
  assert.equal(lang.startupLanguage(), 'zh');
  assert.equal(changes.length, 5);
  for (const code of ['ko', 'ja', 'es', 'ru', 'fr']) {
    assert.equal(lang.normalizeLanguage(code.toUpperCase() + '_XX.UTF-8'), code);
    native.dispatchEvent(new CustomEvent('wivre:language', { detail: { choice: code, system: 'en' } }));
    assert.equal(effective, code);
    assert.equal(lang.startupLanguage(), code);
  }
  assert.equal(lang.normalizeLanguage('constructor'), undefined);
  assert.equal(lang.normalizeLanguage('unknown'), undefined);
});
