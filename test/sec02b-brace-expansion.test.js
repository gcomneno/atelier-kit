import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import test from 'node:test';
const require = createRequire(import.meta.url);
const copies = [
  ['1.1.22', '../node_modules/@ts-morph/common/node_modules/brace-expansion/index.js'],
  ['5.1.2', '../node_modules/brace-expansion/dist/esm/index.js']
];
for (const [version, relative] of copies) {
  const entry = new URL(relative, import.meta.url);
  test(`brace-expansion ${version} ordinary expansions`, async () => {
    const packageFile = version.startsWith('1') ? new URL('./package.json', entry) : new URL('../../package.json', entry);
    assert.equal(require(fileURLToPath(packageFile)).version, version);
    const { default: expand } = await import(entry.href);
    assert.deepEqual(expand('asset-{a,b}-{01..03}.png'), ['asset-a-01.png', 'asset-a-02.png', 'asset-a-03.png', 'asset-b-01.png', 'asset-b-02.png', 'asset-b-03.png']);
    assert.deepEqual(expand('x{a,{b,c}}'), ['xa', 'xb', 'xc']);
    assert.deepEqual(expand('literal\\{a,b\\}'), ['literal{a,b}']);
  });
  test(`brace-expansion ${version} nested inputs terminate within a worker budget`, { timeout: 6000 }, async () => {
    const worker = new Worker(new URL('./fixtures/sec02b/brace-worker.js', import.meta.url), {
      workerData: fileURLToPath(entry), resourceLimits: { maxOldGenerationSizeMb: 48, maxYoungGenerationSizeMb: 8 }
    });
    let timer;
    try {
      await new Promise((/** @type {(value?: undefined) => void} */ resolve, reject) => {
        let completed = false;
        timer = setTimeout(() => { reject(new Error('brace expansion exceeded 4 seconds')); void worker.terminate(); }, 4000);
        worker.once('message', (message) => { completed = message === 'bounded'; });
        worker.once('error', reject);
        worker.once('exit', (code) => code === 0 && completed ? resolve() : reject(new Error(`worker exited ${code} without bounded result`)));
      });
    } finally { clearTimeout(timer); await worker.terminate(); }
  });
}
