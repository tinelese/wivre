// Exercise a real copy, resume, reopen and replay with disposable loopback data.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync, statfsSync } from 'node:fs';
import { backup, DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const liveLimit = 128 * 1024 * 1024;
const shared = 'shared instructions. '.repeat(3250);
const states = ['ok', 'waiting', 'closed', 'verify'];

function message(index) {
  // Same deterministic mix of a shared prefix and per-request transcript as
  // in the original beta9 fixture. Content is never taken from an instance.
  let state = 123456 + index;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
  const lines = [];
  for (let i = 0; i < 2650; i++) {
    const ref = next().toString(36);
    lines.push(
      'phase=' + i + ' task-' + (next() % 837) + ' status=' + states[next() % 4] +
      ' ref=' + ref + ' segment=' + next().toString(16) +
      ' elapsed=' + (next() % 109375) + ' result=' + next().toString(16),
    );
  }
  return shared + '\ncase-' + index + '\n' + lines.join('\n');
}

// Compare the old and new reference predicates on the exact same copy.
// The database is read-only, and only aggregate plans and timings leave CI.
function ownerIndexEvidence(file) {
  const db = new DatabaseSync(file, {readOnly:true});
  const samples = [];
  try {
    for (const [key,other] of [['request_id','execution_id'],['execution_id','request_id']]) {
      const ids = db.prepare('SELECT DISTINCT ' + key + ' AS id FROM request_body_chunk_refs WHERE ' + key + ' IS NOT NULL LIMIT 8').all();
      assert.ok(ids.length > 0);
      const variants = {};
      for (const name of ['nullable','owner']) {
        const query = 'SELECT position,chunk_id,request_id,execution_id FROM request_body_chunk_refs WHERE ' + key +
          ' = ?' + (name === 'nullable' ? ' AND ' + other + ' IS NULL' : '') + ' ORDER BY position';
        const plan = db.prepare('EXPLAIN QUERY PLAN ' + query).all(ids[0].id).map(row => row.detail);
        const statement = db.prepare(query);
        const started = performance.now();
        const rows = ids.map(({id}) => statement.all(id));
        const elapsedMs = Math.round((performance.now() - started) * 1000) / 1000;
        variants[name] = {plan, elapsedMs, rows};
      }
      assert.deepEqual(variants.nullable.rows, variants.owner.rows);
      assert.ok(variants.owner.plan.some(line => line.includes('SEARCH') && line.includes(key + '=?')), 'expected a direct owner index seek');
      samples.push({key, bodies:ids.length, references:variants.owner.rows.flat().length,
        nullablePlan:variants.nullable.plan, ownerPlan:variants.owner.plan, nullableMs:variants.nullable.elapsedMs, ownerMs:variants.owner.elapsedMs});
    }
    return samples;
  } finally {
    db.close();
  }
}

async function readBack(agent, count, answer, size) {
  const seen = new Set();
  const cursors = new Set();
  let after = null;
  let batches = 0;
  for (;;) {
    const page = (await agent.gql(
      `query ReadBack($input: QueryRequestInput!) {
        queryRequests(input:$input) {
          edges { node { requestBody responseBody } }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { input: { first: size, after } },
    )).queryRequests;
    assert.ok(page.edges.length > 0 && page.edges.length <= size);
    for (const { node } of page.edges) {
      const content = node.requestBody.messages[0].content;
      const match = /case-(\d+)/.exec(content);
      assert.ok(match, 'missing fixture index');
      const index = Number(match[1]);
      assert.ok(index >= 0 && index < count && !seen.has(index), 'unexpected or repeated fixture index');
      assert.ok(content === message(index), 'request body mismatch on readback');
      assert.ok(node.responseBody.choices[0].message.content === answer, 'response body mismatch on readback');
      seen.add(index);
    }
    batches++;
    if (batches % 25 === 0) console.log('checked', seen.size, 'distinct stored requests and responses');
    if (!page.pageInfo.hasNextPage) break;
    after = page.pageInfo.endCursor;
    assert.ok(seen.size < count && after && !cursors.has(after), 'invalid next page cursor');
    cursors.add(after);
  }
  assert.equal(seen.size, count);
  return { requests: seen.size, responses: seen.size, batches };
}

// Exercise the first start a desktop user gets when no offline repack was
// requested. A separate SQLite backup keeps the original and rollback paths
// untouched. Inspect only row identities and format versions in the report.
async function verifyFirstStart(options, old, expected, original, check) {
  const { root, start, stop, candidate, origin, accounting, latest, answer } = options;
  const profile = 'direct-upgrade';
  const dir = join(root, profile);
  mkdirSync(dir, { mode: 0o700 });
  const copy = join(dir, 'wivre.db');
  const source = new DatabaseSync(old.db, { readOnly: true });
  try {
    await backup(source, copy);
  } finally {
    source.close();
  }

  function inventory(version) {
    const db = new DatabaseSync(copy, { readOnly: true });
    try {
      assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
      assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
      const result = {};
      for (const table of ['requests', 'request_executions']) {
        const rows = db.prepare(
          'SELECT id,project_id,created_at,updated_at,request_body_chunked,CAST(request_body AS TEXT) AS body ' +
          'FROM ' + table + ' ORDER BY id',
        ).all();
        assert.equal(rows.length, expected);
        result[table] = rows.map(({ body, request_body_chunked: chunked, ...identity }) => {
          assert.ok(identity.updated_at != null && identity.created_at != null);
          const descriptor = JSON.parse(body);
          if (chunked) {
            assert.equal(descriptor.v ?? descriptor.version, version);
          } else if (version === 2) {
            assert.equal(Object.keys(descriptor).some(key => /^_.+_payload$/.test(key)), false);
          }
          return { ...identity, chunked };
        });
      }
      assert.equal(result.requests.filter(row => row.chunked).length, expected);
      result.chunks = db.prepare('SELECT count(*) AS count, sum(length(data)) AS bytes FROM request_body_chunks').get();
      result.refs = db.prepare('SELECT count(*) AS count FROM request_body_chunk_refs').get().count;
      return result;
    } finally {
      db.close();
    }
  }
  const baseline = inventory(1);
  const runs = [];
  for (const stage of ['firstStart', 'restart']) {
    const agent = await start(candidate, profile, origin, old.key);
    agent.count = old.count;
    try {
      assert.deepEqual(accounting(agent), check);
      assert.deepEqual(await latest(agent, true), original);
      runs.push({ stage, ...await readBack(agent, expected, answer, 7) });
    } finally {
      await stop(agent);
    }
    assert.deepEqual(inventory(2), baseline);
  }
  console.log('PASS direct upgrade and restart without repacking, unchanged histories and usage');
  return { runs, sameTimestamps: true, sameProjectAndRowIds: true, chunks: baseline.chunks, refs: baseline.refs };
}

export async function replayHistory(options) {
  const { reference, candidate, root, quick, start, stop, origin, chat, invoke, answer, hash, accounting } = options;
  assert.ok(reference, 'supply the reference executable for history replay');
  const { large, latest } = options;
  assert.ok(!(quick && large), 'Select one history size');
  const count = quick ? 18 : large ? 33000 : 3400;
  const sampleDelayMs = quick || large ? 0 : 250;
  const testRollback = quick || large;
  const disk = statfsSync(root);
  const requiredGiB = large ? 40 : 6;
  if (!quick) assert.ok(disk.bavail * disk.bsize >= requiredGiB * 1024 ** 3, 'Allow ' + requiredGiB + ' GiB free');
  const timings = {};
  async function timed(name, fn) {
    const started = performance.now();
    const value = await fn();
    timings[name] = Math.round(performance.now() - started);
    return value;
  }
  const send = async (agent, index) => {
    const res = await invoke(agent, '/v1/chat/completions', { ...chat(message(index)), max_tokens: 8192 });
    assert.ok(res.choices[0].message.content === answer, 'unexpected loopback reply');
    assert.equal(res.usage.total_tokens, 21);
  };
  const old = await start(reference, 'reference', origin);
  await timed('populateMs', async () => {
    for (let i = 0; i < count; i++) {
      await send(old, i);
      if (i === 0 || (i + 1) % 100 === 0) console.log('collected', i + 1, 'synthetic requests');
      if (sampleDelayMs) await wait(sampleDelayMs);
    }
  });
  await wait(1100);
  const original = testRollback ? await latest(old) : null;
  await stop(old);
  if (large) assert.ok(statSync(old.db).size >= 10 * 1024 ** 3, 'Expected a full 10 GiB database');
  const check = accounting(old);
  const beforeHash = hash(old.db);
  const directUpgrade = quick ? await verifyFirstStart(options, old, count, original, check) : undefined;
  const tool = fileURLToPath(new URL('../storage-copy.py', import.meta.url));
  const run = (...args) => JSON.parse(execFileSync('python3', [tool, ...args], {
    encoding: 'utf8', timeout: large ? 3600000 : 1200000,
  }));
  const inventory = await timed('inspectMs', () => run('--inspect', old.db));
  const target = join(root, 'snapshot');
  const first = await timed('copyAndPauseMs', () => run(
    '--copy', old.db, '--output', target, '--mode', 'space', '--include-responses',
    '--batch', '64', '--max-batches', '1',
  ));
  assert.equal(first.status, 'paused');
  if (!quick) assert.ok(statSync(old.db).size > liveLimit);
  console.log('PASS copy paused before finalization');
  const copied = await timed('resumeAndVerifyMs', () => run('--resume', target, '--batch', '64'));
  assert.equal(copied.status, 'verified');
  assert.equal(hash(old.db), beforeHash);
  assert.deepEqual(copied.before.counts, copied.after.counts);
  assert.deepEqual(copied.before.tokens, copied.after.tokens);
  assert.ok(copied.verifiedManifests >= count && copied.verifiedResponses >= count);
  if (!quick) assert.ok(copied.after.pages > liveLimit);
  if (large) {
    assert.ok(copied.before.pages >= 10 * 1024 ** 3);
    assert.ok(copied.after.pages < copied.before.pages);
  }
  const cloned = await start(candidate, 'snapshot', origin, old.key);
  const ownerIndexes = ownerIndexEvidence(cloned.db);
  cloned.count = old.count;
  assert.deepEqual(accounting(cloned), check);
  const footprint = await timed('footprintMs', async () =>
    (await cloned.gql(
      '{storageFootprint{available breakdownAvailable databaseBytes mainFileBytes walBytes sharedMemoryBytes reusableBytes message}}',
    )).storageFootprint,
  );
  assert.ok(footprint.available);
  if (copied.after.pages > liveLimit) {
    assert.equal(footprint.breakdownAvailable, false);
    assert.match(footprint.message, /large database/);
  }
  const volume = await timed('volumeMs', async () =>
    (await cloned.gql(
      '{dashboardOverview{totalRequests completedRequests failedRequests requestVolume{requestsToday requestsThisWeek requestsThisMonth}}}',
    )).dashboardOverview,
  );
  assert.equal(volume.totalRequests, count);
  assert.equal(volume.completedRequests, count);
  assert.equal(volume.failedRequests, 0);
  assert.ok(volume.requestVolume.requestsToday <= count);
  const analysis = await timed('analyticsMs', async () =>
    (await cloned.gql(
      '{analyticsOverview{requestVolume{total completed failed} totalRequests totalTokens totalCost pricedRecords timezone}}',
    )).analyticsOverview,
  );
  assert.deepEqual(analysis.requestVolume, { total: count, completed: count, failed: 0 });
  assert.equal(analysis.totalRequests, count);
  assert.equal(analysis.totalTokens, check.tokens);
  assert.ok(analysis.timezone && analysis.pricedRecords >= 0 && analysis.pricedRecords <= count);
  const replay = await timed('replayMs', () => readBack(cloned, count, answer, quick ? 7 : 20));
  console.log('PASS every original request and reply read back through GraphQL', replay.requests, replay.batches);
  await send(cloned, count);
  await wait(750);
  await stop(cloned);
  const total = accounting(cloned);
  let rollback;
  if (testRollback) {
    // Reopen a separate pre-migration snapshot. Do not merge the independent
    // writes from either rehearsal back into the source or the other copy.
    const migratedHash = hash(cloned.db);
    const dir = join(root, 'rollback');
    mkdirSync(dir, { mode: 0o700 });
    await timed('rollbackCopyMs', async () => {
      const source = new DatabaseSync(old.db, { readOnly: true });
      try {
        await backup(source, join(dir, 'wivre.db'), { rate: 1024 });
      } finally {
        source.close();
      }
    });
    const restored = await start(reference, 'rollback', origin, old.key);
    restored.count = count;
    assert.deepEqual(accounting(restored), check);
    assert.deepEqual(await latest(restored), original, 'Original history changed on rollback');
    await send(restored, count + 1);
    await wait(750);
    await stop(restored);
    const written = accounting(restored);
    assert.deepEqual(written, total);
    assert.equal(hash(cloned.db), migratedHash);
    rollback = { original: check, matchedRequests: original.size, afterIndependentWrite: written, migratedCopyUnchanged: true };
  }
  assert.equal(hash(old.db), beforeHash);
  console.log('PASS', copied.before.pages, 'to', copied.after.pages, 'bytes');
  console.log('PASS history and new inference', total, 'large database breakdown available', footprint.breakdownAvailable);
  return {
    count, sampleDelayMs, timings, ownerIndexes, replay, analysis, volume, rollback, directUpgrade, before: copied.before, after: copied.after,
    chunkedRecords: copied.verifiedManifests, responseRecords: copied.verifiedResponses,
    responseBytesSaved: copied.responseBytesSaved, footprint, total, matchingSourceDigest: true, check,
    software: { reference: hash(reference), candidate: hash(candidate) }, inspected: inventory.counts,
  };
}
