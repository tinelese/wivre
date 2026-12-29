import assert from 'node:assert/strict';
import test from 'node:test';
import { isAndroidWebView } from './browser-renderer.ts';

const webView = 'Mozilla/5.0 (Linux; Android 15; Pixel 6 Build/AP3A; wv) AppleWebKit/537.36 Version/4.0 Chrome/130.0 Mobile Safari/537.36';

test('Android WebView is detected on both local and remote gateways', () => {
  assert.equal(isAndroidWebView(webView), true);
  assert.equal(isAndroidWebView(webView.replace('; wv', '') + ' WivreLocal/1'), true);
});

test('regular browser tabs and desktop webviews keep the default renderer', () => {
  assert.equal(isAndroidWebView(webView.replace('; wv', '').replace('Version/4.0 ', '')), false);
  assert.equal(isAndroidWebView('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 WivreLocal/1'), false);
  assert.equal(isAndroidWebView(''), false);
});
