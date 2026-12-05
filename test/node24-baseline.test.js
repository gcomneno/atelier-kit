import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertConsumerNodeBaseline } from '../scripts/site-upgrade.js';
import { parse } from 'yaml';

const root = fileURLToPath(new URL('../', import.meta.url));
const engine = '>=24.11.0 <25';
/** @param {string} relative */
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const childEnv = { ...process.env };
delete childEnv.NODE_TEST_CONTEXT;

/**
 * @param {string} script
 * @param {string[]} args
 */
function run(script, args) {
  return spawnSync(process.execPath, [path.join(root, 'scripts', script), ...args], {
    cwd: root, encoding: 'utf8', env: childEnv
  });
}

/** @param {string} directory */
function snapshot(directory) {
  return fs.readdirSync(directory, { recursive: true, encoding: 'utf8' }).sort().map((relative) => {
    const absolute = path.join(directory, relative);
    const stat = fs.lstatSync(absolute);
    return [relative, stat.mode, stat.isDirectory() ? null : fs.readFileSync(absolute).toString('hex')];
  });
}

test('root and Desktop declare the single Node 24 baseline and exact Node typings', () => {
  for (const prefix of ['', 'desktop/']) {
    assert.equal(readJson(`${prefix}package.json`).engines.node, engine);
    assert.equal(readJson(`${prefix}package-lock.json`).packages[''].engines.node, engine);
  }
  assert.equal(fs.readFileSync(path.join(root, '.nvmrc'), 'utf8'), '24\n');
  assert.equal(readJson('package.json').devDependencies['@types/node'], '24.19.4');
  const lock = readJson('package-lock.json');
  assert.equal(lock.packages[''].devDependencies['@types/node'], '24.19.4');
  assert.equal(lock.packages['node_modules/@types/node'].version, '24.19.4');
  assert.equal(lock.packages['node_modules/@types/node'].integrity,
    'sha512-s04odlR3ksJrLu7QLi+pddkWLD0RmSbcP9KuWn2/ozQKAp/YgwBC/6x9kJj8yAzZnGPfxePm7zm7nysVPCRagw==');
  assert.equal(lock.packages['node_modules/@types/node'].dependencies['undici-types'], '>=7.24.0 <7.24.7');
  assert.match(lock.packages['node_modules/undici-types'].version, /^7\.24\.[0-6]$/);
});

