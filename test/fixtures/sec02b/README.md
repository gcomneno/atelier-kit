SEC-02b focused dependency regressions

Run from the Atelier-Kit root on Ubuntu with the existing installed dependencies
and a Node version supported by the repository toolchain. No installation,
external service, production build or environment credentials are needed.

```bash
node --test --test-concurrency=1 test/sec02b-happy-dom.test.js test/sec02b-adapter.test.js test/sec02b-brace-expansion.test.js test/sec02b-ws.test.js test/sec02b-undici.test.js
node --test --test-concurrency=1 test/studio-field-label-adoption.test.js test/book-reading-characterization.test.js
```

All five new test files are discovered automatically by scripts/run-tests.js.
The fixtures directory is excluded from discovery by the established runner.

Coverage and bounds:

- Happy DOM: default iframe, CSS and style-preload loading makes no requests;
  intercepted CSS loading is a positive control. Interception prevents network
  access even if a default regresses. Host-only and parent-domain cookies stay
  isolated from siblings, foreign domains and lookalike suffixes.
- Adapter: execute the installed private static configuration function in a VM,
  with the installed escape_src helper. Generated prerendered page/redirect
  patterns match literal regex punctuation and reject neighbors, including a
  trailing literal dollar sign and both slash conventions. This follows the
  installed-function isolation pattern in cross-spawn-windows.test.js. It does
  not prove Vercel platform behavior or run a deployment/build.
- Brace expansion: exercise both physical installed branches, ordinary sequence,
  nested and escaped expansions, and modest pathological nesting/rewrite inputs.
  Each pathological group runs in a worker limited to four seconds and a 48 MiB
  old / 8 MiB young heap. Termination and output size are asserted; no large
  expansion bomb is used.
- ws: local messages, pong and close handshake; default (60) and configured (2)
  pending-pong limits. Holding pong write callbacks simulates backpressure with
  at most 61 tiny incoming pings, avoiding a network flood or slow-reader race.
- Undici: import the exact @vercel/blob 6.29.2 and @vercel/sandbox 7.30.5 copies,
  checking their versions rather than resolving the unchanged root 5.x copy.
  Each gets plain HTTP, valid gzip, body abort/socket cleanup, a subsequent
  request, self-signed TLS rejection, invalid gzip/deflate/Brotli, and clean and
  abrupt WebSocket peer closure. Decompression must fail with a decoder error,
  rather than merely timing out or failing to connect.

Network fixtures bind only to 127.0.0.1 on ephemeral ports, impose event/request
and test deadlines, track/destroy accepted sockets and destroy dispatchers.
They fail normally if the environment prohibits listening; EPERM in a sandbox
requires host validation and is not evidence of a dependency regression.

localhost-key.pem is a deliberately public, test-only private key generated for
this fixture. Never use it for real services. Its self-signed certificate is
untrusted; tests retain normal certificate verification. Tests read the static
fixtures and do not invoke OpenSSL or other subprocesses.

Existing coverage reused / deliberate omissions:

- studio-field-label-adoption.test.js already checks installed component SSR,
  translations, hydration node reuse and native form-control semantics.
- book-reading-characterization.test.js already checks semantic DOM rendering,
  safe metadata, structured/legacy content and SSR/hydration.
- These existing DOM contracts remain unchanged; duplicating their component
  harnesses would not add dependency-specific coverage. Other established DOM
  tests remain available to the operator's canonical suite.
- Pinned Undici 5 copies, real Vercel deployment behavior, large resource
  exhaustion payloads, and real network saturation are outside this bounded
  regression scope. No production code, dependency or CI changes are needed.
