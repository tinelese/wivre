import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadChannelSchema } from './load-channel-schema.mjs';

await loadChannelSchema();
const {
  channelImportBatch,
  channelImportBatchSize,
  channelImportMaxBytes,
  channelImportMaxRows,
  existingNameIssues,
  inspectChannelInput,
  parseChannelImport,
  readChannelFile,
  readEnvelope,
  supportsImportKey,
  validImportKey,
} = await import('./channel-import.ts');
const { backupMaxBytes } = await import('./channel-snapshot.ts');

const fixture = readFileSync(new URL('../../../../tests/fixtures/example.wivchannels', import.meta.url), 'utf8');
const example = JSON.parse(fixture).channels[0];
const json = (...channels) => JSON.stringify({ format: 'wivre.channels', version: 1, channels });
const wivre = (text, names) => parseChannelImport(text, 'wivchannels', names);
const csv = (text, names) => parseChannelImport(text, 'csv', names);

test('the Wivre v1 example migrates metadata, never credentials or enabled state', () => {
  const { rows, issues } = wivre('\uFEFF' + fixture);
  assert.deepEqual(issues, []);
  assert.deepEqual(rows, [{ ...example, apiKey: '', line: 1 }]);
  const { query, variables } = channelImportBatch(rows);
  assert.match(query, /row0: createChannel\(input: \$input0\) \{ id name status \}/);
  const { status, ...metadata } = example;
  assert.equal(status, 'enabled');
  assert.deepEqual(variables.input0, { ...metadata, credentials: {} });
  assert.equal(variables.input0.orderingWeight, 10);
  assert.deepEqual(variables.input0.tags, ['team-a']);
});

test('one entry recognizes files by content, handles old extensions and never turns plain data into a website hand-off', async () => {
  const plain = '\uFEFF\n' + fixture;
  const csvText = '\uFEFF\nopenai,"Name, A",https://example.test,,a';
  const snapshot = JSON.stringify({
    version: '1.4', timestamp: '2027-01-01T00:00:00Z',
    channels: [{ credentials: { apiKeys: ['fixture-key'] }, type: 'openai', name: 'A', status: 'disabled' }],
  });
  for (const filename of ['channels.json', 'old.WIVCHANNELS', 'old.csv']) {
    const text = await readChannelFile(new File([plain], filename));
    assert.deepEqual(inspectChannelInput(text), { kind: 'configuration', settingsOnly: true, preview: wivre(plain) });
  }
  assert.deepEqual(inspectChannelInput(csvText), { kind: 'configuration', settingsOnly: false, preview: csv(csvText) });
  assert.deepEqual(inspectChannelInput(snapshot), { kind: 'snapshot' });
  for (const text of [plain, csvText, snapshot, 'not a document', '[]', '{}']) {
    assert.equal(readEnvelope(text), undefined);
  }
});

test('a malformed or ambiguous backup stays out of the restore path', () => {
  for (const input of [
    '{"version":"1.4","timestamp":"","channels":[],"channels":[]}',
    '{"version":"1.4","timestamp":"","channels":[],"sealed":""}',
    '{"version":"1.4","timestamp":"","channels":[{"credentials":{"a":1,"a":2}}]}',
    '{"version":"1.4","timestamp":"","channels":[],"format":"another"}',
  ]) {
    const result = inspectChannelInput(input);
    assert.equal(result.kind, 'configuration');
    assert.equal(result.preview.rows.length, 0);
    assert.ok(result.preview.issues.length);
  }
});

test('v1 requires the exact envelope, nonempty records, and unambiguous fields', () => {
  for (const input of [
    'null', '[]', '{}', '<script>throw 1</script>', 'globalThis.channelImportWasExecuted = true',
    '{"format":"wivre.channels","version":1,"channels":[]}', json(null),
    fixture.replace('"version": 1', '"version": "1"'),
    fixture.replace('"version": 1', '"version": 2'),
    fixture.replace('"version": 1', '"version": 2,"version": 1'),
    fixture.replace('"baseURL":', '"baseURL":"https://untrusted.invalid","base\\u0055RL":'),
    fixture.replace('"channels":', '"__proto__":{"unexpected":1},"channels":'),
    fixture.replace('"name":', '"__proto__":"x","name":'),
    fixture.replace('"channels":', '"script":"unexpected","channels":'),
  ]) {
    assert.ok(wivre(input).issues.length);
  }
  assert.equal(globalThis.channelImportWasExecuted, undefined);
  assert.equal({}.unexpected, undefined);
  const escaped = 'Demo { "key": "literal" } \\';
  const result = wivre(json({ ...example, name: escaped, defaultTestModel: undefined }));
  assert.equal(result.rows[0].name, escaped);
  assert.equal(result.rows[0].defaultTestModel, example.supportedModels[0]);
});

