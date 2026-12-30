// Real compiled component + native FormData in one DOM per client runtime.
// Independent qualification must run this file; it is not a browser audit.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test, before, after } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { Window } from 'happy-dom';
import { parseAndValidateStudioItemSignalClouds } from '../src/lib/studio-item-signal-clouds.js';

/**
 * @typedef {import('../src/lib/studio-item-signal-clouds.js').StudioItemSignalCloudSubmittedState} EditableState
 * @typedef {Readonly<{ id: string, question: string, enabled?: boolean }>} Cloud
 * @typedef {{ dirty: boolean, entries: string[][] }} DirtyEvent
 * @typedef {{ initialState?: EditableState, registry?: ReadonlyArray<Cloud>, locale?: string, onDirty?: (event: DirtyEvent) => void }} HarnessProps
 * @typedef {{ update: (next: EditableState) => void, snapshot: () => EditableState }} HarnessExports
 * @typedef {import('svelte').Component<HarnessProps, HarnessExports>} HarnessComponent
 * @typedef {{ Harness: HarnessComponent, flushSync: typeof import('svelte').flushSync, mount: (component: HarnessComponent, options: { target: import('happy-dom').HTMLElement, props: HarnessProps }) => HarnessExports, unmount: (instance: HarnessExports) => Promise<void> }} Runtime
 */

const root = process.cwd();
const harnessSource = `<script>
  import Editor from '$lib/components/StudioItemSignalCloudFields.svelte';
  import { setI18nContext } from '$lib/i18n/context.js';
  import { studioFormDirty } from '$lib/studio-form-dirty.js';
  /** @typedef {import('$lib/studio-item-signal-clouds.js').StudioItemSignalCloudSubmittedState} EditableState */
  /** @type {{ initialState?: EditableState, registry?: ReadonlyArray<Readonly<{ id: string, question: string, enabled?: boolean }>>, locale?: string, onDirty?: (event: { dirty: boolean, entries: string[][] }) => void }} */
  let { initialState = { submitted: false, modeValues: [], ids: [] }, registry = [], locale = 'en', onDirty = () => {} } = $props();
  let state = $state(initialState);
  /** @type {HTMLFormElement | undefined} */
  let form;
  /** @type {import('$lib/studio-form-dirty.js').StudioFormDirtyControl} */
  const dirtyControl = {};
  setI18nContext(() => locale);
  /** @param {boolean} dirty */
  function setDirty(dirty) {
    onDirty({ dirty, entries: form ? [...new FormData(form)].map(([key, value]) => [key, String(value)]) : [] });
  }
  /** @param {EditableState} next */
  export function update(next) { state = next; }
  export function snapshot() { return { ...state, modeValues: [...state.modeValues], ids: [...state.ids] }; }
</script>
<form bind:this={form} use:studioFormDirty={{ dirtyControl, setDirty }}>
  <Editor {registry} bind:state {dirtyControl} />
</form>
`;

/** @param {Window} window */
function installDomGlobals(window) {
  const values = {
    window, document: window.document, navigator: window.navigator,
    Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement,
    HTMLFieldSetElement: window.HTMLFieldSetElement, HTMLFormElement: window.HTMLFormElement,
    HTMLSelectElement: window.HTMLSelectElement, HTMLOptionElement: window.HTMLOptionElement,
    HTMLInputElement: window.HTMLInputElement, HTMLButtonElement: window.HTMLButtonElement,
    SVGElement: window.SVGElement, Text: window.Text, Comment: window.Comment,
    Event: window.Event, CustomEvent: window.CustomEvent, MouseEvent: window.MouseEvent,
    KeyboardEvent: window.KeyboardEvent, FocusEvent: window.FocusEvent,
    FormData: window.FormData, File: window.File, MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window)
  };
  /** @type {Map<string, PropertyDescriptor | undefined>} */
  const descriptors = new Map();
  for (const [name, value] of Object.entries(values)) {
    descriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  return () => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  };
}

/** @param {'inherit' | 'custom' | 'none'} mode @param {(string | null)[]} [ids] @returns {EditableState} */
function state(mode, ids = []) { return { submitted: true, modeValues: [mode], ids }; }

