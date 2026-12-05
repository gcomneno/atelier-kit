# ADR 0012: Common Node 24 runtime baseline

## Status

Accepted — SEC-NODE24, PR A.

## Context

The security hardening baseline needs one supported Node major across local
work, CI, client scaffolds, Desktop tooling and Vercel functions. Consumer
manifests and deployment configuration remain consumer-owned.

## Decision

- Support Node 24 LTS only, minimum 24.11.0; root and Desktop declare
  `engines.node: ">=24.11.0 <25"`.
- Recommend a qualified patched Node 24.x for development. `.nvmrc` selects 24;
  system configuration and NVM defaults are not changed.
- Retain Node 24 in Ubuntu and native Windows CI, record resolved Node/npm,
  and run canonical `npm test` on Ubuntu.
- Select `nodejs24.x` explicitly through the existing Vercel adapter.
- Pin `@types/node` exactly to 24.19.4. Keep unrelated dependency resolutions
  and previous security remediations intact.
- Desktop uses installed Node; it does not bundle a runtime. Windows ia32 is
  unsupported.
- Fresh scaffolds inherit the baseline. The current Kit upgrader refuses
  before consumer mutation unless `engines.node` exactly matches the baseline.
  Equivalent or broader ranges require manual review. Migration of Node,
  dependencies/lockfile and deployment configuration is separately scoped;
  ordinary upgrades do not rewrite these consumer-owned requirements.

## Consequences

Older consumers must use the current Kit upgrader and a separately reviewed
migration. Historical consumer-local upgraders cannot enforce a check they do
not contain. This is a bounded refusal, not an automatic migration framework.
Custom/preserved Vite configuration keeps its existing ownership semantics.
Runtime authority boundaries and SvelteKit 2 behavior remain unchanged.
Local qualification supports the Node 24 baseline; it does not establish complete
Desktop operation or production deployment qualification. Native Windows CI
remains a separate pending gate for this PR.

## SEC-NODE24 qualification

Evidence supplied for `feat/node24-baseline`, canonical baseline
`c2781a31246e116d7663ee1609939fe9cc492604`, HEAD `fb02e68`:

- Local Ubuntu 26.04.1 LTS, Linux x64; Node 24.22.1, npm 11.19.1;
  Rust/Cargo 1.100.1, stable minimal toolchain, automatically selected by Rustup
  as default. Installed 21 Tauri native development packages; no package
  removals or general system upgrade. NVM default unchanged.
- Canonical `npm test`: 1002 tests, 1001 pass, 0 fail, one native Windows test
  skipped. This run predates final test-only JSDoc corrections; focused baseline
  tests passed after those corrections. Static check, content validation and
  production build passed. Generated Vercel runtime is `nodejs24.x`; existing
  Sharp tracing warnings remain. These are local results, not PR CI results.
- Standalone Studio startup, navigation, content loading, save and Visitor
  preview passed manually. Its GUI build was invoked, but the result disappeared
  after a Vite reload; the GUI build exit status was not independently captured.
  Terminal production build passed; GUI shutdown passed by operator report.
- Desktop native compilation/startup, folder selection/valid-site acceptance,
  path persistence across restart, Studio launch/rendering and direct Visitor
  HTTP/browser access passed. Both Desktop and embedded Studio preview opening
  failed. Stop reported success while a Vite descendant still served HTTP 200
  on port 5173. Complete Desktop qualification is therefore not established.

```text
NODE24_AUTOMATED_QUALIFICATION=PASS
STUDIO_FUNCTIONAL_QUALIFICATION=PASS_WITH_UX_FINDINGS
DESKTOP_FUNCTIONAL_QUALIFICATION=PARTIAL
NODE24_REGRESSION=NOT_DEMONSTRATED
DESKTOP_HARDENING=REQUIRED
PRODUCTION_DEPLOYMENT_QUALIFICATION=NOT_ESTABLISHED
```

Preview failure causes are unresolved. Neither preview nor termination findings
are proven Node 24 regressions or proven pre-existing defects. Isolated Vercel
packaging qualification and native Windows CI are pending; actual Windows
Desktop operation is not qualified. Actual external deployment is unverified.

The [Desktop hardening dossier](desktop-hardening-findings.md) records evidence,
priorities, acceptance criteria and the canonical-repository test-isolation
incident. That incident is a qualification-process deficiency, not automatically
an application security defect. Future save/publication tests must use an
isolated disposable client site with safe remote and deployment boundaries.
