// Exercise a real copy, resume, reopen and replay with disposable loopback data.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { statSync, statfsSync } from 'node:fs';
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

export async function replayHistory(options) {
  const { reference, candidate, root, quick, start, stop, origin, chat, invoke, answer, hash, accounting } = options;
  assert.ok(reference, 'supply the reference executable for history replay');
  const count = quick ? 18 : 3400;
  const disk = statfsSync(root);
  if (!quick) assert.ok(disk.bavail * disk.bsize >= 6 * 1024 ** 3, 'Allow 6 GiB for the history fixture');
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
  for (let i = 0; i < count; i++) {
    await send(old, i);
    if (i === 0 || (i + 1) % 100 === 0) console.log('collected', i + 1, 'synthetic requests');
    if (!quick) await wait(250);
  }
  await wait(1100);
  await stop(old);
  const check = accounting(old);
  const beforeHash = hash(old.db);
  const tool = fileURLToPath(new URL('../storage-copy.py', import.meta.url));
  const run = (...args) => JSON.parse(execFileSync('python3', [tool, ...args], {
    encoding: 'utf8', timeout: 1200000,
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
  const cloned = await start(candidate, 'snapshot', origin, old.key);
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
  assert.equal(hash(old.db), beforeHash);
  console.log('PASS', copied.before.pages, 'to', copied.after.pages, 'bytes');
  console.log('PASS history and new inference', total, 'large database breakdown available', footprint.breakdownAvailable);
  return {
    count, timings, replay, analysis, volume, before: copied.before, after: copied.after,
    chunkedRecords: copied.verifiedManifests, responseRecords: copied.verifiedResponses,
    responseBytesSaved: copied.responseBytesSaved, footprint, total, matchingSourceDigest: true, check,
    software: { reference: hash(reference), candidate: hash(candidate) }, inspected: inventory.counts,
  };
}