test('reject invalid rows without copying untrusted strings into error messages', () => {
  const secret = 'sk-synthetic-hidden';
  for (const changes of [
    { name: '' }, { name: 'a'.repeat(256) }, { name: 'Invalid\u202Ename' }, { name: '\uD800' }, { name: secret },
    { name: '<img src=x>' }, { type: 'imaginary' }, { type: null }, { baseURL: 7 },
    { apiKey: secret }, { credentials: { apiKeys: [secret] } }, { settings: { proxy: secret } }, { remark: secret },
    { tags: [secret] }, { tags: ['demo', ' demo '] }, { tags: null }, { status: 'on' },
    { orderingWeight: -1 }, { orderingWeight: 101 }, { orderingWeight: 0.2 }, { orderingWeight: '10' },
    { supportedModels: [] }, { supportedModels: 'a' }, { supportedModels: [secret] }, { supportedModels: ['a', 'a'] },
    { supportedModels: ['a', null] }, { defaultTestModel: 'missing' }, { defaultTestModel: '' },
  ]) {
    const result = wivre(json({ ...example, ...changes }));
    assert.equal(result.rows.length, 0);
    assert.equal(result.issues.length, 1);
    assert.ok(!JSON.stringify(result).includes(secret));
  }
});

test('check URL schemes, credentials, path ambiguity, provider restrictions and local addresses', () => {
  for (const baseURL of [
    'javascript:run()', '//api.example/v1', 'ftp://api.example', 'https://a:b@example.test/v1',
    'https://example.test?key=fixture', 'https://example.test/v1#fragment', 'https://example.test/<account>',
    'https://api.example.test/v1/../v2', 'http://example.test/a%2Fb', 'https://example.test//path',
    'https://api.example.test/token/foo', 'https://example.test/sk-synthetic-hidden', 'https://example.test:90000',
    'https://example.test\\untrusted', 'https://example.test/a b', 'https:///api.example.test',
  ]) {
    assert.equal(wivre(json({ ...example, baseURL })).issues[0].reason, 'url');
  }
  for (const baseURL of ['http://127.0.0.1:11434/v1', 'http://[::1]:8080', 'https://api-dev.example.test/v1/']) {
    assert.deepEqual(wivre(json({ ...example, baseURL })).issues, []);
  }
  assert.equal(wivre(json({ ...example, type: 'commandcode', baseURL: 'http://local.test' })).issues[0].reason, 'url');
  assert.equal(wivre(json({ ...example, type: 'xai_subscription' })).issues[0].reason, 'url');
});

test('CSV supports the legacy layout, UTF-8 BOM, quoted commas, escaped quotes and physical line numbers', () => {
  const source = '\uFEFFtype,name,baseURL,apiKey,supportedModels,defaultTestModel\r\n\r\n' +
    'openai,"Test, ""A""",https://example.test/v1,"fixture,key",A | B,B\r\n' +
    'deepseek,备用,http://localhost:8000,,model-id';
  const { rows, issues } = csv(source);
  assert.deepEqual(issues, []);
  assert.deepEqual(rows.map(({ line, name, apiKey, defaultTestModel }) => [line, name, apiKey, defaultTestModel]), [
    [3, 'Test, "A"', 'fixture,key', 'B'],
    [4, '备用', '', 'model-id'],
  ]);
  assert.deepEqual(rows[0].supportedModels, ['A', 'B']);
  assert.equal(csv('openai,A,https://example.test,,m').rows[0].defaultTestModel, 'm');
  assert.equal(csv('type,name,baseURL,apiKey,supportedModels\n').issues[0].reason, 'empty');
});

