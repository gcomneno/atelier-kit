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
  id, enabled, question: `Question ${id}?`, options: [{ id: 'yes', label: 'Yes' }]
});
const registry = [cloud('first'), cloud('disabled', false), cloud('last')];

/** @type {Array<[string, string[]]>} */
const commands = [
  ['full content', ['scripts/validate-content.js']],
  ['focused item command', ['scripts/item.js', 'validate']]
];

for (const [entry, command] of commands) {
  test(`${entry} validates item Signal Cloud associations`, async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-item-signal-validation-'));
    try {
      for (const entry of ['config', 'content', 'scripts', 'src', 'static', 'package.json']) {
        fs.cpSync(path.join(kitRoot, entry), path.join(root, entry), { recursive: true });
      }
      fs.symlinkSync(path.join(kitRoot, 'node_modules'), path.join(root, 'node_modules'), 'dir');
      const image = '/images/items/signal-validation.svg';
      fs.mkdirSync(path.join(root, 'static/images/items'), { recursive: true });
      fs.writeFileSync(path.join(root, 'static', image), '<svg xmlns="http://www.w3.org/2000/svg"/>');
      const itemPath = path.join(root, 'content/items/signal-validation.yaml');
      const registryPath = path.join(root, 'config/signal-clouds.yaml');
      const base = {
        id: 'signal-validation', title: 'Signal validation', description: 'Fixture',
        image_file: image, image_alt: ''
      };
      const run = () => {
        const outputPath = path.join(root, 'validation-output.log');
        const outputFd = fs.openSync(outputPath, 'w');
        let result;
        try {
          result = spawnSync(process.execPath, command, {
            cwd: root, env: childEnv, stdio: ['ignore', outputFd, outputFd]
          });
        } finally {
          fs.closeSync(outputFd);
        }
        assert.ifError(result.error);
        return { status: result.status, output: fs.readFileSync(outputPath, 'utf8') };
      };
      /**
       * @param {Record<string, unknown>} item
       * @param {unknown} [clouds]
       */
      const validate = (item, clouds = registry) => {
        fs.writeFileSync(itemPath, stringify({ ...base, ...item }));
        fs.writeFileSync(registryPath, stringify({ signal_clouds: clouds }));
        return run();
      };
      /**
       * @param {Record<string, unknown>} item
       * @param {RegExp} pattern
       * @param {unknown} [clouds]
       */
      const reject = (item, pattern, clouds = registry) => {
        const result = validate(item, clouds);
        assert.equal(result.status, 1, result.output);
        assert.match(result.output, pattern);
        return result.output;
      };

      /** @type {Array<[string, Record<string, unknown>]>} */
      const validCases = [
        ['legacy absence', {}],
        ['explicit empty selection', { signal_clouds: [] }],
        ['ordered normalized references', { signal_clouds: [' last ', 'first'] }],
        ['disabled reference', { signal_clouds: ['disabled'] }]
      ];
      for (const [name, item] of validCases) {
        await t.test(name, () => {
          const result = validate(item);
          assert.equal(result.status, 0, result.output);
        });
      }
      await t.test('unknown reference includes item path, property, index and identity', () => {
        reject({ signal_clouds: ['first', 'missing'] }, /content\/items\/signal-validation\.yaml:signal_clouds\[1\]: Unknown Cloud reference "missing"/);
      });
      await t.test('duplicate normalized reference includes both reference indexes', () => {
        reject({ signal_clouds: ['first', ' first '] }, /signal-validation\.yaml:signal_clouds\[1\]: Duplicate Cloud reference "first".*first reference: signal_clouds\[0\]/);
      });
      await t.test('malformed own properties do not become inheritance or empty selections', () => {
        for (const signal_clouds of [null, 'first', 42, false, {}]) {
          reject({ signal_clouds }, /signal-validation\.yaml:signal_clouds: signal_clouds must be an array/);
        }
      });
      await t.test('malformed entries retain their reference indexes', () => {
        const output = reject({ signal_clouds: [null, [], {}, 42, false, '  '] }, /signal_clouds\[0\]: Cloud reference must be a string/);
        for (const index of [1, 2, 3, 4]) {
          assert.ok(output.includes(`signal-validation.yaml:signal_clouds[${index}]: Cloud reference must be a string`), output);
        }
        assert.match(output, /signal_clouds\[5\]: Cloud reference must not be blank/);
      });
      await t.test('custom selection rejects even unselected disabled ambiguous identities', () => {
        reject({ signal_clouds: ['last'] }, /signal-validation\.yaml:signal_clouds: Signal Cloud identity "first" is ambiguous.*config\/signal-clouds\.yaml:signal_clouds\[0\].*config\/signal-clouds\.yaml:signal_clouds\[3\]/, [...registry, cloud(' first ', false)]);
      });
      await t.test('inheritance and empty selections require no normalized identity cleanup', () => {
        for (const item of [{}, { signal_clouds: [] }]) {
          const result = validate(item, [...registry, cloud(' first ', false)]);
          assert.equal(result.status, 0, result.output);
        }
      });
      await t.test('draft and non-public items are validated', () => {
        reject({ status: 'draft', enabled: false, signal_clouds: ['missing'] }, /signal-validation\.yaml:signal_clouds\[0\]: Unknown Cloud reference "missing"/);
      });
      await t.test('registry structural validation still rejects malformed definitions', () => {
        const output = reject({ signal_clouds: ['broken'] }, /ERROR: config\/signal-clouds\.yaml:broken: options/, [{ id: 'broken' }]);
        assert.doesNotMatch(output, /Unknown Cloud reference/);
        reject({}, /ERROR:.*signal cloud id.*first/, [...registry, cloud('first')]);
      });
      await t.test('invalid registry cannot silently validate explicit associations', () => {
        for (const clouds of [null, 'invalid', {}]) {
          reject({ signal_clouds: ['first'] }, /signal-validation\.yaml:signal_clouds: Cannot validate associations: config\/signal-clouds\.yaml registry is unavailable or invalid/, clouds);
        }
      });
      await t.test('missing and unreadable YAML registry follow validator error handling', () => {
        for (const raw of [null, 'signal_clouds: [']) {
          validate({ signal_clouds: ['first'] });
          if (raw === null) fs.unlinkSync(registryPath);
          else fs.writeFileSync(registryPath, raw);
          const result = run();
          assert.equal(result.status, 1);
          assert.match(result.output, /signal-validation\.yaml:signal_clouds: Cannot validate associations/);
          assert.doesNotMatch(result.output, /TypeError/);
        }
      });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
}
