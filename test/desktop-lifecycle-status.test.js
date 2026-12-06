import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error Node 24 requires the .ts suffix; the root check disallows TS import suffixes.
import { newerStatus, lifecycleControls, stoppedFeedback } from '../desktop/src/lifecycle-status.ts';

/** @typedef {import('../desktop/src/lifecycle-status').DesktopStatus} DesktopStatus */
/** @typedef {import('../desktop/src/lifecycle-status').LifecyclePhase} LifecyclePhase */
/**
 * @param {LifecyclePhase} [phase]
 * @param {number} [revision]
 * @param {Partial<DesktopStatus>} [extra]
 * @returns {DesktopStatus}
 */
const status = (phase = 'idle', revision = 1, extra = {}) => ({
  revision, generation: 1, phase, site_path: '/disposable', site_valid: true,
  server_running: phase === 'running', closing: false, original_error: null, cleanup_error: null,
  studio_url: 'http://127.0.0.1:5173/studio', preview_url: 'http://127.0.0.1:5173/', ...extra
});
test('older command or poll responses cannot overwrite newer lifecycle events', () => {
  const latest = status('stopping', 5);
  assert.equal(newerStatus(latest, status('running', 4)), latest);
  assert.equal(newerStatus(latest, status('idle', 3)), latest);
});
test('new revisions and initial status are accepted', () => {
  const next = status('cleanup_failed', 6);
  assert.equal(newerStatus(status('stopping', 5), next), next);
  assert.equal(newerStatus(null, next), next);
});
test('Stop stays available during startup and incompatible actions are blocked', () => {
  assert.deepEqual(lifecycleControls(status('starting')), { start: false, replace: false, stop: true, retry: false });
});
test('stopping blocks overlapping start, replacement and duplicate Stop', () => {
  assert.deepEqual(lifecycleControls(status('stopping')), { start: false, replace: false, stop: false, retry: false });
});
test('cleanup failure offers explicit retry while blocking replacement and start', () => {
  assert.deepEqual(lifecycleControls(status('cleanup_failed')), { start: false, replace: false, stop: true, retry: true });
});
test('closing rejects starts and selection but retains cleanup retry', () => {
  const controls = lifecycleControls(status('cleanup_failed', 7, { closing: true }));
  assert.equal(controls.start, false); assert.equal(controls.replace, false); assert.equal(controls.stop, true);
});
test('incomplete cleanup never produces stopped success', () => {
  /** @type {LifecyclePhase[]} */
  const phases = ['starting', 'running', 'stopping', 'cleanup_failed'];
  for (const phase of phases) {
    assert.equal(stoppedFeedback(status(phase), status(phase)), null);
  }
});
test('a stale stopped result cannot announce success over a newer run', () => {
  assert.equal(stoppedFeedback(status('idle', 4), status('running', 5)), null);
  assert.equal(stoppedFeedback(status('idle', 4), status('stopping', 6)), null);
  assert.match(stoppedFeedback(status('idle', 7), status('idle', 7)) ?? '', /cleanup verified/);
});
