import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { stringify } from 'yaml';

const kitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const childEnv = { ...process.env };
delete childEnv.NODE_TEST_CONTEXT;

/** @param {string} id @param {boolean} [enabled] */
const cloud = (id, enabled = true) => ({
  id, enabled, question: `Question ${id}?`,
  options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }]
});
const registry = [cloud('first'), cloud('disabled', false), cloud('last')];

test('Content Doctor inspects item Signal Cloud associations', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-item-signal-doctor-'));
  try {
    for (const entry of ['config', 'scripts', 'src', 'package.json']) {
      fs.cpSync(path.join(kitRoot, entry), path.join(root, entry), { recursive: true });
    }
    fs.symlinkSync(path.join(kitRoot, 'node_modules'), path.join(root, 'node_modules'), 'dir');
    fs.mkdirSync(path.join(root, 'content/items'), { recursive: true });
    // Isolate readiness diagnostics from the canonical starter content.
    for (const name of ['about', 'catalog', 'contact', 'footer', 'layout']) {
      fs.writeFileSync(path.join(root, `config/${name}.yaml`), '{}\n');
    }
    fs.writeFileSync(path.join(root, 'config/site.yaml'), stringify({ site: { language: 'en' } }));
    const itemPath = path.join(root, 'content/items/signal-doctor.yaml');
    const registryPath = path.join(root, 'config/signal-clouds.yaml');
    const base = {
      id: 'signal-doctor', title: 'Ceramic vessel',
      description: 'A hand formed ceramic vessel with a textured surface and a soft blue glaze.',
      image_file: '/images/vessel.jpg', meta: [{ label: 'Material', value: 'Ceramic' }]
    };
    /** @param {string[]} [args] */
    const run = (args = []) => {
      const outputPath = path.join(root, 'doctor-output.log');
      const outputFd = fs.openSync(outputPath, 'w');
      let result;
      try {
        result = spawnSync(process.execPath, ['scripts/content-doctor.js', ...args], {
          cwd: root, env: childEnv, stdio: ['ignore', outputFd, outputFd]
        });
      } finally {
        fs.closeSync(outputFd);
      }
      assert.ifError(result.error);
      return { status: result.status, output: fs.readFileSync(outputPath, 'utf8') };
    };
    /** @param {Record<string, unknown>} item @param {unknown} [clouds] @param {string[]} [args] */
    const inspect = (item, clouds = registry, args = []) => {
      fs.writeFileSync(itemPath, stringify({ ...base, ...item }));
      fs.writeFileSync(registryPath, stringify({ signal_clouds: clouds }));
      return run(args);
    };
    /** @param {Record<string, unknown>} item @param {RegExp} pattern @param {unknown} [clouds] */
    const reject = (item, pattern, clouds = registry) => {
      const result = inspect(item, clouds);
      assert.equal(result.status, 0, result.output);
      assert.match(result.output, pattern);
      const strict = run(['--strict']);
      assert.equal(strict.status, 1, strict.output);
      assert.match(strict.output, pattern);
      return result.output;
    };

    /** @type {[string, Record<string, unknown>][]} */
    const validCases = [
      ['absent property retains legacy readiness', {}],
      ['explicit empty array selects none', { signal_clouds: [] }],
      ['valid ordered normalized references', { signal_clouds: [' last ', 'first'] }],
      ['disabled references produce no warnings', { signal_clouds: ['disabled', 'first'] }]
    ];
    for (const [name, item] of validCases) {
      await t.test(name, () => {
        const result = inspect(item, registry, ['--strict']);
        assert.equal(result.status, 0, result.output);
        assert.doesNotMatch(result.output, /Item Signal Cloud associations/);
      });
    }
    await t.test('unknown references identify item file, property, index and identity', () => {
      reject({ signal_clouds: ['first', 'missing'] }, /content\/items\/signal-doctor\.yaml:signal_clouds\[1\][\s\S]*Unknown Cloud reference "missing"/);
    });
    await t.test('duplicates identify both normalized reference indexes', () => {
      reject({ signal_clouds: ['first', ' first '] }, /signal-doctor\.yaml:signal_clouds\[1\][\s\S]*Duplicate Cloud reference "first".*first reference: signal_clouds\[0\]/);
    });
    await t.test('malformed properties cannot silently inherit', () => {
      for (const signal_clouds of [null, 'first', 42, false, {}]) {
        reject({ signal_clouds }, /signal-doctor\.yaml:signal_clouds[\s\S]*signal_clouds must be an array/);
      }
    });
    await t.test('malformed entries retain every array index', () => {
      const output = reject({ signal_clouds: [null, [], {}, 42, false, '  '] }, /signal_clouds\[0\][\s\S]*Cloud reference must be a string/);
      for (const index of [1, 2, 3, 4]) {
        assert.match(output, new RegExp(`signal-doctor\\.yaml:signal_clouds\\[${index}\\][\\s\\S]*Cloud reference must be a string`));
      }
      assert.match(output, /signal_clouds\[5\][\s\S]*Cloud reference must not be blank/);
    });
    await t.test('custom selection rejects unselected disabled ambiguous normalized identities', () => {
      reject({ signal_clouds: ['last'] }, /signal-doctor\.yaml:signal_clouds[\s\S]*Signal Cloud identity "first" is ambiguous.*config\/signal-clouds\.yaml:signal_clouds\[0\].*config\/signal-clouds\.yaml:signal_clouds\[3\]/, [...registry, cloud(' first ', false)]);
    });
    await t.test('absence and empty arrays need no legacy identity cleanup', () => {
      for (const item of [{}, { signal_clouds: [] }]) {
        const result = inspect(item, [...registry, cloud(' first ', false)], ['--strict']);
        assert.equal(result.status, 0, result.output);
      }
    });
    await t.test('invalid associations in drafts are inspected alongside existing draft warnings', () => {
      const output = reject({ status: 'draft', enabled: false, signal_clouds: ['missing'] }, /signal-doctor\.yaml:signal_clouds\[0\][\s\S]*Unknown Cloud reference "missing"/);
      assert.match(output, /draft/);
    });
    await t.test('legacy draft warning still rejects strict mode without association warnings', () => {
      const result = inspect({ status: 'draft' }, registry, ['--strict', '--verbose']);
      assert.equal(result.status, 1, result.output);
      assert.match(result.output, /Item status is "draft"/);
      assert.doesNotMatch(result.output, /signal_clouds/);
    });
    await t.test('verbose mode retains actionable diagnostic context', () => {
      const result = inspect({ signal_clouds: ['missing'] }, registry, ['--verbose']);
      assert.equal(result.status, 0, result.output);
      assert.match(result.output, /content\/items\/signal-doctor\.yaml:signal_clouds\[0\]: Unknown Cloud reference "missing"/);
    });
    await t.test('invalid registry cannot silently validate explicit associations', () => {
      for (const clouds of [null, 'invalid', {}]) {
        reject({ signal_clouds: ['first'] }, /signal-doctor\.yaml:signal_clouds[\s\S]*Cannot validate associations/, clouds);
      }
    });
    await t.test('missing and malformed YAML registries produce diagnostics and reject strict mode', () => {
      for (const raw of [null, 'signal_clouds: [']) {
        inspect({ signal_clouds: ['first'] });
        if (raw === null) fs.unlinkSync(registryPath);
        else fs.writeFileSync(registryPath, raw);
        const result = run(['--strict']);
        assert.equal(result.status, 1, result.output);
        assert.match(result.output, /signal-doctor\.yaml:signal_clouds[\s\S]*Cannot validate associations/);
        assert.doesNotMatch(result.output, /TypeError/);
      }
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
