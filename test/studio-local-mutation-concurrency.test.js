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
import { translate } from '../src/lib/i18n/index.js';

/** @typedef {{ params: { id: string }, request: Request }} ActionEvent */
/** @typedef {{ load: (event: { params: { id: string } }) => Record<string, unknown>, actions: Record<string, (event: ActionEvent) => Promise<unknown>> }} StudioRoute */
/** @typedef {{ writeItemSortOrders: (ids: string[], locale?: string) => void, writeItemRecord: (id: string, item: Record<string, unknown>, revision: string | null) => unknown, writeSignalCloudRecords: (clouds: unknown[], locale: string, revision: string) => void }} StudioIO */

const kitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const definitions = [
  { id: 'first', enabled: true, question: 'First?', options: [{ id: 'yes', label: 'Yes' }] },
  { id: 'disabled', enabled: false, question: 'Disabled?', options: [{ id: 'no', label: 'No' }] }
];

/** @param {unknown} value @returns {Record<string, unknown>} */
function record(value) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  return /** @type {Record<string, unknown>} */ (value);
}

/** @param {unknown} value @returns {StudioRoute} */
function routeModule(value) {
  const module = record(value);
  assert.equal(typeof module.load, 'function');
  assert.ok(module.actions && typeof module.actions === 'object');
  return /** @type {StudioRoute} */ (value);
}

/** @param {StudioRoute} route @param {string} action @param {FormData} data @param {string} [id] */
function invoke(route, action, data, id = 'item') {
  const request = new Request(`http://localhost/studio/items/${id}`, { method: 'POST' });
  // Retain the supplied File instance so a per-file buffer gate controls the
  // precise preparation interleaving, after FormData has been read.
  request.formData = async () => data;
  return route.actions[action]({ params: { id }, request });
}

/** @param {string} [revision] @param {string} [title] */
function itemForm(revision, title = 'Submitted title') {
  const data = new FormData();
  for (const [name, value] of Object.entries({ id: 'item', title, subtitle: 'Submitted subtitle',
    description: 'Submitted description', notice: 'Submitted notice', status: 'draft', price_mode: 'hidden' })) {
    data.set(name, value);
  }
  if (revision !== undefined) data.set('authoring_revision', revision);
  data.set('gallery_files', '/images/items/item.png');
  data.set('gallery_alts', 'Submitted cover alt');
  data.set('gallery_roles', 'cover');
  return data;
}

/** @param {string} [revision] */
function cloudForm(revision) {
  const data = new FormData();
  if (revision !== undefined) data.set('authoring_revision', revision);
  definitions.forEach((cloud, index) => {
    const prefix = `cloud_${index}`;
    data.set(`${prefix}_id`, cloud.id);
    data.set(`${prefix}_question`, `Submitted ${cloud.question}`);
    data.set(`${prefix}_hint`, `Hint ${index}`);
    if (cloud.enabled) data.set(`${prefix}_enabled`, 'on');
    data.set(`${prefix}_option_0_id`, cloud.options[0].id);
    data.set(`${prefix}_option_0_label`, `Submitted ${cloud.options[0].label}`);
    data.set(`${prefix}_faq_answer`, 'Submitted answer');
    data.set(`${prefix}_faq_group`, 'Submitted group');
    data.set(`${prefix}_faq_order`, '3');
  });
  return data;
}

/** @param {FormData} data @param {string[]} ids */
function associate(data, ids) {
  data.set('signal_clouds_mode', ids.length ? 'custom' : 'none');
  for (const id of ids) data.append('signal_cloud_ids', id);
  return data;
}

/** @param {FormData} data */
function uploads(data) {
  data.set('image_upload', new File(['new cover'], 'cover.png', { type: 'image/png' }));
  data.set('gallery_upload', new File(['new gallery'], 'gallery.jpeg', { type: 'image/jpeg' }));
  data.set('gallery_upload_alt', 'New gallery alt');
  data.set('gallery_upload_role', 'detail');
  return data;
}

