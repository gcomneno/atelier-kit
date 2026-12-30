import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { stringify } from 'yaml';
import { authoringRevision } from '../src/lib/server/authoring-repository.js';

/** @typedef {{ writeSignalCloudRecords: (clouds: unknown[], locale: string | undefined, revision: string) => void, readSignalCloudRecords: () => unknown[] }} CloudIO */
/** @typedef {{ actions: Record<string, (event: { request: Request }) => Promise<unknown>> }} CloudRoute */

/** @param {unknown} value @returns {asserts value is CloudIO} */
function assertCloudIO(value) {
  assert.ok(value && typeof value === 'object');
  assert.ok('writeSignalCloudRecords' in value && typeof value.writeSignalCloudRecords === 'function');
  assert.ok('readSignalCloudRecords' in value && typeof value.readSignalCloudRecords === 'function');
}

/** @param {unknown} value @returns {asserts value is CloudRoute} */
function assertCloudRoute(value) {
  assert.ok(value && typeof value === 'object' && 'actions' in value);
  assert.ok(value.actions && typeof value.actions === 'object');
  for (const action of ['saveSignalClouds', 'removeCloud']) {
    assert.equal(typeof Reflect.get(value.actions, action), 'function');
  }
}

/** @param {unknown} value @returns {Record<string, unknown>} */
function record(value) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  return /** @type {Record<string, unknown>} */ (value);
}

const kitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const definitions = [
  { id: 'First', enabled: false, question: 'First?', options: [{ id: 'yes', label: 'Yes' }] },
  { id: 'first', enabled: true, question: 'Lowercase?', options: [{ id: 'yes', label: 'Yes' }] },
  { id: 'other', enabled: true, question: 'Other?', options: [{ id: 'yes', label: 'Yes' }] }
];

