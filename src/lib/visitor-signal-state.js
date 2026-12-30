/** @typedef {{ id: string, label: string }} SignalOption */
/** @typedef {{ id: string, question: string, options: SignalOption[] }} SignalCloud */

/** @param {string} itemId @param {string} cloudId */
export function visitorSignalStorageKey(itemId, cloudId) {
  return `atelier-kit:signals:${itemId}:${cloudId}`;
}

/**
 * Read only the current identity. Invalid answers remain dormant in storage.
 * A null storage keeps SSR and the initial hydration render unanswered.
 *
 * @param {string} itemId
 * @param {SignalCloud} cloud
 * @param {Pick<Storage, 'getItem'> | null} storage
 */
export function readVisitorSignalOption(itemId, cloud, storage) {
  const savedOptionId = storage?.getItem(visitorSignalStorageKey(itemId, cloud.id));
  return cloud.options.find((option) => option.id === savedOptionId) ?? null;
}

/**
 * The server-provided effective list is the sole source of order and labels.
 *
 * @param {string} itemId
 * @param {SignalCloud[]} signalClouds
 * @param {Pick<Storage, 'getItem'> | null} storage
 */
export function readVisitorSignalAnswers(itemId, signalClouds, storage) {
  return signalClouds.flatMap((cloud) => {
    const option = readVisitorSignalOption(itemId, cloud, storage);
    return option ? [{ question: cloud.question, label: option.label }] : [];
  });
}
