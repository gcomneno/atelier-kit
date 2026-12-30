import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveItemSignalClouds } from './item-signal-clouds.js';

const registry = [
  { id: 'first', enabled: true },
  { id: 'disabled', enabled: false },
  { id: 'last' }
];

/**
 * @param {unknown} value
 * @param {ReadonlyArray<unknown>} [clouds]
 */
function resolve(value, clouds = registry) {
  return resolveItemSignalClouds({ signal_clouds: value }, clouds);
}

/**
 * @param {{clouds: Record<string, unknown>[], diagnostics: import('./item-signal-clouds.js').ItemSignalCloudDiagnostic[]}} result
 * @param {Array<Pick<import('./item-signal-clouds.js').ItemSignalCloudDiagnostic, 'code' | 'index'>>} diagnostics
 */
function assertInvalid(result, diagnostics) {
  assert.deepEqual(result.clouds, []);
  assert.deepEqual(result.diagnostics.map(({ code, index }) => ({ code, index })), diagnostics);
  assert.ok(result.diagnostics.every(({ message }) => typeof message === 'string' && message.length > 0));
}

test('absent property inherits while explicitly present undefined is invalid', () => {
  assert.deepEqual(resolveItemSignalClouds({}, registry), {
    clouds: [registry[0], registry[2]], diagnostics: []
  });
  assertInvalid(resolve(undefined), [{ code: 'signal-clouds-not-array', index: undefined }]);
  assert.equal(Object.hasOwn(resolve(undefined).diagnostics[0], 'index'), false);
});

test('inheritance preserves registry order and legacy availability, ignoring FAQ eligibility', () => {
  const clouds = [
    { id: 'z', faq: { visible: false } },
    { id: 'off', enabled: false, faq: { visible: true } },
    { id: 'a', enabled: true },
    ...[undefined, null, 0, '', 'false'].map((enabled, index) => ({ id: `other-${index}`, enabled }))
  ];
  assert.deepEqual(resolveItemSignalClouds({}, clouds), {
    clouds: clouds.filter((cloud) => cloud.enabled !== false), diagnostics: []
  });
  assert.deepEqual(resolve(clouds.filter((cloud) => cloud.enabled !== false).map(({ id }) => id), clouds),
    resolveItemSignalClouds({}, clouds));
});

test('explicit empty array selects no clouds even with ambiguous registry identities', () => {
  assert.deepEqual(resolve([]), { clouds: [], diagnostics: [] });
  assert.deepEqual(resolve([], [{ id: 'a' }, { id: ' a ' }]), { clouds: [], diagnostics: [] });
});

test('explicit selection normalizes whitespace and preserves declared order and definitions', () => {
  const clouds = [{ id: ' first ', question: 'Original question', options: [{ id: 'x' }] }, registry[2]];
  const result = resolve([' last\t', '\n first '], clouds);
  assert.deepEqual(result, { clouds: [clouds[1], clouds[0]], diagnostics: [] });
  assert.equal(result.clouds[1], clouds[0]);
});

test('independent items can share definitions without sharing association order or result arrays', () => {
  const a = resolve(['last', 'first']);
  const b = resolve(['first']);
  assert.deepEqual(a.clouds, [registry[2], registry[0]]);
  assert.deepEqual(b.clouds, [registry[0]]);
  assert.equal(a.clouds[1], b.clouds[0]);
  a.clouds.pop();
  assert.deepEqual(b.clouds, [registry[0]]);
  assert.deepEqual(resolve(['first']), b);
});

test('disabled references validate successfully and are filtered only from the effective list', () => {
  assert.deepEqual(resolve(['disabled']), { clouds: [], diagnostics: [] });
  assert.deepEqual(resolve(['last', 'disabled', 'first']), {
    clouds: [registry[2], registry[0]], diagnostics: []
  });
});

test('disabling and reactivating a definition needs no association changes', () => {
  const item = { signal_clouds: ['last', 'first'] };
  const disabled = registry.map((cloud) => cloud.id === 'last' ? { ...cloud, enabled: false } : cloud);
  assert.deepEqual(resolveItemSignalClouds(item, disabled), { clouds: [registry[0]], diagnostics: [] });
  const active = disabled.map((cloud) => cloud.id === 'last' ? { ...cloud, enabled: true } : cloud);
  assert.deepEqual(resolveItemSignalClouds(item, active), { clouds: [active[2], active[0]], diagnostics: [] });
  assert.deepEqual(item.signal_clouds, ['last', 'first']);
});

test('rejects every malformed whole-property category without inheritance', () => {
  for (const value of [undefined, null, 'first', '', 0, NaN, true, false, {}, { id: 'first' }, () => {}, Symbol('first'), 1n]) {
    assertInvalid(resolve(value), [{ code: 'signal-clouds-not-array', index: undefined }]);
  }
});