test('prewrite Cloud deletion guard at actual Local persistence and both Studio actions', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-cloud-deletion-'));
  const originalCwd = process.cwd();
  const originalStudio = process.env.ATELIER_STUDIO;
  const originalMode = process.env.ATELIER_STUDIO_MODE;
  /** @type {import('vite').ViteDevServer | undefined} */
  let server;
  const registryPath = path.join(root, 'config/signal-clouds.yaml');
  const itemDirectory = path.join(root, 'content/items');
  /** @param {unknown[]} [clouds] */
  const seedRegistry = (clouds = definitions) => fs.writeFileSync(registryPath, stringify({ signal_clouds: clouds }));
  /** @param {string} filename @param {Record<string, unknown>} item */
  const seedItem = (filename, item) => fs.writeFileSync(path.join(itemDirectory, filename), stringify(item));
  /** Capture all canonical Item bytes, following no editorial IDs. @returns {{ registry: Buffer, items: [string, Buffer][] }} */
  const snapshot = () => ({ registry: fs.readFileSync(registryPath), items: fs.readdirSync(itemDirectory)
    .filter((name) => name.endsWith('.yaml') && fs.statSync(path.join(itemDirectory, name)).isFile())
    .sort().map(/** @returns {[string, Buffer]} */ (name) => [name, fs.readFileSync(path.join(itemDirectory, name))]) });
  /** Reset only isolated fixture content. */
  const reset = () => {
    fs.rmSync(itemDirectory, { recursive: true, force: true });
    fs.mkdirSync(itemDirectory, { recursive: true });
    seedRegistry();
  };

  try {
    for (const entry of ['config', 'content', 'scripts', 'src', 'static', 'vendor',
      'jsconfig.json', 'package.json', 'package-lock.json']) {
      fs.cpSync(path.join(kitRoot, entry), path.join(root, entry), { recursive: true });
    }
    fs.symlinkSync(path.join(kitRoot, 'node_modules'), path.join(root, 'node_modules'), 'dir');
    fs.writeFileSync(path.join(root, 'environment.js'), 'export const dev = false;\n');
    process.chdir(root);
    process.env.ATELIER_STUDIO = '1';
    delete process.env.ATELIER_STUDIO_MODE;
    server = await createServer({
      configFile: false, root, cacheDir: path.join(root, '.vite-cloud-deletion'),
      resolve: { alias: { '$lib': path.join(root, 'src/lib'), '$app/environment': path.join(root, 'environment.js') } },
      optimizeDeps: { noDiscovery: true, include: [] },
      ssr: { optimizeDeps: { noDiscovery: true, include: [] } },
      server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error'
    });
    reset();
    /** @type {unknown} */
    const io = await server.ssrLoadModule('/src/lib/server/studio-io.js');
    assertCloudIO(io);
    /** @param {unknown[]} clouds @param {string} [locale] */
    const writeClouds = (clouds, locale) => io.writeSignalCloudRecords(
      clouds, locale, authoringRevision(fs.readFileSync(registryPath))
    );
    /** @type {unknown} */
    const route = await server.ssrLoadModule('/src/routes/studio/signal-clouds/+page.server.js');
    assertCloudRoute(route);

    await t.test('unreferenced removals, inheritance and explicit empty persist without Item edits', () => {
      reset();
      seedItem('inherit.yaml', { status: 'draft' });
      seedItem('empty.yaml', { signal_clouds: [] });
      seedItem('case.yaml', { signal_clouds: ['first'] });
      const before = snapshot();
      writeClouds([definitions[1]]);
      assert.deepEqual(io.readSignalCloudRecords(), [definitions[1]]);
      assert.deepEqual(snapshot().items, before.items);
    });

    await t.test('multiple removals report every referencing filename, including draft/non-public and disabled', () => {
      reset();
      seedItem('filename-not-id.yaml', { id: 'different-id', status: 'draft', signal_clouds: [' First ', 'other'] });
      seedItem('hidden.yaml', { enabled: false, public: false, status: 'private', signal_clouds: ['First'] });
      const before = snapshot();
      assert.throws(() => writeClouds([definitions[1]], 'en'), (error) => {
        assert.ok(error instanceof Error);
        for (const text of ['First', 'other', 'content/items/filename-not-id.yaml', 'content/items/hidden.yaml']) {
          assert.ok(error.message.includes(text));
        }
        return true;
      });
      assert.deepEqual(snapshot(), before);
      assert.throws(() => writeClouds([], 'it'), /Impossibile eliminare i Cloud/);
      assert.deepEqual(snapshot(), before);
    });

    await t.test('fresh disk registry governs deletion even when the caller uses an earlier snapshot', () => {
      reset();
      const stale = io.readSignalCloudRecords();
      seedRegistry([...definitions, { ...definitions[0], id: 'new-on-disk' }]);
      seedItem('recent.yaml', { signal_clouds: ['new-on-disk'] });
      const before = snapshot();
      assert.throws(() => writeClouds(stale, 'en'), /new-on-disk/);
      assert.deepEqual(snapshot(), before);
    });

    await t.test('malformed YAML, non-object documents and malformed associations fail closed', () => {
      for (const content of ['signal_clouds: [', '- not-an-object\n', 'null\n', ...[
        null, 'First', {}, [['First']], [null], [' '], ['missing'], ['First', ' First ']
      ].map((signal_clouds) => stringify({ signal_clouds }))]) {
        reset();
        fs.writeFileSync(path.join(itemDirectory, 'invalid.yaml'), content);
        const before = snapshot();
        assert.throws(() => writeClouds([definitions[1]], 'en'), /content\/items\/invalid.yaml/);
        assert.deepEqual(snapshot(), before);
      }
    });

    await t.test('unreadable canonical entries and unavailable discovery fail closed without writes', () => {
      reset();
      // A broken symlink is deterministically unreadable even under elevated CI users.
      fs.symlinkSync(path.join(root, 'missing-document'), path.join(itemDirectory, 'unreadable.yaml'));
      const before = fs.readFileSync(registryPath);
      assert.throws(() => writeClouds([], 'en'), /content\/items\/unreadable.yaml/);
      assert.deepEqual(fs.readFileSync(registryPath), before);
      assert.equal(fs.readlinkSync(path.join(itemDirectory, 'unreadable.yaml')), path.join(root, 'missing-document'));
      reset();
      fs.rmSync(itemDirectory, { recursive: true });
      assert.throws(() => writeClouds([], 'en'), /content\/items/);
      assert.deepEqual(fs.readFileSync(registryPath), before);
    });

    await t.test('canonical discovery excludes nested YAML and .yml; directory .yaml fails closed', () => {
      reset();
      fs.mkdirSync(path.join(itemDirectory, 'nested'));
      fs.writeFileSync(path.join(itemDirectory, 'nested/reference.yaml'), 'signal_clouds: [First]\n');
      fs.writeFileSync(path.join(itemDirectory, 'ignored.yml'), 'signal_clouds: [First]\n');
      writeClouds([], 'en');
      assert.deepEqual(io.readSignalCloudRecords(), []);
      seedRegistry();
      fs.mkdirSync(path.join(itemDirectory, 'unreadable.yaml'));
      const before = snapshot();
      assert.throws(() => writeClouds([], 'en'), /unreadable.yaml/);
      assert.deepEqual(snapshot(), before);
    });

    await t.test('ambiguous and malformed registry deletion is rejected before persistence', () => {
      for (const clouds of [
        [{ id: 'First' }, { id: ' First ' }, definitions[2]],
        [{ id: 'First' }, { id: null }]
      ]) {
        reset();
        seedRegistry(clouds);
        const before = snapshot();
        assert.throws(() => writeClouds([], 'en'), /identities/);
        assert.deepEqual(snapshot(), before);
      }
      reset();
      const ambiguous = [{ ...definitions[0], id: 'First' }, { ...definitions[0], id: ' First ' }];
      seedRegistry(ambiguous);
      assert.throws(() => writeClouds([ambiguous[0]], 'en'), /identities/);
      writeClouds(ambiguous.map((cloud) => ({ ...cloud, enabled: true })), 'en');
      assert.equal(record(io.readSignalCloudRecords()[1]).enabled, true);
      reset();
      fs.writeFileSync(registryPath, 'signal_clouds: [');
      const before = snapshot();
      assert.throws(() => writeClouds([], 'en'), /config\/signal-clouds.yaml/);
      assert.deepEqual(snapshot(), before);
    });

    await t.test('both Studio paths use the boundary: remove denies pins; save disables/reactivates', async () => {
      reset();
      seedItem('pinned.yaml', { status: 'draft', signal_clouds: ['First'] });
      const before = snapshot();
      const removal = new FormData();
      removal.set('cloud_id', 'First');
      removal.set('authoring_revision', authoringRevision(fs.readFileSync(registryPath)));
      const denied = record(await route.actions.removeCloud({ request: new Request(
        'http://localhost/studio/signal-clouds?/removeCloud', { method: 'POST', body: removal }
      ) }));
      assert.equal(denied.status, 400);
      assert.match(String(record(denied.data).cloudMessage), /pinned.yaml/);
      assert.deepEqual(snapshot(), before);
      for (const enabled of [true, false, true]) {
        const form = new FormData();
        form.set('authoring_revision', authoringRevision(fs.readFileSync(registryPath)));
        if (enabled) form.set('cloud_0_enabled', 'on');
        form.set('cloud_0_question', 'Edited question?');
        const saved = record(await route.actions.saveSignalClouds({ request: new Request(
          'http://localhost/studio/signal-clouds?/saveSignalClouds', { method: 'POST', body: form }
        ) }));
        assert.notEqual(saved.cloudStatus, 'error');
        assert.equal(record(io.readSignalCloudRecords()[0]).enabled, enabled);
        assert.deepEqual(snapshot().items, before.items);
      }
      // No deletion means unrelated malformed associations require no cleanup.
      seedItem('legacy.yaml', { signal_clouds: null });
      writeClouds(definitions, 'en');
      const invalidText = definitions.map((cloud) => ({ ...cloud, question: '{accent}Unclosed' }));
      const beforeText = snapshot();
      assert.throws(() => writeClouds(invalidText, 'en'), /Invalid Atelier Mark/);
      assert.deepEqual(snapshot(), beforeText);
    });
  } finally {
    await server?.close();
    process.chdir(originalCwd);
    if (originalStudio === undefined) delete process.env.ATELIER_STUDIO;
    else process.env.ATELIER_STUDIO = originalStudio;
    if (originalMode === undefined) delete process.env.ATELIER_STUDIO_MODE;
    else process.env.ATELIER_STUDIO_MODE = originalMode;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
