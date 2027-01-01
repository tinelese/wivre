import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const json = (file) => JSON.parse(read(file));
const xml = (folder) => Object.fromEntries(Array.from(
  read('../../../android/app/src/main/res/' + folder + '/strings.xml').matchAll(/<string name="([^"]+)">([^<]*)<\/string>/g),
  ([, key, value]) => [key, value],
));
const vars = (value) => (value.match(/\{\{[^{}]+\}\}|\{[^{}]+\}|%\d+\$[ds]/g) ?? []).sort();
const literal = /^(channels\.(providers|types)|models\.developers|channels\.dialogs\.fields\.apiFormat\.formats|models\.dialogs\.association\.conditions\.formatOptions)\./;

function compare(source, target, label) {
  for (const [key, value] of Object.entries(source)) {
    const actual = target[key];
    const context = label + ' ' + key;
    assert.ok(typeof actual === 'string' && (actual.trim() || !value.trim()), context);
    assert.deepEqual(vars(actual), vars(value), context);
    if (literal.test(key)) assert.equal(actual, value, context);
    for (const term of value.match(/\b(?:Wivre|Codex|OpenAI|Gemini|Claude|Anthropic|Realtime|WIVRE_PLUGIN_MARKETS|client_version|reasoning_effort|supportedModels|defaultTestModel|WIVRE_API_KEY|TPM|RPM|TTFT|GCP|HTTP|HTTPS|WebSocket|OAuth|usage\.cost)\b/g) ?? []) {
      assert.ok(actual.includes(term), context + ' should include ' + term);
    }
  }
  for (const key of Object.keys(target)) {
    if (key in source) continue;
    const plural = key.replace(/_(few|many)$/, '_other');
    assert.ok(plural !== key && plural in source, label + ' unexpected ' + key);
    assert.deepEqual(vars(target[key]), vars(source[plural]));
  }
}

for (const locale of ['ko', 'ja', 'es', 'ru', 'fr']) {
  test(locale + ' keeps message keys, placeholders and technical names across all surfaces', () => {
    for (const file of readdirSync(new URL('../locales/en/', import.meta.url)).filter(f => f.endsWith('.json'))) {
      compare(json('../locales/en/' + file), json('../locales/' + locale + '/' + file), locale + '/' + file);
    }
    const desktop = '../../../cmd/wivre-desktop/locales/';
    const native = json(desktop + locale + '.json');
    assert.equal(native['@@locale'], locale);
    compare(json(desktop + 'en.json'), native, locale + '/desktop');
    const android = xml('values');
    assert.ok(Object.keys(android).length > 60);
    compare(android, xml('values-' + locale), locale + '/android');
  });
}
