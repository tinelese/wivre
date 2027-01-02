import assert from 'node:assert/strict';
import test from 'node:test';
import {
  displayHeaders,
  endpointForDisplay,
  hasPayload,
  safeDiagnosticText,
  summarizeRequestError,
} from './request-detail-diagnostics.ts';

test('keeps valid scalar payloads and ignores missing or empty recording placeholders', () => {
  for (const value of [false, 0, '0', [false], { message: '' }]) assert.equal(hasPayload(value), true);
  for (const value of [null, undefined, '', [], {}]) assert.equal(hasPayload(value), false);
});

test('masks credential headers in both single-value and multi-value representations', () => {
  const raw = {
    Authorization: 'Bearer private',
    'Set-Cookie': ['session=private', 'id=private'],
    'x-api-key': 'private',
    'X-Custom-Token': 'private',
    'x-google-api-key': 'private',
    'Content-Type': ['application/json'],
    'X-Trace': 'trace-id',
  };
  const headers = displayHeaders(raw);
  assert.doesNotMatch(JSON.stringify(headers), /private/);
  assert.deepEqual(headers['Content-Type'], ['application/json']);
  assert.equal(headers['X-Trace'], 'trace-id');
  assert.equal(raw.Authorization, 'Bearer private');
  assert.equal(displayHeaders({}), undefined);
});

test('keeps only protocol parameters in upstream URLs and removes secrets from diagnostics', () => {
  const url = 'https://user:private@example.test/v1/generate?api-version=2025-01-01&key=private&alt=sse#private';
  assert.equal(endpointForDisplay(url), 'https://example.test/v1/generate?api-version=2025-01-01&alt=sse');
  assert.equal(endpointForDisplay('https://example.test/v1##', true), 'https://example.test/v1##');
  assert.equal(endpointForDisplay('data:,private'), undefined);
  assert.equal(endpointForDisplay('invalid URL'), undefined);
  const message = safeDiagnosticText('Bearer private, sk-private123456 password=private ' + url);
  assert.doesNotMatch(message, /private/);
  assert.match(message, /example\.test\/v1\/generate/);
});

test('distinguishes provider details from a final quota routing rejection', () => {
  const attempt = { responseStatusCode: 502, errorMessage: 'Gateway failure' };
  const quota = { error: { type: 'quota_routing_error', code: 'quota_reserve_reached' } };
  assert.deepEqual(summarizeRequestError(quota, attempt), {
    status: undefined, code: 'quota_reserve_reached', message: undefined, quota: true,
  });
  assert.deepEqual(summarizeRequestError({}, attempt), {
    status: 502, code: undefined, message: 'Gateway failure', quota: false,
  });
  const failed = { response: { error: { status_code: '429', code: 'rate_limit', message: 'Too many requests' } } };
  assert.deepEqual(summarizeRequestError(failed, attempt), {
    status: 429, code: 'rate_limit', message: 'Too many requests', quota: false,
  });
});
