// Verify both checkouts and exercise a new publisher without any uploads.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const cli = resolve(process.argv[2]);
const source = fileURLToPath(new URL('../../plugins/wivre/', import.meta.url));
const catalog = fileURLToPath(new URL('../../internal/server/plugin/catalog/', import.meta.url));
const independent = process.argv[3] && resolve(process.argv[3]);
const dir = mkdtempSync(join(tmpdir(), 'wivre-publisher-'));
const run = (...args) =>
  execFileSync(cli, args, { encoding: 'utf8', timeout: 16000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
function validateSignature(folder) {
  const body = readFileSync(join(folder, 'registry.json'));
  const sig = Buffer.from(readFileSync(join(folder, 'registry.json.sig'), 'utf8').trim(), 'base64');
  const pub = Buffer.from(readFileSync(join(folder, 'registry.pub'), 'utf8').trim(), 'base64');
  const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: pub.toString('base64url') }, format: 'jwk' });
  assert.equal(verify(null, body, key, sig), true);
  const registry = JSON.parse(body);
  assert.ok(Date.parse(registry.expires) > Date.now(), 'catalog needs renewal');
  assert.ok(Date.parse(registry.generatedAt) <= Date.now() + 300000);
  assert.equal(registry.schemaVersion, 1);
  return registry;
}
let watch;
try {
  const index = validateSignature(catalog);
  assert.equal(index.plugins.length, 4);
  const online = independent && validateSignature(join(independent, 'packages'));
  const packages = new Map();
  for (const entry of index.plugins) {
    for (const v of entry.versions) {
      const legacy = v.url.endsWith('.axplugin');
      const name = entry.id + '-' + v.version + (legacy ? '.axplugin' : '.wivplug');
      const folder = legacy ? 'legacy' : 'packages';
      const file = join(catalog, legacy ? 'legacy' : '', name);
      assert.equal(v.url, 'https://raw.githubusercontent.com/tinelese/wivre-plugins/main/' + folder + '/' + name);
      assert.equal(digest(file), v.sha256);
      assert.equal(run('verify', file, v.sha256), [entry.id, v.version, v.sha256].join(' '));
      if (independent) {
        assert.equal(digest(join(independent,folder,name)), v.sha256);
        if (!legacy) assert.deepEqual(online.plugins.find(p => p.id === entry.id).versions, [v]);
      }
      packages.set(name, v.sha256);
    }
  }
  assert.equal(packages.size, 9);
  for (const [root, legacy] of [[source,true],[join(source,'../catalog'),false]]) {
    for (const folder of readdirSync(root)) {
      const path = join(root, folder);
      if (!statSync(path).isDirectory()) continue;
      const info = JSON.parse(readFileSync(join(path,'manifest.json'), 'utf8'));
      const name = info.id + '-' + info.version + (legacy ? '.axplugin' : '.wivplug');
      const output = join(dir,name);
      run(legacy ? 'pack-legacy' : 'pack', path, output);
      assert.equal(digest(output),packages.get(name),'different package bytes for ' + name);
      packages.delete(name);
    }
  }
  assert.equal(packages.size,0);
  console.log('PASS four Wivre plugins, five archived versions, SHA-256 and Ed25519');
  const sample = join(dir, 'provider'),
    keys = join(dir, 'keys'),
    out = join(dir, 'out');
  run('init', sample, 'demo.provider');
  run('keygen', keys);
  assert.equal(statSync(join(keys, 'registry.key')).mode & 0o777, 0o600);
  assert.equal(run('validate', sample), run('test', sample));
  watch = spawn(cli, ['dev', sample], { stdio: ['ignore', 'pipe', 'pipe'] });
  const lines = createInterface({ input: watch.stdout });
  const initial = await once(lines, 'line', { signal: AbortSignal.timeout(12000) });
  const manifest = join(sample, 'manifest.json');
  const value = JSON.parse(readFileSync(manifest, 'utf8'));
  value.name = 'Local demo';
  const changed = once(lines, 'line', { signal: AbortSignal.timeout(12000) });
  writeFileSync(manifest, JSON.stringify(value, null, 2) + '\n');
  assert.notDeepEqual(initial, await changed);
  const exited = once(watch, 'exit');
  watch.kill('SIGTERM');
  await exited;
  const file = join(dir, 'demo.provider-1.0.0.wivplug');
  run('pack', sample, file);
  run('verify', file, digest(file));
  run('publish', out, 'https://plugins.example.org/sample', join(keys, 'registry.key'), file);
  assert.equal(validateSignature(out).plugins[0].versions[0].sha256, digest(file));
  assert.ok(!readdirSync(out).includes('registry.key'));
  assert.deepEqual(readFileSync(join(out, 'registry.pub')), readFileSync(join(keys, 'registry.pub')));
  console.log('PASS publisher init, validate, test, development reload, pack, verify and local release');
} finally {
  if (watch && watch.exitCode === null && !watch.signalCode) watch.kill('SIGTERM');
  rmSync(dir, { recursive: true, force: true });
}
