# Atelier Desktop

Tauri 2 wrapper for local Atelier-Kit client sites ([#60](https://github.com/gcomneno/atelier-kit/issues/60)).

Hides the terminal for day-to-day maintenance: pick a site folder, start the dev server and open `/studio` in a native window.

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

macOS remains an advertised build/handoff target; DH-01 compatibility is currently
**blocked**, with no approved support withdrawal. Static review found a generic
ownership-type inference blocker in `manager::spawn`. Once corrected, the current
unsupported-platform branch would still refuse server launch because macOS
containment is unresolved. No native macOS build, package or GUI was qualified.
The [platform assessment](../docs/architecture/desktop-lifecycle-core.md#macos-regression-and-operator-decision)
records the required operator decision. Historical prerequisites and output paths
remain below; they are not evidence of a usable current bundle.

Standalone `npm run studio:launch` remains the documented local alternative; it
requires a terminal and does not qualify or replace the macOS Desktop contract.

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

Ship the bundle appropriate for the client OS only after native qualification.
These are documented output paths, not evidence that DH-01 production packages
have been built or qualified. macOS handoff is blocked as described above.

## Client workflow

1. Operator scaffolds the site, runs first deploy and installs dependencies (`npm install`).
2. Operator installs **Atelier Desktop** on the client machine (or ships an AppImage / installer).
3. Client opens Atelier Desktop → **Choose site folder** → selects their project folder.
4. Client clicks **Open studio** — dev server starts with `ATELIER_STUDIO=1` on `127.0.0.1:5173`.
5. Studio opens at `http://127.0.0.1:5173/studio` in a dedicated window.
6. **Open preview** shows the public site at `/` in the default browser.
7. **Publish live** remains in `/studio/readiness` inside the studio webview (Git + Vercel).

### System tray

Right-click the tray icon:

- **Open site folder** — reveal project files in the file manager
- **Open studio** — start or focus the Studio after owned HTTP readiness
- **Open preview** — public site in browser
- **Stop dev server** — cancel startup or stop the entire owned server boundary
- **Retry cleanup** — retry retained ownership after an unverified stop
- **Quit**

The last chosen site folder is remembered between sessions.

## Technical notes

Matches `scripts/studio-launch.js`:

```bash
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
# env: ATELIER_STUDIO=1
```

Validates `config/site.yaml` before starting.

The [DH-01 lifecycle manager](../docs/architecture/desktop-lifecycle-core.md)
serializes controller, tray, site replacement and application exit through one
owner. Linux uses the private supervisor; Windows uses a creation-time Job Object
and private console. Readiness requires native listener ownership and bounded
HTTP checks. A responding foreign port is never adopted or terminated.

The controller exposes idle, starting, running, stopping and cleanup-failed
phases. Stop stays available during startup. Failed cleanup blocks starts,
replacement and normal application exit; keep Desktop open and use **Retry
cleanup**. Successful Stop requires verified whole-boundary cleanup. Normal
Quit waits for that proof; after a failed Quit and successful retry, choose Quit
again. Closing the final window follows the same cleanup gate, without hiding
it. Closing one of multiple windows does not itself stop the server.

Accepted Linux qualification includes 59 Rust unit tests, 26 native integration
tests and three isolated GUI lifecycle cycles covering Stop/restart and site
replacement. Restarting Studio reuses its window or creates one if closed; the
window can remain visible after its server stops. Closing the controller leaves
Studio open. Closing the remaining Studio window ended the isolated application
session with status zero, but PID namespace teardown may mask residual cleanup:
independent GUI Quit cleanup proof remains partial. An observed GTK widget
diagnostic has no established root cause.

Interactive tray qualification was not performed. Windows compilation, native
debug/release execution and GUI qualification remain unverified; macOS has the
compatibility blocker above. Production packaging and deployment qualification
remain separate and unestablished. See the
[lifecycle evidence](../docs/architecture/desktop-lifecycle-core.md#evidence-consolidation-and-compatibility-assessment--dh-01e5a)
for accepted results, limits and remaining gates. Preview, picker, persistence
and UX findings remain open for DH-02 through DH-05.

## Out of scope (v0.1.0)

- Bundled Node.js runtime
- Auto-updater
- In-app Vercel OAuth

## Related

- [ADR 0004 Phase 2](../docs/architecture/adr-0004-desktop-wrapper-research.md)
- [Spike doc](../docs/architecture/spike-tauri-desktop-phase2.md)
- [Operator handoff playbook](../docs/product/operator-handoff-playbook.md)
