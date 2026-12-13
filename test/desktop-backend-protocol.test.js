import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
// @ts-expect-error Node 24 requires the .ts suffix.
import { selectBackendProtocol } from '../desktop/src/backend-protocol.ts';
// @ts-expect-error Node 24 requires the .ts suffix.
import { newerStatus, lifecycleControls, stoppedFeedback } from '../desktop/src/lifecycle-status.ts';

const requireDesktop = createRequire(new URL('../desktop/package.json', import.meta.url));
const ts = requireDesktop('typescript');
const controller = ts.transpileModule(fs.readFileSync(new URL('../desktop/src/main.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 }
}).outputText.replace(/^import .*;\n/gm, '');

/** @param {unknown} protocol */
async function boot(protocol) {
  /** @type {Map<string, any>} */
  const elements = new Map();
  /** @type {Map<string, Function>} */
  const ready = new Map();
  /** @type {string[]} */
  const commands = [];
  /** @type {string[]} */
  const events = [];
  let polls = 0;
  let phase = 'running';
  /** @type {Error | null} */
  let previewError = null;
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const status = () => ({ site_path: '/fixture', site_valid: true, server_running: phase === 'running',
    studio_url: '', preview_url: '', ...(protocol === 'linux-lifecycle-v1'
      ? { phase, revision: commands.length, generation: 1, closing: false, original_error: null, cleanup_error: null } : {}) });
  const context = {
    selectBackendProtocol, newerStatus, lifecycleControls, stoppedFeedback,
    isTauri: () => true,
    invoke: async (/** @type {string} */ command) => {
      commands.push(command);
      if (command === 'get_backend_protocol') {
        if (protocol instanceof Error) throw protocol;
        return protocol;
      }
      if (command === 'open_preview') {
        if (previewError) throw previewError;
        return;
      }
      if (command === 'stop_studio' || command === 'retry_cleanup') phase = 'idle';
      return status();
    },
    listen: async (/** @type {string} */ event) => { events.push(event); },
    document: { querySelector: (/** @type {string} */ selector) => {
      /** @type {Set<string>} */
      const classes = new Set();
      const el = { textContent: '', hidden: false, disabled: false, dataset: {}, classes,
        classList: {
          toggle(/** @type {string} */ name, /** @type {boolean} */ enabled) {
            if (enabled) classes.add(name);
            else classes.delete(name);
          },
          remove(/** @type {string} */ name) { classes.delete(name); }
        }, handlers: new Map(),
        addEventListener(/** @type {string} */ event, /** @type {Function} */ handler) { this.handlers.set(event, handler); } };
      elements.set(selector, el); return el;
    } },
    window: { addEventListener: (/** @type {string} */ event, /** @type {Function} */ handler) => ready.set(event, handler),
      setInterval: () => { polls++; } }
  };
  vm.runInNewContext(controller, context);
  ready.get('DOMContentLoaded')?.();
  await flush();
  return { elements, commands, events, polls,
    setPreviewError: (/** @type {Error} */ error) => { previewError = error; },
    setPhase: (/** @type {string} */ value) => { phase = value; },
    click: async (/** @type {string} */ selector) => { elements.get(selector).handlers.get('click')(); await flush(); } };
}

test('only explicit supported backend protocols are admitted', () => {
  assert.equal(selectBackendProtocol('linux-lifecycle-v1'), 'linux-lifecycle-v1');
  assert.equal(selectBackendProtocol('baseline-v1'), 'baseline-v1');
  for (const value of [undefined, null, 'linux', 'windows', {}, 'future-v2']) {
    assert.throws(() => selectBackendProtocol(value), /Unsupported/);
  }
});
test('baseline UI retains running/stopped commands without lifecycle subscriptions or polling', async () => {
  const app = await boot('baseline-v1');
  assert.equal(app.elements.get('#server-status').textContent, 'running');
  assert.deepEqual(app.events, []);
  assert.equal(app.polls, 0);
  await app.click('#start-studio');
  assert.equal(app.elements.get('#message').textContent, 'Studio opened. Edit your site in the new window.');
  await app.click('#stop-server');
  assert.equal(app.elements.get('#message').textContent, 'Dev server stopped.');
  assert.equal(app.elements.get('#server-status').textContent, 'stopped');
  assert.ok(app.commands.includes('stop_studio'));
  assert.ok(!app.commands.includes('retry_cleanup'));
});
test('Linux protocol activates lifecycle events, polling and explicit cleanup retry', async () => {
  const app = await boot('linux-lifecycle-v1');
  assert.deepEqual(app.events, ['lifecycle-status', 'lifecycle-error']);
  assert.equal(app.polls, 1);
  app.setPhase('cleanup_failed');
  await app.click('#pick-folder');
  assert.equal(app.elements.get('#stop-server').textContent, 'Retry cleanup');
  assert.equal(app.elements.get('#start-studio').disabled, true);
  await app.click('#stop-server');
  assert.ok(app.commands.includes('retry_cleanup'));
  assert.match(app.elements.get('#message').textContent, /cleanup verified/);
});
for (const protocol of ['baseline-v1', 'linux-lifecycle-v1']) {
  test(`preview reports request acknowledgement, not browser visibility (${protocol})`, async () => {
    const app = await boot(protocol);
    const message = app.elements.get('#message');
    const button = app.elements.get('#open-preview');
    assert.equal(button.disabled, false);

    await app.click('#open-preview');
    assert.equal(message.hidden, false);
    assert.equal(message.textContent, 'Preview request sent to your default browser. If it does not appear, retry Open preview.');
    assert.equal(message.classes.has('error'), false);
    assert.equal(button.disabled, false);

    app.setPreviewError(new Error('Synthetic opener failure'));
    await app.click('#open-preview');
    assert.equal(message.hidden, false);
    assert.equal(message.textContent, 'Error: Synthetic opener failure');
    assert.equal(message.classes.has('error'), true);
    assert.equal(button.disabled, false);
    assert.equal(app.commands.filter((cmd) => cmd === 'open_preview').length, 2);
  });
}
test('unknown protocol fails closed without status calls, listeners or enabled actions', async () => {
  const app = await boot('unknown');
  assert.deepEqual(app.commands, ['get_backend_protocol']);
  assert.deepEqual(app.events, []);
  assert.equal(app.polls, 0);
  for (const selector of ['#pick-folder', '#start-studio', '#open-preview', '#stop-server']) {
    assert.equal(app.elements.get(selector).disabled, true);
  }
  assert.match(app.elements.get('#message').textContent, /Unsupported/);
});
test('failed protocol negotiation cannot fall back to baseline behavior', async () => {
  const app = await boot(new Error('backend unavailable'));
  assert.deepEqual(app.commands, ['get_backend_protocol']);
  assert.deepEqual(app.events, []);
  assert.equal(app.polls, 0);
  for (const selector of ['#pick-folder', '#start-studio', '#open-preview', '#stop-server']) {
    assert.equal(app.elements.get(selector).disabled, true);
  }
  assert.match(app.elements.get('#message').textContent, /backend unavailable/);
});
test('native entry and backend compilation separate Linux authority from baseline targets', () => {
  const read = (/** @type {string} */ file) => fs.readFileSync(new URL(`../desktop/src-tauri/${file}`, import.meta.url), 'utf8');
  const lib = read('src/lib.rs');
  assert.match(lib, /#\[cfg\(target_os = "linux"\)\]\npub mod lifecycle;/);
  assert.match(lib, /#\[cfg\(target_os = "linux"\)\]\nmod linux_backend/);
  assert.match(lib, /#\[cfg\(not\(target_os = "linux"\)\)\]\nmod baseline_backend/);
  const baseline = lib.split('mod baseline_backend {')[1];
  assert.match(baseline, /child\.kill\(\)/);
  assert.match(baseline, /child\.wait\(\)/);
  assert.match(baseline, /TcpStream::connect_timeout/);
  assert.doesNotMatch(baseline, /lifecycle::|retry_cleanup|begin_shutdown/);
  assert.match(read('src/main.rs'), /#\[cfg\(target_os = "linux"\)\][\s\S]*lifecycle::linux::private_entry/);
  assert.doesNotMatch(read('src/lifecycle.rs') + read('src/lifecycle/manager.rs') + read('src/lifecycle/readiness.rs'), /super::windows|mod windows|unsupported\(\)/);
});
