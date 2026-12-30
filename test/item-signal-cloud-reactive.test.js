// Component behavior in happy-dom and actual Svelte SSR; no browser qualification.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build, createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { Window } from 'happy-dom';

/**
 * @typedef {ReturnType<typeof cloud>} Cloud
 * @typedef {ReturnType<typeof data>} PageData
 * @typedef {{ initialData: PageData, locale?: string }} HarnessProps
 * @typedef {{ update: (nextData: PageData) => void }} HarnessExports
 * @typedef {import('svelte').Component<HarnessProps, HarnessExports>} HarnessComponent
 * @typedef {{
 *   Harness: HarnessComponent,
 *   flushSync: typeof import('svelte').flushSync,
 *   mount: (component: HarnessComponent, options: {
 *     target: import('happy-dom').HTMLElement, props: HarnessProps
 *   }) => HarnessExports,
 *   hydrate: (component: HarnessComponent, options: {
 *     target: import('happy-dom').HTMLElement, props: HarnessProps
 *   }) => HarnessExports,
 *   unmount: (instance: HarnessExports) => Promise<void>
 * }} HarnessRuntime
 * @typedef {Awaited<ReturnType<typeof mountPage>>} MountedPage
 */

const root = process.cwd();
// Svelte caches its document and template nodes for the lifetime of this bundle.
// Keep that DOM alive across mounts; isolate each scenario's target and storage.
const browserWindow = new Window({ url: 'https://example.test/' });
/** @type {string} */
let harnessRoot;
/** @type {HarnessRuntime} */
let runtime;
/** @type {import('vite').ViteDevServer | undefined} */
let server;
/** @type {{ default: HarnessComponent }} */
let ssrHarness;
/** @type {typeof import('svelte/server')} */
let svelteServer;

const harnessSource = `<script>
  import ItemPage from '$itemPage';
  import { setVisitorI18nContext } from '$lib/i18n/visitor-context.js';

  let { initialData, locale = 'en' } = $props();
  let data = $state.raw(initialData);
  setVisitorI18nContext(() => locale);

  export function update(nextData) { data = nextData; }
</script>

<ItemPage {data} />
`;

function aliases() {
  return {
    $itemPage: path.join(root, 'src/routes/items/[id]/+page.svelte'),
    $lib: path.join(root, 'src/lib')
  };
}

before(async () => {
  harnessRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-kit-visitor-signals-'));
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(harnessRoot, 'node_modules'),
    process.platform === 'win32' ? 'junction' : 'dir');
  fs.writeFileSync(path.join(harnessRoot, 'Harness.svelte'), harnessSource);
  fs.writeFileSync(path.join(harnessRoot, 'entry.js'),
    "export { default as Harness } from './Harness.svelte';\nexport { flushSync, hydrate, mount, unmount } from 'svelte';\n");

  await build({
    configFile: false,
    root: harnessRoot,
    cacheDir: path.join(harnessRoot, '.vite'),
    logLevel: 'error',
    plugins: [svelte()],
    resolve: { alias: aliases(), dedupe: ['svelte'] },
    build: {
      outDir: path.join(harnessRoot, 'dist'),
      emptyOutDir: true,
      minify: false,
      lib: {
        entry: path.join(harnessRoot, 'entry.js'),
        formats: ['es'],
        fileName: () => 'bundle.js',
        cssFileName: 'bundle'
      }
    }
  });
  runtime = await import(pathToFileURL(path.join(harnessRoot, 'dist/bundle.js')).href);

  server = await createServer({
    configFile: false,
    root: harnessRoot,
    logLevel: 'error',
    appType: 'custom',
    plugins: [svelte({ compilerOptions: { css: 'injected' } })],
    resolve: { alias: aliases(), dedupe: ['svelte'] },
    server: { middlewareMode: true, hmr: false, fs: { allow: [root, harnessRoot] } }
  });
  ssrHarness = /** @type {{ default: HarnessComponent }} */ (await server.ssrLoadModule('/Harness.svelte'));
  svelteServer = /** @type {typeof import('svelte/server')} */ (await server.ssrLoadModule('svelte/server'));
});

after(async () => {
  await browserWindow.happyDOM.close();
  await server?.close();
  if (harnessRoot) fs.rmSync(harnessRoot, { recursive: true, force: true });
});

