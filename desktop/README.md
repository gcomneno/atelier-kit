# Atelier Desktop

Tauri 2 wrapper for local Atelier-Kit client sites ([#60](https://github.com/gcomneno/atelier-kit/issues/60)).

Hides the terminal for day-to-day maintenance: pick a site folder, start the dev server and open `/studio` in a native window.

## Delivery priority and qualification

P0 is Visitor and standalone Studio; P1 is Desktop Linux; P2 Desktop Windows hardening is suspended; P3 Desktop macOS hardening is backlog. Windows and macOS are not lifecycle-qualified. Prefer standalone Studio (`npm run studio:launch`) for operator handoff while Desktop qualification remains incomplete.

DH-01-LINUX reuses the Linux backend from `718719c`. The
[lifecycle record](../docs/architecture/desktop-lifecycle-core.md#fresh-linux-qualification-and-superseding-closure-decision--2026-12-06)
separates historical evidence from fresh qualification: lifecycle Rust tests
**59 passed, zero failures**; native Linux integration **26 passed, zero failures**;
canonical `npm test`, static check, content validation, application build, Desktop
frontend build and native Tauri debug build **PASS**.

Desktop startup, Studio startup with disposable `site-a`, and final-window
shutdown **PASS**. Shutdown ran on the real Linux host without PID namespace
isolation, Ctrl+C, manual process termination or explicit Stop dev server.
Desktop exited **0**, the fixture cwd scan found **0** residual processes, and
port **5173** had no listeners. These observations do not establish exhaustive
process enumeration or universal descendant containment; native authority
limitations remain documented in the lifecycle record.

**Superseding closure decision:** DH-01-LINUX delivery documentation gate **PASS**;
DSK-010 **corrected on Linux within the qualified scope**. Tray visibility and
tray actions remain **NOT_VERIFIED**; the operator explicitly approved delivery
without completed interactive tray qualification. Untested interactive scenarios
are not PASS. Existing Sharp tracing warnings remain deferred to Vercel packaging
qualification; the AppIndicator deprecation warning remains; the default-window
sizing defect remains deferred. Windows experimental qualification remains
suspended at **69 passed, 27 failed, 1 ignored**; Windows release qualification
is incomplete and macOS remains backlog. PR #381 and its source branch remain
untouched by this consolidation.

Only Linux compiles the new serialized lifecycle backend. Other platforms preserve baseline npm launch, direct-child kill/wait cleanup and TCP readiness; surviving descendants and foreign listeners are existing limitations. Build/output paths below describe tooling, not Windows/macOS qualification or a handoff recommendation.

Linux runtime requires pidfds (`pidfd_open`, `pidfd_send_signal`), process groups, subreaper support, Unix socket peer credentials and accessible `/proc` process/socket ownership evidence, in addition to Node/npm and Tauri prerequisites. Native fixtures require Python 3. Missing/denied facilities, unverifiable ownership or failed readiness fail closed, without a legacy Linux fallback. Cleanup failure retains the run and enables **Retry cleanup**, blocks new starts/site replacement and prevents normal exit from claiming successful cleanup. Do not terminate unrelated processes by port/name.

The controller selects `linux-lifecycle-v1` or `baseline-v1` through the backend's `get_backend_protocol` command. Browser OS never selects backend authority; unavailable/unknown protocol disables actions.

## Prerequisites

Use a qualified patched Node 24.x. Desktop uses the installed Node runtime;
it does not bundle Node. Windows ia32 is unsupported.

### All platforms

- [Node.js](https://nodejs.org/) 24 LTS only, minimum 24.11.0 (`>=24.11.0 <25`) and npm (client site must have run `npm install` once)
- [Rust](https://rustup.rs/) stable (`rustup default stable`)

### Linux (Ubuntu / Debian)

```bash
sudo apt update
sudo apt install -y \
  libwebkit2gtk-4.1-dev \
  libgtk-3-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  build-essential \
  curl \
  wget \
  file \
  libssl-dev \
  pkg-config
```

See [Tauri Linux prerequisites](https://v2.tauri.app/start/prerequisites/#linux).

### macOS

```bash
xcode-select --install
```

See [Tauri macOS prerequisites](https://v2.tauri.app/start/prerequisites/#macos).

### Windows

- [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
- [WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) (usually preinstalled on Windows 11)

See [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/#windows).

## Development

From the **atelier-kit** repository root:

```bash
cd desktop
npm install
npm run tauri dev
```

**Do not** open `http://localhost:1420` in a normal browser (`npm run dev` alone). The UI needs the Tauri webview to call the Rust backend (`invoke`). In a browser you will see `Cannot read properties of undefined (reading 'invoke')`.

The shell window opens on port `1420`. Choose a client site folder (e.g. `../luna-argento`) and click **Open studio**.

## Production build

```bash
cd desktop
npm run tauri build
```

### Linux output

- Binary: `src-tauri/target/release/atelier-desktop`
- AppImage: `src-tauri/target/release/bundle/appimage/atelier-desktop_0.1.0_amd64.AppImage`
- `.deb`: `src-tauri/target/release/bundle/deb/`

### macOS output

- `.app` and `.dmg` under `src-tauri/target/release/bundle/dmg/`

### Windows output

- `.msi` and `.exe` under `src-tauri/target/release/bundle/msi/` and `nsis/`

Use standalone Studio for current operator handoff. Desktop bundles require applicable qualification before recommendation.

## Client workflow

1. Operator scaffolds the site, runs first deploy and installs dependencies (`npm install`).
2. Operator installs **Atelier Desktop** on the client machine (or ships an AppImage / installer).
3. Client opens Atelier Desktop → **Choose site folder** → selects their project folder.
4. Client clicks **Open studio** — dev server starts with `ATELIER_STUDIO=1` on `127.0.0.1:5173`.
5. Studio opens at `http://127.0.0.1:5173/studio` in a dedicated window.
6. **Open preview** shows the public site at `/` in the default browser.
7. **Publish live** remains in `/studio/readiness` inside the studio webview (Git + Vercel).

### System tray

Tray visibility and the actions below remain **NOT_VERIFIED** in the fresh Linux
qualification. These entries describe the intended controls.

Right-click the tray icon:

- **Open site folder** — reveal project files in the file manager
- **Open preview** — public site in browser
- **Stop dev server** — stop `npm run dev`
- **Quit**

The last chosen site folder is remembered between sessions.

## Technical notes

Matches `scripts/studio-launch.js`:

```bash
npm run dev -- --host 127.0.0.1 --port 5173
# env: ATELIER_STUDIO=1
```

Validates `config/site.yaml` before starting.

## Out of scope (v0.1.0)

- Bundled Node.js runtime
- Auto-updater
- In-app Vercel OAuth

## Related

- [ADR 0004 Phase 2](../docs/architecture/adr-0004-desktop-wrapper-research.md)
- [Spike doc](../docs/architecture/spike-tauri-desktop-phase2.md)
- [Operator handoff playbook](../docs/product/operator-handoff-playbook.md)
