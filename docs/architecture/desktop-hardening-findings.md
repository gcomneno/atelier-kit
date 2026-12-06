# Desktop hardening findings — SEC-NODE24

## DH-01-LINUX disposition — 2026-12-06

P0 is Visitor and standalone Studio; P1 is Desktop Linux; P2 Desktop Windows hardening is suspended; P3 Desktop macOS hardening is backlog. Windows and macOS are not lifecycle-qualified. Prefer standalone Studio (`npm run studio:launch`) for operator handoff while Desktop qualification remains incomplete.

DSK-010 is **corrected on Linux within the qualified scope**. The
[fresh qualification and superseding closure decision](desktop-lifecycle-core.md#fresh-linux-qualification-and-superseding-closure-decision--2026-12-06)
record 59 lifecycle Rust tests and 26 native Linux integration tests passed, with
zero failures; canonical `npm test`, static check, content validation, application
build, Desktop frontend build and native Tauri debug build all PASS. No fresh
canonical npm test count is asserted.

Desktop startup, Studio startup with disposable `site-a`, and final-window
shutdown PASS on the real Linux host, without PID namespace isolation, Ctrl+C,
manual process termination or explicit Stop dev server. Desktop exited 0; the
fixture cwd scan found zero residual processes and port 5173 had no listeners.
These observations do not establish exhaustive process enumeration or universal
descendant containment; documented native authority limitations remain.

**Superseding closure decision:** the DH-01-LINUX delivery documentation gate is
**PASS**. The operator explicitly approved delivery without completed interactive
tray qualification: tray visibility and tray actions remain **NOT_VERIFIED**.
This supersedes the earlier pending shutdown/tray delivery gate, without marking
untested interactive scenarios PASS. Sharp tracing warnings remain deferred to
Vercel packaging qualification; the AppIndicator deprecation warning remains;
the default-window sizing defect remains deferred.

Windows and macOS retain baseline direct-child cleanup/TCP readiness. Windows
experimental qualification remains suspended at **69 passed, 27 failed, 1 ignored**;
Windows release qualification is incomplete and macOS remains backlog. PR #381
and its source branch remain untouched. Earlier findings and
[source-work results](desktop-lifecycle-core.md#historical-linux-qualification-from-the-source-work)
below are historical evidence, not fresh qualification or a mandate for broader work.

## Historical SEC-NODE24 scope and evidence

This dossier is the basis for dedicated hardening issue work, not a record of
completed fixes or permission to broaden runtime authority. The Node decision
and consolidated qualification are in [ADR 0012](adr-0012-node24-runtime-baseline.md).
Local/Desktop authoring boundaries remain those of
[ADR 0007](adr-0007-production-safe-studio-desktop.md) and current runtime
contracts. No implementation change is part of this consolidation.

Repository scope: `feat/node24-baseline`, canonical baseline
`c2781a31246e116d7663ee1609939fe9cc492604`, HEAD
`fb02e681ed2b5f9e9e54c45cee8b0f8ae37ca783`, with the existing 20 working-tree
changes retained as the qualification context. HEAD identifies the committed
base, not a commit containing those uncommitted changes.

Evidence classes used below:

- **Interactive:** maintainer-supplied SEC-NODE24 observations on Ubuntu
  26.04.1 LTS, Linux x64, Node 24.22.1/npm 11.19.1, Rust/Cargo 1.100.1.
  These observations were not re-executed during documentation consolidation.
- **Static:** inspected current Rust/controller/Studio source, linked below.
  Static confirmation does not imply a reproduced platform failure.
- **Hypothesis/opportunity/dismissed:** explicitly distinguished from confirmed
  defects. Severity is a triage assessment; priority determines work order.

Native compilation/startup, native folder selection and valid-site acceptance,
path persistence across restart, Desktop-to-Studio launch, Studio rendering and
direct Visitor HTTP/browser access passed locally. Preview opening and complete
server termination did not. Desktop qualification is **PARTIAL**. Node 24
regression is **NOT_DEMONSTRATED**: no comparative evidence establishes these
failures as either Node 24 regressions or pre-existing defects.

The local canonical suite reported 1002 tests, 1001 pass, zero failures and one
native Windows skip before final test-only JSDoc corrections; focused baseline
tests passed afterward. Static check, content validation and terminal production
build passed. These results do not replace pending native Windows PR CI,
actual Windows Desktop operation, or isolated Vercel packaging qualification.
Generated `nodejs24.x` is not proof of deployment; existing Sharp tracing
warnings remain. Production deployment qualification is **NOT_ESTABLISHED**.

## Priorities and issue boundaries

| Priority | Findings | Required disposition |
| --- | --- | --- |
| P1 (historical) | DSK-010 | Corrected on Linux within qualified scope by the superseding decision above; Windows qualification incomplete |
| P1 | DSK-007, DSK-008 | Diagnose and restore both preview entry points; use DSK-009 only as a hypothesis |
| P2 | DSK-001–005 | Correct confirmed state, error, path and feedback defects |
| P2 | DSK-006, NODE24-IQ-001/002 | Bounded UX follow-up; preserve the distinction between improvement and defect |
| Separate review | Giada UI adoption | Inventory actual usage and artifact evidence before proposing architecture changes |
| Closed/dismissed | DSK-011 | Record operator-caused restart conflict; no product fix assigned |

Acceptance criteria below are proposed gates for future fixes, not claims that
checks have run. Use a disposable client site as required under test isolation.
Record OS, runtime/toolchain, source revision, reproduction steps and outcomes
for every future acceptance run. Keep Linux and Windows results separate.

## Confirmed defects and UX findings

### DSK-001 — Cancellation indistinguishable from selection success

**Evidence:** static confirmation in Rust
[`pick_site_folder`](../../desktop/src-tauri/src/lib.rs) and the
[controller picker handler](../../desktop/src/main.ts). Cancellation returns the
current `DesktopStatus`; when a previously selected site is valid, the frontend
can display “Site folder saved” even though no selection was made.

**Severity / disposition:** medium; confirmed defect, open P2.

**Corrective scope:** represent cancellation distinctly across the command/UI
boundary and preserve the current site, preferences and server on cancellation.

**Acceptance:** cancel with no saved site, with a saved valid site and with a
running server. Each case produces no selection-success message, no preference
write and no path/server change; an actual valid selection still reports success.

### DSK-002 — Status-refresh failure escapes action error handling

**Evidence:** static confirmation in [`withBusy`](../../desktop/src/main.ts).
`refreshStatus()` is awaited in `finally`, outside action-local `try/catch`;
event handlers do not handle the returned rejection. A rejected status command
can therefore escape the action's visible error handling.

**Severity / disposition:** medium; confirmed defect, open P2.

**Corrective scope:** include cleanup/status refresh in the error boundary;
preserve the original action error and restore a usable controller state.

**Acceptance:** inject refresh rejection after both action success and failure.
Neither path produces an unhandled promise rejection; refresh failure is visible,
the original failure remains available, and busy state clears with retry possible.

### DSK-003 — Display text used as a filesystem path

**Evidence:** static confirmation in
[`pick_site_folder`](../../desktop/src-tauri/src/lib.rs):
`PathBuf::from(folder.to_string())` converts a dialog `FilePath` through display
text rather than typed path conversion.

**Severity / disposition:** medium; confirmed code defect, open P2. It is not
established as the cause of the reported Linux picker incident; successful
folder selection in the qualification run does not resolve that causal question.

**Corrective scope:** use supported typed filesystem-path conversion and report
unsupported/non-filesystem selections explicitly; retain the valid-site check.

**Acceptance:** native Linux and Windows selections with spaces and non-ASCII
names resolve to the intended folder and survive restart; supported filesystem
URL forms convert correctly and unsupported forms fail visibly without changing
the previous selection. Cancellation remains a separate outcome.

### DSK-004 — Current server stopped before preference persistence

**Evidence:** static confirmation in
[`pick_site_folder`](../../desktop/src-tauri/src/lib.rs). On a changed path,
`stop_dev_server_state` executes before fallible `save_site_path`. A persistence
error can leave the old site selected but its server already stopped.

**Severity / disposition:** medium; confirmed defect, open P2.

**Corrective scope:** make site switching failure-safe across preference storage,
in-memory selection and owned-server lifecycle. Coordinate with DSK-010.

**Acceptance:** inject preference directory/write failures while switching from
a running site A to valid site B. Report the failure, retain A's saved and active
selection and working server, and do not start B. A successful switch consistently
updates preferences/state and retires only A's owned server.

### DSK-005 — Feedback outside the initial visible area

**Evidence:** interactive confirmation at default window dimensions. The
[560 × 480 controller configuration](../../desktop/src-tauri/tauri.conf.json),
[markup](../../desktop/index.html) and [styles](../../desktop/src/styles.css)
place the message after the action stack, consistent with the observation.

**Severity / disposition:** medium usability defect; confirmed, open P2.

**Corrective scope:** make success/error/busy feedback discoverable at the default
size, including long selected paths, without relying on users to scroll for it.

**Acceptance:** at 560 × 480, success and failure feedback for selection, launch,
preview and stop is visible without scrolling, including with a long site path;
keyboard focus remains usable and assistive technology announces status changes.

### DSK-006 — Separate controller and Studio windows

**Evidence:** interactive observation and
[`open_studio_window`](../../desktop/src-tauri/src/lib.rs), which creates/focuses
a distinct `studio` webview in addition to the `main` controller.

**Severity / disposition:** low; P2 UX improvement opportunity, not a functional
defect. No window-topology migration is decided here.

**Corrective scope:** review whether clearer roles, focus behavior or navigation
would improve the two-window workflow before choosing any larger redesign.

**Acceptance:** record the chosen interaction design and a walkthrough in which
an operator can identify the selected site, reach Studio, return to controls,
open preview and stop/quit without losing context. Repeated Studio launch must
focus the existing window rather than accumulate duplicates.

### DSK-007 — Desktop Open preview has no visible result

**Evidence:** interactive confirmation: controller Open preview produced no
visible browser result while direct Visitor HTTP/browser access worked. The
[controller](../../desktop/src/main.ts) invokes Rust
[`open_preview`](../../desktop/src-tauri/src/lib.rs), which uses the opener
plugin. This source path is diagnostic context, not a proven failure cause.

**Severity / disposition:** medium functional defect; confirmed, open P1 because
preview is a core authoring action. Root cause unresolved.

**Corrective scope:** trace the URL, readiness and external-opening result;
restore the controller action and verify the tray entry independently. Surface
opener failures instead of claiming unconditional visible success.

**Acceptance:** on Linux and Windows with a configured browser, controller and
tray preview each visibly open the selected site's Visitor `/` and return HTTP
200; repeated actions remain usable. Inject an opener failure and show an
actionable error without a success message. Record browser/OS evidence.

### DSK-008 — Studio preview within Desktop has no visible result

**Evidence:** interactive confirmation: preview invoked from Studio hosted in
Desktop produced no visible result, although Studio rendered and direct Visitor
access worked. [`StudioNav`](../../src/lib/components/StudioNav.svelte) includes
preview links using `target="_blank"`; their webview behavior requires diagnosis.
Standalone Studio Visitor preview passed, so that success does not qualify the
embedded entry point.

**Severity / disposition:** medium functional defect; confirmed, open P1.
Root cause unresolved.

**Corrective scope:** trace the actual embedded navigation/new-window path and
provide a bounded preview-opening behavior without widening authoring authority.

**Acceptance:** exercise every embedded Studio preview navigation variant on
Linux and Windows; each visibly reaches the selected site's Visitor page.
Standalone browser preview still works. A blocked or failed opening produces
visible feedback; no silent no-op remains. Record destination and window/browser
behavior for each entry point.

### DSK-009 — Possible shared URL/window-opening cause

**Evidence:** both preview surfaces failed in the same interactive environment;
Desktop uses the opener plugin while Studio has webview new-window navigation.
This suggests a shared environment or URL/window-opening issue worth checking,
but does not establish a common cause.

**Severity / disposition:** unassigned; diagnostic hypothesis under P1
DSK-007/008, not an independent confirmed defect.

**Corrective scope:** compare exact URLs, direct navigation, opener results,
webview navigation/new-window behavior and native browser configuration before
assigning ownership. Do not prescribe permission expansion as a speculative fix.

**Acceptance:** attach a per-entry-point trace that confirms or rejects the
shared-cause hypothesis. Close this diagnostic item with evidence and map any
confirmed cause to DSK-007/008 rather than counting a third preview defect.

### DSK-010 — Incomplete server termination and inaccurate stopped status

**Evidence:** high-confidence interactive confirmation from process-tree,
listening-socket and HTTP observations. Stop reported success while the Vite
descendant remained listening on port 5173; a direct HTTP probe returned 200
after the reported stop. Identity-verified residual processes were terminated
with targeted SIGTERM. A second residual server was subsequently cleaned up.

Static context: [`stop_dev_server_state`](../../desktop/src-tauri/src/lib.rs)
kills/waits for the stored direct `Child`, discards errors and clears ownership
state. `build_status` probes a listening port, while the
[frontend](../../desktop/src/main.ts) announces “Dev server stopped” after the
command resolves. This explains the need to inspect descendant ownership and
status semantics; a complete causal chain has not been demonstrated.

**Historical severity / disposition:** **high**, confirmed defect, formerly open **P1**; now corrected on Linux within the qualified scope by the superseding decision above. Windows release qualification remains incomplete. A local
Studio server can outlive the lifecycle the operator believes ended. This does
not itself demonstrate external exposure or a Node 24 regression.

**Corrective scope:** explicitly own the launched server and its descendants
across startup, readiness failure, stop, site switch and application exit.
Preserve enough ownership information to verify cleanup and retry failures.
Return truthful lifecycle outcomes. Do not use indiscriminate process-group,
port-based or executable-name termination; unrelated processes must survive.
Choose platform-specific ownership mechanisms only after inspecting the actual
Linux and Windows spawn chains.

**Historical proposed acceptance, kept for traceability:** the superseding Linux closure above does not claim every interactive scenario below passed. Native Windows qualification remains incomplete.


1. Record launcher PID, descendant identities, owned listener and selected site
   before stopping. After controller stop and tray stop, all owned descendants
   exit within a documented bounded timeout, the owned listener is gone, and
   HTTP to the former server fails. Show stopped success only after verification.
2. Repeat launch → stop → launch at least three times with no orphan processes
   or port conflicts. Repeat across site A → B switching and application Quit /
   native application exit. Distinguish closing a window from quitting the app.
3. Exercise startup/readiness failure and a failed termination. No abandoned
   descendants remain after successful cleanup; otherwise show a visible failure
   or unresolved state, retain ownership for retry and never report success.
4. Run an unrelated server/process alongside the owned tree, including a separate
   case where an unrelated process occupies 5173 before launch. It must remain
   untouched; report the conflict rather than kill or adopt it.
5. Attach process-tree, socket and HTTP evidence before/after each case, along
   with actual timing and UI/backend outcomes. Windows CI for Node tooling alone
   does not satisfy this native Desktop lifecycle gate.

### DSK-011 — Port 1420 conflict on restart

**Evidence:** operator report established that the original Tauri development
command was still active when another session was started. Port 1420 is the
controller development server, distinct from the residual site server on 5173.

**Severity / disposition:** none; dismissed as an operator-caused overlapping
development session, not a product defect and not evidence for DSK-010.

**Corrective scope:** no product correction assigned. Use one active Tauri dev
session during future reproduction and record session ownership.

**Acceptance:** preserve the dismissal and exclude this incident from confirmed
product-defect/regression counts; any recurrence in a clean single-session run
requires new evidence before reopening.

## Additional standalone Studio UX observations

### NODE24-IQ-001 — Build result disappears after Vite reload

**Evidence:** standalone Studio build was invoked successfully, then its final
result disappeared after a Vite page reload. Actual GUI build exit status was
not independently captured. The passing terminal production build is separate
evidence and does not establish the GUI command result. GUI shutdown passed by
operator report.

**Severity / disposition:** medium usability finding, open P2. Standalone
functional qualification remains PASS_WITH_UX_FINDINGS, not full GUI build proof.

**Corrective scope:** investigate reload/result lifetime and keep the operation's
terminal outcome available, or explicitly communicate that the result is unknown.

**Acceptance:** run successful and failing GUI builds with a reload during the
operation; after completion/reconnection, the corresponding outcome and exit
status remain inspectable. Cross-check against independently captured process
exit status and never substitute terminal-build success for the GUI result.

### NODE24-IQ-002 — Enabled-button color semantics unclear

**Evidence:** interactive Studio observation; enabled-state color meaning was
unclear. No specific color/token root cause or general accessibility failure has
been established.

**Severity / disposition:** low; open P2 UX improvement.

**Corrective scope:** identify the affected controls/states and review visual and
textual action semantics before changing tokens or shared components.

**Acceptance:** capture affected controls in enabled, disabled, busy and outcome
states; document their meaning and verify keyboard operation, contrast and a
non-color cue for state. Repeat the operator walkthrough to confirm that enabled
actions and operation outcomes can be distinguished.

## Separate architectural review — actual Giada UI adoption

Do not infer uniform adoption from package presence, visual similarity or old
plans. Initial source inspection shows root imports for `AtelierSocialIcon` and
`AtelierFormStatus`, Visitor `RelationshipGraph`, and multiple Studio imports
from `giadaware-ui-components/studio`. Desktop's controller uses TypeScript DOM
handlers and local CSS, with no Giada UI import found in its inspected source or
manifest. Studio rendered inside Desktop inherits Studio code; that does not
establish adoption by the native controller.

These are source observations, not a complete packed-artifact/export or visual
qualification. Review the [component inventory](component-inventory.md),
[boundaries](giada-ui-boundaries.md), [package plan](giada-ui-package-plan.md),
actual pinned artifact, import graphs, adapters, styles and
[`test/ui-components-integration.test.js`](../../test/ui-components-integration.test.js).
Historical plans may differ from actual source; resolve that with evidence.

**Disposition:** separate architecture review, not a migration mandate or a
preview/termination root-cause claim. **Acceptance:** produce a Visitor / Studio /
Desktop-controller adoption matrix with exact artifact identity, actual exports,
used components/styles, local adapters and intentional local ownership. Record
any discrepancies and a scoped decision before prescribing integration changes.
Preserve Visitor/Studio ownership, i18n and SSR boundaries.

## Qualification-process deficiency — canonical repository used for testing

Interactive editing used the canonical repository instead of a disposable
client site. The Studio publication flow created and pushed commit `d260a13`,
changing `config/site.yaml` and adding `static/images/site/header-logo.png`.
Commit `fb02e68` reverted those changes. Local Git inspection confirms the
revert's committed tree exactly matches canonical baseline `c2781a3` (tree
`624499ca24b633636b0a3a71f2277ded0259ad65`). This tree comparison does not imply
that the uncommitted SEC-NODE24 implementation was absent.

The supplied incident evidence records matching SHA-256 fingerprints of all 20
uncommitted implementation changes before and after the revert, and no
force-push. Those historical fingerprints were not independently recaptured by
this documentation pass. Actual external deployment remains unverified: the
push is not proof of deployment or of rollback at an external destination.

**Classification / disposition:** qualification-process deficiency requiring
corrective isolation; not automatically an application security defect. No
additional application vulnerability or unauthorized authority bypass is proven
by this incident alone.

**Corrective scope and acceptance for future save/publication testing:**

- Use an isolated disposable client site with synthetic content, never the
  canonical kit repository or a real client production checkout.
- Record its path, Git root, branch and remote destination before editing;
  verify push permissions cannot mutate the canonical or client production repo.
- Remove or isolate deployment linkage/credentials and use a disposable target
  when deployment is explicitly part of the test. Verify the destination before
  publication; a safe remote alone is not a safe deployment boundary.
- Compare canonical working-tree/content fingerprints before and after the run;
  require no canonical change. Record save, commit, push and deployment outcomes
  separately, including unknown results and cleanup, without exposing secrets.

## Residual blockers and closure evidence

P1 preview findings remain open; DSK-010 is corrected on Linux within the qualified scope under the superseding closure above, with Windows qualification incomplete. These are followed by P2 confirmed defects
and UX review. Complete Desktop qualification requires new acceptance evidence,
including actual Windows Desktop operation. Native Windows PR CI and isolated
Vercel packaging qualification are pending; actual external deployment is
unverified. Neither local qualification nor this dossier closes those gates.

Future issue closure must link each finding to its correction/decision and
measured acceptance evidence, keep DSK-009 as a hypothesis until resolved, retain
DSK-011's dismissal, and record Giada UI review separately. Do not relabel the
confirmed failures as Node 24 regressions or pre-existing defects without a
controlled comparison supporting that attribution.
