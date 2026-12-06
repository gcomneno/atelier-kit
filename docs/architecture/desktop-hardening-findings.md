# Desktop hardening findings — SEC-NODE24 and DH-01 qualification

## Current DH-01 disposition — DH-01E.5A

As of 2026-12-06, issue [#380](https://github.com/gcomneno/atelier-kit/issues/380)
remains open. Branch `fix/desktop-process-lifecycle` is based at
`14687ed3255ec9c401b4169930e4cc1bbe871e00`; DH-01 changes remain uncommitted.
The [lifecycle evidence and platform assessment](desktop-lifecycle-core.md#evidence-consolidation-and-compatibility-assessment--dh-01e5a)
is the current source for qualification status. Earlier SEC-NODE24 observations
below remain historical evidence, not descriptions of the corrected Linux path.
This documentation pass reuses accepted results and reruns no automated suites.

- **DSK-010: correction demonstrated on Linux; closure pending remaining
  applicable gates.** Rust unit tests passed 59/59; Linux native integration
  passed 26/26. Canonical `npm test` reported 1010 total, 1009 passed, zero
  failures and one expected native Windows skip. Its eight frontend lifecycle
  cases are included, not additional: **1094 distinct automated passes** in total.
  Svelte check had zero errors/warnings; content validation, canonical production
  build and Desktop TypeScript/Vite build passed. Node 24.22.1/npm 11.19.1 were
  used; final regression qualification installed no dependencies and deployed
  nothing.
- Isolated Linux GUI qualification passed three cycles, Site A start/verified
  Stop/restart and replacement of running A with independent Site B. Independent
  inspection found no residual A processes, confirmed B's listener ownership,
  and found zero fixture processes after B Stop. Desktop and port 1420 survived.
  Fixtures and a dedicated Desktop profile ran in Bubblewrap network/PID
  namespaces with loopback only; the canonical repository was read-only and its
  content/inventory fingerprint was verified unchanged.
- **Application shutdown remains PARTIAL.** Closing the controller left Studio
  open; closing the remaining Studio window ended the isolated application
  session with status zero. PID namespace teardown may mask residual cleanup;
  this is not independent GUI Quit cleanup proof. The accepted native cleanup
  evidence remains separately valid. **System tray qualification: NOT_TESTED.**
- Windows containment and native debug/release tests are implemented, but native
  compilation/execution and interactive GUI qualification remain unverified.
  Static review confirms the proposed CI selectors include Linux integration,
  Windows native cases and the release executable's private-console contract;
  no Actions result is claimed. CI has no macOS build/packaging coverage.
- **macOS compatibility is BLOCKED.** Baseline docs advertise macOS Desktop
  build/handoff; baseline code attempted generic npm launch. Current macOS cfg
  leaves `spawn_with<B: Boundary>` without an inferred ownership type, a static
  compilation blocker. After that is corrected, explicit server-launch refusal
  would still remove the advertised Desktop workflow. Native compilation and
  packaging have not been tested; Tauri bundle configuration is unchanged.
  An operator must approve separately scoped safe macOS implementation and
  qualification, or an explicit support-contract revision. Neither support
  withdrawal nor an unsafe fallback is authorized by this consolidation.

Four Vite `ERR_CLOSED_SERVER` messages occurred during the passing canonical
suite, without established DH-01 causality. Existing Sharp/Vercel dependency
tracing warnings remain. An initial incorrect content-validation script name
was corrected and validation passed; no product defect resulted. Production
packaging and deployment qualification remain separate and unestablished.

DSK-007/008/009 remain open for DH-02, DSK-001–004 for DH-03, and DSK-005/006 plus
NODE24-IQ-001/002 for DH-04. Remaining complete-workflow qualification stays in
DH-05. DSK-011 remains dismissed. A ready lifecycle PR is **BLOCKED** by the
macOS contract break and remaining Windows, independent GUI shutdown and tray
gates; this pass does not create a PR or change the issue.

## Historical SEC-NODE24 scope and evidence

This original dossier is the basis for dedicated hardening issue work, not
permission to broaden runtime authority. The current correction evidence is
recorded above. The Node decision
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
| P1 | DSK-010 | Correction demonstrated on Linux; closure pending remaining applicable gates |
| P1 | DSK-007, DSK-008 | Diagnose and restore both preview entry points; use DSK-009 only as a hypothesis |
| P2 | DSK-001–005 | Correct confirmed state, error, path and feedback defects |
| P2 | DSK-006, NODE24-IQ-001/002 | Bounded UX follow-up; preserve the distinction between improvement and defect |
| Separate review | Giada UI adoption | Inventory actual usage and artifact evidence before proposing architecture changes |
| Closed/dismissed | DSK-011 | Record operator-caused restart conflict; no product fix assigned |

Acceptance criteria below define finding closure; they are not claims that every
check has run. The current DH-01 evidence above records completed and remaining
gates. Use a disposable client site as required under test isolation.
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

**Evidence:** original static confirmation in baseline `pick_site_folder`:
`stop_dev_server_state` executed before fallible `save_site_path`. Current DH-01
[`manager.rs`](../../desktop/src-tauri/src/lifecycle/manager.rs) preserves that
ordering: verified cleanup precedes the persistence callback and selection
update. A persistence error retains the old selection but does not restore its
stopped server. DH-01 lifecycle qualification does not close this DH-03 finding.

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

**DH-01E observation:** Studio restart reuses the existing window or creates one
if previously closed. Studio can stay visible after its server stops; closing
the controller leaves Studio open. Closing the remaining window ended the
isolated application session with status zero, with the shutdown-proof limit
recorded above. GTK also emitted `gtk_widget_get_scale_factor: assertion
'GTK_IS_WIDGET (widget)' failed`. No root cause, causal connection or redesign
is established by these observations; the DH-04 review remains open.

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

**Original SEC-NODE24 evidence:** high-confidence interactive confirmation from
process-tree, listening-socket and HTTP observations. Stop reported success while the Vite
descendant remained listening on port 5173; a direct HTTP probe returned 200
after the reported stop. Identity-verified residual processes were terminated
with targeted SIGTERM. A second residual server was subsequently cleaned up.

Original static context at the SEC-NODE24 baseline: `stop_dev_server_state`
killed/waited for the stored direct `Child`, discarded errors and cleared
ownership state. `build_status` probed a listening port, while the frontend
announced “Dev server stopped” after the command resolved. DH-01 replaces those
paths with the [serialized lifecycle manager](desktop-lifecycle-core.md), native
ownership and verified cleanup; the original observation is retained as history.

**Severity / disposition:** **high**, confirmed defect, **P1**; **correction
demonstrated on Linux, closure pending remaining applicable gates**. Accepted
59/59 Rust, 26/26 Linux native tests and isolated GUI Stop/restart/replacement
evidence support that correction. Windows native debug/release and GUI,
independent GUI application-shutdown cleanup, tray qualification and the macOS
compatibility resolution remain outstanding. No external exposure or Node 24
regression is established by the original failure or subsequent correction.

**Corrective scope:** explicitly own the launched server and its descendants
across startup, readiness failure, stop, site switch and application exit.
Preserve enough ownership information to verify cleanup and retry failures.
Return truthful lifecycle outcomes. Do not use indiscriminate process-group,
port-based or executable-name termination; unrelated processes must survive.
Choose platform-specific ownership mechanisms only after inspecting the actual
Linux and Windows spawn chains.

**Measurable acceptance, required independently on Linux and native Windows:**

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

P1 preview findings remain open; DSK-010 has correction demonstrated on Linux
with closure pending the applicable gates recorded above. P2 confirmed defects
and UX review remain open for their existing phases. Complete Desktop
qualification requires the outstanding acceptance evidence, including actual
Windows Desktop operation, independent GUI shutdown cleanup and tray behavior.
The macOS compilation/runtime compatibility break requires an explicit operator
decision and separately authorized resolution before ready-PR status. Native
Windows PR CI, production packaging and isolated Vercel packaging qualification
are pending; actual external deployment is unverified. Neither local Linux
success nor this dossier closes those gates.

Future issue closure must link each finding to its correction/decision and
measured acceptance evidence, keep DSK-009 as a hypothesis until resolved, retain
DSK-011's dismissal, and record Giada UI review separately. Do not relabel the
confirmed failures as Node 24 regressions or pre-existing defects without a
controlled comparison supporting that attribution.
