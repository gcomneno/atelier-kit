import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const spawn = require('cross-spawn');
const fixtureDirectory = fileURLToPath(new URL('./fixtures/cross-spawn/', import.meta.url));
const windowsFixture = String.raw`C:\SEC02a fixtures\argv-report.cmd`;
const argumentsToReport = [
  'two words',
  'say "hello"',
  'trailing slash\\',
  'two trailing slashes\\\\',
  'slash before quote\\"',
  '%SEC02A_EXPANSION%',
  '!SEC02A_EXPANSION!',
  '& | < > ( ) ^ ; , = `'
];

// Load the installed parser in isolation. Only platform, command resolution and
// shebang discovery are mocked; escaping uses the installed dependency code.
// This asserts command construction, not Windows shell execution.
function mockedWindowsParser() {
  const parserFile = require.resolve('cross-spawn/lib/parse');
  const parserRequire = createRequire(parserFile);
  /** @type {{ exports: (command: string, args: string[], options?: { shell: boolean }) => { command: string, args: string[], options: { windowsVerbatimArguments: boolean } } }} */
  const module = { exports: () => { throw new Error('Parser was not loaded'); } };
  vm.runInNewContext(fs.readFileSync(parserFile, 'utf8'), {
    module,
    require: (/** @type {string} */ id) => {
      if (id === 'path') return path.win32;
      if (id === './util/resolveCommand') return (/** @type {{ command: string }} */ parsed) => parsed.command;
      if (id === './util/readShebang') return () => null;
      return parserRequire(id);
    },
    process: { platform: 'win32', env: { comspec: 'cmd.exe' } }
  }, { filename: parserFile });
  return module.exports;
}

test('mocked win32 batch parser protects argument boundaries and disables expansion', () => {
  const parse = mockedWindowsParser();
  const args = [...argumentsToReport];
  const parsed = parse(windowsFixture, args, { shell: false });
  const expectedArguments = [
    '"two words"',
    '"say ""hello"""',
    '"trailing slash\\\\"',
    '"two trailing slashes\\\\\\\\"',
    '"slash before quote\\\\"""',
    '"%%cd:~,%SEC02A_EXPANSION%%cd:~,%"',
    '"!SEC02A_EXPANSION!"',
    '"& | < > ( ) ^ ; , = `"'
  ];
  assert.equal(parsed.command, 'cmd.exe');
  assert.deepEqual(Array.from(parsed.args), [
    '/d', '/e:on', '/v:off', '/s', '/c',
    `""${windowsFixture}" ${expectedArguments.join(' ')}"`
  ]);
  assert.equal(parsed.options.windowsVerbatimArguments, true);
  assert.deepEqual(args, argumentsToReport);
});

test('mocked win32 parser rejects CR and LF in batch commands and arguments', () => {
  const parse = mockedWindowsParser();
  for (const newline of ['\r', '\n', '\r\n']) {
    assert.throws(() => parse(windowsFixture, [`before${newline}after`]), {
      name: 'TypeError', message: /cannot contain line breaks/
    });
    assert.throws(() => parse(`C:\\before${newline}after.cmd`, []), {
      name: 'TypeError', message: /cannot contain line breaks/
    });
  }
});

test('native Windows batch fixture reports all arguments verbatim and rejects newlines', {
  skip: process.platform !== 'win32' ? 'PENDING: requires actual Windows cmd.exe execution' : false
}, (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'SEC02a argument fixtures '));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  for (const file of ['argv-report.cmd', 'argv-report.cjs']) {
    fs.copyFileSync(path.join(fixtureDirectory, file), path.join(directory, file));
  }
  const command = path.join(directory, 'argv-report.cmd');
  const options = {
    encoding: 'utf8',
    shell: false,
    env: { ...process.env, SEC02A_NODE_EXE: process.execPath, SEC02A_EXPANSION: 'must remain literal' }
  };
  const result = spawn.sync(command, argumentsToReport, options);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), argumentsToReport);
  for (const newline of ['\r', '\n', '\r\n']) {
    assert.throws(() => spawn.sync(command, [`before${newline}after`], options), {
      name: 'TypeError', message: /cannot contain line breaks/
    });
  }
});