/** @param {string} id @param {string} [question] */
function cloud(id, question = `${id} question`) {
  return {
    id, question,
    options: [
      { id: 'first', label: `${id} first` },
      { id: 'second', label: `${id} second` }
    ]
  };
}

// These are effective loader results. Exclusions are supplied by the server;
// this harness deliberately performs no registry or association resolution.
/** @param {string} itemId @param {Cloud[]} signalClouds */
function data(itemId, signalClouds) {
  return {
    item: { id: itemId, title: `Item ${itemId}`, description: 'Test description.', meta: [] },
    signalClouds,
    relatedItems: [],
    neighbors: {},
    catalog: { item_name_plural: 'Objects' },
    contact: {
      email: { enabled: true, address: 'maker@example.test', subject_prefix: 'Interest in' },
      whatsapp: { enabled: true, phone: '+39 123 456' }
    },
    socialProfiles: [
      { id: 'instagram', url: 'https://instagram.com/example' },
      { id: 'facebook', url: 'https://facebook.com/example' }
    ]
  };
}

/** @param {string} itemId @param {string} cloudId */
function key(itemId, cloudId) {
  return `atelier-kit:signals:${itemId}:${cloudId}`;
}

/** @param {Window} window */
function installDomGlobals(window) {
  const values = {
    window, document: window.document, navigator: window.navigator,
    localStorage: window.localStorage,
    Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement,
    HTMLAnchorElement: window.HTMLAnchorElement, HTMLButtonElement: window.HTMLButtonElement,
    HTMLMediaElement: window.HTMLMediaElement,
    Text: window.Text, Comment: window.Comment, Event: window.Event,
    CustomEvent: window.CustomEvent, MouseEvent: window.MouseEvent,
    MutationObserver: window.MutationObserver,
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

async function settle() {
  await Promise.resolve();
  runtime.flushSync();
  await new Promise((resolve) => setTimeout(resolve, 0));
  runtime.flushSync();
}

/**
 * @param {PageData} initialData
 * @param {[string, string][]} [saved]
 * @param {{ html?: string, locale?: string }} [options]
 */
async function mountPage(initialData, saved = [], { html, locale = 'en' } = {}) {
  const window = browserWindow;
  window.history.replaceState(null, '', `/items/${initialData.item.id}`);
  window.localStorage.clear();
  for (const [storageKey, value] of saved) window.localStorage.setItem(storageKey, value);
  const restore = installDomGlobals(window);
  const target = window.document.createElement('div');
  if (html !== undefined) target.innerHTML = html;
  window.document.body.append(target);
  const originalCloud = target.querySelector('.signal-cloud');
  /** @type {HarnessExports | undefined} */
  let instance;
  try {
    const mount = html === undefined ? runtime.mount : runtime.hydrate;
    instance = mount(runtime.Harness, { target, props: { initialData, locale } });
    await settle();
  } catch (error) {
    if (instance) await runtime.unmount(instance);
    restore();
    target.remove();
    throw error;
  }
  return {
    window, target, originalCloud,
    /** @param {PageData} nextData */
    async update(nextData) {
      window.history.replaceState(null, '', `/items/${nextData.item.id}`);
      assert.ok(instance);
      instance.update(nextData);
      await settle();
    },
    async close() {
      try { if (instance) await runtime.unmount(instance); }
      finally { target.remove(); restore(); }
    }
  };
}

/** @param {MountedPage} page */
function questions(page) {
  return [...page.target.querySelectorAll('.signal-cloud h2')].map((node) => node.textContent);
}

/** @param {MountedPage} page */
function selected(page) {
  return [...page.target.querySelectorAll('.signal-cloud button[aria-pressed="true"]')]
    .map((node) => node.textContent.replace('✓', '').trim());
}

/** @param {MountedPage} page */
function brief(page) {
  const node = page.target.querySelector('.visitor-brief pre');
  assert.ok(node, 'Visitor Brief text must exist');
  return node.textContent;
}

/** @param {MountedPage} page */
function storageEntries(page) {
  const storage = page.window.localStorage;
  return Array.from({ length: storage.length }, (_, i) => {
    const storageKey = storage.key(i);
    assert.ok(storageKey !== null);
    return /** @type {[string, string | null]} */ ([storageKey, storage.getItem(storageKey)]);
  }).sort(([a], [b]) => a.localeCompare(b));
}

test('legacy duplicate normalized cloud IDs remain renderable', async () => {
  const first = cloud('a', 'Legacy first');
  const second = cloud('a', 'Legacy second');
  const beta = cloud('b', 'Independent cloud');
  const page = await mountPage(data('legacy', [first, second, beta]));

  try {
    assert.deepEqual(questions(page), [
      'Legacy first', 'Legacy second', 'Independent cloud'
    ]);

    const betaNode = page.target.querySelectorAll('.signal-cloud')[2];

    await page.update(data('legacy', [beta, first, second]));
    assert.deepEqual(questions(page), [
      'Independent cloud', 'Legacy first', 'Legacy second'
    ]);
    assert.equal(page.target.querySelector('.signal-cloud'), betaNode);

    await page.update(data('legacy', [beta, first]));
    assert.deepEqual(questions(page), [
      'Independent cloud', 'Legacy first'
    ]);

    await page.update(data('legacy', [first, second, beta]));
    assert.deepEqual(questions(page), [
      'Legacy first', 'Legacy second', 'Independent cloud'
    ]);
    assert.equal(page.target.querySelectorAll('.signal-cloud')[2], betaNode);
  } finally { await page.close(); }
});

test('mounted item navigation isolates answers and retains single-choice replacement', async () => {
  const alpha = cloud('alpha');
  const page = await mountPage(data('a', [alpha]), [
    [key('a', 'alpha'), 'first'], [key('b', 'alpha'), 'second']
  ]);
  try {
    const mountedCloud = page.target.querySelector('.signal-cloud');
    assert.deepEqual(selected(page), ['alpha first']);
    await page.update(data('b', [alpha]));
    assert.equal(page.target.querySelector('.signal-cloud'), mountedCloud);
    assert.deepEqual(selected(page), ['alpha second']);
    assert.match(brief(page), /Item b/);
    assert.match(brief(page), /https:\/\/example.test\/items\/b/);
    assert.doesNotMatch(brief(page), /alpha first|\/items\/a/);

    await page.update(data('c', [alpha]));
    assert.deepEqual(selected(page), []);
    assert.doesNotMatch(brief(page), /- alpha question:/);
    const options = page.target.querySelectorAll('.signal-cloud button');
    assert.ok(options[0] instanceof page.window.HTMLButtonElement);
    assert.ok(options[1] instanceof page.window.HTMLButtonElement);
    options[0].click();
    await settle();
    options[1].click();
    await settle();
    assert.deepEqual(selected(page), ['alpha second']);
    assert.equal(page.window.localStorage.getItem(key('c', 'alpha')), 'second');
    assert.equal(page.window.localStorage.getItem(key('a', 'alpha')), 'first');
    assert.equal(page.window.localStorage.getItem(key('b', 'alpha')), 'second');
    assert.match(brief(page), /- alpha question: alpha second/);
    assert.doesNotMatch(brief(page), /alpha first/);

    await page.update(data('a', [alpha]));
    assert.deepEqual(selected(page), ['alpha first']);
  } finally { await page.close(); }
});

test('mounted association reorder uses current labels; replacement cannot recycle a cloud answer', async () => {
  const alpha = cloud('alpha');
  const beta = cloud('beta');
  const page = await mountPage(data('a', [alpha, beta]), [
    [key('a', 'alpha'), 'first'], [key('a', 'beta'), 'second']
  ]);
  try {
    const alphaNode = page.target.querySelector('.signal-cloud');
    const renamedAlpha = cloud('alpha', 'Current alpha question');
    renamedAlpha.options[0].label = 'Current alpha answer';
    await page.update(data('a', [beta, renamedAlpha]));
    assert.equal(page.target.querySelectorAll('.signal-cloud')[1], alphaNode);
    assert.deepEqual(questions(page), ['beta question', 'Current alpha question']);
    assert.deepEqual(selected(page), ['beta second', 'Current alpha answer']);
    const summary = brief(page);
    assert.ok(summary.indexOf('- beta question: beta second') <
      summary.indexOf('- Current alpha question: Current alpha answer'));
    assert.doesNotMatch(summary, /- alpha question:|alpha first/);

    await page.update(data('a', [cloud('gamma'), renamedAlpha]));
    assert.deepEqual(questions(page), ['gamma question', 'Current alpha question']);
    assert.deepEqual(selected(page), ['Current alpha answer']);
    assert.doesNotMatch(brief(page), /beta|gamma question:/);
    assert.equal(page.window.localStorage.getItem(key('a', 'gamma')), null);
    assert.equal(page.window.localStorage.getItem(key('a', 'beta')), 'second');
  } finally { await page.close(); }
});

test('server exclusions for disabled, removed or unassociated clouds leave dormant answers untouched', async () => {
  const alpha = cloud('alpha');
  const beta = cloud('beta');
  const page = await mountPage(data('a', [alpha, beta]), [
    [key('a', 'alpha'), 'first'], [key('a', 'beta'), 'second'],
    [key('other-item', 'beta'), 'first'], ['unrelated-key', 'keep']
  ]);
  try {
    const originalStorage = storageEntries(page);
    for (const reason of ['disabled', 'removed', 'unassociated']) {
      await page.update(data('a', [alpha]));
      assert.deepEqual(questions(page), ['alpha question'], reason);
      assert.doesNotMatch(brief(page), /beta/, reason);
      assert.deepEqual(storageEntries(page), originalStorage, reason);
      await page.update(data('a', [beta, alpha]));
      assert.deepEqual(selected(page), ['beta second', 'alpha first'], reason);
      assert.match(brief(page), /- beta question: beta second/, reason);
      assert.deepEqual(storageEntries(page), originalStorage, reason);
    }
  } finally { await page.close(); }
});

test('removed and invalid option IDs are unanswered until the same option ID is valid again', async () => {
  const alpha = cloud('alpha');
  const beta = cloud('beta');
  const page = await mountPage(data('a', [alpha, beta]), [
    [key('a', 'alpha'), 'second'], [key('a', 'beta'), 'unknown-option']
  ]);
  try {
    const originalStorage = storageEntries(page);
    const withoutSecond = { ...alpha, options: [alpha.options[0]] };
    await page.update(data('a', [withoutSecond, beta]));
    assert.deepEqual(selected(page), []);
    assert.doesNotMatch(brief(page), /- alpha question:|- beta question:/);
    assert.deepEqual(storageEntries(page), originalStorage);

    const restored = cloud('alpha', 'Current question');
    restored.options[1].label = 'Restored current label';
    await page.update(data('a', [restored, beta]));
    assert.deepEqual(selected(page), ['Restored current label']);
    assert.match(brief(page), /- Current question: Restored current label/);
    assert.doesNotMatch(brief(page), /alpha second|unknown-option/);
    assert.deepEqual(storageEntries(page), originalStorage);
  } finally { await page.close(); }
});

test('an empty effective list hides the entire section and later restores dormant answers', async () => {
  const page = await mountPage(data('a', []), [[key('a', 'alpha'), 'first']]);
  try {
    assert.equal(page.target.querySelector('.visitor-zone'), null);
    assert.equal(page.target.querySelector('.signal-cloud'), null);
    assert.equal(page.target.querySelector('.visitor-brief'), null);
    await page.update(data('a', [cloud('alpha')]));
    assert.deepEqual(selected(page), ['alpha first']);
    await page.update(data('a', []));
    assert.equal(page.target.querySelector('.visitor-zone'), null);
    assert.equal(page.target.querySelector('.visitor-brief'), null);
    assert.equal(page.window.localStorage.getItem(key('a', 'alpha')), 'first');
    await page.update(data('a', [cloud('alpha')]));
    assert.deepEqual(selected(page), ['alpha first']);
    assert.match(brief(page), /- alpha question: alpha first/);
  } finally { await page.close(); }
});

for (const locale of ['en', 'it']) {
  test(`copy, email, WhatsApp and social actions share the current effective brief (${locale})`, async () => {
    const page = await mountPage(data('a', [cloud('alpha')]), [
      [key('a', 'alpha'), 'first'], [key('b', 'beta'), 'second'],
      [key('b', 'gamma'), 'first'], [key('b', 'alpha'), 'first']
    ], { locale });
    const originalOpen = page.window.open;
    const clipboardDescriptor = Object.getOwnPropertyDescriptor(page.window.navigator, 'clipboard');
    /** @type {Window[]} */
    const popups = [];
    try {
      const beta = cloud('beta', '{strong}Current question{/strong}');
      beta.options[1].label = '{accent}Current answer{/accent}';
      await page.update(data('b', [cloud('gamma'), beta]));
      const text = brief(page);
      assert.match(text, /- gamma question: gamma first\n- Current question: Current answer/);
      assert.doesNotMatch(text, /alpha|\{strong\}|\{accent\}/);
      assert.match(text, /\/items\/b/);

      const emailLink = page.target.querySelector('a[href^="mailto:"]');
      const whatsappLink = page.target.querySelector('a[href^="https://wa.me/"]');
      assert.ok(emailLink instanceof page.window.HTMLAnchorElement);
      assert.ok(whatsappLink instanceof page.window.HTMLAnchorElement);
      const email = new URL(emailLink.href);
      const whatsapp = new URL(whatsappLink.href);
      assert.equal(email.searchParams.get('body'), text);
      assert.equal(whatsapp.searchParams.get('text'), text);
      const subject = email.searchParams.get('subject');
      assert.ok(subject !== null);
      assert.match(subject, /Item b/);

      /** @type {string[]} */
      const copied = [];
      Object.defineProperty(page.window.navigator, 'clipboard', {
        configurable: true, value: { writeText: async (/** @type {string} */ value) => { copied.push(value); } }
      });
      const actions = page.target.querySelectorAll('.brief-actions button');
      assert.ok(actions[0] instanceof page.window.HTMLButtonElement);
      actions[0].click();
      await settle();
      assert.deepEqual(copied, [text]);

      /** @type {string[]} */
      const opened = [];
      page.window.open = (url, target) => {
        assert.equal(url, 'about:blank');
        assert.equal(target, '_blank');
        const popup = new Window({ url: 'about:blank' });
        popups.push(popup);
        Object.defineProperty(popup, 'opener', { configurable: true, writable: true, value: page.window });
        popup.close = () => { assert.fail('successful social action should keep its popup'); };
        popup.location.replace = (url) => { opened.push(String(url)); };
        return popup;
      };
      for (const action of [...actions].slice(1)) {
        assert.ok(action instanceof page.window.HTMLButtonElement);
        action.click();
        await settle();
      }
      assert.deepEqual(copied, [text, text, text]);
      assert.deepEqual(opened, ['https://instagram.com/example', 'https://facebook.com/example']);
    } finally {
      page.window.open = originalOpen;
      if (clipboardDescriptor) Object.defineProperty(page.window.navigator, 'clipboard', clipboardDescriptor);
      else Reflect.deleteProperty(page.window.navigator, 'clipboard');
      try { await page.close(); }
      finally { await Promise.all(popups.map((popup) => popup.happyDOM.close())); }
    }
  });
}

test('actual SSR is storage-independent and unanswered; hydration restores only valid effective answers', async () => {
  const initialData = data('a', [cloud('alpha'), cloud('beta')]);
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let html;
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('SSR must not access browser storage'); }
    });
    html = svelteServer.render(ssrHarness.default, { props: { initialData } }).body;
    const again = svelteServer.render(ssrHarness.default, { props: { initialData } }).body;
    assert.equal(html, again);
    const ssrWindow = new Window();
    try {
      ssrWindow.document.body.innerHTML = html;
      const options = [...ssrWindow.document.querySelectorAll('.signal-cloud .options button')];
      assert.deepEqual(options.map((option) => option.textContent.trim()),
        ['alpha first', 'alpha second', 'beta first', 'beta second']);
      assert.deepEqual(options.map((option) => option.getAttribute('aria-pressed')),
        ['false', 'false', 'false', 'false']);
    } finally { await ssrWindow.happyDOM.close(); }
    assert.doesNotMatch(html, /- alpha question:|- beta question:/);
    const emptyHtml = svelteServer.render(ssrHarness.default, {
      props: { initialData: data('a', []) }
    }).body;
    assert.doesNotMatch(emptyHtml, /class="(?:visitor-zone|visitor-brief|signal-cloud)\b/);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }

  const page = await mountPage(initialData, [
    [key('a', 'alpha'), 'second'], [key('a', 'beta'), 'removed-option'],
    [key('a', 'unassociated'), 'first'], [key('other-item', 'alpha'), 'first']
  ], { html });
  try {
    assert.ok(page.originalCloud);
    assert.equal(page.target.querySelector('.signal-cloud'), page.originalCloud);
    assert.deepEqual(selected(page), ['alpha second']);
    assert.match(brief(page), /- alpha question: alpha second/);
    assert.doesNotMatch(brief(page), /- beta question:|unassociated|other-item/);
    assert.equal(page.window.localStorage.getItem(key('a', 'beta')), 'removed-option');
  } finally { await page.close(); }
});
