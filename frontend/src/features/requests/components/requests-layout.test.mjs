import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('./requests-layout.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
});
const { moveRequestColumn, readRequestLayout, requestColumnWidths, requestLayout, writeRequestLayout } =
  await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

function storage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

const key = (name) => 'wivre:/studio:' + name;

test('Beta 32 choices migrate and reset without reviving a removed details column', () => {
  const store = storage({
    [key('requests-table-column-order')]: JSON.stringify({ v: 1, order: ['tokens', 'id', 'status', 'details', 'tokens'] }),
    [key('requests-table-column-visibility')]: JSON.stringify({ v: 6, overrides: { clientIP: true, cost: false, id: false } }),
  });
  const layout = readRequestLayout(key, store);
  assert.deepEqual(layout.order.slice(0, 2), ['tokens', 'id']);
  assert.equal(layout.order.includes('details'), false);
  assert.equal(layout.order.includes('status'), false);
  assert.equal(layout.visibility.id, true);
  assert.equal(layout.visibility.clientIP, true);
  assert.equal(layout.visibility.cost, false);
  assert.ok(writeRequestLayout(key, requestLayout(), store));
  assert.deepEqual(readRequestLayout(key, store), requestLayout());
});

test('custom order, widths, density and small-screen table mode are deployment scoped', () => {
  const store = storage();
  const custom = requestLayout({
    density: 'compact', order: ['channel', 'modelID'], wide: true,
    widths: { modelID: 260 }, visibility: { modelID: false, source: true }, sorting: [{ id: 'tokens', desc: true }],
  });
  assert.ok(writeRequestLayout(key, custom, store));
  assert.deepEqual(readRequestLayout(key, store), custom);
  assert.deepEqual(readRequestLayout(key, store).sorting, [{ id: 'tokens', desc: true }]);
  assert.deepEqual(requestLayout({ ...custom, visibility: { tokens: false } }).sorting, []);
  assert.deepEqual(readRequestLayout((name) => 'other/' + name, store), requestLayout());
});

test('stored values are validated and private browsing can decline persistence', () => {
  const layout = requestLayout({
    order: ['missing', 'modelID', 'modelID'], widths: { modelID: 900, cost: -7, clientIP: '200', id: NaN },
    density: 'unknown', wide: 'yes', visibility: { status: true, id: false, source: 1 },
  });
  assert.deepEqual(layout.widths, { modelID: 640, cost: 94 });
  assert.equal(layout.visibility.id, true);
  assert.equal(layout.visibility.status, false);
  assert.equal(layout.visibility.source, false);
  assert.equal(layout.wide, false);
  assert.equal(layout.density, 'standard');
  const blocked = { getItem() { throw Error(); }, setItem() { throw Error(); } };
  assert.deepEqual(readRequestLayout(key, blocked), requestLayout());
  assert.equal(writeRequestLayout(key, layout, blocked), false);
});

test('a move skips hidden fields and preserves fields unavailable in the current project', () => {
  const order = ['id', 'source', 'channel', 'tokens', 'cost'];
  const visible = ['id', 'tokens', 'cost'];
  assert.deepEqual(moveRequestColumn(order, visible, 'cost', 'id'), ['cost', 'source', 'channel', 'id', 'tokens']);
  assert.deepEqual(moveRequestColumn(order, visible, 'id', 'cost'), ['tokens', 'source', 'channel', 'cost', 'id']);
  assert.equal(moveRequestColumn(order, visible, 'channel', 'id'), order);
});

test('manual widths are exact, and automatic columns fill or scroll without negative widths', () => {
  const fields = [{ id: 'id', size: 120 }, { id: 'modelID', size: 166 }, { id: 'cost', size: 112 }];
  for (const width of [476, 500, 720, 900.75]) {
    const sizes = requestColumnWidths(fields, { modelID: 260 }, width);
    assert.equal(sizes[1], 260);
    assert.equal(sizes.reduce((a, b) => a + b), Math.floor(width));
  }
  assert.deepEqual(requestColumnWidths(fields, { modelID: 260 }, 320), [112, 260, 94]);
  assert.deepEqual(requestColumnWidths(fields, { id: 150, modelID: 280, cost: 132 }, 960), [150, 280, 132]);
});
