import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveItemSignalClouds } from './item-signal-clouds.js';
import {
  parseAndValidateStudioItemSignalClouds,
  withStudioItemSignalClouds
} from './studio-item-signal-clouds.js';

const registry = Object.freeze([
  Object.freeze({ id: 'alpha', enabled: true }),
  Object.freeze({ id: 'beta', enabled: false }),
  Object.freeze({ id: ' Gamma ' })
]);

/** @param {string} mode @param {string[]} [ids] */
function cloudForm(mode, ids = []) {
  const form = new FormData();
  form.append('signal_clouds_mode', mode);
  for (const id of ids) form.append('signal_cloud_ids', id);
  return form;
}

/** @param {FormData} form @param {string} code */
function rejects(form, code) {
  const result = parseAndValidateStudioItemSignalClouds(form, registry);
  assert.equal(result.ok, false);
  assert.equal(result.intent, null);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === code));
  assert.throws(() => withStudioItemSignalClouds({ title: 'Unchanged' }, result), /invalid Signal Cloud/);
  return result;
}

test('all editorial modes preserve absent versus explicit empty YAML semantics', () => {
  const item = { id: 'item-a', title: 'Title', signal_clouds: ['alpha'] };
  const inherit = parseAndValidateStudioItemSignalClouds(cloudForm('inherit'), registry);
  const none = parseAndValidateStudioItemSignalClouds(cloudForm('none'), registry);
  const custom = parseAndValidateStudioItemSignalClouds(cloudForm('custom', ['Gamma', 'alpha']), registry);
  assert.deepEqual(inherit.intent, { submitted: true, mode: 'inherit' });
  assert.deepEqual(none.intent, { submitted: true, mode: 'none' });
  assert.deepEqual(custom.intent, { submitted: true, mode: 'custom', ids: ['Gamma', 'alpha'] });
  const inherited = withStudioItemSignalClouds(item, inherit);
  assert.equal(Object.hasOwn(inherited, 'signal_clouds'), false);
  const empty = withStudioItemSignalClouds(item, none);
  assert.equal(Object.hasOwn(empty, 'signal_clouds'), true);
  assert.deepEqual(empty.signal_clouds, []);
  assert.deepEqual(withStudioItemSignalClouds(item, custom).signal_clouds, ['Gamma', 'alpha']);
  assert.deepEqual(resolveItemSignalClouds(inherited, registry).clouds.map((cloud) => cloud.id), ['alpha', ' Gamma ']);
  assert.deepEqual(resolveItemSignalClouds(empty, registry).clouds, []);
});

test('legacy create inherits and omitted edit groups preserve exact existing properties', () => {
  const form = new FormData();
  form.append('title', 'Legacy form');
  const result = parseAndValidateStudioItemSignalClouds(form, registry);
  assert.deepEqual(result.intent, { submitted: false });
  assert.deepEqual(result.state, { submitted: false, modeValues: [], ids: [] });
  const fresh = withStudioItemSignalClouds({ id: 'new' }, result);
  assert.equal(Object.hasOwn(fresh, 'signal_clouds'), false);
  // Legacy omission does not validate, materialize or repair persisted values.
  for (const value of [[], [' beta ', 'alpha'], null, undefined, 'legacy', { invalid: true }]) {
    const item = { id: 'old', signal_clouds: value };
    const next = withStudioItemSignalClouds(item, result);
    assert.equal(Object.hasOwn(next, 'signal_clouds'), true);
    assert.strictEqual(next.signal_clouds, value);
    assert.notStrictEqual(next, item);
  }
});

test('custom retains order and disabled IDs, normalizing only surrounding whitespace', () => {
  const result = parseAndValidateStudioItemSignalClouds(cloudForm('custom', [' beta ', ' Gamma ', 'alpha']), registry);
  assert.equal(result.ok, true);
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(withStudioItemSignalClouds({}, result).signal_clouds, ['beta', 'Gamma', 'alpha']);
  assert.deepEqual(result.state.ids, [' beta ', ' Gamma ', 'alpha']);
  const disabledOnly = parseAndValidateStudioItemSignalClouds(cloudForm('custom', ['beta']), registry);
  assert.equal(disabledOnly.ok, true);
  assert.deepEqual(withStudioItemSignalClouds({}, disabledOnly).signal_clouds, ['beta']);
  rejects(cloudForm('custom', ['gamma']), 'reference-unknown');
});

test('successful HTML controls need no selection sentinel for inherit or none', () => {
  for (const mode of ['inherit', 'none']) {
    const form = cloudForm(mode);
    assert.deepEqual(form.getAll('signal_cloud_ids'), []);
    assert.equal(parseAndValidateStudioItemSignalClouds(form, registry).ok, true);
    rejects(cloudForm(mode, ['']), 'selections-not-allowed');
    rejects(cloudForm(mode, ['alpha']), 'selections-not-allowed');
  }
  rejects(cloudForm('custom'), 'custom-empty');
  rejects(cloudForm('custom', ['']), 'reference-blank');
  rejects(cloudForm('custom', ['   ']), 'reference-blank');
});

