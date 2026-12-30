import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { stringify } from 'yaml';

/** @typedef {{ id: string, signal_clouds?: unknown }} ShowcaseItem */
/** @typedef {{ id: string, question: string, hint: string, options: Array<{ id: string, label: string }> }} PublicCloud */
/** @typedef {{ id: string, question: string, answer: string }} FaqEntry */
/** @typedef {{ getItems: () => ShowcaseItem[], getSignalClouds: (item?: { signal_clouds?: unknown }) => PublicCloud[], getFaqEntries: () => FaqEntry[] }} ShowcaseModule */
/** @typedef {{ load: (event: { params: { id: string }, url: URL }) => { item: ShowcaseItem, signalClouds: PublicCloud[] } }} ItemPageModule */
/** @typedef {{ load: (event: { url: URL }) => { entries: FaqEntry[] } }} FaqPageModule */

const kitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectEntries = [
  'config', 'content', 'scripts', 'src', 'static', 'vendor',
  'jsconfig.json', 'package.json', 'package-lock.json', 'vite.config.js'
];

/**
 * @param {string} id
 * @param {Record<string, unknown>} [overrides]
 * @returns {Record<string, unknown>}
 */
function cloud(id, overrides = {}) {
  return {
    id, enabled: true, question: `Question ${id}?`, hint: `Hint ${id}`,
    options: [{ id: 'yes', label: 'Yes' }],
    faq: { visible: true, answer: `Answer ${id}.` },
    ...overrides
  };
}

/** @param {Array<{ id: string }>} entries */
function ids(entries) {
  return entries.map((entry) => entry.id);
}

