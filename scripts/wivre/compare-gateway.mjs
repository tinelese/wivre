// Loopback-only regression check. Both executables get disposable credentials
// and a clean project. No release package, database or config is modified.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { get as httpsGet } from 'node:https';
import { createServer as createTCP } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { replayHistory } from './acceptance/history.mjs';

const candidate = resolve(process.argv[2] || './wivre');
const reference = process.argv[3] && !process.argv[3].startsWith('--') ? resolve(process.argv[3]) : null;
const quick = process.argv.includes('--quick');
const root = mkdtempSync(join(tmpdir(), 'wivre-regression-'));
const login = { email: 'gateway-test@example.org', password: randomBytes(18).toString('hex') };
const upstreamKey = randomBytes(20).toString('hex');
const agents = [];
const model = 'demo-model';
const replay = process.argv.includes('--replay');
const answer = replay ? 'Synthetic status. ' + 'Each fixture is checked and logged. '.repeat(482) : 'local reply';
const history = 'word '.repeat(17000);
const report = { versions: {}, results: {}, rounds: [], medians: {}, comparison: {} };
function hash(file) {
  const fd = openSync(file, 'r');
  const buf = Buffer.alloc(1 << 20);
  const sum = createHash('sha256');
  try {
    for (;;) {
      const n = readSync(fd, buf, 0, buf.length, null);
      if (!n) return sum.digest('hex');
      sum.update(buf.subarray(0, n));
    }
  } finally {
    closeSync(fd);
  }
}
const listen = async (s) => {
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  return s.address().port;
};
const choosePort = async () => {
  const socket = createTCP(),
    port = await listen(socket);
  socket.close();
  return port;
};
const makeDirs = (dir) => mkdirSync(dir, { recursive: true, mode: 0o700 });
let hits = 0;
const upstream = createServer(async (req, res) => {
  try {
    if (req.url != '/v1/chat/completions' || req.headers.authorization !== 'Bearer ' + upstreamKey) {
      res.writeHead(404);
      res.end();
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const input = JSON.parse(Buffer.concat(chunks));
    assert.equal(input.model, model);
    const base = { id: 'chatcmpl-fixture' + ++hits, created: Math.floor(Date.now() / 1000), model };
    const usage = { prompt_tokens: 17, completion_tokens: 4, total_tokens: 21 };
    if (input.stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      const tool = input.tools?.length;
      const parts = tool
        ? [
            {
              role: 'assistant',
              tool_calls: [
                {
                  index: 0,
                  id: 'call_fixture',
                  type: 'function',
                  function: { name: 'get_color', arguments: '{"key":' },
                },
              ],
            },
            { tool_calls: [{ index: 0, function: { arguments: '"tone"}' } }] },
          ]
        : [{ role: 'assistant', content: 'local ' }, { content: 'reply' }];
      for (const delta of [...parts, {}]) {
        const finish_reason = Object.keys(delta).length ? null : tool ? 'tool_calls' : 'stop';
        const event = { ...base, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] };
        res.write('data: ' + JSON.stringify(event) + '\n\n');
      }
      res.end(
        'data: ' +
          JSON.stringify({ ...base, object: 'chat.completion.chunk', choices: [], usage }) +
          '\n\ndata: [DONE]\n\n',
      );
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ...base,
        object: 'chat.completion',
        choices: [{ index: 0, message: { role: 'assistant', content: answer }, finish_reason: 'stop' }],
        usage,
      }),
    );
  } catch {
    res.writeHead(400);
    res.end();
  }
});

