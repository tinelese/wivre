import assert from 'node:assert/strict';
import test from 'node:test';
import { reportScope } from './report-scope.ts';

const user = {
  id: 'a',
  isOwner: false,
  scopes: ['read_users', 'read_dashboard'],
  projects: [{ projectID: 'p', isOwner: true, effectiveScopes: ['read_requests'] }],
};

test('accounts and system permission changes partition cached gateway reports', () => {
  const old = reportScope(user).viewer;
  assert.equal(reportScope().viewer, undefined);
  assert.notEqual(old, reportScope({ ...user, id: 'b' }).viewer);
  assert.notEqual(old, reportScope({ ...user, scopes: ['read_dashboard'] }).viewer);
  assert.equal(old, reportScope({ ...user, scopes: [...user.scopes].reverse() }).viewer);
  assert.equal(old, reportScope({ ...user, projects: [] }).viewer);
});

test('current project ownership is separate from system access', () => {
  const owner = reportScope(user, 'p');
  const demoted = reportScope({ ...user, projects: [{ projectID: 'p', isOwner: false }] }, 'p');
  assert.equal(owner.projectOwner, true);
  assert.equal(demoted.projectOwner, false);
  assert.notEqual(owner.viewer, demoted.viewer);
  assert.notEqual(owner.viewer, reportScope(user, 'q').viewer);
  assert.equal(reportScope(user, 'q').projectOwner, false);
  assert.equal(reportScope({ ...user, isOwner: true }).projectOwner, false);
  assert.equal(reportScope({ ...user, isOwner: true }, 'p').projectOwner, true);
});
