import test from 'node:test';
import assert from 'node:assert/strict';
import { ProbeJobs } from './probe-jobs.ts';

const task = { kind: 'tools', model: 'sample', current: 'search', total: 2, completed: 0 };
const rev = '2027-01-01T00:00:00Z';
const next = '2027-01-01T01:00:00Z';
test('closing and reopening the panel only detaches observers, with no second charge', async () => {
  const jobs = new ProbeJobs();
  const seen = [];
  const remove = jobs.subscribe('a', () => seen.push(jobs.snapshot('a', rev)?.current));
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  let stopped = 0;
  const run = jobs.start('a', rev, task, async ({ signal, update }) => {
    await first.promise;
    assert.equal(signal.aborted, false);
    update({ ...task, completed: 1, current: 'image_edit' });
    await second.promise;
  }, () => stopped++);
  assert.deepEqual(seen, ['search']);
  remove();
  first.resolve();
  await first.promise;
  assert.equal(jobs.snapshot('a', rev).current, 'image_edit');
  assert.equal(jobs.snapshot('other', rev), undefined);
  assert.equal(await jobs.start('a', rev, task, () => assert.fail(), () => {}), false);
  const reopen = jobs.subscribe('a', () => seen.push(jobs.snapshot('a', rev)?.current));
  second.resolve();
  assert.equal(await run, true);
  assert.deepEqual(seen, ['search', undefined]);
  assert.equal(stopped, 0);
  reopen();
});

test('new revisions and sign-out stop queued checks and discard late events', async () => {
  for (const revision of [next, undefined]) {
    const jobs = new ProbeJobs();
    const one = Promise.withResolvers();
    const old = jobs.start('a', rev, task, async ({signal, update}) => {
      await one.promise;
      assert.equal(signal.aborted, true);
      update(task);
    }, () => assert.fail('automatic invalidation should not publish a cancellation message'));
    jobs.invalidate('a', revision);
    const two = Promise.withResolvers();
    const newer = jobs.start('a', next, {kind:'concurrency', target:5}, () => two.promise, () => {});
    jobs.invalidate('a', rev);
    one.resolve();
    assert.equal(await old, false);
    assert.equal(jobs.snapshot('a', next).kind, 'concurrency');
    two.resolve();
    assert.equal(await newer, true);
  }
});

test('explicit cancel remains available to a different observer and is idempotent', async () => {
  const jobs = new ProbeJobs();
  let canceled = 0;
  const run = jobs.start('c', rev, task, ({signal}) =>
    new Promise(resolve => signal.addEventListener('abort', resolve)), () => canceled++);
  jobs.cancel('c', rev);
  jobs.cancel('c', rev);
  assert.equal(canceled, 1);
  assert.equal(await run, false);
  assert.equal(jobs.snapshot('c', rev), undefined);
});