const registry = Object.freeze([
  Object.freeze({ id: 'alpha', question: 'Alpha question' }),
  Object.freeze({ id: 'beta', question: 'Beta question', enabled: false }),
  Object.freeze({ id: 'gamma', question: 'Gamma question', enabled: true })
]);

describe('shared Studio Item Signal Cloud editor', { concurrency: false }, () => {
  const window = new Window({ url: 'http://localhost/' });
  /** @type {Runtime} */
  let runtime;
  let harnessRoot = '';
  /** @type {(() => void) | undefined} */
  let restore;

  before(async () => {
    restore = installDomGlobals(window);
    harnessRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-studio-item-clouds-'));
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(harnessRoot, 'node_modules'),
      process.platform === 'win32' ? 'junction' : 'dir');
    fs.writeFileSync(path.join(harnessRoot, 'Harness.svelte'), harnessSource);
    fs.writeFileSync(path.join(harnessRoot, 'entry.js'),
      "export { default as Harness } from './Harness.svelte';\nexport { flushSync, mount, unmount } from 'svelte';\n");
    await build({
      configFile: false, root: harnessRoot, cacheDir: path.join(harnessRoot, '.vite'),
      logLevel: 'error', plugins: [svelte()],
      resolve: { alias: { $lib: path.join(root, 'src/lib') }, dedupe: ['svelte'] },
      build: {
        outDir: path.join(harnessRoot, 'dist'), emptyOutDir: true, minify: false,
        lib: { entry: path.join(harnessRoot, 'entry.js'), formats: ['es'], fileName: () => 'bundle.js', cssFileName: 'bundle' }
      }
    });
    runtime = await import(pathToFileURL(path.join(harnessRoot, 'dist/bundle.js')).href);
  });

  after(async () => {
    try { await window.happyDOM.close(); }
    finally {
      restore?.();
      if (harnessRoot) fs.rmSync(harnessRoot, { recursive: true, force: true });
    }
  });

  async function settle() {
    await Promise.resolve();
    runtime.flushSync();
    await new Promise((resolve) => setTimeout(resolve, 0));
    runtime.flushSync();
    await Promise.resolve();
  }

  /** @param {HarnessProps} [props] */
  async function mountEditor(props = {}) {
    const target = window.document.createElement('div');
    window.document.body.append(target);
    /** @type {HarnessExports | undefined} */
    let instance;
    try {
      instance = runtime.mount(runtime.Harness, { target, props: { registry, ...props } });
      await settle();
    } catch (error) {
      try { if (instance) await runtime.unmount(instance); }
      finally { target.remove(); }
      throw error;
    }
    const mounted = instance;
    const form = target.querySelector('form');
    assert.ok(form);
    return {
      target, form,
      snapshot: () => mounted.snapshot(),
      entries: () => [...new window.FormData(form)].map(([key, value]) => [key, String(value)]),
      values: () => new window.FormData(form).getAll('signal_cloud_ids'),
      mode() {
        const select = form.querySelector('select[name="signal_clouds_mode"]');
        assert.ok(select instanceof window.HTMLSelectElement);
        return select;
      },
      add() {
        const select = form.querySelector('[data-cloud-add]');
        assert.ok(select instanceof window.HTMLSelectElement);
        return select;
      },
      /** @param {number} index */
      row(index) {
        const select = form.querySelectorAll('select[data-cloud-row]')[index];
        assert.ok(select instanceof window.HTMLSelectElement);
        return select;
      },
      /** @param {string} name */
      button(name) {
        const button = [...form.querySelectorAll('button')].find((entry) => entry.getAttribute('aria-label') === name);
        assert.ok(button, `Missing accessible button: ${name}`);
        return button;
      },
      /** @param {import('happy-dom').HTMLSelectElement} select @param {string} value */
      async select(select, value) {
        select.value = value;
        select.dispatchEvent(new window.Event('change', { bubbles: true }));
        await settle();
      },
      /** @param {EditableState} next */
      async update(next) { mounted.update(next); await settle(); },
      async close() {
        try { await runtime.unmount(mounted); }
        finally { target.remove(); }
      }
    };
  }

  test('all three modes submit exactly one mode and only custom submits ordered IDs', async () => {
    for (const mode of /** @type {const} */ (['inherit', 'custom', 'none'])) {
      const editor = await mountEditor({ initialState: state(mode, ['gamma', 'beta']) });
      try {
        assert.deepEqual(editor.entries(), [
          ['signal_clouds_mode', mode],
          ...(mode === 'custom' ? [['signal_cloud_ids', 'gamma'], ['signal_cloud_ids', 'beta']] : [])
        ]);
        assert.equal(editor.target.querySelectorAll('form').length, 1);
        assert.equal(editor.form.querySelectorAll('[name="signal_clouds_mode"]').length, 1);
      } finally { await editor.close(); }
    }
    const editor = await mountEditor();
    try {
      assert.deepEqual(editor.entries(), [['signal_clouds_mode', 'inherit']]);
      await editor.select(editor.mode(), 'custom');
      assert.deepEqual(editor.values(), []);
      assert.equal(editor.add().required, true);
      assert.equal(editor.add().validity.valueMissing, true);
      assert.match(editor.form.textContent, /requires at least one cloud/);
    } finally { await editor.close(); }
  });

  test('select, replace, reorder and remove preserve editorial order without touching the registry', async () => {
    const before = JSON.stringify(registry);
    const editor = await mountEditor({ initialState: state('custom') });
    try {
      await editor.select(editor.add(), 'gamma');
      await editor.select(editor.add(), 'alpha');
      await editor.select(editor.add(), 'beta');
      assert.deepEqual(editor.values(), ['gamma', 'alpha', 'beta']);
      assert.equal(editor.button('Move cloud 1 up').disabled, true);
      assert.equal(editor.button('Move cloud 3 down').disabled, true);
      editor.button('Move cloud 3 up').click();
      await settle();
      assert.deepEqual(editor.values(), ['gamma', 'beta', 'alpha']);
      editor.button('Move cloud 1 down').click();
      await settle();
      assert.deepEqual(editor.values(), ['beta', 'gamma', 'alpha']);
      assert.equal(window.document.activeElement, editor.row(1));
      editor.button('Remove cloud 2').click();
      await settle();
      await editor.select(editor.row(1), 'gamma');
      assert.deepEqual(editor.values(), ['beta', 'gamma']);
      editor.button('Remove cloud 2').click();
      await settle();
      editor.button('Remove cloud 1').click();
      await settle();
      assert.deepEqual(editor.values(), []);
      assert.equal(window.document.activeElement, editor.add());
      assert.equal(JSON.stringify(registry), before);
    } finally { await editor.close(); }
  });

  test('disabled definitions stay selectable and duplicates are prevented in picker and replacement controls', async () => {
    const editor = await mountEditor({ initialState: state('custom') });
    try {
      const disabledCloud = [...editor.add().options].find((option) => option.value === 'beta');
      assert.ok(disabledCloud);
      assert.equal(disabledCloud.disabled, false);
      assert.match(disabledCloud.textContent, /Disabled/);
      await editor.select(editor.add(), 'beta');
      assert.deepEqual(editor.values(), ['beta']);
      assert.equal([...editor.add().options].find((option) => option.value === 'beta')?.disabled, true);
      // Synthetic change events must also fail to add duplicates.
      await editor.select(editor.add(), 'beta');
      assert.deepEqual(editor.values(), ['beta']);
      await editor.select(editor.add(), 'alpha');
      assert.equal([...editor.row(1).options].find((option) => option.value === 'beta')?.disabled, true);
      await editor.select(editor.row(1), 'beta');
      assert.deepEqual(editor.values(), ['beta', 'alpha']);
      assert.equal(editor.row(0).value, 'beta');
    } finally { await editor.close(); }
  });

  test('parser recovery retains unknown, blank, file-marker and duplicate values with explicit correction paths', async () => {
    const data = new FormData();
    data.set('signal_clouds_mode', 'custom');
    for (const id of [' ghost ', 'alpha', 'alpha', '   ']) data.append('signal_cloud_ids', id);
    data.append('signal_cloud_ids', new File(['x'], 'bad.txt'));
    const result = parseAndValidateStudioItemSignalClouds(data, registry);
    assert.equal(result.ok, false);
    const editor = await mountEditor({ initialState: result.state });
    try {
      assert.deepEqual(editor.snapshot(), result.state);
      assert.equal(editor.form.querySelectorAll('select[data-cloud-row]').length, 5);
      assert.deepEqual(editor.values(), [' ghost ', 'alpha', 'alpha']);
      assert.match(editor.form.textContent, /missing from the global definitions/);
      assert.match(editor.form.textContent, /selected more than once/);
      assert.match(editor.form.textContent, /ID is blank/);
      assert.match(editor.form.textContent, /not a text ID/);
      assert.equal(editor.row(3).validity.valueMissing, true);
      assert.equal(editor.row(4).validity.valueMissing, true);
      assert.equal(editor.row(0).getAttribute('aria-invalid'), 'true');
      await editor.select(editor.row(0), 'gamma');
      editor.button('Remove cloud 5').click();
      await settle();
      editor.button('Remove cloud 4').click();
      await settle();
      editor.button('Remove cloud 3').click();
      await settle();
      assert.deepEqual(editor.values(), ['gamma', 'alpha']);
      assert.equal(editor.form.querySelectorAll('[aria-invalid="true"]').length, 0);
      assert.equal(editor.form.querySelectorAll('[role="alert"]').length, 0);
    } finally { await editor.close(); }
  });

  test('valid raw selections survive unrelated server errors without normalization or enabled filtering', async () => {
    const data = new FormData();
    data.set('signal_clouds_mode', 'custom');
    data.append('signal_cloud_ids', ' beta ');
    data.append('signal_cloud_ids', 'gamma');
    const result = parseAndValidateStudioItemSignalClouds(data, registry);
    assert.equal(result.ok, true);
    const editor = await mountEditor({ initialState: result.state });
    try {
      assert.deepEqual(editor.values(), [' beta ', 'gamma']);
      assert.deepEqual(editor.snapshot(), result.state);
      assert.match(editor.row(0).textContent, /Disabled/);
      await editor.select(editor.mode(), 'inherit');
      await editor.select(editor.mode(), 'custom');
      assert.deepEqual(editor.values(), [' beta ', 'gamma']);
      assert.equal(editor.row(0).getAttribute('aria-invalid'), null);
      await editor.select(editor.row(0), 'beta');
      assert.deepEqual(editor.values(), ['beta', 'gamma']);
    } finally { await editor.close(); }
  });

  test('malformed recovered modes require an explicit choice and never become inheritance', async () => {
    for (const modeValues of [[], ['bogus'], ['custom', 'none'], [null]]) {
      const initialState = { submitted: true, modeValues, ids: ['gamma', 'beta'] };
      const editor = await mountEditor({ initialState });
      try {
        assert.equal(editor.mode().value, '');
        assert.equal(editor.mode().validity.valueMissing, true);
        assert.deepEqual(editor.entries(), [['signal_clouds_mode', '']]);
        assert.deepEqual(editor.snapshot(), initialState);
        assert.match(editor.form.textContent, /recovered mode is invalid/);
        assert.deepEqual(editor.values(), []);
        await editor.select(editor.mode(), 'custom');
        assert.deepEqual(editor.values(), ['gamma', 'beta']);
      } finally { await editor.close(); }
    }
  });

  test('mode switching preserves custom draft and parent error-state replacements are authoritative', async () => {
    const editor = await mountEditor({ initialState: state('custom', ['gamma', 'beta']) });
    try {
      editor.button('Move cloud 2 up').click();
      await settle();
      for (const mode of ['inherit', 'none']) {
        await editor.select(editor.mode(), mode);
        assert.deepEqual(editor.values(), []);
        assert.deepEqual(editor.snapshot().ids, ['beta', 'gamma']);
        assert.match(editor.form.textContent, /kept in this unsaved draft/);
        await editor.select(editor.mode(), 'custom');
        assert.deepEqual(editor.values(), ['beta', 'gamma']);
      }
      await editor.update(state('custom', ['alpha', 'missing']));
      assert.deepEqual(editor.values(), ['alpha', 'missing']);
      assert.match(editor.form.textContent, /missing from the global definitions/);
      await editor.select(editor.mode(), 'none');
      await editor.select(editor.mode(), 'custom');
      assert.deepEqual(editor.values(), ['alpha', 'missing']);
    } finally { await editor.close(); }
  });

  test('dirty action observes the updated successful controls for each mutation and restored baseline', async () => {
    /** @type {DirtyEvent[]} */
    const events = [];
    const editor = await mountEditor({ initialState: state('custom', ['alpha', 'beta']), onDirty: (event) => events.push(event) });
    try {
      assert.equal(events.at(-1)?.dirty, false);
      editor.button('Move cloud 2 up').click();
      await settle();
      assert.deepEqual(events.at(-1), { dirty: true, entries: editor.entries() });
      editor.button('Move cloud 1 down').click();
      await settle();
      assert.deepEqual(events.at(-1), { dirty: false, entries: editor.entries() });
      editor.button('Remove cloud 2').click();
      await settle();
      assert.deepEqual(events.at(-1), { dirty: true, entries: editor.entries() });
      await editor.select(editor.add(), 'beta');
      assert.deepEqual(events.at(-1), { dirty: false, entries: editor.entries() });
      await editor.select(editor.row(1), 'gamma');
      assert.deepEqual(events.at(-1), { dirty: true, entries: editor.entries() });
      await editor.select(editor.row(1), 'beta');
      assert.deepEqual(events.at(-1), { dirty: false, entries: editor.entries() });
      await editor.select(editor.mode(), 'none');
      assert.deepEqual(events.at(-1), { dirty: true, entries: [['signal_clouds_mode', 'none']] });
      await editor.select(editor.mode(), 'custom');
      assert.deepEqual(events.at(-1), { dirty: false, entries: editor.entries() });
      const count = events.length;
      editor.button('Move cloud 1 up').click();
      await settle();
      assert.equal(events.length, count);
    } finally { await editor.close(); }
  });

  test('ambiguous normalized identities cannot be added and recovered references remain actionable', async () => {
    const editor = await mountEditor({
      registry: [...registry, { id: ' alpha ', question: 'Ambiguous' }],
      initialState: state('custom', ['alpha'])
    });
    try {
      assert.match(editor.form.textContent, /ambiguous IDs/);
      assert.equal(editor.row(0).getAttribute('aria-invalid'), 'true');
      assert.equal([...editor.add().options].filter((option) => option.value === 'alpha').every((option) => option.disabled), true);
      await editor.select(editor.add(), 'alpha');
      assert.deepEqual(editor.values(), ['alpha']);
      editor.button('Remove cloud 1').click();
      await settle();
      assert.deepEqual(editor.values(), []);
    } finally { await editor.close(); }
  });

  test('both locales label fields, descriptions and non-submit controls with instance-unique IDs', async () => {
    for (const locale of ['en', 'it']) {
      const editor = await mountEditor({ locale, initialState: state('custom', ['beta', 'missing']) });
      /** @type {Awaited<ReturnType<typeof mountEditor>> | undefined} */
      let sibling;
      try {
        sibling = await mountEditor({ locale, initialState: state('custom', ['alpha']) });
        assert.match(editor.form.querySelector('legend')?.textContent ?? '', locale === 'it' ? /dell’oggetto/ : /Item Signal Clouds/);
        assert.match(editor.row(0).textContent, locale === 'it' ? /Disattivata/ : /Disabled/);
        assert.match(editor.form.textContent, locale === 'it' ? /Sostituisci questa selezione/ : /Replace this selection/);
        assert.equal(editor.mode().options.length, 3);
        assert.ok([...editor.mode().options].every((option) => option.textContent.trim().length > 0));
        for (const select of editor.form.querySelectorAll('select')) {
          assert.ok([...editor.form.querySelectorAll('label')].some((label) => label.htmlFor === select.id));
          for (const id of (select.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)) {
            assert.ok([...editor.form.querySelectorAll('[id]')].some((entry) => entry.id === id));
          }
        }
        for (const button of editor.form.querySelectorAll('button')) {
          assert.equal(button.getAttribute('type'), 'button');
          assert.ok(button.getAttribute('aria-label'));
        }
        const ids = [...editor.form.querySelectorAll('[id]'), ...sibling.form.querySelectorAll('[id]')].map((node) => node.id);
        assert.equal(new Set(ids).size, ids.length);
        assert.doesNotMatch(editor.form.textContent, /studio\./);
      } finally {
        try { await sibling?.close(); }
        finally { await editor.close(); }
      }
    }
  });
});