test('rejects nested arrays and every non-string entry with its array index', () => {
  const values = [[], ['first'], null, undefined, {}, 1, true, () => {}, Symbol('first'), 1n];
  assertInvalid(resolve(values), values.map((_, index) => ({ code: 'reference-not-string', index })));
  assertInvalid(resolve(new Array(1)), [{ code: 'reference-not-string', index: 0 }]);
});

test('rejects blank strings after surrounding whitespace normalization', () => {
  assertInvalid(resolve(['', ' ', '\t\n', '\u00a0']), [0, 1, 2, 3].map((index) => ({ code: 'reference-blank', index })));
});

test('reports unknown references against the complete registry', () => {
  const result = resolve([' missing ', 'disabled']);
  assertInvalid(result, [{ code: 'reference-unknown', index: 0 }]);
  assert.equal(result.diagnostics[0].cloudId, 'missing');
});

test('mixed valid and invalid references never yield a partial or inherited effective list', () => {
  assertInvalid(resolve(['first', 'missing', 4, 'last', ' ']), [
    { code: 'reference-unknown', index: 1 },
    { code: 'reference-not-string', index: 2 },
    { code: 'reference-blank', index: 4 }
  ]);
});

test('duplicates are rejected after normalization, including disabled references', () => {
  for (const id of ['first', 'disabled']) {
    const result = resolve([id, ` ${id}\n`, id]);
    assertInvalid(result, [
      { code: 'reference-duplicate', index: 1 },
      { code: 'reference-duplicate', index: 2 }
    ]);
    assert.deepEqual(result.diagnostics.map(({ cloudId, firstIndex }) => ({ cloudId, firstIndex })), [
      { cloudId: id, firstIndex: 0 }, { cloudId: id, firstIndex: 0 }
    ]);
  }
});

test('identity is case-sensitive and introduces no slug restrictions', () => {
  const clouds = [{ id: 'Cloud' }, { id: 'cloud' }, { id: '自由 / Cloud_1.2' }];
  assert.deepEqual(resolve(['cloud', 'Cloud', ' 自由 / Cloud_1.2 '], clouds), {
    clouds: [clouds[1], clouds[0], clouds[2]], diagnostics: []
  });
  assertInvalid(resolve(['FIRST']), [{ code: 'reference-unknown', index: 0 }]);
});

test('nonempty selections reject ambiguous normalized registry identities before availability filtering', () => {
  for (const enabled of [true, false]) {
    const clouds = [{ id: 'first' }, { id: ' first ', enabled }, { id: 'last' }];
    for (const references of [['first'], ['last']]) {
      const result = resolve(references, clouds);
      assertInvalid(result, [{ code: 'registry-identity-ambiguous', index: undefined }]);
      assert.equal(result.diagnostics[0].cloudId, 'first');
      assert.deepEqual(result.diagnostics[0].registryIndexes, [0, 1]);
    }
  }
});

test('legacy inheritance does not gain registry identity validation or deduplication', () => {
  const clouds = [{ id: ' a ' }, { id: 'a' }, { id: 'a', enabled: false }, null, [], 'invalid'];
  assert.deepEqual(resolveItemSignalClouds({}, clouds), { clouds: [clouds[0], clouds[1]], diagnostics: [] });
});

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

test('does not mutate inputs on inherited, empty, selected, malformed or ambiguous paths', () => {
  const clouds = deepFreeze([
    { id: ' first ', options: [{ id: 'choice', label: 'Choice' }] },
    { id: 'disabled', enabled: false }, { id: 'last' }
  ]);
  const items = deepFreeze([{}, { signal_clouds: [] }, { signal_clouds: ['last', ' first ', 'disabled'] },
    { signal_clouds: undefined }, { signal_clouds: ['first', 'missing', ['last'], ' first '] }]);
  const ambiguous = deepFreeze([...clouds, { id: 'first' }]);
  const snapshot = structuredClone({ clouds, items, ambiguous });
  for (const item of items) {
    resolveItemSignalClouds(item, clouds);
    resolveItemSignalClouds(item, ambiguous);
  }
  assert.deepEqual({ clouds, items, ambiguous }, snapshot);
});

test('repeated resolution is deterministic with independent output containers', () => {
  for (const item of [{}, { signal_clouds: [] }, { signal_clouds: ['last', 'first'] },
    { signal_clouds: ['first', 'missing', ' first ', null] }]) {
    const first = resolveItemSignalClouds(item, registry);
    const second = resolveItemSignalClouds(item, registry);
    assert.deepEqual(first, second);
    assert.notEqual(first.clouds, second.clouds);
    assert.notEqual(first.diagnostics, second.diagnostics);
  }
});