test('existing Vercel adapter explicitly selects Node 24 without changing adapter composition', () => {
  const config = fs.readFileSync(path.join(root, 'vite.config.js'), 'utf8');
  assert.match(config, /import adapter from '@sveltejs\/adapter-vercel'/);
  assert.match(config, /sveltekit\(\{\s*adapter: adapter\(\{ runtime: 'nodejs24\.x' \}\)/);
});

test('CI records versions, runs canonical Ubuntu tests once and retains native Windows execution', () => {
  /** @type {{ jobs: Record<string, { 'runs-on': string, steps: { uses?: string, with?: { 'node-version'?: string | number }, run?: string, shell?: string }[] }> }} */
  const { jobs } = parse(fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8'));
  for (const job of Object.values(jobs)) {
    assert.equal(job.steps.find((step) => step.uses?.startsWith('actions/setup-node@'))?.with?.['node-version'], 24);
    assert.ok(job.steps.some((step) => /node --version/.test(step.run ?? '') && /npm --version/.test(step.run ?? '')));
  }
  assert.equal(jobs.validate.steps.filter((step) => step.run === 'npm test').length, 1);
  const windows = jobs['windows-cross-spawn'];
  assert.equal(windows['runs-on'], 'windows-latest');
  assert.ok(windows.steps.some((step) => step.shell === 'pwsh' &&
    step.run?.includes("process.platform, 'win32'") &&
    step.run.includes('node --test --test-concurrency=1 test/cross-spawn-windows.test.js')));
});

test('fresh scaffold propagates manifests, lockfiles, .nvmrc and Vercel baseline', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-node24-scaffold-'));
  const target = path.join(parent, 'client');
  try {
    const result = run('scaffold-client.js', [target, '--template', 'writing']);
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    for (const relative of ['package-lock.json', 'desktop/package.json', 'desktop/package-lock.json', '.nvmrc', 'vite.config.js']) {
      assert.deepEqual(fs.readFileSync(path.join(target, relative)), fs.readFileSync(path.join(root, relative)), relative);
    }
    const pkg = JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf8'));
    assert.equal(pkg.engines.node, engine);
    assert.equal(pkg.devDependencies['@types/node'], '24.19.4');
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test('incompatible consumer with preserved package.json is refused before any mutation', () => {
  const client = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-node24-preserved-refusal-'));
  try {
    fs.mkdirSync(path.join(client, 'config'));
    fs.mkdirSync(path.join(client, 'src'));
    fs.writeFileSync(path.join(client, 'config/site.yaml'), 'name: Preserved consumer\n');
    fs.writeFileSync(path.join(client, 'src/app.html'), '<main>Consumer source</main>\n');
    fs.writeFileSync(path.join(client, 'package.json'), `${JSON.stringify({
      engines: { node: '>=20' }, scripts: { custom: 'echo keep' }
    }, null, 2)}\n`);
    fs.writeFileSync(path.join(client, '.atelier-kit-preserve'), 'package.json\n');
    for (const file of ['package-lock.json', '.nvmrc', 'vite.config.js', '.atelier-kit-source', '.atelier-kit-version', '.atelier-kit-upgrade.json']) {
      fs.writeFileSync(path.join(client, file), 'consumer-owned\n');
    }
    const before = snapshot(client);
    for (const mode of ['--yes', '--dry-run']) {
      const result = run('site-upgrade.js', ['--target', client, '--from', root, mode]);
      assert.equal(result.status, 1, `${mode}: ${result.stdout}\n${result.stderr}`);
      assert.match(result.stderr, /Node 24 baseline.*Ordinary upgrade refused before mutation/);
      assert.deepEqual(snapshot(client), before, `${mode}: consumer bytes and modes must remain unchanged`);
    }
  } finally {
    fs.rmSync(client, { recursive: true, force: true });
  }
});

for (const node of [undefined, '>=18', '>=20', '>=24', '>=24.11.0', '>=24.11.0 <26', '^24.11.0', '>=26', 24]) {
  test(`incompatible consumer engine ${JSON.stringify(node)} is refused without mutation`, () => {
    const client = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-node24-refusal-'));
    try {
      fs.mkdirSync(path.join(client, 'config'));
      fs.writeFileSync(path.join(client, 'config/site.yaml'), 'name: Consumer\n');
      fs.writeFileSync(path.join(client, 'package.json'), JSON.stringify({ engines: { node }, scripts: { custom: 'echo keep' } }));
      for (const file of ['package-lock.json', '.nvmrc', 'vite.config.js', '.atelier-kit-source', '.atelier-kit-version', '.atelier-kit-upgrade.json']) {
        fs.writeFileSync(path.join(client, file), 'consumer-owned\n');
      }
      const before = snapshot(client);
      for (const mode of ['--yes', '--dry-run']) {
        const result = run('site-upgrade.js', ['--target', client, '--from', root, mode]);
        assert.equal(result.status, 1, `${result.stdout}\n${result.stderr}`);
        assert.match(result.stderr, /Node 24 baseline.*Ordinary upgrade refused before mutation/);
        assert.deepEqual(snapshot(client), before);
      }
      const pkgPath = path.join(client, 'package.json');
      fs.writeFileSync(pkgPath, JSON.stringify({ engines: { node: engine } }));
      assert.doesNotThrow(() => assertConsumerNodeBaseline(root, client));
    } finally {
      fs.rmSync(client, { recursive: true, force: true });
    }
  });
}
