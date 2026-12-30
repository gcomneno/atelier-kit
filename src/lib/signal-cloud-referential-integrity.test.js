import assert from 'node:assert/strict';
import test from 'node:test';
import { identifyRemovedSignalClouds, inspectSignalCloudDeletionReferences } from './signal-cloud-referential-integrity.js';

const registry = [{ id: ' First ', enabled: false }, { id: 'first' }, { id: 'other' }];

test('removed identities use trim-only case-sensitive normalization, independent of enabled state', () => {
  assert.deepEqual(identifyRemovedSignalClouds(registry, [{ id: 'First' }, { id: 'first', enabled: false }]),
    { removedIds: ['other'], diagnostics: [] });
  assert.deepEqual(identifyRemovedSignalClouds(registry, [{ id: 'first' }]),
    { removedIds: ['First', 'other'], diagnostics: [] });
  assert.deepEqual(identifyRemovedSignalClouds([{ id: ' x ', enabled: false }], [{ id: 'x', enabled: true }]),
    { removedIds: [], diagnostics: [] });
});

test('all explicit references pin IDs, including disabled definitions and non-public Items', () => {
  const result = inspectSignalCloudDeletionReferences(['First', 'other'], registry, [
    { source: 'content/items/different-file.yaml', item: { id: 'editorial-id', status: 'draft', signal_clouds: [' First ', 'other'] } },
    { source: 'content/items/hidden.yaml', item: { public: false, enabled: false, signal_clouds: ['First'] } },
    { source: 'content/items/lowercase.yaml', item: { signal_clouds: ['first'] } }
  ]);
  assert.deepEqual(result, { diagnostics: [], references: [
    { source: 'content/items/different-file.yaml', cloudId: 'First' },
    { source: 'content/items/different-file.yaml', cloudId: 'other' },
    { source: 'content/items/hidden.yaml', cloudId: 'First' }
  ] });
});

test('inheritance, explicit empty and unreferenced deletion pin nothing', () => {
  assert.deepEqual(inspectSignalCloudDeletionReferences(['First'], registry, [
    { source: 'inherit.yaml', item: {} },
    { source: 'empty.yaml', item: { signal_clouds: [] } },
    { source: 'other.yaml', item: { signal_clouds: ['other'] } }
  ]), { references: [], diagnostics: [] });
});

test('malformed associations delegate to the shared resolver and fail closed only for deletion', () => {
  for (const signal_clouds of [null, 'First', {}, [['First']], [false], [' '], ['missing'], ['First', ' First '], Array(1)]) {
    const sources = [{ source: 'invalid.yaml', item: { signal_clouds } }];
    assert.ok(inspectSignalCloudDeletionReferences(['other'], registry, sources).diagnostics.length > 0);
    assert.deepEqual(inspectSignalCloudDeletionReferences([], registry, sources), { references: [], diagnostics: [] });
  }
});

test('ambiguous and malformed registry reductions cannot hide unsafe deletion', () => {
  for (const [current, proposed] of [
    [[{ id: 'x' }, { id: ' x ' }], [{ id: 'x' }]],
    [[{ id: 'x' }, { id: ' x ' }, { id: 'other' }], [{ id: 'x' }, { id: ' x ' }]],
    [[{ id: 'x' }, { id: null }], []],
    [[{ id: 'x' }], [{ id: 1 }]],
    [[{ id: ' ' }], []]
  ]) {
    assert.ok(identifyRemovedSignalClouds(current, proposed).diagnostics.length > 0);
  }
  assert.deepEqual(identifyRemovedSignalClouds([{ id: 'x' }, { id: ' x ' }],
    [{ id: 'x', enabled: false }, { id: ' x ', question: 'Edited' }]), { removedIds: [], diagnostics: [] });
});

test('policy preserves input records and lists', () => {
  const current = Object.freeze([Object.freeze({ id: 'x', enabled: false })]);
  const item = Object.freeze({ signal_clouds: Object.freeze(['x']) });
  const sources = Object.freeze([{ source: 'frozen.yaml', item }]);
  assert.deepEqual(identifyRemovedSignalClouds(current, []), { removedIds: ['x'], diagnostics: [] });
  assert.deepEqual(inspectSignalCloudDeletionReferences(['x'], current, sources).references,
    [{ source: 'frozen.yaml', cloudId: 'x' }]);
});
