import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const bootstrap = html.match(/<script>([\s\S]*?)<\/script>/)[1];

test('first paint respects saved preferences and survives unavailable or invalid storage', () => {
  for (const [saved, systemDark, expected] of [
    [{ 'wivre-ui-theme': 'light', 'wivre-ui-color-scheme': 'starry' }, true, ['light', 'wivre']],
    [{ 'wivre-ui-theme': 'dark', 'wivre-ui-color-scheme': 'blue' }, false, ['dark', 'wivre']],
    [{ 'wivre-ui-theme': 'system' }, true, ['dark', 'wivre']],
    [{ 'wivre-ui-theme': 'system', 'wivre-ui-font': 'serif', 'wivre-ui-color-scheme': 'cream' }, false, ['light', 'wivre']],
    [{ 'wivre-ui-theme': 'invalid', 'wivre-ui-color-scheme': 'invalid' }, false, ['light', 'wivre']],
    [{ 'wivre-ui-color-scheme': 'claude' }, true, ['dark', 'wivre']],
    [{ 'wivre-ui-color-scheme': 'wivre' }, false, ['light', 'wivre']],
    [null, true, ['dark', 'wivre']],
  ]) {
    const classes = [];
    runInNewContext(bootstrap, {
      localStorage: {
        getItem(key) {
          if (saved === null) throw new Error('storage unavailable');
          return saved[key] ?? null;
        },
      },
      matchMedia: () => ({ matches: systemDark }),
      document: { documentElement: { classList: { add: (...values) => classes.push(...values) } } },
    });
    assert.deepEqual(classes, expected);
  }
});