/** A buffer gate creates a deterministic suspension without timers or sleeps. */
function gatedFile() {
  /** @type {() => void} */
  let release = () => { throw new Error('Uninitialized buffer gate'); };
  /** @type {() => void} */
  let entered = () => { throw new Error('Uninitialized entry gate'); };
  const ready = new Promise((resolve) => { entered = () => resolve(undefined); });
  const gate = new Promise((resolve) => { release = () => resolve(undefined); });
  const file = new File(['prepared gallery'], 'gallery.jpeg', { type: 'image/jpeg' });
  const readBuffer = file.arrayBuffer.bind(file);
  file.arrayBuffer = async () => { entered(); await gate; return readBuffer(); };
  return { file, ready, release };
}

/** @param {ReturnType<typeof gatedFile>} gate @param {Promise<unknown>} mutation */
async function waitForPreparation(gate, mutation) {
  await Promise.race([gate.ready, mutation.then(() => assert.fail('Mutation ended before buffer preparation'))]);
}

/** @param {unknown} response @param {number} status */
function failure(response, status) {
  const result = record(response);
  assert.equal(result.status, status);
  return record(result.data);
}

/** @param {unknown} response */
function savedItem(response) {
  const result = record(response);
  assert.ok(result.itemStatus === 'success' || result.itemStatus === 'warning', JSON.stringify(result));
}

