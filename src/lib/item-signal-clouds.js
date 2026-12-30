/**
 * @typedef {{ code: 'signal-clouds-not-array' | 'reference-not-string' | 'reference-blank' | 'reference-unknown' | 'reference-duplicate' | 'registry-identity-ambiguous', message: string, index?: number, cloudId?: string, firstIndex?: number, registryIndexes?: number[] }} ItemSignalCloudDiagnostic
 */

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Resolve an item's own signal_clouds property against the complete registry.
 * Absent inherits; [] selects none. Any diagnostic makes clouds empty.
 * Nonempty selections reject ambiguous registry IDs, including disabled ones.
 * Returns original definitions in a new array; structural validation and runtime
 * projection remain the caller's responsibility. Does not read or alter FAQ policy.
 *
 * @param {{ signal_clouds?: unknown }} item
 * @param {ReadonlyArray<unknown>} registry
 * @returns {{ clouds: Record<string, unknown>[], diagnostics: ItemSignalCloudDiagnostic[] }}
 */
export function resolveItemSignalClouds(item, registry) {
  if (!Object.prototype.hasOwnProperty.call(item, 'signal_clouds')) {
    return {
      clouds: registry.filter(isRecord).filter((cloud) => cloud.enabled !== false),
      diagnostics: []
    };
  }

  const references = item.signal_clouds;
  if (!Array.isArray(references)) {
    return {
      clouds: [],
      diagnostics: [{ code: 'signal-clouds-not-array', message: 'signal_clouds must be an array.' }]
    };
  }
  if (references.length === 0) return { clouds: [], diagnostics: [] };

  /** @type {Map<string, { cloud: Record<string, unknown>, indexes: number[] }>} */
  const identities = new Map();
  registry.forEach((cloud, index) => {
    if (!isRecord(cloud) || typeof cloud.id !== 'string' || cloud.id.trim() === '') return;
    const id = cloud.id.trim();
    const existing = identities.get(id);
    if (existing) existing.indexes.push(index);
    else identities.set(id, { cloud, indexes: [index] });
  });

  /** @type {ItemSignalCloudDiagnostic[]} */
  const diagnostics = [];
  for (const [cloudId, { indexes }] of identities) {
    if (indexes.length > 1) {
      diagnostics.push({
        code: 'registry-identity-ambiguous',
        message: `Signal Cloud identity "${cloudId}" is ambiguous in the registry.`,
        cloudId,
        registryIndexes: indexes
      });
    }
  }

  /** @type {Map<string, number>} */
  const seen = new Map();
  /** @type {Record<string, unknown>[]} */
  const selected = [];
  // Iterate indexes explicitly so sparse arrays cannot silently omit invalid entries.
  for (let index = 0; index < references.length; index += 1) {
    const reference = references[index];
    if (typeof reference !== 'string') {
      diagnostics.push({ code: 'reference-not-string', message: 'Cloud reference must be a string.', index });
      continue;
    }
    const cloudId = reference.trim();
    if (cloudId === '') {
      diagnostics.push({ code: 'reference-blank', message: 'Cloud reference must not be blank.', index });
      continue;
    }
    if (seen.has(cloudId)) {
      diagnostics.push({
        code: 'reference-duplicate', message: `Duplicate Cloud reference "${cloudId}".`,
        index, cloudId, firstIndex: seen.get(cloudId)
      });
    } else {
      seen.set(cloudId, index);
    }
    const definition = identities.get(cloudId);
    if (!definition) {
      diagnostics.push({ code: 'reference-unknown', message: `Unknown Cloud reference "${cloudId}".`, index, cloudId });
    } else {
      selected.push(definition.cloud);
    }
  }

  return {
    clouds: diagnostics.length === 0 ? selected.filter((cloud) => cloud.enabled !== false) : [],
    diagnostics
  };
}
