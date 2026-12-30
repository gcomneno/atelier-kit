import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { parse, stringify } from 'yaml';
import { authoringRevision } from '../src/lib/server/authoring-repository.js';
import { buildNewItemRecord } from '../src/lib/item-presets.js';
import { parseAndValidateStudioItemSignalClouds } from '../src/lib/studio-item-signal-clouds.js';

/** @typedef {{ params: { id: string }, request: Request }} ActionEvent */
/** @typedef {{ load: (event: { params: { id: string } }) => Record<string, unknown>, actions: Record<string, (event: ActionEvent) => Promise<unknown>> }} ItemRoute */

/**
 * @param {unknown} value
 * @param {string[]} requiredActions
 * @returns {asserts value is ItemRoute}
 */
function assertItemRoute(value, requiredActions) {
  assert.ok(value !== null && typeof value === 'object');
  assert.ok('load' in value && typeof value.load === 'function');
  assert.ok('actions' in value);
  const actions = value.actions;
  assert.ok(actions !== null && typeof actions === 'object');
  for (const action of requiredActions) {
    assert.equal(typeof Reflect.get(actions, action), 'function');
  }
}

const kitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectEntries = ['config', 'content', 'scripts', 'src', 'static', 'vendor',
  'jsconfig.json', 'package.json', 'package-lock.json'];
const first = 'isc-route-first';
const disabled = 'isc-route-disabled';
const cloudDefinitions = [
  { id: first, question: 'First question?', enabled: true, options: [{ id: 'yes', label: 'Yes' }] },
  { id: disabled, question: 'Disabled question?', enabled: false, options: [{ id: 'yes', label: 'Yes' }] }
];

/** @param {unknown} value @returns {Record<string, unknown>} */
function record(value) {
  assert.ok(value !== null && typeof value === 'object' && !Array.isArray(value));
  return /** @type {Record<string, unknown>} */ (value);
}

/** @param {string} id */
function itemForm(id) {
  const data = new FormData();
  for (const [name, value] of Object.entries({ id, title: 'Edited title',
    description: 'A complete description for the route integration fixture.', preset: 'default',
    subtitle: '', status: 'draft', price_mode: 'hidden', notice: '' })) {
    data.set(name, value);
  }
  data.append('gallery_files', '/images/items/placeholder.svg');
  data.append('gallery_alts', '');
  data.append('gallery_roles', 'cover');
  return data;
}

/** @param {FormData} data @param {string} mode @param {string[]} [ids] */
function setClouds(data, mode, ids = []) {
  data.set('signal_clouds_mode', mode);
  data.delete('signal_cloud_ids');
  for (const id of ids) data.append('signal_cloud_ids', id);
  return data;
}

/** @param {ItemRoute} route @param {string} action @param {string} id @param {FormData} body */
function invoke(route, action, id, body) {
  if (action === 'saveItem' || action === 'deleteItem') {
    body.set('authoring_revision', authoringRevision(fs.readFileSync(path.join(process.cwd(), `content/items/${id}.yaml`))));
  }
  return route.actions[action]({ params: { id }, request: new Request(
    `http://localhost/studio/items/${id}`, { method: 'POST', body }
  ) });
}

/** @param {string} root */
function snapshot(root) {
  /** @type {Array<{ path: string, bytes: string, mtime: number, ctime: number }>} */
  const files = [];
  /** @param {string} directory */
  function visit(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else {
        const stat = fs.statSync(absolute);
        files.push({ path: path.relative(root, absolute), bytes: fs.readFileSync(absolute).toString('base64'),
          mtime: stat.mtimeMs, ctime: stat.ctimeMs });
      }
    }
  }
  for (const directory of ['content', 'static/images', 'config']) visit(path.join(root, directory));
  return files.sort((left, right) => left.path.localeCompare(right.path));
}

/** @param {FormData} data */
function attachUploads(data) {
  data.set('image_upload', new File(['cover bytes'], 'cover.png', { type: 'image/png' }));
  data.set('gallery_upload', new File(['gallery bytes'], 'gallery.png', { type: 'image/png' }));
}

