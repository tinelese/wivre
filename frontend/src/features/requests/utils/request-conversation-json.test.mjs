import assert from 'node:assert/strict';
import test from 'node:test';
import { jsonDocument, jsonLineNumbers, jsonLinePreview, jsonValueAt, matchingJsonLines } from './request-conversation-json.ts';

test('JSON folds skip exactly the selected container and keep the original value available for copying', () => {
  const field = 'field "\\": escaped';
  const body = { [field]: [{ text: 'brace }\ninside' }, false], next: 'visible' };
  const doc = jsonDocument(body);
  const rows = jsonLineNumbers(doc, new Set([1]));
  assert.deepEqual(rows.map((i) => doc.lines[i]), ['{', '  ' + JSON.stringify(field) + ': [', '  "next": "visible"', '}']);
  assert.deepEqual(JSON.parse(jsonValueAt(doc, 1)), body[field]);
  assert.deepEqual(JSON.parse(jsonValueAt(doc, 0)), body);
  assert.deepEqual(JSON.parse(jsonValueAt(doc, 3)), body[field][0].text);
  assert.deepEqual(matchingJsonLines(doc, 'inside'), [3]);
  assert.deepEqual(jsonLineNumbers(doc, new Set([0])), [0]);
});

test('JSON search covers large streams without cutting the source at the display boundary', () => {
  const body = Array.from({ length: 5000 }, (_, i) => ({ index: i, data: i === 4999 ? '长'.repeat(20000) + 'Needle' : '' }));
  const doc = jsonDocument(body);
  const hits = matchingJsonLines(doc, 'needle');
  assert.equal(hits.length, 1);
  const line = doc.lines[hits[0]];
  const preview = jsonLinePreview(line, 'needle', false);
  assert.ok(preview.body.length < 1401);
  assert.equal(preview.body.slice(preview.position, preview.position + 6), 'Needle');
  assert.equal(jsonLinePreview(line, '', true).body, line);
  assert.equal(JSON.parse(jsonValueAt(doc, hits[0])), body.at(-1).data);
});

test('JSON scalars and empty containers remain valid when copied', () => {
  for (const value of [null, false, 0, [], {}, '"]",']) {
    const doc = jsonDocument(value);
    assert.deepEqual(JSON.parse(jsonValueAt(doc, 0)), value);
    assert.equal(doc.endings.size, 0);
  }
});
