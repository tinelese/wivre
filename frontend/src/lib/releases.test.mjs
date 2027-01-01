import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const transpile = file => ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 } }).outputText;
const src = transpile('./browser-renderer.ts') + '\n' + transpile('./releases.ts').replace(/^import .*;/m, '');
const { releasePage, releases, releaseTarget, desktopUpdateLink } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

test('remote workspaces cannot supply arbitrary release destinations', () => {
  assert.equal(releases, 'https://github.com/tinelese/wivre/releases');
  for (const tag of ['v1.0.0', 'v1.0.0-beta27', 'v1.2.3-beta.10']) assert.equal(releasePage(tag), releases + '/tag/' + tag);
  for (const tag of ['', 'othertool/v1.0.0', 'v1.0.0/../../other', 'v1.0.0-dev-beta2', 'v1.2.3?x', 'https://example.invalid/']) {
    assert.equal(releasePage(tag),releases);
  }
});

test('desktop and Android shells keep prompted navigation, browser tabs stay open', t => {
  const mobile = { userAgent: 'Mozilla/5.0 (Linux; Android 15; phone) Chrome/127.0 Mobile' };
  for (const [name, value] of Object.entries({window: {},navigator:mobile})) {
    const prior = Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>prior ? Object.defineProperty(globalThis,name,prior) : delete globalThis[name]);
  }
  assert.equal(releaseTarget(),'_blank');
  window.__WIVRE_VIEW__=true;
  assert.equal(releaseTarget(),'_self');
  delete window.__WIVRE_VIEW__;
  window.__WIVRE_LOCALE__='en';
  assert.equal(releaseTarget(),'_self');
  delete window.__WIVRE_LOCALE__;
  mobile.userAgent='Mozilla/5.0 (Linux; Android 15; phone; wv) Chrome/127.0 Mobile';
  assert.equal(releaseTarget(),'_self');
});

test('only an embedded local desktop with an updater uses the native action', () => {
  const desktop = { __WIVRE_VIEW__: true, __WIVRE_LOCALE__: 'en', __WIVRE_UPDATE__: true,
    location: { hostname: '127.0.0.1', protocol: 'http:' } };
  assert.equal(desktopUpdateLink(true, desktop), '/device-update-beta');
  assert.equal(desktopUpdateLink(false, desktop), '/device-update');
  for (const change of [
    { __WIVRE_VIEW__: false }, { __WIVRE_UPDATE__: undefined }, { __WIVRE_LOCALE__: undefined },
    { location: { hostname: 'example.com', protocol: 'https:' } },
    { location: { hostname: '127.0.0.1.remote', protocol: 'http:' } },
  ]) assert.equal(desktopUpdateLink(true, { ...desktop, ...change }), undefined);
});