function tlsRead(port, route) {
  return new Promise((resolve, reject) => {
    const req = httpsGet(
      { host: '127.0.0.1', port, ca: readFileSync(join(root, 'cert.pem')), path: '/team/wivre' + route, agent: false },
      (res) => {
        const chunks = [];
        res.on('data', (part) => chunks.push(part));
        res.on('end', () =>
          resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }),
        );
      },
    );
    req.setTimeout(15000, () => req.destroy(new Error('TLS timeout')));
    req.on('error', reject);
  });
}
async function start(binary, name, origin, oldKey) {
  const dir = join(root, name);
  makeDirs(dir);
  const port = await choosePort();
  let tls = await choosePort();
  while (tls === port) tls = await choosePort();
  const base = 'http://127.0.0.1:' + port + '/team/wivre';
  const db = join(dir, 'wivre.db');
  writeFileSync(
    join(dir, 'config.yml'),
    [
      'server:',
      '  host: 127.0.0.1',
      '  port: ' + port,
      '  base_path: /team/wivre',
      '  https:',
      '    enabled: true',
      '    port: ' + tls,
      '    cert_file: ' + join(root, 'cert.pem'),
      '    key_file: ' + join(root, 'key.pem'),
      'db:',
      "  dsn: 'file:wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)'",
      'log:',
      '  level: warn',
      '  file:',
      '    enabled: false',
      '',
    ].join('\n'),
  );
  const child = spawn(binary, [], {
    cwd: dir,
    env: { PATH: process.env.PATH, HOME: dir },
    stdio: 'ignore',
  });
  const agent = { name, dir, db, base, child, binary, count: 0 };
  agents.push(agent);
  let ready = false;
  for (let i = 0; i < 200; i++) {
    if (child.exitCode !== null) throw Error(name + ' exited on startup');
    if (
      await fetch(base + '/admin/system/status', { signal: AbortSignal.timeout(3000) })
        .then((r) => r.ok)
        .catch(() => false)
    ) {
      ready = true;
      break;
    }
    await wait(125);
  }
  assert.ok(ready, 'gateway timeout');
  let owner = '',
    project = '';
  async function post(path, body) {
    const r = await fetch(base + path, {
      method: 'POST',
      signal: AbortSignal.timeout(16000),
      headers: {
        'Content-Type': 'application/json',
        ...(owner ? { Authorization: 'Bearer ' + owner } : {}),
        ...(project ? { 'X-Project-ID': project } : {}),
      },
      body: JSON.stringify(body),
    });
    const v = await r.json();
    if (!r.ok || v.errors)
      throw Error(name + ' ' + path + ' ' + r.status + ' ' + (v.errors?.[0]?.message ?? '').slice(0, 120));
    return v.data ?? v;
  }
  if (!oldKey)
    await post('/admin/system/initialize', {
      ownerEmail: login.email,
      ownerPassword: login.password,
      ownerFirstName: 'Demo',
      ownerLastName: 'Owner',
      brandName: 'Wivre',
      preferLanguage: 'en',
    });
  owner = (await post('/admin/auth/signin', login)).token;
  assert.ok(owner);
  const gql = (query, variables = {}) => post('/admin/graphql', { query, variables });
  project = (await gql('{projects(first:1){edges{node{id}}}}')).projects.edges[0].node.id;
  agent.gql = gql;
  if (!oldKey) {
    const input = {
      name: 'Protocol fixture',
      type: 'openai',
      baseURL: origin + '/v1',
      supportedModels: [model],
      defaultTestModel: model,
      credentials: { apiKeys: [upstreamKey] },
    };
    const { createChannel: ch } = await gql(
      'mutation($input:CreateChannelInput!){createChannel(input:$input){id status}}',
      { input },
    );
    if (ch.status !== 'enabled')
      await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}', { id: ch.id });
    agent.key = (
      await gql('mutation($input:CreateAPIKeyInput!){createAPIKey(input:$input){key}}', {
        input: { name: 'Regression fixture', projectID: project },
      })
    ).createAPIKey.key;
    await gql(
      'mutation {updateStoragePolicy(input:{storeRequestBody:true,storeResponseBody:true,requestBodyZstd:' + !replay + '})}',
    );
  } else agent.key = oldKey;
  assert.ok(agent.key);
  if (binary !== reference) {
    const r = await tlsRead(tls, '/meta/wivre.json');
    assert.equal(r.status, 200);
    assert.match(r.headers['cache-control'], /no-store/);
    const identity = JSON.parse(r.body);
    assert.equal(identity.product, 'wivre');
    assert.equal(identity.managementProtocolVersion, 1);
    assert.match(identity.instanceId, /^[\da-f-]{36}$/i);
    assert.equal(identity.capabilities.plugins, true);
    const mirror = await (await fetch(base + '/meta/wivre.json')).json();
    assert.equal(mirror.instanceId, identity.instanceId);
    const main = await tlsRead(tls, '/sign-in');
    assert.equal(main.status, 200);
    assert.ok(main.body.includes('/team/wivre/assets/'));
    console.log('PASS', name, 'HTTPS management, shared identity and embedded assets');
  }
  await wait(1300);
  return agent;
}
async function stop(agent) {
  if (agent.child.exitCode !== null || agent.child.signalCode) return;
  const done = once(agent.child, 'exit');
  agent.child.kill('SIGTERM');
  const timer = setTimeout(() => agent.child.kill('SIGKILL'), 12000);
  await done;
  clearTimeout(timer);
}
async function invoke(agent, path, body, headers) {
  const r = await fetch(agent.base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(headers ?? { Authorization: 'Bearer ' + agent.key }) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(18000),
  });
  const raw = await r.text();
  if (!r.ok) throw Error(agent.name + ' ' + path + ' HTTP ' + r.status + ' ' + raw.slice(0, 120));
  agent.count++;
  return body.stream ? raw : JSON.parse(raw);
}
const chat = (content = 'A small test') => ({ model, messages: [{ role: 'user', content }], max_tokens: 64 });
async function functional(agent) {
  const n = hits;
  const results = {};
  for (const [key, content] of [
    ['chat', 'Hello'],
    ['history', history],
  ]) {
    const r = await invoke(agent, '/v1/chat/completions', chat(content));
    assert.equal(r.choices[0].message.content, answer);
    assert.equal(r.usage.total_tokens, 21);
    results[key] = r.choices[0].finish_reason;
  }
  const r = await invoke(agent, '/v1/responses', { model, input: 'Hello', max_output_tokens: 64 });
  const reply = r.output.find((m) => m.type === 'message');
  assert.equal(reply.content[0].text, answer);
  assert.equal(r.usage.total_tokens, 21);
  results.responses = r.status;
  const m = await invoke(agent, '/v1/messages', chat('Hello'), {
    'x-api-key': agent.key,
    'anthropic-version': '2023-06-01',
  });
  assert.equal(m.content[0].text, answer);
  assert.equal(m.usage.input_tokens + m.usage.output_tokens, 21);
  results.messages = m.stop_reason;
  const g = await invoke(
    agent,
    '/v1beta/models/' + model + ':generateContent',
    { contents: [{ role: 'user', parts: [{ text: 'Hello' }] }] },
    { 'x-goog-api-key': agent.key },
  );
  assert.equal(g.candidates[0].content.parts[0].text, answer);
  assert.equal(g.usageMetadata.totalTokenCount, 21);
  results.gemini = g.candidates[0].finishReason;
  for (const tools of [false, true]) {
    const body = { ...chat(), stream: true, stream_options: { include_usage: true } };
    if (tools)
      body.tools = [
        {
          type: 'function',
          function: { name: 'get_color', parameters: { type: 'object', properties: { key: { type: 'string' } } } },
        },
      ];
    const raw = await invoke(agent, '/v1/chat/completions', body);
    const lines = raw
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim());
    assert.equal(lines.pop(), '[DONE]');
    const events = lines.map((l) => JSON.parse(l));
    assert.equal(events.find((e) => e.usage)?.usage.total_tokens, 21);
    const deltas = events.flatMap((e) => e.choices).map((c) => c.delta);
    if (tools) {
      const parts = deltas.flatMap((d) => d.tool_calls ?? []);
      assert.equal(parts[0].function.name, 'get_color');
      assert.deepEqual(JSON.parse(parts.map((p) => p.function.arguments).join('')), { key: 'tone' });
    } else assert.equal(deltas.map((d) => d.content).join(''), answer);
    results[tools ? 'toolStream' : 'textStream'] = events
      .flatMap((e) => e.choices)
      .filter((c) => c.finish_reason)
      .map((c) => c.finish_reason);
  }
  assert.equal(hits - n, 7);
  console.log('PASS', agent.name, 'Chat, long context, Responses, Messages, Gemini and two SSE sequences');
  return results;
}
// Only serial loopback samples. Record service time and the actual paced
// wall rate separately. Neither result estimates a production capacity.
const trialInput = process.argv.find((arg) => arg.startsWith('--serial-trial='));
const serialTrial = trialInput ? Number(trialInput.split('=')[1]) : 0;
if (trialInput) {
  assert.ok(reference && !quick && !replay && Number.isInteger(serialTrial) && serialTrial >= 1 && serialTrial <= 5);
  report.serialTrial = serialTrial;
}
const sampleDelayMs = serialTrial ? 0 : 500;
async function sample(agent, count) {
  const latencies = [];
  const n = hits;
  const start = performance.now();
  for (let i = 0; i < count; i++) {
    if (sampleDelayMs) await wait(sampleDelayMs);
    const t = performance.now();
    const response = await invoke(agent, '/v1/chat/completions', chat('Benchmark message ' + i));
    latencies.push(performance.now() - t);
    assert.equal(response.choices[0].message.content, answer);
    assert.equal(response.usage.total_tokens, 21);
  }
  const elapsed = performance.now() - start;
  assert.equal(hits - n, count);
  latencies.sort((a, b) => a - b);
  const percentile = (p) => latencies[Math.ceil(latencies.length * p) - 1];
  const activeMs = latencies.reduce((sum, time) => sum + time, 0);
  return {
    elapsedMs: elapsed,
    throughput: (1000 * count) / elapsed,
    activeRate: (1000 * count) / activeMs,
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
  };
}
function accounting(agent) {
  const db = new DatabaseSync(agent.db, { readOnly: true });
  try {
    const { rows, tokens } = db.prepare('SELECT count(*) rows, sum(total_tokens) tokens FROM usage_logs').get();
    assert.equal(rows, agent.count);
    assert.equal(tokens, 21 * agent.count);
    return { rows, tokens };
  } finally {
    db.close();
  }
}
async function latest(agent, minimal = false) {
  const fields = minimal ? 'id requestBody responseBody' : 'id status format dataStorageID requestBody responseBody';
  const { queryRequests } = await agent.gql('{queryRequests(input:{first:10}){edges{node{' + fields + '}}}}');
  const sample = new Map();
  for (const { node } of queryRequests.edges) {
    assert.ok(node.requestBody && node.responseBody, 'empty payload ' + agent.name + ' ' + (node.format ?? 'minimal'));
    const body = JSON.stringify(node.responseBody);
    assert.ok(
      body.includes(answer) || body.includes('get_color'),
      'reply missing on ' + agent.name + ' ' + (node.format ?? 'minimal'),
    );
    // GraphQL IDs are namespaced by the serving binary. Compare the
    // durable Request ID and both payloads across the database upgrade.
    const match = /^gid:\/\/([a-z0-9.-]+)\/Request\/([1-9][0-9]*)$/.exec(node.id);
    assert.ok(match, 'request global ID is malformed');
    if (agent.binary === candidate) assert.equal(match[1], 'wivre');
    assert.ok(!sample.has(match[2]), 'duplicate request ID');
    sample.set(match[2], { prompt: node.requestBody, response: node.responseBody });
  }
  assert.ok(sample.size >= 7);
  return sample;
}
async function migrate(first, origin) {
  const dbHash = hash(first.db);
  const target = join(root, 'migrated');
  const utility = fileURLToPath(new URL('./storage-copy.py', import.meta.url));
  const run = (...args) => JSON.parse(execFileSync('python3', [utility, ...args], { encoding: 'utf8' }));
  const job = run('--copy', first.db, '--output', target, '--mode', 'space', '--include-responses', '--batch', '64');
  assert.equal(job.status, 'verified');
  assert.equal(hash(first.db), dbHash);
  const restored = await start(candidate, 'migrated', origin, first.key);
  restored.count = first.count;
  assert.deepEqual(accounting(restored), report.results.reference.accounting);
  const expanded = await latest(restored);
  assert.deepEqual(expanded, first.sample, 'copy changed a saved request or response');
  assert.deepEqual(await latest(restored, true), expanded, 'minimal selection returned different saved data');
  report.verifiedHistory = expanded.size;
  const response = await invoke(restored, '/v1/chat/completions', chat('After migration'));
  assert.equal(response.choices[0].message.content, answer);
  await wait(450);
  await stop(restored);
  report.migration = accounting(restored);
  assert.equal(hash(first.db), dbHash);
  console.log('PASS baseline database copy, history and unchanged project key', report.migration);
}
async function compare(origin) {
  const list = reference
    ? [
        ['reference', reference],
        ['candidate', candidate],
      ]
    : [['candidate', candidate]];
  for (const [name, binary] of list) {
    report.versions[name] = hash(binary);
    const agent = await start(binary, name, origin);
    report.results[name] = { functional: await functional(agent) };
  }
  if (reference) assert.deepEqual(report.results.candidate.functional, report.results.reference.functional);
  const runCount = quick ? 1 : 5;
  const perRound = quick ? 8 : serialTrial ? 240 : 120;
  report.requestsPerRound = perRound;
  report.sampleDelayMs = sampleDelayMs;
  if (reference) {
    for (const agent of agents) await sample(agent, quick ? 4 : serialTrial ? 48 : 24);
    for (let i = 0; i < runCount; i++) {
      const row = {};
      const swap = (i + (serialTrial ? serialTrial - 1 : 0)) % 2;
      for (const agent of swap ? [...agents].reverse() : agents) row[agent.name] = await sample(agent, perRound);
      report.rounds.push(row);
      console.log('PASS alternating round', i + 1);
    }
    const median = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
    for (const agent of agents) {
      report.medians[agent.name] = Object.fromEntries(
        ['throughput', 'activeRate', 'p50', 'p95', 'p99'].map((k) => [k, median(report.rounds.map((r) => r[agent.name][k]))]),
      );
    }
    const { reference: old, candidate: now } = report.medians;
    report.comparison = {
      throughputDeltaPercent: 100 * (now.throughput / old.throughput - 1),
      activeRateDeltaPercent: 100 * (now.activeRate / old.activeRate - 1),
      p95DeltaMs: now.p95 - old.p95,
    };
  }
  await wait(750);
  for (const agent of agents) {
    agent.sample = await latest(agent);
    if (agent.name !== 'reference')
      assert.deepEqual(await latest(agent, true), agent.sample, 'minimal selection changed saved data');
    await stop(agent);
    report.results[agent.name].accounting = accounting(agent);
  }
  if (reference) await migrate(agents[0], origin);
}
try {
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=IP:127.0.0.1',
      '-keyout',
      'key.pem',
      '-out',
      'cert.pem',
    ],
    { cwd: root, stdio: 'ignore' },
  );
  const origin = 'http://127.0.0.1:' + (await listen(upstream));
  if (replay) {
    report.history = await replayHistory({
      reference, candidate, root, quick, start, stop, origin, chat, invoke, answer, hash, accounting, latest,
      large: process.argv.includes('--large-copy'),
    });
    assert.equal(hits, report.history.count + (report.history.rollback ? 2 : 1));
  } else {
    await compare(origin);
  }
  report.upstreamCalls = hits;
  const target = process.argv.find((a) => a.startsWith('--output='))?.slice('--output='.length);
  if (target) writeFileSync(target, JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log('PASS', report.upstreamCalls, 'calls with accounting', JSON.stringify(report.comparison));
} catch (error) {
  let message = error.message;
  for (const key of [upstreamKey, login.password, ...agents.map((a) => a.key)])
    if (key) message = message.replaceAll(key, '[redacted]');
  console.error(
    'Error: comparison failed at',
    error.stack?.match(/(?:compare-gateway|history)\.mjs:\d+:\d+/)?.[0] ?? 'unknown location',
  );
  console.error(
    message.slice(0, 300),
    error.stack?.split('\n').find((s) => s.includes('.mjs:')),
  );
  process.exitCode = 1;
} finally {
  for (const agent of agents) await stop(agent).catch(() => {});
  upstream.closeAllConnections();
  upstream.close();
  rmSync(root, { recursive: true, force: true });
}
