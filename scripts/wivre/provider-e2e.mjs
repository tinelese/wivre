import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { createServer as createTCP } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const dir = mkdtempSync(join(tmpdir(), 'wivre-provider-'));
const backend = resolve(process.argv[2] || 'wivre');
const credentials = { email: 'qa@example.org', password: randomBytes(16).toString('hex') };
const synthetic = 'sk-test-' + randomBytes(16).toString('hex');
const answer = 'Wivre' + ' · synthetic receipt'.repeat(440);
const files = new Map();
const release = Promise.withResolvers();
let paused = false;
let cliCalls = 0;
let balanceCalls = 0;
let redirectCalls = 0;
let balanceMode = 'initial';
let server,
  gateway,
  db,
  calls = 0,
  log = '';
const listen = async (s) => {
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  return s.address().port;
};
const raw = (b) => b.toString('base64').replace(/=+$/, '');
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
    { cwd: dir, stdio: 'ignore' },
  );
  server = createServer(
    { key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')) },
    async (req, res) => {
      if (files.has(req.url)) {
        res.end(files.get(req.url));
        return;
      }
      if (req.url === '/should-not-follow') {
        redirectCalls++;
        res.writeHead(403).end();
        return;
      }
      if (req.url === '/v1/account/balance') {
        balanceCalls++;
        if (req.method !== 'GET' || req.headers.authorization !== 'Bearer ' + synthetic) {
          res.writeHead(401).end();
          return;
        }
        if (balanceMode === 'redirect') {
          res.writeHead(302, { Location: '/should-not-follow' }).end();
          return;
        }
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
          data: { available: balanceMode === 'initial' ? '71.25' : balanceMode === 'empty' ? 0 : null,
            used: balanceMode === 'initial' ? 28.75 : 100, total: 100, reset: 1893456000 },
          debug: 'unexposed-provider-data',
        }));
        return;
      }
      if (req.url != '/v1/chat/completions' || req.headers.authorization !== 'Bearer ' + synthetic) {
        console.error('unexpected upstream route or credentials', req.url);
        res.writeHead(404);
        res.end();
        return;
      }
      const chunks = [];
      for await (const b of req) chunks.push(b);
      const body = JSON.parse(Buffer.concat(chunks));
      if (!body.stream && body.model === 'gpt-6.3-astra' && body.messages.at(-1)?.content === 'Wivre CLI\n试运行') {
        cliCalls++;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
          id: 'chatcmpl-cli', object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: body.model,
          choices: [{ index: 0, message: { role: 'assistant', content: 'Wivre CLI · OK' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 },
        }));
        return;
      }
      if (!body.stream || body.model !== 'gpt-6.3-astra') {
        res.writeHead(400);
        res.end();
        return;
      }
      calls++;
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      const frame = {
        id: 'chatcmpl-wivre' + calls,
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model: 'gpt-6.3-astra',
      };
      for (const delta of [{ role: 'assistant', content: 'Wi' }, { content: answer.slice(2) }, {}]) {
        res.write(
          'data: ' +
            JSON.stringify({ ...frame, choices: [{ index: 0, delta, finish_reason: delta.content ? null : 'stop' }] }) +
            '\n\n',
        );
        // Keep one real upstream stream open until the client observes its
        // first text delta and finishes the confirmed marketplace upgrade.
        if (calls === 1 && delta.content === 'Wi') {
          paused = true;
          await Promise.race([release.promise, delay(20000, undefined, { ref: false })]);
          paused = false;
        }
        await delay(12);
      }
      res.end(
        'data: ' +
          JSON.stringify({
            ...frame,
            choices: [],
            usage: { prompt_tokens: 17, completion_tokens: 4, total_tokens: 21 },
          }) +
          '\n\ndata: [DONE]\n\n',
      );
    },
  );
  const origin = 'https://127.0.0.1:' + (await listen(server));
  const slot = createTCP(),
    port = await listen(slot);
  slot.close();
  const base = 'http://127.0.0.1:' + port + '/check';
  const pluginID = 'qa.streaming';
  const versions = ['1.0.0', '1.1.0'].map((version) => {
    const manifest = {
      schemaVersion: 1,
      id: pluginID,
      name: 'Streaming fixture',
      version,
      wivreVersion: '^1.0.0',
      pluginApiVersion: 1,
      providers: [
        {
          id: 'test',
          name: 'Test Gateway',
          protocol: 'openai',
          baseURL: origin + '/v1',
          quota: { path: '/v1/account/balance', auth: 'bearer', unit: 'credits', remaining: 'data.available',
            used: 'data.used', limit: 'data.total', resetAt: 'data.reset' },
          models: version === '1.0.0' ? ['gpt-6.3-astra'] : ['gpt-6.3-astra', 'demo-extra'],
        },
      ],
    };
    const source = join(dir, 'source-' + version);
    mkdirSync(source, { mode: 0o700 });
    writeFileSync(join(source, 'manifest.json'), JSON.stringify(manifest));
    const path = '/' + version + '.wivplug';
    const dest = join(dir, version + '.wivplug');
    execFileSync(join(dirname(backend), 'wivre-plugin'), ['pack', source, dest]);
    const file = readFileSync(dest);
    files.set(path, file);
    return {
      version,
      url: origin + path,
      sha256: createHash('sha256').update(file).digest('hex'),
      wivreVersion: '^1.0.0',
    };
  });
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const body = Buffer.from(
    JSON.stringify({
      schemaVersion: 1,
      expires: new Date(Date.now() + 3600000).toISOString(),
      plugins: [{ id: pluginID, name: 'Streaming fixture', description: 'Local QA', versions }],
    }),
  );
  files.set('/index.json', body);
  files.set('/index.json.sig', raw(sign(null, body, privateKey)));
  const source = {
    id: 'qa',
    name: 'QA',
    indexURL: origin + '/index.json',
    verificationKey: raw(publicKey.export({ type: 'spki', format: 'der' }).subarray(-32)),
  };
  writeFileSync(
    join(dir, 'config.yml'),
    'server:\n  host: 127.0.0.1\n  port: ' +
      port +
      "\n  base_path: /check\ndb:\n  dsn: 'file:qa.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)'\nlog:\n  level: warn\n  file:\n    enabled: false\n",
  );
  function startGateway() {
    gateway = spawn(backend, [], {
      cwd: dir,
      env: {
        PATH: process.env.PATH,
        HOME: dir,
        SSL_CERT_FILE: join(dir, 'cert.pem'),
        WIVRE_PLUGIN_MARKETS: JSON.stringify([source]),
      },
    });
    for (const stream of [gateway.stdout, gateway.stderr])
      stream.on('data', (b) => {
        log = (log + b).slice(-8000);
      });
  }
  startGateway();
  let token = '',
    projectID = '';
  async function post(path, body) {
    const r = await fetch(base + path, {
      method: 'POST',
      signal: AbortSignal.timeout(16000),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(projectID ? { 'X-Project-ID': projectID } : {}),
      },
      body: JSON.stringify(body),
    });
    const value = await r.json();
    if (!r.ok || value.errors)
      throw Error(path + ' ' + JSON.stringify(value.errors ?? value.message ?? r.status).slice(0, 560));
    return value;
  }
  async function ready() {
    for (let i = 0; i < 100; i++) {
      if (gateway.exitCode !== null) throw Error('gateway exited');
      if (
        await fetch(base + '/admin/system/status')
          .then((r) => r.ok)
          .catch(() => false)
      )
        return;
      await delay(180);
    }
    throw Error('gateway timeout');
  }
  await ready();
  await post('/admin/system/initialize', {
    ownerEmail: credentials.email,
    ownerPassword: credentials.password,
    ownerFirstName: 'Wivre',
    ownerLastName: 'QA',
    brandName: 'Wivre',
    preferLanguage: 'en',
  });
  const login = await post('/admin/auth/signin', credentials);
  token = login.token ?? login.data?.token;
  assert.ok(token);
  const gql = async (query, variables = {}) => (await post('/admin/graphql', { query, variables })).data;
  const projects = await gql('{projects(first:1){edges{node{id}}}}');
  projectID = projects.projects.edges[0].node.id;
  const { pluginMarket } = await gql('{pluginMarket{registryID id version versions sha256}}');
  assert.equal(pluginMarket[0].registryID, source.id);
  assert.equal(pluginMarket[0].sha256, versions[1].sha256);
  assert.deepEqual(
    pluginMarket[0].versions.sort(),
    versions.map((v) => v.version),
  );
  const install = async (version, confirm = false) => {
    const result = await gql(
      'mutation($v:String!,$p:[String!]) {installPluginFromMarket(registryID:"qa",pluginID:"qa.streaming",version:$v,grantedPermissions:$p,grantedNetwork:$p){plugin{id version enabled} upgradePreview{newVersion}}}',
      { v: version, ...(confirm ? { p: [] } : {}) },
    );
    const { plugin, upgradePreview } = result.installPluginFromMarket;
    if (upgradePreview && !confirm) {
      assert.equal(upgradePreview.newVersion, version);
      return install(version, true);
    }
    assert.equal(plugin.version, version);
    return plugin;
  };
  const { id } = await install('1.0.0');
  const { enablePlugin } = await gql(
    'mutation($id:ID!){enablePlugin(id:$id,grantedPermissions:[],grantedNetwork:[]){enabled providers{id name protocol baseURL models}}}',
    { id },
  );
  assert.ok(enablePlugin.enabled);
  const p = enablePlugin.providers[0];
  assert.equal(p.baseURL, origin + '/v1');
  console.log('PASS signed index, install, enable, provider');
  const sources = async () => (await gql('{pluginQuotaSources{sourceID plugin provider channel endpoint account}}')).pluginQuotaSources;
  const query = async (sourceID) => (await gql(
    'mutation($id:String!){queryPluginQuota(sourceID:$id){remaining limit used resetAt unit checkedAt}}',
    { id: sourceID },
  )).queryPluginQuota;
  const expectRejected = async (sourceID) => {
    await assert.rejects(query(sourceID), (error) =>
      !error.message.includes(synthetic) && !error.message.includes('unexposed-provider-data') && error.message.includes('/admin/graphql'));
  };
  assert.equal((await sources()).length, 0);
  const { createChannel: channel } = await gql(
    'mutation($input:CreateChannelInput!){createChannel(input:$input){id status}}',
    {
      input: {
        name: p.name,
        type: p.protocol,
        baseURL: p.baseURL,
        supportedModels: p.models,
        defaultTestModel: p.models[0],
        credentials: { apiKeys: [synthetic] },
      },
    },
  );
  if (channel.status !== 'enabled')
    await gql('mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}', { id: channel.id });
  const choices = await sources();
  assert.equal(choices.length, 1);
  const choice = choices[0];
  assert.ok(!JSON.stringify(choice).includes(synthetic));
  assert.equal(choice.channel, p.name);
  assert.equal(choice.account, 1);
  assert.equal(choice.endpoint, origin + '/v1/account/balance');
  assert.equal(balanceCalls, 0, 'listing quota sources must not contact the provider');
  await expectRejected('https://other.invalid');
  assert.equal(balanceCalls, 0);
  const reading = await query(choice.sourceID);
  assert.equal(reading.remaining, 71.25);
  assert.equal(reading.used, 28.75);
  assert.equal(reading.limit, 100);
  assert.equal(reading.unit, 'credits');
  assert.ok(Number.isFinite(Date.parse(reading.checkedAt)));
  assert.equal(Date.parse(reading.resetAt), 1893456000 * 1000);
  balanceMode = 'empty';
  assert.equal((await query(choice.sourceID)).remaining, 0);
  balanceMode = 'malformed';
  await expectRejected(choice.sourceID);
  balanceMode = 'redirect';
  await expectRejected(choice.sourceID);
  assert.equal(balanceCalls, 4);
  assert.equal(redirectCalls, 0);
  console.log('PASS provider-only balance, explicit requests, zero, invalid response, no redirects or credential disclosure');

  // This browser talks to the same Wivre binary, signed plugin and TLS mock
  // as the API checks. Only screenshots with synthetic account data are kept.
  const uiPath = process.argv.find(value => value.startsWith('--verify-ui='))?.slice('--verify-ui='.length);
  if (uiPath) {
    const {chromium, expect} = await import('../../frontend/node_modules/@playwright/test/index.mjs');
    const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'});
    try {
      const page = await browser.newPage({viewport:{width:1320,height:900},colorScheme:'dark',reducedMotion:'reduce',locale:'en-US'});
      page.setDefaultTimeout(15000);
      await page.goto(base + '/sign-in');
      await page.getByTestId('sign-in-email').fill(credentials.email);
      await page.getByTestId('sign-in-password').fill(credentials.password);
      await page.getByTestId('sign-in-submit').click();
      const team = page.getByTestId('mode-team');
      await team.click();
      await expect(team).toBeHidden();
      await page.goto(base + '/settings/appearance');
      await page.locator('[data-testid=mobile-language-switch] button[title=English]').click();
      const changed = page.waitForResponse(r => r.request().postData()?.includes('preferLanguage') && r.request().postData()?.includes('mutation'));
      await page.getByRole('menuitem', {name:'中文'}).click();
      assert.ok(!(await (await changed).json()).errors);
      await expect(page.locator('[data-testid=mobile-language-switch] button[title=中文]')).toBeVisible();
      await page.evaluate(() => localStorage.setItem('wivre:/check:experience', JSON.stringify({showQuota:true})));
      await page.goto(base + '/system/requests?tab=quota');
      const source = page.getByTestId('plugin-quota-source');
      await expect(source).toHaveCount(1);
      await expect(source).toContainText(p.name);
      await expect(source).toContainText(choice.endpoint);
      assert.equal(balanceCalls, 4, 'opening settings should not contact the provider');
      const saveShot = async name => {
        await page.waitForTimeout(220);
        const info = await page.evaluate(() => ({text:document.body.innerText,overflow:document.documentElement.scrollWidth-innerWidth}));
        assert.ok(!info.text.includes(synthetic) && !info.text.includes('unexposed-provider-data'));
        assert.ok(info.overflow <= 1);
        await page.screenshot({path:join(uiPath,'zh-provider-' + name + '.png'),animations:'disabled'});
      };
      balanceMode = 'initial';
      await source.getByTestId('query-plugin-quota').click();
      await expect(source.getByTestId('queried-remaining')).toContainText('71.25');
      await expect(source).toContainText('28.75');
      await expect(source).toContainText('2030');
      await saveShot('reading');
      await page.setViewportSize({width:390,height:844});
      await saveShot('reading-390');
      await page.setViewportSize({width:320,height:640});
      await expect(source.getByTestId('query-plugin-quota')).toBeInViewport();
      balanceMode = 'empty';
      await source.getByTestId('query-plugin-quota').click();
      await expect(source.getByTestId('queried-remaining')).toHaveText('剩余 0 积分');
      await saveShot('zero-320');
      balanceMode = 'malformed';
      await source.getByTestId('query-plugin-quota').click();
      await expect(source.getByTestId('queried-remaining')).toHaveCount(0);
      await expect(source.getByRole('status')).toContainText('未取得配额数据');
      await page.setViewportSize({width:1320,height:900});
      await page.goto(base + '/channels');
      await page.getByTestId('provider-quota-menu').click();
      await expect(source).toHaveCount(1);
      assert.equal(balanceCalls, 7, 'opening quota menu should not change balances');
      balanceMode = 'initial';
      await source.getByTestId('query-plugin-quota').click();
      await expect(source.getByTestId('queried-remaining')).toContainText('71.25');
      await saveShot('toolbar');
      assert.equal(balanceCalls, 8);
      console.log('PASS direct account readings in settings and toolbar at three widths, with zero and unavailable states');
    } finally {
      await browser.close();
    }
  }
  const { createAPIKey: key } = await gql('mutation($input:CreateAPIKeyInput!){createAPIKey(input:$input){key}}', {
    input: { name: 'Wivre smoke', projectID },
  });
  assert.ok(key.key);
  const prompt = 'synthetic Wivre copy test ' + Array.from({ length: 9300 }, (_, i) => 'word' + (i % 153)).join(' - ');
  await gql(
    'mutation {updateStoragePolicy(input:{storeRequestBody:true,storeResponseBody:true,storeChunks:true,requestBodyZstd:false})}',
  );
  const discover = async () => {
    const res = await fetch(base + '/v1/models', {
      headers: { Authorization: 'Bearer ' + key.key },
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(res.status, 200);
    const models = (await res.json()).data.map((entry) => entry.id);
    assert.ok(models.includes(p.models[0]), 'project key could not discover its channel model');
    assert.ok(!models.includes('demo-extra'), 'updating a preset must not change saved channel models');
  };
  let requested = 0;
  const infer = async (duringStream) => {
    const serial = ++requested;
    const r = await fetch(base + '/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: 'Bearer ' + key.key,
        'Content-Type': 'application/json',
        'X-Wivre-Trace-Id': 'wivre-stream-' + serial,
        'X-Wivre-Thread-Id': 'wivre-market-thread',
      },
      body: JSON.stringify({
        model: p.models[0],
        stream: true,
        stream_options: { include_usage: true },
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!r.ok) throw Error('SSE HTTP ' + r.status);
    let content = '';
    let upgraded = false;
    try {
      for await (const segment of r.body.pipeThrough(new TextDecoderStream())) {
        content += segment;
        if (duringStream && !upgraded && /"content"\s*:\s*"Wi"/.test(content)) {
          assert.ok(paused, 'first output did not arrive while the upstream stream was open');
          await duringStream();
          assert.ok(paused, 'upgrade did not finish before the upstream stream resumed');
          upgraded = true;
          release.resolve();
        }
      }
    } finally {
      release.resolve();
    }
    if (duringStream) assert.ok(upgraded, 'missing upgrade during first delta');
    const lines = content
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim());
    assert.equal(lines.pop(), '[DONE]');
    const events = lines.map((l) => JSON.parse(l));
    assert.equal(events.map((e) => e.choices?.[0]?.delta?.content).join(''), answer);
    assert.equal(events.find((e) => e.usage)?.usage.total_tokens, 21);
  };
  await delay(1300);
  await discover();
  await infer(async () => {
    const next = await install('1.1.0');
    assert.equal(next.id, id);
    assert.equal(next.enabled, true);
    await discover();
  });
  console.log('PASS model discovery, live upgrade during first delta, SSE order, DONE, token totals');
  assert.notEqual((await sources())[0].sourceID, choice.sourceID);
  await expectRejected(choice.sourceID);
  const previousVersion = await install('1.0.0');
  assert.equal(previousVersion.id, id);
  assert.equal(previousVersion.enabled, true);
  const restoredSource = (await sources())[0];
  await gql('mutation($id:ID!){disablePlugin(id:$id){enabled}}', { id });
  assert.deepEqual(await sources(), []);
  await expectRejected(restoredSource.sourceID);
  assert.equal(balanceCalls, uiPath ? 8 : 4);
  console.log('PASS quota queries rejected for replaced and disabled plugin versions');
  await gql('mutation($id:ID!){deletePlugin(id:$id)}', { id });
  assert.equal(
    (await gql('{plugins{pluginID}}')).plugins.some((v) => v.pluginID === pluginID),
    false,
  );
  files.clear();
  // Mix directly packed frames with inline replies compacted by the offline tool.
  await gql('mutation {updateStoragePolicy(input:{optimizationMode:"balanced",requestBodyZstd:false})}');
  await discover();
  await infer();
  assert.equal(calls, 2);
  console.log('PASS upgrade, rollback, disable, uninstall, offline snapshot');
  db = new DatabaseSync(join(dir, 'qa.db'), { readOnly: true });
  await delay(700);
  const rows = db.prepare('select prompt_tokens, completion_tokens, total_tokens from usage_logs').all();
  assert.equal(rows.length, 2);
  for (const row of rows) assert.deepEqual(Object.values(row), [17, 4, 21]);
  const prices = db.prepare('select total_cost, cost_price_reference_id from usage_logs order by id').all();
  for (const row of prices) {
    assert.match(row.cost_price_reference_id, /^catalog:openai:gpt-6[.]3-astra:/);
    assert.ok(Math.abs(row.total_cost - (17*8 + 4*40)/1e6) < 1e-10);
  }
  assert.equal(db.prepare('select count(*) n from channel_model_prices').get().n, 0);
  console.log('PASS recorded costs from automatic rates without saved channel prices');
  console.log('PASS SQLite accounting', rows.length, 'records, 42 tokens');
  const reconcile = (expected) => {
    const records = db.prepare(`
      select r.id, t.trace_id, th.thread_id, ch.name, e.model_id, u.total_tokens
      from requests r
      join request_executions e on e.request_id=r.id and e.channel_id=r.channel_id
      join channels ch on ch.id=e.channel_id
      join usage_logs u on u.request_id=r.id and u.channel_id=e.channel_id and u.api_key_id=r.api_key_id
      join traces t on t.id=r.trace_id
      join threads th on th.id=t.thread_id
      where e.project_id=r.project_id and u.project_id=r.project_id
        and t.project_id=r.project_id and th.project_id=r.project_id
        and e.status='completed' and r.status='completed'
      order by r.id`).all();
    assert.equal(records.length, expected, 'request, execution and metering links');
    assert.equal(new Set(records.map((record) => record.id)).size, expected);
    for (const [index, record] of records.entries()) {
      assert.equal(record.trace_id, 'wivre-stream-' + (index + 1));
      assert.equal(record.thread_id, 'wivre-market-thread');
      assert.equal(record.name, p.name);
      assert.equal(record.model_id, p.models[0]);
      assert.equal(record.total_tokens, 21);
    }
  };
  reconcile(2);
  const old = await gql(
    'query {queryRequests(input:{first:10}){edges{node{id status format dataStorageID responseBody}}}}',
  );
  const oldBodies = new Map(old.queryRequests.edges.map(({ node }) => [node.id, node.responseBody]));
  for (const table of ['requests','request_executions']) {
    const saved = db.prepare(`select response_frame,response_chunks_frame from ${table} order by id`).all();
    assert.equal(saved.length,2);
    assert.ok(!saved[0].response_frame?.length);
    assert.equal(Buffer.from(saved[1].response_frame).subarray(0,4).toString(), 'WVB2');
    assert.equal(Buffer.from(saved[1].response_chunks_frame).subarray(0,4).toString(), 'WVS2');
  }
  const chunks = (await gql('query {queryRequests(input:{first:10}){edges{node{id responseChunks}}}}')).queryRequests.edges;
  const streams = new Map(chunks.map(({node}) => [node.id,node.responseChunks]));
  for (const events of streams.values()) {
    assert.ok(events.length > 1);
    assert.ok(JSON.stringify(events).includes('synthetic receipt'));
  }
  console.log('PASS Wivre reply and event frames before copy');
  const count = db.prepare('select count(*) n from request_body_chunks').get().n;
  assert.ok(count > 0, 'request body did not use the chunk store');
  const copyTool = fileURLToPath(new URL('./storage-copy.py', import.meta.url));
  const job = join(dir, 'copy');
  const runCopy = (...args) =>
    JSON.parse(execFileSync('python3', [copyTool, ...args], { encoding: 'utf8', timeout: 30000 }));
  const progress = runCopy(
    '--copy',
    join(dir, 'qa.db'),
    '--output',
    job,
    '--mode',
    'space',
    '--include-responses',
    '--batch',
    '1',
    '--max-batches',
    '1',
  );
  assert.equal(progress.status, 'paused');
  const report = runCopy('--resume', job);
  assert.equal(report.status, 'verified');
  assert.ok(report.verifiedManifests >= 2);
  assert.ok(report.verifiedResponses >= 2, 'copy did not transform the stored responses');
  assert.ok(report.verifiedFrames >= 6);
  assert.deepEqual(report.before.tokens, [34, 8, 42]);
  assert.ok(report.after.stored < report.before.stored);
  assert.equal(db.prepare('select sum(encoding) n from request_body_chunks').get().n, 0);
  db.close();
  db = null;
  gateway.kill('SIGTERM');
  await once(gateway, 'exit');
  const cfg = join(dir, 'config.yml');
  writeFileSync(cfg, readFileSync(cfg, 'utf8').replace('file:qa.db', 'file:copy/wivre.db'));
  startGateway();
  await ready();
  token = '';
  const refreshed = await post('/admin/auth/signin', credentials);
  token = refreshed.token ?? refreshed.data?.token;
  const history = await gql(
    'query {queryRequests(input:{first:10}){edges{node{id status format dataStorageID requestBody responseBody responseChunks}}}}',
  );
  assert.equal(history.queryRequests.edges.length, 2);
  for (const { node } of history.queryRequests.edges) {
    const body = typeof node.requestBody === 'string' ? JSON.parse(node.requestBody) : node.requestBody;
    const response = typeof node.responseBody === 'string' ? JSON.parse(node.responseBody) : node.responseBody;
    const previous = oldBodies.get(node.id);
    assert.deepEqual(node.responseChunks, streams.get(node.id));
    assert.deepEqual(node.responseBody, previous, 'response shape changed during migration');
    assert.ok(response.choices?.[0].message.content === answer, 'gateway could not reconstruct the original response');
    assert.ok(body.messages[0].content === prompt, 'gateway could not reconstruct the original prompt');
  }
  if (process.argv.includes('--minimal-fields')) {
    const minimal = await gql(
      'query {queryRequests(input:{first:10}){edges{node{id responseBody executions(first:2){edges{node{responseBody}}}}}}}',
    );
    for (const { node } of minimal.queryRequests.edges) {
      assert.deepEqual(node.responseBody, oldBodies.get(node.id), 'response requires status to be selected');
      assert.ok(node.executions.edges.length > 0);
      for (const item of node.executions.edges)
        assert.ok(
          item.node.responseBody?.choices?.[0]?.message?.content === answer,
          'execution response requires extra fields',
        );
    }
    console.log('PASS GraphQL response fields without sibling metadata');
  }
  await infer();
  await delay(700);
  assert.equal(calls, 3);
  db = new DatabaseSync(join(job, 'wivre.db'), { readOnly: true });
  assert.equal(db.prepare('select sum(total_tokens) as n from usage_logs').get().n, 63);
  reconcile(3);
  console.log('PASS routing, trace, thread and usage linkage across migration');

  // Real binary, project key and gateway. Keep the provider on the test loopback.
  const run = promisify(execFile);
  async function cli(args, input = '') {
    const task = run(backend, [...args, '--json'], {
      cwd: dir, env: { PATH: process.env.PATH, HOME: dir, WIVRE_URL: base, WIVRE_API_KEY: key.key },
      timeout: 30000,
    });
    task.child.stdin.end(input);
    const { stdout, stderr } = await task;
    assert.ok(!stdout.includes(key.key) && !stderr.includes(key.key));
    return JSON.parse(stdout);
  }
  assert.equal((await cli(['doctor'])).isInitialized, true);
  assert.ok((await cli(['models'])).data.some((m) => m.id === p.models[0]));
  const beforeCLI = await cli(['usage']);
  assert.equal(beforeCLI.total_tokens, 63);
  assert.equal(beforeCLI.request_count, 3);
  const reply = await cli(['ask', '--model', p.models[0]], 'Wivre CLI\n试运行');
  assert.equal(reply.choices[0]?.message?.content, 'Wivre CLI · OK');
  let afterCLI = await cli(['usage']);
  for (let attempt = 0; attempt < 12 && afterCLI.request_count === 3; attempt++) {
    await delay(200);
    afterCLI = await cli(['usage']);
  }
  assert.equal(afterCLI.total_tokens, 73);
  assert.equal(afterCLI.request_count, 4);
  assert.equal(cliCalls, 1);
  console.log('PASS CLI reads owner status, discovers the model, sends one UTF-8 prompt and reconciles 10 tokens');

  console.log(
    'PASS WAL copy, resume, restart, history and post-copy billing',
    report.before.stored,
    '->',
    report.after.stored,
    'chunk bytes,',
    report.verifiedResponses,
    'responses,',
    report.responseBytesSaved,
    'inline bytes saved',
  );
} catch (error) {
  const at = error.stack?.match(/provider-e2e\.mjs:(\d+):(\d+)/);
  console.error('ERROR: synthetic provider check failed at line ' + (at?.[1] || 'unknown'));
  console.error(error.message.replaceAll(synthetic, '[redacted]').replaceAll(credentials.password, '[redacted]').slice(0, 350));
  console.error(
    log
      .split('\n')
      .filter((l) => l.includes('ERROR'))
      .slice(-2)
      .map((l) => l.slice(0, 210).replaceAll(synthetic, '[redacted]')),
  );
  process.exitCode = 1;
} finally {
  db?.close();
  if (gateway?.exitCode === null) {
    gateway.kill('SIGTERM');
    await once(gateway, 'exit');
  }
  server?.closeAllConnections();
  server?.close();
  rmSync(dir, { recursive: true, force: true });
}
