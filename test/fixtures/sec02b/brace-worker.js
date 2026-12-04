import assert from 'node:assert/strict';
import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
const { default: expand } = await import(pathToFileURL(workerData).href);
// Modest input sizes, with a second layer of worker memory/time bounds.
for (const input of ['{'.repeat(1200) + 'a,b' + '}'.repeat(1200), '{a}' + '}'.repeat(1200) + ',z}', '{{a,b},{c,d}}']) {
  const result = expand(input);
  assert.ok(Array.isArray(result) && result.length > 0 && result.length <= 100_000);
  assert.ok(result.every((value) => typeof value === 'string'));
  assert.ok(result.reduce((sum, value) => sum + value.length, 0) <= 4_000_000);
}
assert.ok(parentPort, 'fixture runs only inside a worker');
parentPort.postMessage('bounded');
