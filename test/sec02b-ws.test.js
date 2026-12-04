import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import WebSocket, { WebSocketServer } from 'ws';
import { event, listen } from './fixtures/sec02b/network.js';

/** @param {import('node:test').TestContext} t @param {{ maxPendingAutoPongs?: number }} [options] */
async function pair(t, options = {}) {
  const server = http.createServer();
  const wss = new WebSocketServer({ server, ...options });
  wss.on('error', () => {}); // The underlying server's listen promise reports failures.
  t.after(() => {
    for (const peer of wss.clients) peer.terminate();
    wss.close();
  });
  const url = await listen(t, server);
  const connected = event(wss, 'connection');
  const client = new WebSocket(url.replace('http:', 'ws:'));
  t.after(() => client.terminate());
  const [[peer]] = await Promise.all([connected, event(client, 'open')]);
  return { peer, client };
}

test('ws loopback connection, message, automatic pong and clean close', { timeout: 5000 }, async (t) => {
  const { peer, client } = await pair(t);
  const received = event(peer, 'message');
  client.send('atelier');
  const [message, binary] = await received;
  assert.equal(message.toString(), 'atelier');
  assert.equal(binary, false);
  const echoed = event(client, 'message');
  peer.send(message);
  assert.equal((await echoed)[0].toString(), 'atelier');
  const pong = event(peer, 'pong');
  peer.ping('bounded');
  assert.equal((await pong)[0].toString(), 'bounded');
  const closed = Promise.all([event(client, 'close'), event(peer, 'close')]);
  client.close(1000, 'done');
  for (const [code, reason] of await closed) {
    assert.equal(code, 1000);
    assert.equal(reason.toString(), 'done');
  }
});

for (const limit of [undefined, 2]) {
  test(`ws terminates at the ${limit ?? 'default (60)'} pending automatic-pong budget`, { timeout: 5000 }, async (t) => {
    const { peer, client } = await pair(t, limit === undefined ? {} : { maxPendingAutoPongs: limit });
    const closed = Promise.all([event(client, 'close'), event(peer, 'close')]);
    let pongs = 0;
    // Hold write-completion callbacks to simulate backpressure deterministically.
    // At most 61 tiny real incoming frames; no flood or large buffers needed.
    peer.pong = () => { pongs += 1; };
    for (let i = 0; i <= (limit ?? 60); i += 1) client.ping(String(i));
    for (const [code] of await closed) assert.equal(code, 1006);
    assert.equal(pongs, limit ?? 60);
  });
}
