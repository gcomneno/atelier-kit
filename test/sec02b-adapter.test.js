import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';

const entry = import.meta.resolve('@sveltejs/adapter-vercel');
const { escape_src } = await import(new URL('./utils.js', entry).href);
// Like the installed cross-spawn parser test, isolate the installed private
// function rather than reproduce it or run an unrelated production build.
const source = fs.readFileSync(fileURLToPath(entry), 'utf8');
const start = source.indexOf('function static_vercel_config(');
const end = source.indexOf('\nasync function create_function_bundle(', start);
assert.ok(start > 0 && end > start, 'installed adapter static config function must be found');
/** @typedef {{ src: string, dest?: string, status?: number, headers?: { Location?: string } }} StaticRoute */
/** @type {(builder: object, config: object, dir: string) => { routes: StaticRoute[], overrides: Record<string, { path: string }> }} */
const staticConfig = vm.runInNewContext(`(${source.slice(start, source.lastIndexOf('\n}', end) + 2)})`, {
  escape_src, process: { env: {} }
});

test('adapter prerendered pages and redirects match regex characters literally', () => {
  const paths = ['/plain', '/v1.0', '/a+b', '/item[1]', '/group(x)', '/cost$', '/a^b', '/a|b', '/a{2}', '/star*', '/query?', '/back\\slash', '/trailing.v1+/'];
  const config = staticConfig({
    prerendered: {
      pages: new Map(paths.map((path, i) => [path, { file: `${i}.html` }])),
      redirects: new Map([['/old.v1+$', { location: '/plain', status: 301 }]])
    }, getAppPath: () => '_app'
  }, {}, '/unused');
  // Model Vercel's implicit anchors and slash normalization, including its
  // special handling of a trailing literal "$" (the reason hex escaping matters).
  /** @param {string} src @param {string} path */
  const matches = (src, path) => new RegExp(`^${src.replaceAll('\\/', '/')}${src.endsWith('$') ? '' : '$'}`).test(path);
  for (const [i, path] of paths.entries()) {
    assert.equal(config.overrides[`${i}.html`].path, path.slice(1).replace(/\/$/, ''));
    const counterpart = path.endsWith('/') ? path.slice(0, -1) : `${path}/`;
    const route = config.routes.find((route) => route.dest === counterpart);
    const redirect = config.routes.find((route) => route.status === 308 && route.headers?.Location === path);
    assert.ok(route && redirect);
    assert.ok(matches(route.src, path), path);
    assert.ok(matches(redirect.src, counterpart), path);
    for (const neighbor of [path + 'x', path + '/child', '/prefix' + path, path.replace(/[.*+?^${}()|[\]\\]/g, ''), path.replace(/[.*+?^${}()|[\]\\]/g, 'X')]) {
      if (neighbor !== path) assert.equal(matches(route.src, neighbor), false, `${path} must not match ${neighbor}`);
    }
  }
  const old = config.routes.find((route) => route.status === 301);
  assert.ok(old);
  for (const path of ['/old.v1+$', '/old.v1+$/']) assert.ok(matches(old.src, path));
  for (const path of ['/oldXv11', '/old.v1+$extra', '/old.v1+$/child']) assert.equal(matches(old.src, path), false);
});
