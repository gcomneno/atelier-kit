import { once } from 'node:events';

// All listeners are loopback-only, on ephemeral ports. Register cleanup before
// listen so failures also release resources. Never silently skip socket errors.
/** @param {import('node:test').TestContext} t @param {import('node:http').Server} server */
export async function listen(t, server) {
  /** @type {Set<import('node:net').Socket>} */
  const sockets = new Set();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
  });
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    if (server.listening) await new Promise((resolve) => server.close(resolve));
  });
  const ready = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await ready;
  return `http://127.0.0.1:${(/** @type {import('node:net').AddressInfo} */ (server.address())).port}`;
}

/** @param {import('node:events').EventEmitter | EventTarget} target @param {string} name */
export function event(target, name) {
  const options = { signal: AbortSignal.timeout(2500) };
  return 'addEventListener' in target ? once(target, name, options) : once(target, name, options);
}
