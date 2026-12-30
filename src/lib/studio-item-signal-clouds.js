import { resolveItemSignalClouds } from './item-signal-clouds.js';

/** @typedef {'inherit' | 'custom' | 'none'} StudioItemSignalCloudMode */
/**
 * Omission is a transport intent, not a fourth editorial mode.
 * Custom IDs are nonempty, normalized and validated against the complete registry.
 * @typedef {{ submitted: false } | { submitted: true, mode: 'inherit' | 'none' } | { submitted: true, mode: 'custom', ids: string[] }} StudioItemSignalCloudIntent
 */
/**
 * Raw strings retain whitespace, repetition and order for error recovery. Null
 * marks a rejected file control without exposing File objects in action data.
 * No valid mode is inferred from malformed or missing mode values.
 * @typedef {{ submitted: boolean, modeValues: (string | null)[], ids: (string | null)[] }} StudioItemSignalCloudSubmittedState
 */
/**
 * @typedef {Omit<import('./item-signal-clouds.js').ItemSignalCloudDiagnostic, 'code'> & { code: import('./item-signal-clouds.js').ItemSignalCloudDiagnostic['code'] | 'mode-required' | 'mode-repeated' | 'mode-not-string' | 'mode-unsupported' | 'selections-not-allowed' | 'custom-empty', field?: 'signal_clouds_mode' | 'signal_cloud_ids' }} StudioItemSignalCloudDiagnostic
 */
/**
 * Rejected results carry no applicable intent. Diagnostics preserve shared
 * reference indexes and registry details; translation belongs to the caller.
 * @typedef {{ ok: true, intent: StudioItemSignalCloudIntent, state: StudioItemSignalCloudSubmittedState, diagnostics: StudioItemSignalCloudDiagnostic[] } | { ok: false, intent: null, state: StudioItemSignalCloudSubmittedState, diagnostics: StudioItemSignalCloudDiagnostic[] }} StudioItemSignalCloudResult
 */

/**
 * Pure Studio form boundary. Submit exactly one signal_clouds_mode control with
 * an exact inherit/custom/none value. For custom, submit one signal_cloud_ids
 * control per selected ID, in editorial order. Unchecked checkboxes, unselected
 * multi-selects and disabled controls contribute no entries: no hidden empty ID
 * sentinel is supported. Inherit and none must submit no ID controls.
 *
 * Both fields absent means legacy omission, even if unrelated controls exist.
 * The complete registry (including disabled definitions) must be supplied by
 * the caller. The resolver owns identity, duplicate and availability policy;
 * its filtered public clouds must never be used to construct stored IDs.
 *
 * @param {FormData} formData
 * @param {ReadonlyArray<unknown>} registry
 * @returns {StudioItemSignalCloudResult}
 */
export function parseAndValidateStudioItemSignalClouds(formData, registry) {
  const modes = formData.getAll('signal_clouds_mode');
  const ids = formData.getAll('signal_cloud_ids');
  const submitted = modes.length > 0 || ids.length > 0;
  /** @type {StudioItemSignalCloudSubmittedState} */
  const state = {
    submitted,
    modeValues: modes.map((value) => typeof value === 'string' ? value : null),
    ids: ids.map((value) => typeof value === 'string' ? value : null)
  };
  if (!submitted) return { ok: true, intent: { submitted: false }, state, diagnostics: [] };

  /** @type {StudioItemSignalCloudDiagnostic[]} */
  const diagnostics = [];
  if (modes.length === 0) {
    diagnostics.push({ code: 'mode-required', message: 'Signal Cloud mode is required.', field: 'signal_clouds_mode' });
  } else if (modes.length !== 1) {
    diagnostics.push({ code: 'mode-repeated', message: 'Submit exactly one Signal Cloud mode.', field: 'signal_clouds_mode' });
  } else if (typeof modes[0] !== 'string') {
    diagnostics.push({ code: 'mode-not-string', message: 'Signal Cloud mode must be a string.', field: 'signal_clouds_mode' });
  } else if (modes[0] !== 'inherit' && modes[0] !== 'custom' && modes[0] !== 'none') {
    diagnostics.push({ code: 'mode-unsupported', message: 'Unsupported Signal Cloud mode.', field: 'signal_clouds_mode' });
  }
  if (diagnostics.length > 0) return { ok: false, intent: null, state, diagnostics };

  const mode = modes[0];
  if (mode === 'inherit' || mode === 'none') {
    if (ids.length > 0) {
      diagnostics.push({ code: 'selections-not-allowed', message: 'Only custom mode accepts Cloud selections.', field: 'signal_cloud_ids' });
      return { ok: false, intent: null, state, diagnostics };
    }
    return { ok: true, intent: { submitted: true, mode }, state, diagnostics };
  }

  if (ids.length === 0) {
    diagnostics.push({ code: 'custom-empty', message: 'Custom mode requires at least one Cloud selection.', field: 'signal_cloud_ids' });
    return { ok: false, intent: null, state, diagnostics };
  }
  diagnostics.push(...resolveItemSignalClouds({ signal_clouds: ids }, registry).diagnostics);
  if (diagnostics.length > 0) return { ok: false, intent: null, state, diagnostics };

  // Only strings can pass the shared resolver. Normalize references themselves,
  // retaining disabled selections and submitted order independently of rendering.
  const normalizedIds = ids.map((value) => typeof value === 'string' ? value.trim() : '');
  return { ok: true, intent: { submitted: true, mode: 'custom', ids: normalizedIds }, state, diagnostics };
}

/**
 * Apply a successful parse result to a shallow copy. Omission preserves the own
 * property and its exact value (including malformed legacy values) on edits;
 * a new record without the property naturally inherits. Explicit inheritance
 * removes the property. No input arrays or unrelated fields are altered.
 * Do not use this form-domain result as a concurrency or authorization guard.
 *
 * @param {Record<string, unknown>} item
 * @param {StudioItemSignalCloudResult} result
 * @returns {Record<string, unknown>}
 */
export function withStudioItemSignalClouds(item, result) {
  if (!result.ok) throw new Error('Cannot apply invalid Signal Cloud form data.');
  const next = { ...item };
  const intent = result.intent;
  if (!intent.submitted) return next;
  if (intent.mode === 'inherit') delete next.signal_clouds;
  else if (intent.mode === 'custom') next.signal_clouds = [...intent.ids];
  else next.signal_clouds = [];
  return next;
}
