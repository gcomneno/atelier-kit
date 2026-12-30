import { resolveItemSignalClouds } from './item-signal-clouds.js';

/** @typedef {{ code: 'registry-identity-invalid' | 'registry-identity-ambiguous', cloudId?: string }} RegistryDeletionDiagnostic */
/** @typedef {{ source: string, item: Record<string, unknown> }} SignalCloudReferenceSource */
/** @typedef {{ source: string, cloudId: string }} SignalCloudDeletionReference */

/**
 * Count identities using exactly the shared resolver's trim-only, case-sensitive
 * identity rule. Invalid entries are counted separately, never coerced to IDs.
 * @param {ReadonlyArray<unknown>} registry
 * @returns {{ identities: Map<string, number>, invalid: number }}
 */
function identityCounts(registry) {
  /** @type {Map<string, number>} */
  const identities = new Map();
  let invalid = 0;
  for (const cloud of registry) {
    if (!cloud || typeof cloud !== 'object' || Array.isArray(cloud) ||
        !('id' in cloud) || typeof cloud.id !== 'string' || cloud.id.trim() === '') {
      invalid += 1;
      continue;
    }
    const id = cloud.id.trim();
    identities.set(id, (identities.get(id) ?? 0) + 1);
  }
  return { identities, invalid };
}

/**
 * Identify removed identities without treating enabled state or text edits as
 * deletion. A reduction in ambiguous/invalid entries cannot disguise deletion.
 * Unchanged legacy ambiguity does not require cleanup for non-deleting edits.
 * The caller must reject diagnostics before persisting, even with no removed ID.
 * @param {ReadonlyArray<unknown>} current
 * @param {ReadonlyArray<unknown>} proposed
 * @returns {{ removedIds: string[], diagnostics: RegistryDeletionDiagnostic[] }}
 */
export function identifyRemovedSignalClouds(current, proposed) {
  const before = identityCounts(current);
  const after = identityCounts(proposed);
  const removedIds = [...before.identities.keys()].filter((id) => !after.identities.has(id));
  /** @type {RegistryDeletionDiagnostic[]} */
  const diagnostics = [];
  const reducedAmbiguity = [...before.identities].some(([id, count]) =>
    count > 1 && (after.identities.get(id) ?? 0) < count);
  const deletion = removedIds.length > 0 || reducedAmbiguity || after.invalid < before.invalid;
  if (!deletion) return { removedIds, diagnostics };

  if (before.invalid > 0 || after.invalid > 0) {
    diagnostics.push({ code: 'registry-identity-invalid' });
  }
  // Delegate ambiguity policy to the shared resolver, including disabled rows.
  for (const registry of [current, proposed]) {
    const ids = [...identityCounts(registry).identities.keys()];
    for (const diagnostic of resolveItemSignalClouds({ signal_clouds: ids }, registry).diagnostics) {
      if (diagnostic.code === 'registry-identity-ambiguous' &&
          !diagnostics.some((entry) => entry.cloudId === diagnostic.cloudId)) {
        diagnostics.push({ code: diagnostic.code, cloudId: diagnostic.cloudId });
      }
    }
  }
  return { removedIds, diagnostics };
}

/**
 * Inspect canonical parsed documents against the CURRENT complete registry.
 * Resolver diagnostics block deletion; enabled/public/status fields never
 * remove explicit pins. Inheritance and explicit [] pin no identities.
 * No input is mutated and no filesystem or Visitor projection is consulted.
 * @param {ReadonlyArray<string>} removedIds
 * @param {ReadonlyArray<unknown>} current
 * @param {ReadonlyArray<SignalCloudReferenceSource>} sources
 * @returns {{ references: SignalCloudDeletionReference[], diagnostics: { source: string, issues: import('./item-signal-clouds.js').ItemSignalCloudDiagnostic[] }[] }}
 */
export function inspectSignalCloudDeletionReferences(removedIds, current, sources) {
  /** @type {SignalCloudDeletionReference[]} */
  const references = [];
  /** @type {{ source: string, issues: import('./item-signal-clouds.js').ItemSignalCloudDiagnostic[] }[]} */
  const diagnostics = [];
  if (removedIds.length === 0) return { references, diagnostics };
  const removed = new Set(removedIds);
  for (const { source, item } of sources) {
    const resolution = resolveItemSignalClouds(item, current);
    if (resolution.diagnostics.length > 0) {
      diagnostics.push({ source, issues: resolution.diagnostics });
    }
    if (!Object.prototype.hasOwnProperty.call(item, 'signal_clouds') ||
        !Array.isArray(item.signal_clouds)) continue;
    for (const reference of item.signal_clouds) {
      if (typeof reference === 'string' && removed.has(reference.trim())) {
        references.push({ source, cloudId: reference.trim() });
      }
    }
  }
  return { references, diagnostics };
}