test('item routes author Signal Clouds through the qualified domain and preserve Local authority', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-item-cloud-routes-'));
  const originalCwd = process.cwd();
  const originalStudio = process.env.ATELIER_STUDIO;
  const originalMode = process.env.ATELIER_STUDIO_MODE;
  /** @type {import('vite').ViteDevServer | undefined} */
  let server;
  /** @param {string} id */
  const itemPath = (id) => path.join(root, `content/items/${id}.yaml`);
  /** @param {string} id @param {Record<string, unknown>} [fields] */
  const seed = (id, fields = {}) => fs.writeFileSync(itemPath(id), stringify({
    ...buildNewItemRecord(id, 'Before'),
    preview: { href: 'https://example.test/preview', label: 'Preview' },
    external_cta: { href: 'https://example.test/contact', label: 'Contact' },
    client_fields: { tags: ['keep', 'these'], nested: { retained: true } },
    sort_order: 70,
    ...fields
  }));
  /** @param {string} id */
  const read = (id) => record(parse(fs.readFileSync(itemPath(id), 'utf8')));

  try {
    for (const entry of projectEntries) fs.cpSync(path.join(kitRoot, entry), path.join(root, entry), { recursive: true });
    fs.symlinkSync(path.join(kitRoot, 'node_modules'), path.join(root, 'node_modules'), 'dir');
    const registryPath = path.join(root, 'config/signal-clouds.yaml');
    const registryDocument = record(parse(fs.readFileSync(registryPath, 'utf8')));
    assert.ok(Array.isArray(registryDocument.signal_clouds));
    /** @type {unknown[]} */
    const registry = [...registryDocument.signal_clouds, ...cloudDefinitions];
    fs.writeFileSync(registryPath, stringify({ ...registryDocument, signal_clouds: registry }));

    // Exercise production runtime resolution while retaining the real guard,
    // access policy, parser, IO, validators and persistence implementation.
    fs.writeFileSync(path.join(root, 'environment.js'), 'export const dev = false;\n');
    process.chdir(root);
    process.env.ATELIER_STUDIO = '1';
    delete process.env.ATELIER_STUDIO_MODE;
    server = await createServer({
      configFile: false, root, cacheDir: path.join(root, '.vite-item-cloud-routes'),
      resolve: { alias: {
        '$lib': path.join(root, 'src/lib'),
        '$app/environment': path.join(root, 'environment.js')
      } },
      optimizeDeps: { noDiscovery: true, include: [] },
      ssr: { optimizeDeps: { noDiscovery: true, include: [] } },
      server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error'
    });
    /** @type {unknown} */
    const createRoute = await server.ssrLoadModule('/src/routes/studio/items/new/+page.server.js');
    assertItemRoute(createRoute, ['createItem']);
    /** @type {unknown} */
    const editRoute = await server.ssrLoadModule('/src/routes/studio/items/[id]/+page.server.js');
    assertItemRoute(editRoute, ['saveItem', 'deleteItem']);

    await t.test('both loads return the complete registry; persisted states remain distinct', () => {
      assert.deepEqual(createRoute.load({ params: { id: 'new' } }).signalCloudRegistry, registry);
      assert.deepEqual(createRoute.load({ params: { id: 'new' } }).signalCloudState,
        { submitted: true, modeValues: ['inherit'], ids: [] });
      const cases = [
        { id: 'load-inherit', fields: {}, mode: 'inherit', ids: [] },
        { id: 'load-none', fields: { signal_clouds: [] }, mode: 'none', ids: [] },
        { id: 'load-custom', fields: { signal_clouds: [disabled, first] }, mode: 'custom', ids: [disabled, first] }
      ];
      for (const entry of cases) {
        seed(entry.id, entry.fields);
        const loaded = editRoute.load({ params: { id: entry.id } });
        assert.deepEqual(loaded.signalCloudRegistry, registry);
        assert.deepEqual(record(loaded.itemForm).signalCloudState,
          { submitted: true, modeValues: [entry.mode], ids: entry.ids });
      }
    });

    await t.test('malformed persisted containers never initialize as inheritance', () => {
      for (const [index, value] of [null, 'bad-container', { bad: true }, 12].entries()) {
        const id = `malformed-load-${index}`;
        seed(id, { signal_clouds: value });
        const state = record(record(editRoute.load({ params: { id } }).itemForm).signalCloudState);
        assert.equal(state.submitted, true);
        assert.deepEqual(state.modeValues, []);
        fs.unlinkSync(itemPath(id));
      }
      seed('malformed-array', { signal_clouds: [first, null, '', 'unknown'] });
      assert.deepEqual(record(editRoute.load({ params: { id: 'malformed-array' } }).itemForm).signalCloudState,
        { submitted: true, modeValues: ['custom'], ids: [first, null, '', 'unknown'] });
      fs.unlinkSync(itemPath('malformed-array'));
    });

    await t.test('create applies all modes and legacy omission with ordered disabled references', async () => {
      for (const mode of ['inherit', 'none', 'custom', 'legacy']) {
        const id = `create-${mode}`;
        const data = itemForm(id);
        if (mode !== 'legacy') setClouds(data, mode, mode === 'custom' ? [` ${disabled} `, first] : []);
        data.set('client_fields', 'untrusted');
        data.set('sort_order', '999');
        const before = buildNewItemRecord(id, 'Edited title', 'default', {
          description: String(data.get('description'))
        });
        try {
          const response = record(await invoke(createRoute, 'createItem', id, data));
          // Existing structural warnings may follow a successful write.
          assert.equal(record(response.data).createStatus, 'warning');
        } catch (redirect) {
          assert.equal(record(redirect).status, 303);
          assert.equal(record(redirect).location, `/studio/items/${id}`);
        }
        const expected = mode === 'none' ? { ...before, signal_clouds: [] }
          : mode === 'custom' ? { ...before, signal_clouds: [disabled, first] } : before;
        assert.deepEqual(read(id), expected);
      }
    });

    await t.test('edit applies all modes and preserves unrelated persisted fields', async () => {
      for (const mode of ['inherit', 'none', 'custom']) {
        const id = `edit-${mode}`;
        seed(id, { signal_clouds: [first] });
        const before = read(id);
        const response = record(await invoke(editRoute, 'saveItem', id,
          setClouds(itemForm(id), mode, mode === 'custom' ? [disabled, first] : [])));
        assert.ok(response.itemStatus === 'success' || response.itemStatus === 'warning');
        const saved = read(id);
        if (mode === 'inherit') assert.equal(Object.hasOwn(saved, 'signal_clouds'), false);
        else assert.deepEqual(saved.signal_clouds, mode === 'none' ? [] : [disabled, first]);
        for (const key of ['preview', 'external_cta', 'sort_order', 'client_fields']) {
          assert.deepEqual(saved[key], before[key]);
        }
        assert.equal(saved.title, 'Edited title');
        assert.deepEqual(record(response.itemForm).signalCloudState,
          { submitted: true, modeValues: [mode], ids: mode === 'custom' ? [disabled, first] : [] });
      }
    });

    await t.test('legacy edits retain valid associations; malformed persisted associations reject without rewriting', async () => {
      const cases = [{}, { signal_clouds: [] }, { signal_clouds: [disabled, first] },
        { signal_clouds: null }, { signal_clouds: 'malformed' }, { signal_clouds: [first, null] }];
      for (const [index, fields] of cases.entries()) {
        const id = `legacy-edit-${index}`;
        seed(id, fields);
        const response = record(await invoke(editRoute, 'saveItem', id, itemForm(id)));
        const valid = index < 3;
        if (valid) assert.ok(response.itemStatus === 'success' || response.itemStatus === 'warning');
        else assert.equal(response.status, 400);
        const saved = read(id);
        assert.equal(Object.hasOwn(saved, 'signal_clouds'), Object.hasOwn(fields, 'signal_clouds'));
        assert.deepEqual(saved.signal_clouds, record(fields).signal_clouds);
        fs.unlinkSync(itemPath(id));
      }
    });

    await t.test('malformed controls reject both actions before creation, upload or writes and recover raw state', async () => {
      /** @type {Array<Array<[string, string | File]>>} */
      const controls = [
        [['signal_clouds_mode', 'custom'], ['signal_cloud_ids', 'unknown']],
        [['signal_clouds_mode', 'custom'], ['signal_cloud_ids', first], ['signal_cloud_ids', ` ${first} `]],
        [['signal_clouds_mode', 'custom'], ['signal_cloud_ids', '  ']],
        [['signal_clouds_mode', 'custom']],
        [['signal_clouds_mode', 'none'], ['signal_cloud_ids', first]],
        [['signal_clouds_mode', 'inherit'], ['signal_cloud_ids', disabled]],
        [['signal_cloud_ids', first]],
        [['signal_clouds_mode', 'bogus']],
        [['signal_clouds_mode', ' custom ']],
        [['signal_clouds_mode', '']],
        [['signal_clouds_mode', 'none'], ['signal_clouds_mode', 'inherit']],
        [['signal_clouds_mode', new File(['invalid mode'], 'mode.txt')]],
        [['signal_clouds_mode', 'custom'], ['signal_cloud_ids', new File(['invalid id'], 'id.txt')]]
      ];
      for (const [index, entries] of controls.entries()) {
        for (const creating of [true, false]) {
          const id = `reject-${creating ? 'create' : 'edit'}-${index}`;
          if (!creating) seed(id, { signal_clouds: [disabled] });
          const data = itemForm(id);
          for (const [name, value] of entries) data.append(name, value);
          attachUploads(data);
          const expected = parseAndValidateStudioItemSignalClouds(data, registry);
          assert.equal(expected.ok, false);
          const before = snapshot(root);
          const response = record(await invoke(creating ? createRoute : editRoute,
            creating ? 'createItem' : 'saveItem', id, data));
          assert.equal(response.status, 400);
          const failure = record(response.data);
          assert.equal(failure[creating ? 'createStatus' : 'itemStatus'], 'error');
          assert.deepEqual(record(failure[creating ? 'form' : 'itemForm']).signalCloudState, expected.state);
          assert.deepEqual(snapshot(root), before);
          assert.equal(fs.existsSync(itemPath(id)), !creating);
        }
      }
    });

    await t.test('unrelated errors preserve mode and ordered raw selections without uploads', async () => {
      for (const creating of [true, false]) {
        for (const mode of ['inherit', 'none', 'custom', 'legacy']) {
          const id = `other-error-${creating ? 'create' : 'edit'}-${mode}`;
          if (!creating) seed(id, { signal_clouds: [first] });
          const data = itemForm(id);
          if (mode !== 'legacy') setClouds(data, mode, mode === 'custom' ? [` ${disabled} `, first] : []);
          // Relations fail in both forms before any writes or uploads.
          data.append('relation_types', 'companion');
          data.append('relation_targets', 'missing-relation-target');
          data.append('relation_labels', 'Missing target');
          attachUploads(data);
          const expected = parseAndValidateStudioItemSignalClouds(data, registry).state;
          const before = snapshot(root);
          const response = record(await invoke(creating ? createRoute : editRoute,
            creating ? 'createItem' : 'saveItem', id, data));
          assert.equal(response.status, 400);
          const failure = record(response.data);
          assert.deepEqual(record(failure[creating ? 'form' : 'itemForm']).signalCloudState, expected);
          assert.deepEqual(snapshot(root), before);
        }
      }
      for (const field of ['title', 'description', 'external_cta_href', 'meta_labels']) {
        const id = `other-field-${field.replaceAll('_', '-')}`;
        seed(id);
        const data = setClouds(itemForm(id), 'custom', [disabled, first]);
        if (field === 'meta_labels') {
          data.set('meta_labels', '');
          data.set('meta_values', 'No label');
        } else data.set(field, field === 'external_cta_href' ? 'javascript:bad' : '');
        attachUploads(data);
        const before = snapshot(root);
        const response = record(await invoke(editRoute, 'saveItem', id, data));
        assert.equal(response.status, 400);
        assert.deepEqual(record(record(response.data).itemForm).signalCloudState,
          parseAndValidateStudioItemSignalClouds(data, registry).state);
        assert.deepEqual(snapshot(root), before);
      }
    });

    await t.test('ambiguous registry identities reject custom references without side effects', async () => {
      const originalRegistry = fs.readFileSync(registryPath, 'utf8');
      try {
        fs.writeFileSync(registryPath, stringify({ signal_clouds: [
          ...registry, { ...cloudDefinitions[0], id: ` ${first} `, enabled: false }
        ] }));
        for (const creating of [true, false]) {
          const id = `ambiguous-${creating ? 'create' : 'edit'}`;
          if (!creating) seed(id);
          const data = setClouds(itemForm(id), 'custom', [first]);
          attachUploads(data);
          const before = snapshot(root);
          const response = record(await invoke(creating ? createRoute : editRoute,
            creating ? 'createItem' : 'saveItem', id, data));
          assert.equal(response.status, 400);
          assert.deepEqual(snapshot(root), before);
        }
      } finally {
        fs.writeFileSync(registryPath, originalRegistry);
      }
    });

    await t.test('registry failures and fallback action errors still return parser-compatible state', async () => {
      seed('recovery-fallback');
      const data = setClouds(itemForm('recovery-fallback'), 'custom', [` ${disabled} `, first]);
      attachUploads(data);
      const state = parseAndValidateStudioItemSignalClouds(data, registry).state;
      const originalRegistry = fs.readFileSync(registryPath, 'utf8');
      try {
        fs.writeFileSync(registryPath, 'signal_clouds: null\n');
        for (const creating of [true, false]) {
          const id = creating ? 'registry-unavailable' : 'recovery-fallback';
          const before = snapshot(root);
          const response = record(await invoke(creating ? createRoute : editRoute,
            creating ? 'createItem' : 'saveItem', id, data));
          assert.equal(response.status, 400);
          assert.deepEqual(record(record(response.data)[creating ? 'form' : 'itemForm']).signalCloudState, state);
          assert.deepEqual(snapshot(root), before);
        }
      } finally {
        fs.writeFileSync(registryPath, originalRegistry);
      }
      // An unreadable unrelated item fails before mutation; raw state remains available.
      const brokenPath = itemPath('unreadable-related-item');
      fs.writeFileSync(brokenPath, '[]\n');
      try {
        const before = snapshot(root);
        const response = record(await invoke(editRoute, 'saveItem', 'recovery-fallback', data));
        assert.equal(response.status, 400);
        assert.deepEqual(record(response.data).signalCloudState, state);
        assert.deepEqual(snapshot(root), before);
      } finally {
        fs.unlinkSync(brokenPath);
      }
    });

    await t.test('Visitor, Hosted, Demo and invalid configuration deny loads and actions before reading forms', async () => {
      seed('authority-item');
      for (const mode of ['visitor', 'hosted', 'demo', 'invalid']) {
        delete process.env.ATELIER_STUDIO;
        if (mode === 'visitor') delete process.env.ATELIER_STUDIO_MODE;
        else process.env.ATELIER_STUDIO_MODE = mode;
        const before = snapshot(root);
        /** @param {unknown} denied */
        const isDenied = (denied) => record(denied).status === 404;
        assert.throws(() => createRoute.load({ params: { id: 'new' } }), isDenied);
        assert.throws(() => editRoute.load({ params: { id: 'authority-item' } }), isDenied);
        /** @type {Array<[ItemRoute, string]>} */
        const deniedActions = [[createRoute, 'createItem'], [editRoute, 'saveItem'], [editRoute, 'deleteItem']];
        for (const [route, action] of deniedActions) {
          const request = new Request('http://localhost/studio/items/authority-item', { method: 'POST' });
          request.formData = async () => { assert.fail('denied route read form data'); };
          await assert.rejects(route.actions[action]({ params: { id: 'authority-item' }, request }), isDenied);
        }
        assert.deepEqual(snapshot(root), before);
      }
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
