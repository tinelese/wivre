import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function read(path) {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

function load(source) {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
  });
  return import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
}

const { channelColumnOrder, channelListLayout } = await load(read('./channel-list-layout.ts'));
const { planInlineEdit, withSavedField } = await load(
  read('../utils/ordering-weight.ts') + '\n' + read('./channel-inline-edit.ts').replace(/^import .*;$/gm, '')
);
const required = ['select', 'name', 'status', 'action'];
const optional = ['provider', 'orderingWeight', 'supportedModels', 'endpointProtocols', 'tools', 'health', 'remark', 'tags', 'proxy', 'createdAt'];

test('each selected field appears once, with no tracks left for hidden fields', () => {
  for (let bits = 0; bits < 2 ** optional.length; bits++) {
    const chosen = optional.filter((_, i) => (bits & (1 << i)) !== 0);
    for (const [width, touch, writable] of [
      [18, true, true], [22, false, false], [36, true, true], [36, false, false], [58, false, true],
      [75, true, true], [96, false, true], [128, false, true], [128, false, false],
    ]) {
      const fixed = writable ? required : ['name', 'status'];
      const layout = channelListLayout([...fixed, ...chosen], width, touch);
      const rendered = [...layout.main, ...layout.extra].filter((id) => !required.includes(id));
      assert.deepEqual(rendered.sort(), [...chosen].sort());
      assert.equal(layout.main.at(-1), layout.compact ? 'status' : 'action');
      assert.equal(layout.main[0], 'name');
      if (!layout.compact) {
        const sizes = [...layout.columns.matchAll(/([\d.]+)rem/g)].map((m) => Number(m[1]));
        assert.equal(sizes.length, layout.main.length);
        const minimum = sizes.reduce((total, size) => total + size, 1.5 + layout.gap * (sizes.length - 1));
        assert.ok(minimum <= width, 'tracks fit the measured container');
      }
    }
  }
});

test('desktop uses a single row when fields fit and read-only rows keep only a details toggle', () => {
  const wide = channelListLayout([...required, ...optional], 96, false);
  assert.equal(wide.extra.length, 0);
  assert.equal(wide.main.indexOf('tools'), wide.main.indexOf('endpointProtocols') + 1);
  const readOnly = channelListLayout(['name', 'status', 'remark', 'tools'], 48, false);
  assert.deepEqual(readOnly.main, ['name', 'status', 'tools', 'remark', 'action']);
  assert.ok(readOnly.columns.endsWith('3rem'));
  assert.ok(!readOnly.main.includes('endpointProtocols'));
  for (const layout of [wide, channelListLayout([...required, 'health'], 140, false)]) {
    const health = layout.columns.split(' ')[layout.main.indexOf('health')];
    assert.match(health, /^\d+(?:\.\d+)?rem$/, 'health must not consume the remaining space in a wide row');
  }
});

const channel = {
  id: 'example', updatedAt: 'revision-2', remark: 'current', orderingWeight: 21,
  tags: ['keep'], settings: { maxSingleChannelRetries: 3 }, supportedModels: ['a', 'b'],
};

test('inline remark preserves exact text, can be cleared, and cannot rewrite other fields', () => {
  for (const value of ['', '  已确认\nsecond line  ']) {
    const plan = planInlineEdit(channel, 'remark', { original: channel.remark, value });
    assert.deepEqual(plan, {
      kind: 'write',
      variables: { id: channel.id, expectedUpdatedAt: channel.updatedAt, input: { remark: value } },
    });
  }
  const draft = { original: '', value: 'first' };
  assert.equal(planInlineEdit({ ...channel, remark: null }, 'remark', draft).kind, 'write');
  assert.equal(planInlineEdit({ ...channel, remark: undefined }, 'remark', draft).kind, 'unavailable');
  assert.equal(planInlineEdit({ ...channel, updatedAt: '' }, 'remark', draft).kind, 'unavailable');
});

test('polling cannot silently replace another edit or send an unchanged draft', () => {
  const draft = { original: 'previous', value: 'mine' };
  assert.equal(planInlineEdit(channel, 'remark', draft).kind, 'conflict');
  assert.equal(planInlineEdit(channel, 'remark', { ...draft, value: 'current' }).kind, 'unchanged');
  assert.equal(planInlineEdit(channel, 'remark', { ...draft, value: 'previous' }).kind, 'unchanged');
  const confirmed = planInlineEdit(channel, 'remark', draft, true);
  assert.deepEqual(confirmed.variables, { id: channel.id, expectedUpdatedAt: channel.updatedAt, input: { remark: 'mine' } });
});

test('a confirmed write updates only the matching revision and never imports private mutation fields', () => {
  const saved = { ...channel, remark: 'new', updatedAt: 'revision-3', credentials: {}, tags: ['server-only'] };
  assert.deepEqual(withSavedField(channel, 'remark', 'revision-2', saved), {
    ...channel, remark: 'new', updatedAt: 'revision-3',
  });
  assert.equal(withSavedField(channel, 'remark', 'revision-1', saved), channel);
  assert.equal(withSavedField(channel, 'remark', 'revision-2', { ...saved, id: 'another' }), channel);
  assert.equal(withSavedField(channel, 'remark', 'revision-2', { ...saved, remark: undefined }), channel);
  assert.equal(withSavedField(channel, 'orderingWeight', 'revision-2', { ...saved, orderingWeight: 0 }).orderingWeight, 0);
});

test('inline ordering weights use the same integer limits as bulk edits', () => {
  const update = (value) => planInlineEdit(channel, 'orderingWeight', { original: '21', value });
  for (const value of ['', '0.5', '-1', '101', 'Infinity']) assert.equal(update(value).kind, 'invalid');
  assert.equal(update('021').kind, 'unchanged');
  assert.equal(planInlineEdit({ ...channel, orderingWeight: 48 }, 'orderingWeight', { original: '21', value: '021' }).kind, 'unchanged');
  assert.deepEqual(update('0').variables.input, { orderingWeight: 0 });
  assert.deepEqual(update('100').variables.input, { orderingWeight: 100 });
});

test('saved order keeps new fields and prioritizes the chosen fields before wrapping', () => {
  assert.deepEqual(channelColumnOrder({ invalid: true }), []);
  assert.deepEqual(channelColumnOrder(['status', 'action', 'name', 'missing']), []);
  const order = channelColumnOrder(['remark', 'unknown', 'tools', 'remark', 'select']);
  assert.deepEqual(order.slice(0,2), ['remark', 'tools']);
  assert.deepEqual([...order].sort(), [...optional].sort());
  const wide = channelListLayout([...required, ...optional], 140, false, order);
  assert.deepEqual(wide.main, ['name','status', ...order, 'action']);
  const compact = channelListLayout([...required, ...optional], 21, true, order);
  assert.deepEqual(compact.extra, order);
  const tight = channelListLayout([...required, ...optional], 39, false, order);
  assert.equal(tight.main[2], 'remark');
  assert.equal(tight.main.at(-1), 'action');
  assert.deepEqual(channelListLayout([...required,'tools','health'], 100, false, order).main,
    ['name','status','tools','health','action']);
});