test('bounded Local document revisions, uploads and reference interleavings', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-local-concurrency-'));
  const originalCwd = process.cwd();
  const previousStudio = process.env.ATELIER_STUDIO;
  const previousMode = process.env.ATELIER_STUDIO_MODE;
  /** @type {import('vite').ViteDevServer | undefined} */
  let server;
  const registryPath = path.join(root, 'config/signal-clouds.yaml');
  const itemDirectory = path.join(root, 'content/items');
  const imageDirectory = path.join(root, 'static/images/items');
  /** @param {string} [id] */
  const itemPath = (id = 'item') => path.join(itemDirectory, `${id}.yaml`);
  /** @param {string} filename */
  const revision = (filename) => authoringRevision(fs.readFileSync(filename));
  /** @param {string} filename */
  const read = (filename) => record(parse(fs.readFileSync(filename, 'utf8')));
  /** @param {Record<string, unknown>} [fields] @param {string} [id] */
  const seed = (fields = {}, id = 'item') => fs.writeFileSync(itemPath(id), stringify({
    ...buildNewItemRecord(id, 'Original title'),
    image_file: `/images/items/${id}.png`, image_alt: 'Original alt',
    client_fields: { keep: true }, ...fields
  }));
  const reset = () => {
    for (const directory of [itemDirectory, imageDirectory, path.join(root, 'content/collections')]) {
      fs.rmSync(directory, { recursive: true, force: true });
      fs.mkdirSync(directory, { recursive: true });
    }
    fs.writeFileSync(registryPath, stringify({ signal_clouds: definitions }));
    fs.writeFileSync(path.join(imageDirectory, 'item.png'), 'original cover');
    fs.writeFileSync(path.join(imageDirectory, 'item-gallery.jpg'), 'original gallery');
    seed();
  };
  /** Compare exact YAML/asset bytes and membership, including creation failures. */
  const snapshot = () => {
    /** @type {Record<string, Buffer>} */
    const result = { 'config/signal-clouds.yaml': fs.readFileSync(registryPath) };
    for (const directory of [itemDirectory, imageDirectory]) {
      for (const name of fs.readdirSync(directory).sort()) {
        const filename = path.join(directory, name);
        result[path.relative(root, filename)] = fs.readFileSync(filename);
      }
    }
    return result;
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
      configFile: false, root, cacheDir: path.join(root, '.vite-local-concurrency'),
      resolve: { alias: { '$lib': path.join(root, 'src/lib'), '$app/environment': path.join(root, 'environment.js') } },
      optimizeDeps: { noDiscovery: true, include: [] }, ssr: { optimizeDeps: { noDiscovery: true, include: [] } },
      server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error'
    });
    const edit = routeModule(await server.ssrLoadModule('/src/routes/studio/items/[id]/+page.server.js'));
    const create = routeModule(await server.ssrLoadModule('/src/routes/studio/items/new/+page.server.js'));
    const clouds = routeModule(await server.ssrLoadModule('/src/routes/studio/signal-clouds/+page.server.js'));
    const ioModule = record(await server.ssrLoadModule('/src/lib/server/studio-io.js'));
    for (const name of ['writeItemSortOrders', 'writeItemRecord', 'writeSignalCloudRecords']) {
      assert.equal(typeof ioModule[name], 'function');
    }
    const io = /** @type {StudioIO} */ (ioModule);

    await t.test('form loads return the revision of the same document bytes', () => {
      reset();
      seed({ signal_clouds: ['disabled'], title: 'Loaded title' });
      const loaded = record(edit.load({ params: { id: 'item' } }).itemForm);
      assert.equal(loaded.title, 'Loaded title');
      assert.deepEqual(record(loaded.signalCloudState).ids, ['disabled']);
      assert.equal(loaded.authoring_revision, revision(itemPath()));
      const registry = clouds.load({ params: { id: '' } });
      assert.equal(registry.authoring_revision, revision(registryPath));
      assert.equal(record(/** @type {unknown[]} */ (registry.clouds)[1]).enabled, false);
    });

    await t.test('current Item edit succeeds; stale edit/delete preserve all bytes and raw form controls', async () => {
      reset();
      const old = revision(itemPath());
      savedItem(await invoke(edit, 'saveItem', associate(itemForm(old), ['disabled'])));
      assert.equal(read(itemPath()).title, 'Submitted title');
      assert.deepEqual(read(itemPath()).signal_clouds, ['disabled']);
      assert.deepEqual(read(itemPath()).client_fields, { keep: true });
      const data = uploads(associate(itemForm(old, '  Stale title  '), ['first']));
      data.set('meta_labels', 'Raw label'); data.set('meta_values', ' Raw value ');
      data.set('relation_types', ' raw '); data.set('relation_targets', 'raw-target');
      data.set('relation_labels', ' raw label ');
      data.set('external_cta_label', ' Raw CTA '); data.set('external_cta_href', 'https://example.test/');
      const before = snapshot();
      const stale = failure(await invoke(edit, 'saveItem', data), 409);
      const state = record(stale.itemForm);
      assert.equal(stale.requiresReload, true);
      assert.equal(state.title, '  Stale title  ');
      assert.equal(state.subtitle, 'Submitted subtitle');
      assert.equal(state.description, 'Submitted description');
      assert.equal(state.notice, 'Submitted notice');
      assert.equal(state.status, 'draft');
      assert.equal(state.price_mode, 'hidden');
      assert.equal(state.external_cta_label, ' Raw CTA ');
      assert.equal(state.external_cta_href, 'https://example.test/');
      assert.equal(state.gallery_upload_alt, 'New gallery alt');
      assert.equal(state.gallery_upload_role, 'detail');
      assert.deepEqual(state.galleryRows, [{ file: '/images/items/item.png', alt: 'Submitted cover alt', role: 'cover' }]);
      assert.deepEqual(state.metaRows, [{ label: 'Raw label', value: ' Raw value ' }]);
      assert.deepEqual(state.relationRows, [{ type: ' raw ', target: 'raw-target', label: ' raw label ' }]);
      assert.deepEqual(record(state.signalCloudState).ids, ['first']);
      assert.equal(state.authoring_revision, old);
      assert.notEqual(state.authoring_revision, revision(itemPath()));
      assert.match(String(stale.itemMessage), /reload|ricarica/i);
      assert.match(String(stale.itemMessage), /files|file/i);
      assert.deepEqual(snapshot(), before);
      const deleted = failure(await invoke(edit, 'deleteItem', itemForm(old)), 409);
      assert.equal(deleted.authoring_revision, old);
      assert.equal(deleted.requiresReload, true);
      assert.deepEqual(snapshot(), before);
    });

    await t.test('current deletion removes YAML and existing cover variants together, retaining gallery semantics', async () => {
      reset();
      fs.writeFileSync(path.join(imageDirectory, 'item.webp'), 'old webp');
      await assert.rejects(invoke(edit, 'deleteItem', itemForm(revision(itemPath()))), (error) => record(error).status === 303);
      assert.equal(fs.existsSync(itemPath()), false);
      assert.equal(fs.existsSync(path.join(imageDirectory, 'item.png')), false);
      assert.equal(fs.existsSync(path.join(imageDirectory, 'item.webp')), false);
      assert.equal(fs.readFileSync(path.join(imageDirectory, 'item-gallery.jpg'), 'utf8'), 'original gallery');
    });

    await t.test('current Cloud save/remove succeed; stale save/remove preserve raw editorial state and old revision', async () => {
      reset();
      const old = revision(registryPath);
      const saved = record(await invoke(clouds, 'saveSignalClouds', cloudForm(old)));
      assert.ok(saved.cloudStatus === 'success' || saved.cloudStatus === 'warning');
      assert.equal(record(/** @type {unknown[]} */ (read(registryPath).signal_clouds)[0]).question, 'Submitted First?');
      for (const action of ['saveSignalClouds', 'removeCloud']) {
        const data = cloudForm(old);
        data.set('cloud_0_question', ' Stale question? ');
        data.set('cloud_0_faq_order', 'invalid order');
        data.set('cloud_id', 'first');
        const before = snapshot();
        const result = failure(await invoke(clouds, action, data), 409);
        assert.equal(result.authoring_revision, old);
        assert.notEqual(result.authoring_revision, revision(registryPath));
        assert.equal(result.requiresReload, true);
        const rows = /** @type {unknown[]} */ (result.clouds);
        const row = record(rows[0]);
        assert.equal(row.id, 'first');
        assert.equal(row.question, ' Stale question? ');
        assert.equal(row.hint, 'Hint 0');
        assert.equal(row.enabled, true);
        assert.deepEqual(row.options, [{ id: 'yes', label: 'Submitted Yes' }]);
        assert.deepEqual(row.faq, { visible: false, answer: 'Submitted answer', group: 'Submitted group', order: 'invalid order' });
        assert.deepEqual(snapshot(), before);
      }
      const remove = cloudForm(revision(registryPath)); remove.set('cloud_id', 'first');
      const removed = record(await invoke(clouds, 'removeCloud', remove));
      assert.ok(removed.cloudStatus === 'success' || removed.cloudStatus === 'warning');
      assert.deepEqual((/** @type {Record<string, unknown>[]} */ (read(registryPath).signal_clouds)).map((row) => row.id), ['disabled']);
    });

    await t.test('all revision-bound actions reject missing, repeated, file-valued and malformed tokens', async () => {
      /** @type {Array<Array<string | File>>} */
      const tokens = [[], [''], ['sha256:bad'], [' sha256:' + 'a'.repeat(64)],
        ['changeset-sha256:' + 'a'.repeat(64)], [new File(['bad'], 'revision.txt')]];
      for (const action of ['saveItem', 'deleteItem', 'saveSignalClouds', 'removeCloud']) {
        reset();
        const route = action.endsWith('Item') ? edit : clouds;
        const valid = revision(action.endsWith('Item') ? itemPath() : registryPath);
        for (const values of [...tokens, [valid, valid]]) {
          const data = action.endsWith('Item') ? uploads(itemForm()) : cloudForm();
          for (const token of values) data.append('authoring_revision', token);
          data.set('cloud_id', 'first');
          const before = snapshot();
          const result = failure(await invoke(route, action, data), 400);
          assert.equal(result.requiresReload, true);
          assert.deepEqual(snapshot(), before);
        }
      }
    });

    await t.test('stale tokens remain conflicts when current Item/registry YAML is malformed or missing', async () => {
      reset();
      const oldItem = revision(itemPath());
      const oldClouds = revision(registryPath);
      fs.writeFileSync(itemPath(), 'title: [');
      fs.writeFileSync(registryPath, 'signal_clouds: [');
      for (const action of ['saveItem', 'deleteItem']) {
        failure(await invoke(edit, action, itemForm(oldItem)), 409);
      }
      for (const action of ['saveSignalClouds', 'removeCloud']) {
        failure(await invoke(clouds, action, cloudForm(oldClouds)), 409);
      }
      fs.unlinkSync(itemPath());
      fs.unlinkSync(registryPath);
      failure(await invoke(edit, 'saveItem', itemForm(oldItem)), 409);
      failure(await invoke(clouds, 'saveSignalClouds', cloudForm(oldClouds)), 409);
    });

    await t.test('competing Item and Cloud saves from one form revision admit only the first', async () => {
      for (const cloud of [false, true]) {
        reset();
        const old = revision(cloud ? registryPath : itemPath());
        const route = cloud ? clouds : edit;
        const action = cloud ? 'saveSignalClouds' : 'saveItem';
        const first = cloud ? cloudForm(old) : itemForm(old, 'Winner');
        const second = cloud ? cloudForm(old) : itemForm(old, 'Loser');
        if (cloud) second.set('cloud_0_question', 'Loser');
        const results = await Promise.all([invoke(route, action, first), invoke(route, action, second)]);
        const winner = record(results[0]);
        assert.ok(cloud ? winner.cloudStatus !== 'error' : winner.itemStatus !== 'error');
        failure(results[1], 409);
        assert.equal(cloud ? record(/** @type {unknown[]} */ (read(registryPath).signal_clouds)[0]).question
          : read(itemPath()).title, cloud ? 'Submitted First?' : 'Winner');
      }
    });

    await t.test('concurrent creation of one Item enforces absence after buffer preparation', async () => {
      reset();
      fs.unlinkSync(itemPath());
      const gate = gatedFile();
      const loser = uploads(itemForm(undefined, 'Losing creation'));
      loser.set('gallery_upload', gate.file);
      const pending = invoke(create, 'createItem', loser);
      await waitForPreparation(gate, pending);
      try {
        const winner = itemForm(undefined, 'Winning creation');
        const outcome = await invoke(create, 'createItem', winner).catch((error) => {
          assert.equal(record(error).status, 303); return error;
        });
        assert.ok(outcome);
        const before = snapshot();
        gate.release();
        const rejected = failure(await pending, 409);
        assert.equal(record(rejected.form).title, 'Losing creation');
        assert.match(String(rejected.createMessage), /ID/);
        assert.deepEqual(snapshot(), before);
        assert.equal(read(itemPath()).title, 'Winning creation');
      } finally { gate.release(); }
    });

    await t.test('an Item changed during preparation rejects cover/gallery writes and keeps prepared form state', async () => {
      reset();
      const old = revision(itemPath());
      const gate = gatedFile();
      const data = uploads(associate(itemForm(old, 'Losing edit'), ['disabled']));
      data.set('gallery_upload', gate.file);
      const pending = invoke(edit, 'saveItem', data);
      await waitForPreparation(gate, pending);
      try {
        savedItem(await invoke(edit, 'saveItem', itemForm(old, 'Winning edit')));
        const before = snapshot();
        gate.release();
        const result = failure(await pending, 409);
        assert.equal(record(result.itemForm).title, 'Losing edit');
        assert.equal(record(result.itemForm).authoring_revision, old);
        assert.deepEqual(snapshot(), before);
      } finally { gate.release(); }
    });

    await t.test('both upload controls are validated before any buffers or persistent writes', async () => {
      for (const badCover of [false, true]) {
        reset();
        const data = uploads(itemForm(revision(itemPath())));
        const cover = data.get('image_upload'); assert.ok(cover instanceof File);
        cover.arrayBuffer = async () => { assert.fail('Read cover before validating gallery'); };
        data.set(badCover ? 'image_upload' : 'gallery_upload', new File(['bad'], 'invalid.gif'));
        const before = snapshot();
        failure(await invoke(edit, 'saveItem', data), 400);
        assert.deepEqual(snapshot(), before);
      }
    });

    await t.test('buffer failure after valid cover preparation preserves YAML and asset bytes', async () => {
      reset();
      const data = uploads(itemForm(revision(itemPath())));
      const gallery = data.get('gallery_upload'); assert.ok(gallery instanceof File);
      gallery.arrayBuffer = async () => { throw new Error('Cannot read gallery buffer'); };
      const before = snapshot();
      failure(await invoke(edit, 'saveItem', data), 400);
      assert.deepEqual(snapshot(), before);
    });

    await t.test('Cloud removal during Item creation/edit preparation rejects dangling associations, including a disabled Cloud', async () => {
      /** @type {Array<[boolean, string]>} */
      const cases = [[false, 'first'], [false, 'disabled'], [true, 'disabled']];
      for (const [creating, id] of cases) {
        reset();
        if (creating) fs.unlinkSync(itemPath());
        const gate = gatedFile();
        const data = uploads(associate(itemForm(creating ? undefined : revision(itemPath())), [id]));
        data.set('gallery_upload', gate.file);
        const pending = invoke(creating ? create : edit, creating ? 'createItem' : 'saveItem', data);
        await waitForPreparation(gate, pending);
        try {
          const remove = cloudForm(revision(registryPath)); remove.set('cloud_id', id);
          const removed = record(await invoke(clouds, 'removeCloud', remove));
          assert.notEqual(removed.cloudStatus, 'error');
          const before = snapshot();
          gate.release();
          const rejected = failure(await pending, 400);
          assert.match(String(rejected[creating ? 'createMessage' : 'itemMessage']), new RegExp(id));
          assert.deepEqual(record(record(rejected[creating ? 'form' : 'itemForm']).signalCloudState).ids, [id]);
          assert.deepEqual(snapshot(), before);
        } finally { gate.release(); }
      }
    });

    await t.test('Cloud deletion rescans Item membership after FormData suspension and blocks a new draft association', async () => {
      reset();
      const old = revision(registryPath);
      /** @type {() => void} */
      let release = () => { throw new Error('Uninitialized form gate'); };
      /** @type {() => void} */
      let entered = () => { throw new Error('Uninitialized form entry'); };
      const ready = new Promise((resolve) => { entered = () => resolve(undefined); });
      const gate = new Promise((resolve) => { release = () => resolve(undefined); });
      const data = cloudForm(old); data.set('cloud_id', 'disabled');
      const request = new Request('http://localhost/studio/signal-clouds', { method: 'POST' });
      request.formData = async () => { entered(); await gate; return data; };
      const pending = clouds.actions.removeCloud({ params: { id: '' }, request });
      await ready;
      try {
        const createData = associate(itemForm(undefined, 'New draft'), ['disabled']);
        createData.set('id', 'new-draft');
        await invoke(create, 'createItem', createData).catch((error) => { assert.equal(record(error).status, 303); });
        assert.deepEqual(read(itemPath('new-draft')).signal_clouds, ['disabled']);
        const before = snapshot();
        release();
        const result = failure(await pending, 400);
        assert.match(String(result.cloudMessage), /content\/items\/new-draft.yaml/);
        assert.deepEqual(snapshot(), before);
      } finally { release(); }
    });

    await t.test('gallery filenames are allocated after preparation against the current filesystem', async () => {
      reset();
      const gate = gatedFile();
      const data = uploads(itemForm(revision(itemPath())));
      data.set('gallery_upload', gate.file);
      const pending = invoke(edit, 'saveItem', data);
      await waitForPreparation(gate, pending);
      try {
        // A preexisting import occupies the next candidate while buffers are
        // pending. This tests allocation freshness, not external-writer atomicity.
        const occupied = path.join(imageDirectory, 'item-gallery-2.jpg');
        fs.writeFileSync(occupied, 'preserve imported bytes');
        gate.release();
        savedItem(await pending);
        assert.equal(fs.readFileSync(occupied, 'utf8'), 'preserve imported bytes');
        assert.equal(fs.readFileSync(path.join(imageDirectory, 'item-gallery-3.jpg'), 'utf8'), 'prepared gallery');
        assert.equal(fs.readFileSync(path.join(imageDirectory, 'item.png'), 'utf8'), 'new cover');
        const saved = read(itemPath());
        assert.equal(saved.image_file, '/images/items/item.png');
        assert.equal(saved.image_alt, 'Submitted cover alt');
        assert.deepEqual(saved.images, [
          { file: '/images/items/item.png', alt: 'Submitted cover alt', role: 'cover' },
          { file: '/images/items/item-gallery-3.jpg', alt: 'New gallery alt', role: 'detail' }
        ]);
      } finally { gate.release(); }
    });

    await t.test('legacy omission with a valid revision preserves disabled/empty/inherited associations', async () => {
      for (const fields of [{}, { signal_clouds: [] }, { signal_clouds: ['disabled'] }]) {
        reset(); seed(fields);
        savedItem(await invoke(edit, 'saveItem', itemForm(revision(itemPath()))));
        const saved = read(itemPath());
        assert.equal(Object.hasOwn(saved, 'signal_clouds'), Object.hasOwn(fields, 'signal_clouds'));
        assert.deepEqual(saved.signal_clouds, record(fields).signal_clouds);
      }
    });

    await t.test('sorting preserves current associations and invalidates earlier edit/delete revisions', async () => {
      reset(); seed({ signal_clouds: ['disabled'] });
      const old = revision(itemPath());
      io.writeItemSortOrders(['item'], 'en');
      assert.deepEqual(read(itemPath()).signal_clouds, ['disabled']);
      assert.equal(read(itemPath()).sort_order, 10);
      const before = snapshot();
      for (const action of ['saveItem', 'deleteItem']) failure(await invoke(edit, action, itemForm(old)), 409);
      assert.deepEqual(snapshot(), before);
    });

    await t.test('shared write boundaries reject omitted revisions and collisions without assets changing', () => {
      reset();
      const before = snapshot();
      // Deliberately malformed JS callers cannot treat undefined as an opt-out.
      assert.throws(() => Reflect.apply(io.writeItemRecord, io, ['item', read(itemPath())]), /revision|revisione/i);
      assert.throws(() => Reflect.apply(io.writeSignalCloudRecords, io, [definitions, 'en']), /revision/i);
      assert.throws(() => io.writeItemRecord('item', read(itemPath()), null), (error) =>
        error instanceof Error && error.name === 'AuthoringRevisionConflictError');
      assert.deepEqual(snapshot(), before);
    });

    await t.test('Visitor, Hosted, Demo and invalid modes retain denial before FormData reads', async () => {
      reset();
      for (const mode of ['visitor', 'hosted', 'demo', 'invalid']) {
        delete process.env.ATELIER_STUDIO;
        if (mode === 'visitor') delete process.env.ATELIER_STUDIO_MODE;
        else process.env.ATELIER_STUDIO_MODE = mode;
        const before = snapshot();
        for (const route of [edit, create, clouds]) {
          assert.throws(() => route.load({ params: { id: 'item' } }), (error) => record(error).status === 404);
          for (const action of Object.values(route.actions)) {
            const request = new Request('http://localhost/studio', { method: 'POST' });
            request.formData = async () => { assert.fail('Denied action read FormData'); };
            await assert.rejects(action({ params: { id: 'item' }, request }), (error) => record(error).status === 404);
          }
        }
        assert.deepEqual(snapshot(), before);
      }
    });

    await t.test('conflict guidance is localized in EN/IT with reconciliation and file reselection instructions', () => {
      for (const locale of ['en', 'it']) {
        for (const key of ['authoringRevisionConflict', 'authoringRevisionRequired', 'authoringCreationConflict']) {
          const text = translate(`server.${key}`, locale);
          assert.match(text, /reload|ricarica/i);
          assert.match(text, /files|file/i);
          assert.notEqual(text, `server.${key}`);
        }
      }
    });
  } finally {
    await server?.close();
    process.chdir(originalCwd);
    if (previousStudio === undefined) delete process.env.ATELIER_STUDIO;
    else process.env.ATELIER_STUDIO = previousStudio;
    if (previousMode === undefined) delete process.env.ATELIER_STUDIO_MODE;
    else process.env.ATELIER_STUDIO_MODE = previousMode;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
