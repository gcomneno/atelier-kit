import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { WebSocketServer } from 'ws';
import { event, listen } from './fixtures/sec02b/network.js';

const require = createRequire(import.meta.url);
// Exact physical copies, deliberately bypassing the pinned root/Node Undici 5.
const copies = [
  ['6.29.2', '../node_modules/@vercel/blob/node_modules/undici/'],
  ['7.30.5', '../node_modules/@vercel/sandbox/node_modules/undici/']
];
for (const [version, relative] of copies) {
  const base = new URL(relative, import.meta.url);
  assert.equal(require(fileURLToPath(new URL('package.json', base))).version, version);
  const { Agent, fetch, WebSocket } = require(fileURLToPath(new URL('index.js', base)));
  /** @param {import('node:test').TestContext} t */
  function agent(t) {
    const dispatcher = new Agent({ connect: { timeout: 2000 }, headersTimeout: 2500, bodyTimeout: 2500 });
    t.after(() => dispatcher.destroy());
    return dispatcher;
  }

  test(`Undici ${version} local HTTP, compression and abort cleanup`, { timeout: 8000 }, async (t) => {
    /** @type {import('node:net').Socket | undefined} */
    let abortedSocket;
    const url = await listen(t, http.createServer((request, response) => {
      if (request.url === '/hang') {
        abortedSocket = request.socket;
        response.writeHead(200); response.flushHeaders();
      } else if (request.url === '/gzip') {
        response.writeHead(200, { 'content-encoding': 'gzip' });
        response.end(gzipSync('compressed atelier'));
      } else { response.end('atelier'); }
    }));
    const dispatcher = agent(t);
    for (const [path, expected] of [['/', 'atelier'], ['/gzip', 'compressed atelier']]) {
      const response = await fetch(url + path, { dispatcher, signal: AbortSignal.timeout(2500) });
      assert.equal(response.status, 200);
      assert.equal(await response.text(), expected);
    }
    const controller = new AbortController();
    const response = await fetch(url + '/hang', { dispatcher, signal: controller.signal });
    assert.ok(abortedSocket);
    const socketClosed = event(abortedSocket, 'close');
    const body = response.text();
    controller.abort();
    await assert.rejects(body, { name: 'AbortError' });
    await socketClosed;
    // The dispatcher must still be usable after canceling the pending body.
    assert.equal(await (await fetch(url, { dispatcher, signal: AbortSignal.timeout(2500) })).text(), 'atelier');
  });

  test(`Undici ${version} rejects untrusted local TLS certificates`, { timeout: 5000 }, async (t) => {
    let requests = 0;
    const server = https.createServer({
      key: fs.readFileSync(new URL('./fixtures/sec02b/localhost-key.pem', import.meta.url)),
      cert: fs.readFileSync(new URL('./fixtures/sec02b/localhost-cert.pem', import.meta.url))
    }, (_request, response) => { requests += 1; response.end('must not be reached'); });
    server.on('tlsClientError', () => {});
    const url = (await listen(t, server)).replace('http:', 'https:');
    await assert.rejects(fetch(url, { dispatcher: agent(t), signal: AbortSignal.timeout(2500) }),
      (error) => error instanceof TypeError && error.cause instanceof Error && 'code' in error.cause && error.cause.code === 'DEPTH_ZERO_SELF_SIGNED_CERT');
    assert.equal(requests, 0);
  });

  test(`Undici ${version} rejects malformed compressed bodies`, { timeout: 8000 }, async (t) => {
    const url = await listen(t, http.createServer((request, response) => {
      response.writeHead(200, { 'content-encoding': (request.url ?? '').slice(1) });
      response.end(Buffer.from('not a compressed stream'));
    }));
    const dispatcher = agent(t);
    for (const encoding of ['gzip', 'deflate', 'br']) {
      await assert.rejects(async () => {
        const response = await fetch(`${url}/${encoding}`, { dispatcher, signal: AbortSignal.timeout(2500) });
        assert.equal(response.status, 200);
        await response.text();
      }, (error) => error instanceof TypeError && error.cause instanceof Error &&
        'code' in error.cause && typeof error.cause.code === 'string' &&
        (encoding === 'br' ? /^ERR_.*PADDING_2$/.test(error.cause.code) : error.cause.code === 'Z_DATA_ERROR'));
    }
  });

  for (const abrupt of [false, true]) {
    test(`Undici ${version} WebSocket ${abrupt ? 'abrupt' : 'clean'} peer closure completes`, { timeout: 5000 }, async (t) => {
      const server = http.createServer();
      const wss = new WebSocketServer({ server });
      wss.on('error', () => {}); // Listen failures are reported by the HTTP server.
      t.after(() => { for (const peer of wss.clients) peer.terminate(); wss.close(); });
      const url = await listen(t, server);
      const connected = event(wss, 'connection');
      const socket = new WebSocket(url.replace('http:', 'ws:'), { dispatcher: agent(t) });
      t.after(() => { if (socket.readyState < 2) socket.close(); });
      const [[peer]] = await Promise.all([connected, event(socket, 'open')]);
      const message = event(socket, 'message');
      peer.send('atelier');
      assert.equal((await message)[0].data, 'atelier');
      const closed = Promise.all([event(socket, 'close'), event(peer, 'close')]);
      if (abrupt) peer.terminate();
      else peer.close(1000, 'done');
      const [[close], [peerCode]] = await closed;
      assert.equal(close.code, abrupt ? 1006 : 1000);
      assert.equal(close.reason, abrupt ? '' : 'done');
      assert.equal(close.wasClean, !abrupt);
      assert.equal(peerCode, abrupt ? 1006 : 1000);
    });
  }
}