test('rejects partial, repeated and unsupported mode controls without fallback', () => {
  const partial = new FormData();
  partial.append('signal_cloud_ids', 'alpha');
  rejects(partial, 'mode-required');
  for (const mode of ['', ' ', 'inherit ', 'CUSTOM', 'other']) {
    rejects(cloudForm(mode), 'mode-unsupported');
  }
  for (const extra of ['custom', 'none']) {
    const repeated = cloudForm('custom', ['alpha']);
    repeated.append('signal_clouds_mode', extra);
    const result = rejects(repeated, 'mode-repeated');
    assert.deepEqual(result.state.modeValues, ['custom', extra]);
  }
});

test('file controls are rejected rather than stringified or silently discarded', () => {
  const modeFile = new FormData();
  modeFile.append('signal_clouds_mode', new Blob(['custom']), 'mode.txt');
  const badMode = rejects(modeFile, 'mode-not-string');
  assert.deepEqual(badMode.state.modeValues, [null]);
  const selectionFile = cloudForm('custom', ['alpha']);
  selectionFile.append('signal_cloud_ids', new Blob(['beta']), 'id.txt');
  const badSelection = rejects(selectionFile, 'reference-not-string');
  assert.equal(badSelection.diagnostics[0].index, 1);
  assert.deepEqual(badSelection.state.ids, ['alpha', null]);
  assert.deepEqual(JSON.parse(JSON.stringify(badSelection.state)), badSelection.state);
});

test('duplicate and unknown references use shared diagnostic codes and indexes', () => {
  const form = cloudForm('custom', [' alpha ', 'alpha', 'missing']);
  const result = rejects(form, 'reference-duplicate');
  assert.deepEqual(result.diagnostics, resolveItemSignalClouds({ signal_clouds: form.getAll('signal_cloud_ids') }, registry).diagnostics);
  assert.deepEqual(result.diagnostics.map(({ code, index, firstIndex }) => ({ code, index, firstIndex })), [
    { code: 'reference-duplicate', index: 1, firstIndex: 0 },
    { code: 'reference-unknown', index: 2, firstIndex: undefined }
  ]);
});

test('normalized registry ambiguity follows shared policy even for unselected disabled identities', () => {
  const ambiguous = [...registry, { id: ' beta ', enabled: false }];
  const form = cloudForm('custom', ['alpha']);
  const result = parseAndValidateStudioItemSignalClouds(form, ambiguous);
  assert.equal(result.ok, false);
  assert.deepEqual(result.diagnostics, resolveItemSignalClouds({ signal_clouds: ['alpha'] }, ambiguous).diagnostics);
  assert.equal(result.diagnostics[0].code, 'registry-identity-ambiguous');
  assert.deepEqual(result.diagnostics[0].registryIndexes, [1, 3]);
  for (const mode of ['inherit', 'none']) {
    assert.equal(parseAndValidateStudioItemSignalClouds(cloudForm(mode), ambiguous).ok, true);
  }
  assert.equal(parseAndValidateStudioItemSignalClouds(new FormData(), ambiguous).ok, true);
});

test('application preserves unrelated fields and does not mutate item, registry, form or intent', () => {
  const originalIds = Object.freeze(['alpha']);
  const meta = Object.freeze({ description: 'Keep this' });
  const item = Object.freeze({ id: 'item-a', title: 'Title', meta, signal_clouds: originalIds });
  const form = cloudForm('custom', [' beta ', 'Gamma']);
  const entries = [...form.entries()];
  const registryBefore = JSON.stringify(registry);
  const result = parseAndValidateStudioItemSignalClouds(form, registry);
  assert.ok(result.ok);
  assert.ok(result.intent.submitted && result.intent.mode === 'custom');
  Object.freeze(result.intent.ids);
  Object.freeze(result.intent);
  const next = withStudioItemSignalClouds(item, result);
  assert.deepEqual(next, { id: 'item-a', title: 'Title', meta, signal_clouds: ['beta', 'Gamma'] });
  assert.strictEqual(next.meta, meta);
  assert.strictEqual(item.signal_clouds, originalIds);
  assert.deepEqual(item.signal_clouds, ['alpha']);
  assert.notStrictEqual(next.signal_clouds, result.intent.ids);
  assert.deepEqual([...form.entries()], entries);
  assert.equal(JSON.stringify(registry), registryBefore);
  const inherited = withStudioItemSignalClouds(item, parseAndValidateStudioItemSignalClouds(cloudForm('inherit'), registry));
  assert.deepEqual(inherited, { id: 'item-a', title: 'Title', meta });
  assert.deepEqual(item.signal_clouds, ['alpha']);
});

test('rejected submissions recover raw mode and ordered selections without a writable intent', () => {
  const form = cloudForm('custom', [' beta ', 'unknown', 'alpha', ' beta ']);
  const result = rejects(form, 'reference-unknown');
  const expected = { submitted: true, modeValues: ['custom'], ids: [' beta ', 'unknown', 'alpha', ' beta '] };
  assert.deepEqual(result.state, expected);
  form.set('signal_clouds_mode', 'none');
  form.delete('signal_cloud_ids');
  assert.deepEqual(result.state, expected);
  const contradictory = rejects(cloudForm('inherit', ['alpha', 'beta']), 'selections-not-allowed');
  assert.deepEqual(contradictory.state, { submitted: true, modeValues: ['inherit'], ids: ['alpha', 'beta'] });
  assert.deepEqual(rejects(cloudForm('custom'), 'custom-empty').state, { submitted: true, modeValues: ['custom'], ids: [] });
});