test('malformed CSV, invalid model lists and unknown types cannot silently become partial rows', () => {
  for (const source of [
    'openai,"abc,https://example.test,,m', 'openai,"abc"oops,https://example.test,,m', 'openai,a"bc,https://example.test,,m',
    'openai,A,https://example.test', 'openai,A,https://example.test,,A,A,extra',
    'openai,A,https://example.test,,A||B', 'openai,A,https://example.test,,A,B', 'unknown,A,https://example.test,,A',
    'openai,A,https://example.test,part****mask,A', 'github_copilot,A,https://example.test,fixture,A',
  ]) {
    assert.ok(csv(source).issues.length);
  }
});

test('name comparison normalizes case, compatibility characters and whitespace, including archived server names', () => {
  const result = wivre(json(example, { ...example, name: 'ＤｅＭｏ' }, { ...example, name: 'Archived' }), [' archived ']);
  assert.deepEqual(result.issues, [{ line: 2, reason: 'duplicate' }, { line: 3, reason: 'existing' }]);
  assert.deepEqual(existingNameIssues(result.rows, ['DEMO']), [{ line: 1, reason: 'existing' }]);
  assert.deepEqual(csv('\nopenai,AB,https://x,,a\n\nopenai, ab ,https://x,,b').issues, [{ line: 4, reason: 'duplicate' }]);
});

test('only ordinary unmasked keys can be submitted, and user data never enters GraphQL text', () => {
  const valid = wivre(json(example)).rows[0];
  const key = 'ordinary-fixture-key';
  for (const type of ['github_copilot', 'gemini_vertex', 'anthropic_gcp', 'xai_subscription', 'antigravity']) {
    assert.equal(supportsImportKey(type), false);
    assert.equal(validImportKey(type, ''), true);
    assert.throws(() => channelImportBatch([{ ...valid, type, apiKey: key }]));
  }
  for (const value of ['  ', '••••', 'abcd****xyz', '{"access_token":"fixture"}', 'sk-ant-oat-fixture', 'x\ny', '__oauth__']) {
    assert.equal(validImportKey('openai', value), false);
  }
  const name = 'A "quoted" channel';
  const { query, variables } = channelImportBatch([valid, { ...valid, type: 'codex', name, apiKey: key, status: 'archived' }]);
  assert.match(query, /row1: createChannel\(input: \$input1, archived: true\)/);
  assert.equal(query.includes(key), false);
  assert.equal(query.includes(name), false);
  assert.equal(variables.input1.name, name);
  assert.deepEqual(variables.input1.credentials, { apiKeys: [key] });
  assert.equal('status' in variables.input1, false);
  assert.equal('apiKey' in variables.input1, false);
  assert.throws(() => channelImportBatch([]));
  assert.throws(() => channelImportBatch(Array(channelImportBatchSize + 1).fill(valid)));
});

test('file extension, malformed UTF-8, byte limits and record limits are enforced before writes', async () => {
  assert.equal(await readChannelFile(new File([fixture], 'demo.WIVCHANNELS')), fixture);
  assert.equal(await readChannelFile(new File([fixture], 'shared', { type: 'application/json' })), fixture);
  assert.deepEqual(await readChannelFile(new File([fixture], 'demo.wivchannels.js')), { reason: 'file' });
  assert.deepEqual(await readChannelFile(new File([new Uint8Array([0xff])], 'bad.csv')), { reason: 'file' });
  assert.deepEqual(await readChannelFile({ size: backupMaxBytes + 1, name: 'huge.json' }), { reason: 'size' });
  assert.equal(inspectChannelInput('x'.repeat(channelImportMaxBytes + 1)).preview.issues[0].reason, 'size');
  assert.equal(wivre('界'.repeat(Math.ceil(channelImportMaxBytes / 3))).issues[0].reason, 'size');
  const records = Array.from({ length: channelImportMaxRows }, (_, i) => ({ ...example, name: String(i) }));
  assert.equal(wivre(json(...records)).rows.length, channelImportMaxRows);
  assert.equal(wivre(json(...records, example)).issues[0].reason, 'limit');
  assert.equal(csv('openai,A,https://x,,m\n'.repeat(channelImportMaxRows + 1)).issues[0].reason, 'limit');
});