test('Visitor server projects item Signal Clouds without changing global or FAQ consumers', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-item-signal-projection-'));
  const originalCwd = process.cwd();
  /** @type {import('vite').ViteDevServer | undefined} */
  let server;

  try {
    for (const entry of projectEntries) {
      fs.cpSync(path.join(kitRoot, entry), path.join(root, entry), { recursive: true });
    }
    fs.symlinkSync(
      path.join(kitRoot, 'node_modules'), path.join(root, 'node_modules'),
      process.platform === 'win32' ? 'junction' : 'dir'
    );

    const registry = [
      cloud('first', { faq: { visible: true, answer: 'First answer.', order: 2 } }),
      cloud('disabled', { enabled: false, options: null }),
      cloud('last', { faq: { visible: true, answer: 'Last answer.', order: 1 } }),
      cloud('implicit'),
      cloud('null-enabled', { enabled: null }),
      cloud('zero-enabled', { enabled: 0 }),
      cloud('string-enabled', { enabled: 'false' }),
      cloud('faq-hidden', { faq: { visible: false, answer: 'Hidden.' } }),
      cloud('faq-blank', { faq: { visible: true, answer: ' ' } })
    ];
    delete registry[3].enabled;
    const registryPath = path.join(root, 'config/signal-clouds.yaml');
    /** @param {unknown[]} definitions */
    const writeRegistry = (definitions) => {
      fs.writeFileSync(registryPath, stringify({ signal_clouds: definitions }));
    };
    /** @param {string} id @param {Record<string, unknown>} [overrides] */
    const writeItem = (id, overrides = {}) => {
      fs.writeFileSync(path.join(root, `content/items/${id}.yaml`), stringify({
        id, title: `Title ${id}`, description: `Description ${id}`,
        image_file: '/images/items/placeholder.svg', image_alt: '', ...overrides
      }));
    };
    writeRegistry(registry);
    writeItem('projection-legacy');
    writeItem('projection-empty', { signal_clouds: [] });
    writeItem('projection-custom', { signal_clouds: [' last ', 'disabled', 'first'] });
    writeItem('projection-other', { signal_clouds: ['implicit'] });
    writeItem('projection-disabled', { signal_clouds: ['disabled'] });

    process.chdir(root);
    server = await createServer({
      root, cacheDir: path.join(root, '.vite-signal-projection-test-cache'),
      optimizeDeps: { noDiscovery: true, include: [] },
      ssr: { optimizeDeps: { noDiscovery: true, include: [] } },
      server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error'
    });
    const showcase = /** @type {ShowcaseModule} */ (
      await server.ssrLoadModule('/src/lib/server/showcase.js')
    );
    const page = /** @type {ItemPageModule} */ (
      await server.ssrLoadModule('/src/routes/items/[id]/+page.server.js')
    );
    const faqPage = /** @type {FaqPageModule} */ (
      await server.ssrLoadModule('/src/routes/faq/+page.server.js')
    );
    /** @param {string} id */
    const loadItem = (id) => page.load({
      params: { id }, url: new URL(`https://example.test/items/${id}`)
    });
    const globalClouds = showcase.getSignalClouds();
    const faqEntries = showcase.getFaqEntries();

    await t.test('legacy own-property absence inherits the global list and availability semantics', () => {
      const loaded = loadItem('projection-legacy');
      assert.equal(Object.hasOwn(loaded.item, 'signal_clouds'), false);
      assert.deepEqual(loaded.signalClouds, globalClouds);
      assert.deepEqual(ids(globalClouds), [
        'first', 'last', 'implicit', 'null-enabled', 'zero-enabled',
        'string-enabled', 'faq-hidden', 'faq-blank'
      ]);
      assert.deepEqual(globalClouds[0], {
        id: 'first', question: 'Question first?', hint: 'Hint first',
        options: [{ id: 'yes', label: 'Yes' }]
      });
    });

    await t.test('explicit empty selection preserves its own property and projects no clouds', () => {
      const loaded = loadItem('projection-empty');
      assert.equal(Object.hasOwn(loaded.item, 'signal_clouds'), true);
      assert.deepEqual(loaded.item.signal_clouds, []);
      assert.deepEqual(loaded.signalClouds, []);
    });

    await t.test('custom order is preserved and disabled definitions resolve before filtering', () => {
      const loaded = loadItem('projection-custom');
      assert.deepEqual(loaded.item.signal_clouds, [' last ', 'disabled', 'first']);
      assert.deepEqual(loaded.signalClouds, [globalClouds[1], globalClouds[0]]);
      assert.deepEqual(loadItem('projection-disabled').signalClouds, []);
    });

    await t.test('item projections remain independent across repeated loads', () => {
      const first = loadItem('projection-custom');
      assert.deepEqual(ids(loadItem('projection-other').signalClouds), ['implicit']);
      assert.deepEqual(loadItem('projection-empty').signalClouds, []);
      assert.deepEqual(loadItem('projection-legacy').signalClouds, globalClouds);
      assert.deepEqual(loadItem('projection-custom').signalClouds, first.signalClouds);
      assert.deepEqual(showcase.getSignalClouds(), globalClouds);
    });

    await t.test('malformed, duplicate and unknown associations fail closed without partial lists', () => {
      const invalid = [
        null, 'first', 42, false, {},
        ['first', null], ['first', []], ['first', {}], ['first', 42],
        ['first', false], ['first', ' '], ['first', 'missing'],
        ['first', 'FIRST'], ['first', ' first ']
      ];
      for (const signal_clouds of invalid) {
        writeItem('projection-invalid', { signal_clouds });
        const loaded = loadItem('projection-invalid');
        assert.equal(Object.hasOwn(loaded.item, 'signal_clouds'), true);
        assert.deepEqual(loaded.item.signal_clouds, signal_clouds);
        assert.deepEqual(loaded.signalClouds, [], JSON.stringify(signal_clouds));
      }
      assert.deepEqual(loadItem('projection-custom').signalClouds, [globalClouds[1], globalClouds[0]]);
    });

    await t.test('unselected disabled normalized identity ambiguity rejects custom lists only', () => {
      writeRegistry([...registry, cloud(' first ', { enabled: false })]);
      try {
        assert.deepEqual(loadItem('projection-custom').signalClouds, []);
        assert.deepEqual(loadItem('projection-other').signalClouds, []);
        assert.deepEqual(loadItem('projection-empty').signalClouds, []);
        assert.deepEqual(loadItem('projection-legacy').signalClouds, globalClouds);
        assert.deepEqual(showcase.getSignalClouds(), globalClouds);
      } finally {
        writeRegistry(registry);
      }
    });

    await t.test('active normalized identity ambiguity remains renderable in legacy projection', () => {
      writeRegistry([...registry, cloud(' first ')]);
      try {
        const expectedIds = [...globalClouds.map((entry) => entry.id), 'first'];
        assert.deepEqual(
          loadItem('projection-legacy').signalClouds.map((entry) => entry.id),
          expectedIds
        );
        assert.deepEqual(
          showcase.getSignalClouds().map((entry) => entry.id),
          expectedIds
        );
        assert.deepEqual(loadItem('projection-custom').signalClouds, []);
      } finally {
        writeRegistry(registry);
      }
    });

    await t.test('normalization preserves presence and raw association values for each item', () => {
      const items = showcase.getItems();
      const legacy = items.find((item) => item.id === 'projection-legacy');
      const custom = items.find((item) => item.id === 'projection-custom');
      const empty = items.find((item) => item.id === 'projection-empty');
      assert.ok(legacy && custom && empty);
      assert.equal(Object.hasOwn(legacy, 'signal_clouds'), false);
      assert.deepEqual(custom.signal_clouds, [' last ', 'disabled', 'first']);
      assert.equal(Object.hasOwn(empty, 'signal_clouds'), true);
      assert.deepEqual(empty.signal_clouds, []);
    });

    await t.test('global clouds and FAQ eligibility and ordering stay independent of item selection', () => {
      assert.deepEqual(ids(faqEntries), ['last', 'first']);
      for (const id of ['projection-empty', 'projection-custom', 'projection-disabled', 'projection-invalid']) {
        loadItem(id);
        assert.deepEqual(showcase.getSignalClouds(), globalClouds);
        assert.deepEqual(showcase.getFaqEntries(), faqEntries);
        assert.deepEqual(faqPage.load({ url: new URL('https://example.test/faq') }).entries, faqEntries);
      }
    });
  } finally {
    await server?.close();
    process.chdir(originalCwd);
    fs.rmSync(root, { recursive: true, force: true });
  }
});
