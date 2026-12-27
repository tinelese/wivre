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
    Object.defineProperty(globalThis, name, { configurable: true, value });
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
});
