# Desktop lifecycle core, integration and qualification — DH-01A–E.5A

Issue #380, finding [DSK-010](desktop-hardening-findings.md#dsk-010--incomplete-server-termination-and-inaccurate-stopped-status).
The [Node 24 baseline](adr-0012-node24-runtime-baseline.md) is unchanged.

`desktop/src-tauri/src/lifecycle.rs` implements the deterministic lifecycle core.
DH-01D connects it to actual Desktop controller commands, tray actions, site
replacement and normal application exit through `lifecycle/manager.rs`. Native
I/O and readiness run outside the serialized owner. The old direct npm `Child`,
remembered site ownership and TCP-only status paths have been removed.

DH-01B supplies the Linux supervisor and Linux-only `libc = 0.2.186` dependency.
DH-01C supplies Windows creation-time Job Object ownership, a private supervisor
and console, and Windows-only `windows-sys = 0.61.2`. DH-01D adds only IpHelper
and WinSock feature flags to that existing Windows dependency. Package versions,
checksums, npm manifests/locks and the Node 24 baseline remain unchanged.

**Current disposition:** correction demonstrated on Linux; DSK-010 closure is
pending the remaining applicable gates. The DH-01E.5A assessment below supersedes
earlier pending Linux qualification statements. Earlier milestone evidence is
retained as history, including restricted-workspace failures. Windows compilation
and native execution remain unverified. macOS has both a source-level compilation
blocker and an intended runtime refusal that conflict with its advertised Desktop
workflow; no support-policy change is approved by this document.

## Evidence consolidation and compatibility assessment — DH-01E.5A

Assessment date: 2026-12-06. Branch `fix/desktop-process-lifecycle`; HEAD and
canonical baseline `14687ed3255ec9c401b4169930e4cc1bbe871e00`. DH-01 implementation,
tests and native CI remain working-tree changes, not a new committed revision.
[Issue #380](https://github.com/gcomneno/atelier-kit/issues/380) was read and remains
open with Linux/Windows lifecycle qualification required. This documentation pass
accepts the supplied completed qualification evidence; it does not rerun tests,
builds or interactive qualification. Implementation, tests, dependencies and CI
are unchanged by this pass. Fixtures and temporary directories are retained.

### Accepted automated qualification

| Completed qualification | Accepted result |
| --- | --- |
| Rust unit tests | 59/59 PASS |
| Linux native integration | 26/26 PASS |
| Canonical `npm test` | 1010 total; 1009 passed, zero failures, one expected native Windows skip |
| Frontend lifecycle tests | Eight tests, already included in the canonical npm count |
| Svelte check | Zero errors and zero warnings |
| Content validation | PASS |
| Canonical production build | PASS |
| Desktop TypeScript and Vite build | PASS |

Total distinct passed automated tests: **1094 = 59 + 26 + 1009**. Neither the
eight frontend cases nor earlier milestone runs are counted again. Qualification
used Node **24.22.1** and npm **11.19.1**. No dependency installations or deployments
occurred during final regression qualification. The passing production build is
not production packaging or deployment qualification.

Four Vite `ERR_CLOSED_SERVER` messages occurred during the passing canonical
suite. No causal attribution to DH-01 is established. Existing Sharp/Vercel
dependency-tracing warnings remain. An initial content-validation invocation used
an incorrect script name; the corrected invocation passed. That command error
produced no product defect and does not invalidate the accepted validation.

### Accepted isolated Linux GUI qualification and limits

The interactive session used independent disposable Site A and Site B fixtures,
a dedicated Desktop profile, and Bubblewrap network and PID namespaces with
loopback networking only. The canonical repository was mounted read-only. Its
content and inventory fingerprint was verified unchanged after qualification.

- Three GUI lifecycle cycles passed. Site A start, verified Stop and restart
  passed; replacing running A with B passed.
- Independent process inspection found no residual Site A processes and
  confirmed Site B listener ownership. Stopping B left zero fixture processes.
  Desktop and its frontend listener on port 1420 survived these operations.
- Restarting Studio reuses the existing Studio window or creates one if the
  previous window was closed. A Studio window can remain visible after its
  server stops; window visibility is not evidence that the server is running.
- Closing the Desktop controller left Studio open. Closing the remaining Studio
  window terminated the isolated application session with status zero.
- GTK emitted `gtk_widget_get_scale_factor: assertion 'GTK_IS_WIDGET (widget)'
  failed`. Its root cause and relationship to window closure or DH-01 are unknown.
  This observation does not establish a new confirmed product defect.

**APPLICATION_SHUTDOWN_GATE=PARTIAL.** PID namespace teardown may mask residual
process cleanup. The status-zero session exit is not independent GUI Quit cleanup
proof. The accepted native integration cleanup evidence remains separately valid;
this limitation does not invalidate the controller Stop/site-replacement process
observations taken while Desktop remained alive. **SYSTEM_TRAY_GATE=NOT_TESTED**:
no interactive tray qualification was performed. Do not infer completion of every
GUI failure/retry, cancellation or unrelated-process scenario in the procedure
below from the passing cases above.

### Platform compatibility matrix

Baseline means the committed source at `14687ed3255ec9c401b4169930e4cc1bbe871e00`;
current means that baseline plus the DH-01 working-tree changes.

| Platform | Advertised baseline support | Actual baseline implementation | Current compilation capability | Current runtime capability | Experimentally qualified capability |
| --- | --- | --- | --- | --- | --- |
| Linux | Desktop prerequisites, build artifacts and client handoff | Generic npm launch; retained direct child only; incomplete descendant cleanup observed | Native compilation demonstrated by accepted Rust/native and GUI qualification | Native supervisor, listener/HTTP ownership and serialized lifecycle implemented | 59 unit and 26 native tests; three isolated GUI cycles, Stop/restart and A→B replacement passed; application shutdown partial; tray untested |
| Windows | Desktop prerequisites, installers and client handoff; ia32 excluded by ADR 0012 | `npm.cmd` launch with the same direct-child lifecycle; no accepted native Desktop qualification | Adapter and tests implemented; native compilation NOT_VERIFIED | Job Object containment/private console implemented; actual operation NOT_VERIFIED | Native debug/release execution and GUI NOT_TESTED |
| macOS | Explicit prerequisites, `.app`/`.dmg` outputs and `.dmg` client handoff | Generic `npm` launch, without an OS refusal or native containment; no accepted macOS experiment | Source-level generic type-inference blocker in `manager::spawn`; native compilation NOT_TESTED | Intended explicit refusal of server launch; no native adapter | No macOS build, package, lifecycle or GUI qualification |

### macOS regression and operator decision

The baseline [Desktop README](../../desktop/README.md),
[Tauri spike](spike-tauri-desktop-phase2.md) and
[operator handoff playbook](../product/operator-handoff-playbook.md#55-atelier-desktop-handoff)
advertise macOS as a build/distribution target. ADR 0007 establishes Desktop as
the primary client authoring surface. No inspected accepted ADR withdraws macOS
from that contract. Advertised support is not proof of past successful macOS
execution, but lack of historical qualification does not authorize removal.

The baseline `lib.rs` selected `npm` for every non-Windows target and used the
same `Command`/direct-child path, readiness port probe and child kill/wait. There
was no macOS-specific refusal or safe descendant-containment implementation.
That was an implemented launch path, not a qualified macOS lifecycle guarantee.

Current source has two distinct compatibility problems:

1. **Compilation:** in
   [`lifecycle/manager.rs`](../../desktop/src-tauri/src/lifecycle/manager.rs),
   `spawn` calls generic `spawn_with<B: Boundary>` without a type argument. On
   Linux/Windows, `Native::acquire` determines `B`. On macOS, cfg selection leaves
   only `LaunchResult::NotLaunched(unsupported())`, which supplies no value or
   annotation determining `B`. The return type is the non-generic `ManagerHandle`.
   Defining `Native` and implementing `Boundary` for it does not select it for
   generic inference. This is a source-level compilation regression requiring
   an explicit type selection (for example `spawn_with::<Native>`) or equivalent
   annotation. No native macOS compiler was run; this is static analysis, not an
   observed compiler diagnostic or a macOS build PASS.
2. **Runtime/functionality:** after resolving that inference blocker, the
   non-Linux/non-Windows launch branch deliberately returns `NotLaunched` with
   “Native server containment is unavailable on this operating system. macOS
   containment is unresolved; use the documented standalone local Studio launcher
   instead.” Controller/tray Studio and preview commands require successful
   `Operation::Start`, so the advertised Desktop authoring path would be refused.
   An explicit error is safer than uncontained launch, but is still a functional
   regression against the advertised macOS workflow. Refusal is established by
   source inspection; it has not been observed in a macOS GUI.

**Packaging:** `tauri.conf.json`, `build.rs`, capability configuration, icons and
Desktop npm manifests are unchanged from baseline. Tauri still has
`bundle.active = true`, `targets = "all"` and the macOS `.icns` icon. No
macOS-specific packaging-configuration regression was found. However, the Rust
compilation blocker prevents producing a current application bundle; fixing it
alone would produce an application intended to refuse server launch. Native
packaging, signing, installation and execution are unverified. Retaining bundle
targets or historical output paths cannot establish a usable macOS delivery.

**MACOS_COMPATIBILITY_GATE=BLOCKED.** The support contract is unresolved, not
silently narrowed to Linux/Windows. Before a ready PR, operator approval is needed
for one of these separately scoped resolutions:

- Preserve the advertised Desktop contract: authorize the inference correction,
  design/implementation of safe macOS containment and native build, packaging
  and lifecycle/GUI qualification. This task implements none of those changes.
- Explicitly approve a temporary macOS Desktop support suspension/changed handoff
  contract, with an appropriate architecture decision and consistent release,
  build and operator documentation. Determine whether macOS shell builds remain
  a target; if so, the inference correction and native compilation qualification
  are still required. Standalone `npm run studio:launch` is a terminal-based
  alternative, not equivalent to the advertised Desktop workflow or a qualified
  macOS Desktop fix.

Until a resolution is approved and completed, hold readiness. Do not restore an
unsafe uncontained fallback or treat the existing README warning as approval to
withdraw support.

### CI coverage assessment

Static review of the working-tree
[native lifecycle workflow](../../.github/workflows/desktop-lifecycle.yml) found
that it selects the intended tests:

- Ubuntu 24.04 and `windows-latest` are separate native runners. PRs and pushes
  to `main` trigger the workflow, with no path filter. Node 24, stable Rust,
  locked Cargo builds, serial tests and bounded step/job times are configured.
- Linux `--lib lifecycle::` includes core, actor, readiness-policy and Linux
  identity modules (59 current tests). `--test linux_lifecycle` explicitly runs
  the 26 native supervisor/production integration cases; it is not lost behind
  a library-only filter. `CARGO_BIN_EXE_atelier-desktop` supplies the fixture's
  actual built binary. These counts are corroborated by the accepted local runs,
  not by an observed Actions run.
- Windows tests live inside `lifecycle::windows::tests`, so the same library
  filter includes them: 34 native cases plus 58 common cases, with one additional
  ignored subprocess helper. Its owning abrupt-process-loss test invokes the
  helper explicitly; it is not an omitted qualification case. These are expected
  source counts, not observed Windows passes.
- Windows debug and release steps set `ATELIER_WINDOWS_SUPERVISOR_EXE` to their
  respective built executable. The release step builds controller assets and
  `--release --bin atelier-desktop` before running release library tests. Thus
  it does exercise the release executable's private supervisor entry, rather
  than merely compiling a release test harness. The retained
  `windows_subsystem = "windows"` release attribute, `private_console` /
  `AllocConsole` path, graceful BREAK receipt/zero-job assertion and foreign-console
  survival tests are all in that path. Native execution is still required to
  validate this contract; headless tests do not establish GUI console visibility.
- Existing `ci.yml` retains canonical npm/check/content/build gates and a separate
  native Windows cross-spawn test. That Node job does not qualify Desktop Rust
  containment or replace the new Windows job.

**Deficiencies/limits:** neither workflow includes macOS compilation or packaging,
so the macOS blocker is outside their configured gates. The lifecycle workflow
is currently untracked working-tree source; no execution result is accepted or
claimed. There is no interactive GUI/tray test or production installer/signing/
deployment gate. Static inspection found no Linux/Windows native-test selection
or release-supervisor wiring omission; successful execution remains unverified.
**CI_CONFIGURATION_GATE=PARTIAL** across the advertised platform contract.
No workflow was changed or dispatched during this assessment.

### Remaining disposition and PR readiness

Linux native lifecycle correction is demonstrated, including the accepted
controller Stop/restart/replacement evidence. DSK-010 remains **correction
demonstrated on Linux; closure pending remaining applicable gates**: native
Windows debug/release compilation/execution, Windows GUI qualification,
independent GUI application-shutdown cleanup proof, interactive tray qualification
and the macOS compatibility resolution above. Accepted Linux/native regression
results need not be repeated for evidence consolidation.

DSK-007/008 preview failures and DSK-009's unconfirmed shared-cause hypothesis
remain DH-02. DSK-001–004 picker/status/path/persistence findings remain DH-03;
the preference-write ordering defect is still present. DSK-005/006 and
NODE24-IQ-001/002 remain DH-04. Complete product qualification, including the
remaining DH-05 workflows, production packaging and deployment qualification, is
not established. DSK-011 remains dismissed. The observed window behavior and GTK
diagnostic do not decide a window redesign or establish a cause.

**PR_READINESS_GATE=BLOCKED** for a ready lifecycle-correction PR. Evidence is
consolidated, but Linux success does not resolve the macOS support break or the
unverified Windows/shutdown/tray gates. This assessment creates no PR, commit,
push, issue change, deployment or publication.

## Implementation contracts and historical milestone evidence

The following DH-01A/B/C/D sections preserve their milestone-local evidence and
procedures. Earlier “pending”, “unimplemented” and sandbox-blocked statements
describe those milestones; the DH-01E.5A assessment above is the current status.

## State and ownership invariants

One manager holds at most one active run. Its record is the authoritative phase:
`Starting`, `Running`, `Stopping` or `CleanupFailed`; absence of a run means
`Idle`. Snapshots copy records without copying ownership. Each run retains its
canonical site identity, generation, startup/shutdown outcomes, first original
failure and most recent cleanup failure. The last completed record remains
available after cleanup, including failures encountered before a successful retry.

Generations increase only for accepted new launches. State revisions increase
on accepted changes, including application shutdown. Coalesced starts, repeated
Stop/shutdown and rejected requests/completions do not change revisions. Counters
use checked arithmetic and never wrap. Generations identify runs; operation
tickets additionally distinguish launch, readiness, cleanup stages and retries.

The native adapter moves one ownership capability into the manager. It need not
implement `Clone`. No PID, executable name, listener or port probe can create or
replace ownership. `ownership_for(ticket)` lends an intact capability only for
the currently pending readiness/termination operation. Cleanup failure keeps the
capability in the active run. Ownership loss retains the reference for diagnosis,
disables native actions and retry, and blocks replacement and successful shutdown.
There is deliberately no authority-reconstruction API.

| Input / completion | Result |
| --- | --- |
| Start in Idle | Starting; emit one launch |
| Same-site Start while Starting/Running | Coalesce onto the active generation |
| Other Start while any run is active | Reject; do not queue or overlap replacement |
| Ownership acquired | Await readiness, or terminate immediately if already cancelled |
| Readiness success | Running |
| Startup failure, timeout or port conflict after acquisition | Preserve failure; begin owned cleanup |
| Stop during launch | Stopping; cancel launch and await its ownership/non-launch acknowledgement |
| Stop during readiness | Stopping; cancel readiness immediately and begin owned cleanup |
| Unexpected launcher exit | Preserve failure; cancel readiness if necessary and begin cleanup; descendant absence is unproven |
| Graceful termination incomplete | Escalate to forced termination with verification |
| Forced termination/verification incomplete | CleanupFailed; retain ownership |
| Explicit retry after cleanup failure with intact authority | Retry cleanup on the same generation/capability |
| Verified whole-boundary cleanup | Release ownership; Idle |
| Proven non-launch or cancellation before launch | Idle; record NotLaunched |
| Lost authority | CleanupFailed; retain reference and fail closed |
| Application shutdown | Reject all future starts; success only once Idle is positively established |

Stop is idempotent in Idle, Stopping and CleanupFailed. Failed cleanup requires
an explicit `retry_cleanup`; repeated Stop does not restart budgets. Site
replacement is caller-driven: stop, await verified completion, then request the
other site. A failed or unresolved stop cannot change the active site identity.
DH-01D queues a bounded site replacement request in the same actor: request Stop,
wait for its result, then update selection only after Idle. Concurrent starts
are rejected while replacement is pending. Shutdown cancels pending replacement.
Shutdown has no implicit retry; explicit cleanup retries remain available while
closing. Its status is Pending, Failed or Complete according to actual cleanup.

## Native adapter and serialization contract

These are the integration invariants implemented by DH-01D. Earlier milestone
sections below preserve their original implementation and qualification evidence;
references there to future integration describe the state at that milestone:

- Canonicalize the site using the OS before constructing `SiteIdentity`. The
  constructor checks absolute paths/parent traversal; it does not resolve aliases
  or symlinks. Never treat browser/controller path text as canonical identity.
- Establish a fresh native ownership boundary before allowing each launch to
  create descendants. The adapter owns that boundary until transferring it via
  `LaunchResult::Owned`, including when cancellation races with acquisition.
  `NotLaunched` / `CancelledBeforeLaunch` are positive proofs of no outstanding
  processes or boundary, never substitutes for an unknown launch result.
- Serialize **all** command, tray, exit, timer and native-monitor requests and
  completions through one manager. Dispatch effects once, in order; run blocking
  native work outside transitions. Do not hold a serialization lock while waiting
  for readiness or cleanup. Return tagged completions through the same owner.
  Rust `&mut self` alone does not provide production Tauri concurrency protection.
- Cancellation must interrupt readiness work without waiting for its full
  timeout. A cancelled launch must still report exactly one launch completion;
  cancellation itself is not cleanup proof. Revalidate tickets before dispatching
  queued launch/readiness/termination work; cancellation effects target the work
  just invalidated. Stale results cannot complete newer work.
- `complete` returns rejected completions intact, including supplied ownership.
  The adapter must preserve and resolve any returned capability; ignoring the
  returned error could discard adapter-owned authority. Rejected events never
  mutate the current run or release its capability.
- Interpret each termination effect as signaling **and whole-boundary
  verification** within its budget: five seconds graceful, then five seconds
  forced termination verification. Send `Incomplete` on signaling failure,
  deadline expiry or inconclusive verification; send `OwnershipLost` if authority
  is unavailable. An error classified as `Failure::OwnershipLost` also fails
  closed. No clock or native timer is implemented by this core.
- `CleanupResult::Verified` requires positive evidence that all owned descendants
  and pending launch work are gone. Launcher exit, a successful signal, port
  availability and HTTP failure alone are insufficient. Unrelated port owners
  remain untouched; a port conflict is a startup failure.
- Keep the manager and its capability alive during unresolved cleanup. Dropping
  the manager is not shutdown verification. Native cleanup, application-exit
  gating and diagnostics must be connected before claiming a lifecycle fix.

DH-01B supplies the Linux supervisor, isolated process group, subreaper and
private control pipe. DH-01C supplies Windows creation-time Job Object containment
and private console. DH-01D connects Tauri commands, tray, exit and controller.
DH-01E must independently qualify Linux and native Windows process-tree, socket,
HTTP, timing and unrelated-process safety. This core's tests establish none of
those native outcomes.

## Focused regression verification

From the repository root, with the existing lockfile and installed stable toolchain:

```bash
cargo +stable test --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --lib lifecycle::tests
```

The deterministic fake adapter uses explicit completions and non-cloneable tokens
with release counters. Tests use no sleeps, network or real process signaling.
They cover launch/readiness/cancellation races, failure and timeout, port conflict,
surviving descendants, escalation, failed verification, retention/retry, blocked
replacement, overlapping requests, stale generations/operations, revisions,
shutdown and ownership loss. Production concurrency and native cleanup remain
unqualified. The web product and full npm suite are outside DH-01A verification.

## Linux ownership adapter — DH-01B

`lifecycle/linux.rs` supplies blocking native operations for the existing core's
`Ticket`, `LaunchResult<LinuxOwnership>`, `Termination` and `CleanupResult`.
The capability is non-cloneable, associated with the launch generation, and
borrowed through the existing `ownership_for(ticket)` API. No core interface or
DH-01A transition has changed. Its mutex serializes control-channel exchanges;
it does **not** replace the manager or provide Tauri request serialization.
DH-01D must revalidate current effects before dispatch and preserve rejected
completions, just as specified above.

Acquisition spawns the trusted Desktop executable, not an arbitrary command.
`main.rs` recognizes `--atelier-private-dev-supervisor-v1` before calling the
Tauri library entry point. Invalid recognized invocations exit without opening
the GUI. Normal invocations still follow the existing production path. There is
no alternate uncontained launch fallback.

The supervisor is single threaded, in a fresh process group, and owns no
application children other than its one dev-server run. It verifies its group
and the inherited Unix socket's `SO_PEERCRED` against its immediate parent and
UID, sets `FD_CLOEXEC`, resets SIGCHLD to its default disposition and establishes
`PR_SET_CHILD_SUBREAPER` **before** forking the launcher. Desktop itself never
becomes a subreaper and never reaps arbitrary application children.

The launcher creates another fresh group with `setpgid(0, 0)`, closes the
supervisor control endpoint, acknowledges group establishment and waits on a
separate private exec gate. The supervisor obtains a pidfd for this unreaped
direct child. Only after acknowledging ownership to Desktop can it accept the
run authorization that releases the gate. The fixed exec contract is:

```text
ATELIER_STUDIO=1 npm run dev -- --host 127.0.0.1 --port <selected-port> --strictPort
```

The consumer's `dev` script remains consumer-owned. This supports the npm / shell /
Vite lifecycle; it is **not a security sandbox** for arbitrary scripts.

### Private control protocol

The only endpoint is an inherited, unnamed `AF_UNIX` socketpair, mapped to FD 3
in the supervisor. There is no filesystem/public socket, HTTP control server,
command text, remotely addressable endpoint or configurable executable on the
wire. The parent socket and original child socket are close-on-exec. The gated
launcher explicitly closes FD 3; its gate is closed before exec. Neither socket
endpoint may remain in npm or descendants and delay parent-loss EOF.

Each frame is exactly 40 bytes: eight-byte `ATLRDH1B` magic followed by four
little-endian u64 fields (message kind, generation, operation, value). The
startup handshake is HELLO → ACQUIRE → OWNED. ACQUIRE alone cannot execute npm.
The OWNED value is the group leader number for diagnostics; it is never accepted
as authority by the public adapter. Post-handshake requests authorize the fixed
run, observe launcher exit, or request graceful/forced cleanup. No command can
supply a PID, PGID, executable, arguments, signal number or new repository path.
Termination values admit only 1–5000 milliseconds. Generation mismatches,
regressing operation identifiers, unknown commands, invalid values, bad magic,
EOF and partial-frame deadlines fail closed. Replies echo generation and operation.
Repeated status observations may use the same readiness ticket; the lifecycle
manager still validates which ticket is currently actionable.

Each startup handshake read and each partial incoming frame has an absolute
three second deadline, including trickled bytes. EOF or protocol failure closes the
exec gate and starts owned cleanup **inside the still-live supervisor**.
A handshake error after supervisor creation returns an owned capability carrying
the startup failure, rather than claiming that an uncertain launch never existed.
The launcher resets its blocked-signal mask and inherited TERM/INT dispositions
before exec. A reaper worker on capability release waits only for that direct supervisor;
it supplies no lifecycle completion and is not cleanup evidence.

### Signaling, reaping and the identity anchor

The supervisor keeps the original launcher as its identity anchor, even when
npm has exited. It uses `waitid(P_PID, WEXITED | WNOHANG | WNOWAIT)` to observe
exit **without reaping** ([Linux waitid contract](https://man7.org/linux/man-pages/man2/waitid.2.html)). This pins the child's PID and its group identity until
all group-directed operations are over. The retained pidfd additionally supplies
stable individual signaling for a gated child's acquisition failure. Pidfd
creation requires an unreaped direct child; numeric PID/PGID reconstruction is
not exposed. Missing pidfd support fails acquisition; there is no numeric-signal
fallback for individual process signaling.

Before every group-directed signal, the supervisor checks that the anchor is
still its unreaped child, that its PGID equals its original PID, and that this
is not the supervisor's group. It never signals group zero or the enclosing
Desktop/test group. ECHILD or a changed anchor group is lost authority, never an
invitation to rediscover ownership. `kill(-owned_group, SIGTERM/SIGKILL)` repeats
within the requested deadline so that descendants created during termination
are also addressed. A successful syscall is not termination proof.

Adopted descendants are enumerated through the isolated supervisor's own
`/proc/self/task/<pid>/children`; each exited direct child is checked and reaped
individually. The leader is deliberately excluded. No `waitpid(-1)` runs in
Desktop. A live adopted child in another process group produces incomplete
cleanup and retains the anchor; this implementation does not expand group
signaling authority to daemonized groups. Such a process can exit independently
and a later cleanup retry can then verify the original boundary.

Cleanup is verified only when the leader is waitable, all other adopted children
have been reaped, and a fresh child-list read contains only the zombie leader.
At that point no surviving descendant can fork; orphan reparenting precedes the
parent becoming waitable. Only then is the leader reaped, with no further group
signals permitted. A final empty child-list read is required before VERIFIED.
This verifies processes and reaping, independently of socket release, HTTP state
or launcher exit. `/proc`/wait/signal failures return incomplete or lost authority.
The capability and supervisor survive incomplete cleanup for explicit core retries.

Normal cleanup uses the existing core's five second graceful effect followed by
its separate five second forced-verification effect. Native tests can request
shorter budgets without changing these defaults. Parent loss performs the same
five plus five second sequence autonomously. If forced cleanup remains incomplete,
the supervisor stays alive retaining its anchor and retries bounded forced
passes with a one second interval; it never exits successfully while children
may remain. This can persist indefinitely for uninterruptible or escaped
processes. SIGKILL of the supervisor, machine failure and arbitrary daemonizing
scripts are not represented as fully contained. This is a lifecycle ownership
mechanism for the supported chain, not cgroup isolation or a security boundary.

### Readiness boundary and remaining DH-01D work

The adapter, before authorizing exec, attempts a loopback bind on the selected
port. `AddrInUse` becomes `Failure::PortConflict`, without adopting or signaling
the listener. Other bind failures (including sandbox EPERM) are verification
failures. The temporary bind is released before exec; it is a conflict preflight,
not a reservation or readiness proof. Vite's `--strictPort` prevents port fallback.
A race with a foreign listener still requires the socket-owner check below.

`poll_readiness` supports cancellation before authorization and after its bounded
control exchange, and reports launcher exit independently of descendants.
It returns `AwaitingSocketOwnerEvidence`, `Cancelled` or a failure; **it cannot
return Ready**. It does not implement a startup-deadline waiter or HTTP request.
DH-01D must implement, inside the current generation's native readiness work:

1. Identify the selected loopback listening socket using Linux socket diagnostics
   (including socket identity/cookie), not just a successful TCP connection.
2. Associate it with a still-live process in the current anchored group, using a
   stable pidfd and socket descriptor/inode evidence. Revalidate process, socket
   identity and generation around the observation; `/proc` numbers alone cannot
   be promoted into ownership. Unavailable or ambiguous owner evidence fails closed.
3. Obtain an HTTP response from that owned endpoint within the same absolute
   startup deadline, revalidating ownership and observing cancellation/launcher
   exit. A foreign endpoint, transferred listener or replaced socket cannot
   satisfy readiness. No TCP-only or port-only success is admitted.
4. Return a tagged core `ReadinessFinished` completion through the one serialized
   manager. Stop must invalidate/cancel readiness immediately; the short native
   control round trip alone does not establish full cancellation responsiveness.

These socket-owner, HTTP and startup-deadline guarantees remain **unimplemented**,
not merely unqualified. Real Vite, GUI stop/tray/exit behavior, Windows native qualification
(DH-01C), macOS containment and Desktop GUI qualification (DH-01E) remain separate.

### Native verification

The focused integration suite starts only the executable's private headless mode
and disposable temporary npm projects. Python fixtures supply independent hard
SIGALRM deadlines for each process, including each fork. Test guards additionally
use start-time-checked pidfds from fixture records for emergency cleanup, then
reap their own supervisor. No canonical content, GUI, broad process matching or
host-wide termination is used. Node 24/npm and `/usr/bin/python3` are prerequisites.
Tests run serially; the foreign-port test needs free loopback port 5173.

The process-only protocol fixtures exercise the fixed npm invocation directly;
they create no listening sockets. The real adapter's port preflight is tested
separately. Coverage includes dedicated groups, npm/shell/descendants, gating,
normal reaping, launcher death with surviving descendants, TERM refusal and
bounded escalation, shutdown forks, both control endpoint inheritance, EOF,
partial/malformed/stale messages, handshake failures, exec failure, unrelated
siblings, escaped-group incomplete cleanup and retained-anchor retry, actual
core capability transfer/cancellation, and generation/budget rejection.

```bash
cargo +stable test --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --lib lifecycle::tests
cargo +stable test --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --lib lifecycle::linux::tests
# Bounded host qualification, no Desktop GUI:
timeout 300s cargo +stable test --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --test linux_lifecycle -- --test-threads=1
```

A successful native suite is automated headless evidence only; it cannot close
DSK-010 or establish actual Desktop GUI qualification. Sandbox limitations and
observed counts are recorded below after qualification.


### Observed DH-01B qualification (restricted workspace)

- Installed stable toolchain and unchanged registry resolutions; all Cargo
  invocations used `--locked --offline`.
- DH-01A core: **34 passed**. Native invalid/non-child identity rejection unit:
  **1 passed**. `cargo check --tests` passed.
- Headless native integration suite: **20 discovered, 1 passed, 19 failed at
  sandbox restrictions** (not skipped and not qualified). The passing case is
  invalid private-mode arguments exiting without GUI initialization.
- Eighteen integration cases cannot reach their supervisor/owned-run assertions
  because Unix socket timeout configuration fails with **EPERM**. The nineteenth
  restricted case cannot bind the foreign loopback listener (**EPERM**).
- Independent syscall probes: unnamed Unix socketpairs, `setpgid`, subreaper
  setup and pidfd opening are permitted. `SO_RCVTIMEO`, `SO_SNDTIMEO` and
  `SO_PEERCRED` are denied with **EPERM**; IPv4 loopback bind is also denied.
  These probes are not integrated ownership, signaling or reaping qualification.
- No restriction was bypassed. Group isolation, successful handshake, endpoint
  inheritance, descendant reaping, graceful/forced cleanup, EOF cleanup,
  retention/retry and foreign-process preservation remain **host-unqualified**.
  The bounded host command above is required before assigning those native gates
  PASS. Socket-owner/HTTP readiness remains unimplemented even after that command.
- Actual Desktop GUI, real Vite socket ownership, Windows and macOS were not
  qualified. No full npm suite or web rebuild ran. Rustfmt is unavailable in the
  installed stable minimal toolchain; no toolchain/system package was installed.

## Windows ownership adapter — DH-01C

`lifecycle/windows.rs` implements blocking effects for the existing `Ticket`,
`LaunchResult<WindowsOwnership>`, `Termination` and `CleanupResult`. It introduces
no state-machine transitions or second lifecycle authority. Move the capability
into the manager, borrow it through `ownership_for(ticket)`, preserve rejected
completions and dispatch core escalation/retry effects as already specified.
Neither native adapter is connected to production Tauri commands, controller,
tray callbacks or application exit. **DSK-010 is not fixed in production yet.**

### Creation-time containment and capability checks

Each acquisition creates a fresh **unnamed** Job Object, sets exactly
`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, and reads the policy back. Neither
breakaway flag is set. Its controlling handle is non-inheritable. The trusted
Desktop executable is created using `CreateProcessW`, `STARTUPINFOEXW`,
`EXTENDED_STARTUPINFO_PRESENT` and `PROC_THREAD_ATTRIBUTE_JOB_LIST`. The kernel
establishes membership during creation, before supervisor executable code runs.
There is no post-spawn assignment, suspended-process assignment/resume window,
breakaway retry, numeric PID reconstruction or uncontained fallback.

The parent verifies supervisor membership using its returned process handle.
The supervisor checks its immediate job's limits and initial one-member count
before HELLO. `QueryInformationJobObject(NULL, ...)` queries that immediate job
without opening a handle to it. An incompatible enclosing job, unavailable
attribute, rejected creation, unverifiable membership or failed console setup
refuses launch. The actual calls check capabilities; a version string alone
cannot admit an unsupported environment. Failures after successful process
creation return an **owned capability with startup failure**, even if the child
has already exited. Only failed creation/preparation can return `NotLaunched`.
Subsequent cleanup must still obtain native job-empty evidence.

The API floor is **Windows 10 / Windows Server 2016**, because the creation-time
job-list attribute is required. Windows 7/8/8.1 and Server 2012 are unsupported;
there is no older-platform workaround. Use a vendor-supported Windows edition
with the existing supported Node 24 runtime (`>=24.11.0 <25`), installed npm/cmd
and an available private console. Windows ia32 remains unsupported under ADR
0012. Native x64 qualification is required; ARM64 is not qualified by this work.
Windows services, restricted desktops, containers and CI enclosing jobs are not
assumed compatible: they must support the same creation/console contracts or
fail closed. The tests deliberately use nested jobs for independent emergency
cleanup and include incompatible nesting/capacity refusal.

Microsoft references: [creation attributes and job-list version floor](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute),
[nested job inheritance and restrictions](https://learn.microsoft.com/en-us/windows/win32/procthread/nested-jobs),
[querying the immediate job without a handle](https://learn.microsoft.com/en-us/windows/win32/api/jobapi2/nf-jobapi2-queryinformationjobobject).
These contracts were source-reviewed; references are not native qualification.

### Supervisor, console, execution and control channel

Windows recognizes the same private headless mode switch before Tauri startup;
its Windows wire format is independently versioned `ATLRDH1C`. Invalid recognized
invocations exit without initializing the GUI. Linux's switch/protocol handling
and implementation have not changed.

Desktop creates the supervisor with `CREATE_NEW_CONSOLE`, hiding that new console
through its startup show flag. The supervisor checks that only itself is attached
before allowing execution. If a Windows-subsystem release executable has no
console, it uses `AllocConsole` and applies the same one-member check. It never
calls `AttachConsole` or `FreeConsole`, never attaches Desktop to a console, and
never manipulates an unrelated application's console. Failure to establish this
private console aborts startup. Appearance of an `AllocConsole` fallback window
and release-subsystem behavior need native qualification; no GUI redesign is
included here.

The only control transport is two inherited anonymous pipes. Desktop retains
only its non-inheritable endpoints and closes both copies of the child endpoints
immediately after creation. The supervisor's creation handle list contains
**only** its two pipe endpoints; it clears their inheritance flags before any
managed launch. The controlling job handle, Desktop endpoints and unrelated
inheritable handles are excluded. There is no named/public pipe, control port,
HTTP control service or general-purpose executable/command protocol.

Frames are exactly 40 bytes: eight-byte magic plus kind, generation, operation
and value as little-endian u64. HELLO → ACQUIRE → OWNED establishes the private
channel; none of those messages starts npm. Only a later RUN with the current
generation and increasing operation authorizes execution. Only STATUS may repeat
an operation. Unknown kinds, stale generations/operations, unexpected values,
bad magic, EOF and incomplete frames fail closed. Handshake and partial-frame
reads have absolute three-second deadlines. Reads poll available pipe bytes;
there is one reader per endpoint. Stop-and-wait exchanges allow only one 40-byte
request/reply per 4096-byte pipe, without arbitrary payloads, queued requests or
unbounded write retries. An exchange failure permanently discards that channel,
so a delayed reply cannot satisfy a later operation. Native job authority remains
intact when the channel is lost.

RUN starts the system-directory `cmd.exe` in `CREATE_NEW_PROCESS_GROUP`, sharing
only the supervisor's private console. The fixed batch invocation is:

```text
cmd.exe /d /e:on /v:off /s /c ""npm.cmd" "run" "dev" "--" "--host" "127.0.0.1" "--port" "<u16-port>" "--strictPort""
ATELIER_STUDIO=1
```

Only constants and the validated numeric port enter shell text. The selected
site is passed as a Win32 working directory, never interpolated into the command.
`npm.cmd` uses ordinary cmd command resolution in that trusted consumer context.
The system cmd path is resolved without trusting COMSPEC. There is no generic
shell argument escaping API, user-supplied command or change to the cross-spawn
implementation, patch, tests or JavaScript dependencies. Existing `/d /e:on
/v:off /s /c` expansion/quoting protections remain explicit. Native tests include
a site path containing spaces, percent signs, exclamation marks and shell
metacharacters, plus exact argv/environment assertions. The consumer's dev script
remains consumer-owned; this mechanism is not a security sandbox for hostile
scripts.

npm creation also uses an explicit `PROC_THREAD_ATTRIBUTE_HANDLE_LIST` containing
only a newly opened NUL standard-I/O handle. Both control endpoints, the job
handle and unrelated handles are excluded. Job membership is inherited during
creation through npm, cmd, Node and further descendants, including descendants
using a separate console or process group. Such descendants may evade graceful
console delivery, but not job-wide forced cleanup. Neither creation enables
breakaway. Both returned primary-thread handles are immediately RAII-owned and
closed; process handles remain owned independently of launcher liveness.

### Graceful/forced effects, verification and resource lifetime

Only the supervisor, within its own console, sends
`GenerateConsoleCtrlEvent(CTRL_BREAK_EVENT, owned_launcher_group_id)`. The group
is created by the native cmd launch, is never zero and is anchored by the retained
original process HANDLE, including after launcher exit. No remembered PID/name/
port can recreate that authority. Desktop never broadcasts console events or
modifies another console. [Microsoft's targeted event contract](https://learn.microsoft.com/en-us/windows/console/generateconsolectrlevent)
limits delivery to members of that group sharing the private console.
[The retained process object pins its identifier](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/ns-processthreadsapi-process_information).
Successful delivery is only an acknowledgement, never cleanup evidence.

A TERM request permanently closes the execution gate. If the run was never
authorized, the supervisor simply exits without starting npm. Otherwise it sends
targeted BREAK and polls its immediate job until only itself remains, then exits.
It does not hold a job handle and cannot falsely prolong kill-on-close protection.
An exited launcher or supervisor does not release Desktop's job capability.

Desktop executes graceful and forced **core effects** using the approved separate
five-second budgets. Tests may inject 1–5000 ms budgets. A graceful failure or
verification timeout returns `Incomplete`; the core then emits the forced effect.
Forced termination calls `TerminateJobObject` on **the retained owned job only**,
including the supervisor and any descendants created during shutdown. Both modes
require `QueryInformationJobObject(JobObjectBasicAccountingInformation)` on the
actual job handle to report **ActiveProcesses == 0** before returning `Verified`.
There is no future RUN once closing begins and no pending owned creator outside
the counted job. API success, launcher exit, port release and TCP failure cannot
substitute for that count. Native query failure, nonempty job or deadline expiry
returns `Incomplete`, retaining the same handle for explicit core retry.

Desktop holds the sole production job handle. It is never inherited or duplicated,
including with query-only rights: **any surviving duplicate would delay the
kill-on-last-handle-close policy**. Loss of Desktop closes that last handle and
Windows kills the job. The supervisor and npm receive no job handle. RAII also
owns anonymous pipe endpoints, process/thread handles and aligned attribute-list
storage, including failed preparation/creation. Attribute values outlive the
attribute list. Closing/dropping a capability is emergency kill-on-close behavior,
not an acceptable lifecycle `Verified` result or production exit gate.

On control EOF/protocol failure the supervisor refuses further execution,
attempts targeted BREAK if already launched, and exits. A live Desktop still
owns the job and must dispatch the core's cleanup/escalation effects; it can
force the job even with no supervisor/channel. If Desktop itself died,
kill-on-close already provides forced cleanup. This deliberately avoids giving
the supervisor a duplicate controlling handle. Parent loss before authorization,
failed handshake, partial initialization, supervisor loss with live descendants
and repeated cleanup cannot create unowned execution. Keeping an unresolved
capability alive is intentional; DH-01D must retain the manager and enact retries.

### Readiness boundary — DH-01D

As on Linux, `poll_readiness` supports cancellation around authorization/control
exchanges and a temporary loopback conflict bind. It returns **only**
`AwaitingSocketOwnerEvidence`, `Cancelled` or a failure; it cannot return Ready.
The preflight bind is not a reservation, exclusive socket proof or HTTP readiness.
`--strictPort` preserves the fixed-port contract for compatible dev scripts.

`contains_process(ticket, &OwnedHandle)` supplies concrete `IsProcessInJob`
evidence for an independently acquired, retained native process handle, checking
the generation/operation and rejecting closing runs. It cannot discover a socket,
adopt a PID or construct ownership. DH-01D must implement race-safe identification
of the actual listener, associate that listener with a still-live retained process
handle belonging to this job, revalidate socket/process/generation evidence and
obtain an owned HTTP response within a cancellable absolute startup deadline.
That listener-discovery/HTTP/deadline integration is **unimplemented** here, not
merely untested. A connected TCP socket alone never proves readiness.

### Windows regression coverage and future native procedure

`lifecycle/windows/tests.rs` contains **29 qualification tests plus one ignored
subprocess helper**. Coverage includes creation-time supervisor membership;
actual npm/cmd/Node membership, fixed argv/environment and authorization gating;
private console isolation and targeted BREAK; graceful success/refusal and
forced escalation; shutdown forks; launcher/supervisor exit with live descendants;
zero-member verification; native query-rights failure after successful termination
and retained-handle retry; core ownership transfer/failed-cleanup retry;
Desktop process death/last-handle-close; preauthorization parent EOF;
malformed/stale/partial messages; handshake deadlines and post-creation failures;
preparation/creation handle release; incompatible nested UI/capacity jobs;
unrelated processes/listeners; both pipe endpoints and unrelated-handle exclusion;
and repeated native handle release. This is implemented test source, **not an
observed Windows test count**.

Only synthetic disposable npm sites and the executable's private mode run.
Each native process fixture has a separate enclosing kill-on-close emergency job
with a 30-second watchdog, independent of the tested inner capability. The watchdog
duplicates only that outer job; it cannot keep the inner job alive during
kill-on-close tests. Synthetic Node processes also have independent 20-second
self-exit timers. The test-only query-rights fault temporarily duplicates the
inner job, restoring the original for retry; production never does this. Tests
use retained handles and job-membership checks for targeted fixture termination.
No host-wide name matching, taskkill, production GUI, canonical client, publishing
or deployment service is used. Run serially; no npm install is needed.

On an already provisioned native Windows x64 runner, with the locked Rust crates,
Tauri native build prerequisites and supported Node/npm available, from the
repository root in PowerShell:

```powershell
$ErrorActionPreference = 'Stop'
# Record OS/build, architecture, toolchains and existing npm resolution.
[Environment]::OSVersion.VersionString
rustc +stable --version
cargo +stable --version
node --version
cmd.exe /d /e:on /v:off /c 'npm.cmd --version'
Get-Command node.exe, npm.cmd | Select-Object Name, Source

cargo +stable check --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --tests
if ($LASTEXITCODE -ne 0) { throw 'Windows compile gate failed' }
cargo +stable build --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --bin atelier-desktop
if ($LASTEXITCODE -ne 0) { throw 'Private supervisor build failed' }
$env:ATELIER_WINDOWS_SUPERVISOR_EXE = (Resolve-Path desktop/src-tauri/target/debug/atelier-desktop.exe).Path

# Build, locate and run the actual unit-test executable with a whole-suite bound.
$artifacts = cargo +stable test --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --lib --no-run --message-format=json
if ($LASTEXITCODE -ne 0) { throw 'Native test compilation failed' }
$testExe = ($artifacts | ForEach-Object {
  try { $_ | ConvertFrom-Json } catch { }
} | Where-Object {
  $_.reason -eq 'compiler-artifact' -and $_.target.name -eq 'atelier_desktop_lib' -and $_.profile.test -and $_.executable
} | Select-Object -Last 1).executable
if (-not $testExe) { throw 'No unit-test executable found' }
$testProcess = Start-Process -FilePath $testExe -ArgumentList @('lifecycle::windows::tests', '--test-threads=1', '--nocapture') -PassThru -NoNewWindow -RedirectStandardOutput dh01c-windows.stdout.log -RedirectStandardError dh01c-windows.stderr.log
if (-not $testProcess.WaitForExit(300000)) {
  # Kill this exact retained test-process handle. Its job handles close and the
  # independent emergency jobs clean up; never match processes by image or port.
  $testProcess.Kill()
  [void]$testProcess.WaitForExit(5000)
  throw 'Windows native suite exceeded 300 seconds'
}
Get-Content dh01c-windows.stdout.log, dh01c-windows.stderr.log
if ($testProcess.ExitCode -ne 0) { throw 'Windows native gate failed' }
cargo +stable test --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --lib lifecycle::tests
if ($LASTEXITCODE -ne 0) { throw 'Lifecycle core gate failed' }
```

Record exact tests/counts, elapsed time, OS/build, Rust, Node/npm and executable
revision. Expect 29 qualification tests and one ignored helper; do not manually
run the helper outside its enclosing-job fixture. Do not assign PASS if tests
cannot reach their native assertions because of runner restrictions.

Repeat the same 29 tests with `ATELIER_WINDOWS_SUPERVISOR_EXE` pointing to an
already built release `atelier-desktop.exe` to qualify the Windows-subsystem
console path. If building that release binary requires unavailable frontend
artifacts, leave this gate pending rather than rebuilding the web product as
part of DH-01C. No normal Desktop invocation is needed for either run. Preserve
console logs for graceful BREAK receipt, foreign-console survival and zero job
counts. Run the existing native cross-spawn regression separately on that runner
(`node --test --test-concurrency=1 test/cross-spawn-windows.test.js`) to qualify
its existing general batch-argument contract; this milestone does not alter it.
Real Vite listener/HTTP ownership and actual GUI flows remain DH-01D/E work.

### Observed DH-01C qualification and residual limitations

- Branch `fix/desktop-process-lifecycle`; canonical HEAD
  `14687ed3255ec9c401b4169930e4cc1bbe871e00`; earlier DH-01A/B working-tree
  changes preserved. Issue #380 lookup was attempted but GitHub was unreachable;
  the supplied milestone contract and local versioned findings define this scope.
- Only `x86_64-unknown-linux-gnu` is installed. No suitable Windows compiler was
  found; Windows bindings are not cached locally. No targets, SDKs, packages,
  dependencies or tools were installed/downloaded. **WINDOWS_COMPILE_GATE=NOT_TESTED**.
  The Windows module and native test source were reviewed, not type-checked by
  the Linux-only compilation. **WINDOWS_NATIVE_TEST_GATE=NOT_TESTED** (zero run).
- `cargo +stable metadata --locked --offline --no-deps` and Linux
  `cargo +stable check --locked --offline --lib` succeeded. Focused DH-01A core
  tests: **34 passed, zero failed**. Synthetic JS fixture syntax check passed.
  The core interfaces/transitions and Linux implementation/protocol are unchanged.
- The maintainer supplied subsequent Ubuntu host DH-01B evidence: identity unit
  **1 passed**, native integration **20/20 passed in 16.33 seconds**. This supersedes
  the earlier restricted-workspace result for host qualification, without deleting
  that historical evidence above. DH-01C reuses that host evidence and did not
  repeat Linux native tests; it does not claim a new Linux native execution.
- Dependency impact: Windows-only direct `windows-sys = 0.61.2`, an existing
  lockfile version, with only Foundation, Security, FileSystem, Console, IO,
  JobObjects, Pipes, SystemInformation and Threading features. The sole DH-01C
  lockfile edit is its root dependency edge; package versions/checksums are
  unchanged. Linux's existing direct libc dependency is preserved. No JS
  dependency, CI workflow, production content or deployment changes.
- Windows creation-time containment, console behavior, graceful/forced cleanup,
  inheritance, handle release, foreign-process preservation and Desktop-loss
  cleanup are **implemented/source-reviewed and natively NOT_TESTED**. Windows
  build/link compatibility, console/group behavior across npm launchers and
  enclosing-job restrictions must be qualified on native Windows before those
  guarantee gates can receive PASS. No source review or Linux build substitutes
  for that qualification.
- Production Tauri integration, listener ownership, HTTP readiness/cancellable
  startup waiters, GUI exit gating and DH-01E qualification remain outstanding.
  No production lifecycle behavior is changed. No full npm suite, web rebuild,
  canonical site launch, commit, push, PR, deploy or publication ran.

## Production integration — DH-01D

### Authority, serialization and cancellation

`manager.rs` owns one `Lifecycle<Arc<NativeOwnership>>`, selected canonical site,
startup deadline/cancellation flag, command waiters and effect dispatch. The
`Arc` provides scoped native-worker borrows of the same capability; it never
duplicates a job handle, creates a second supervisor or reconstructs authority.
The core remains responsible for generations, revisions, phase, original and
cleanup failures, escalation, retained ownership and completed-run evidence.
The manager also increments the same revision when selected-site identity changes.

Every controller/tray Start, Stop, retry, selection and shutdown request enters
one channel. A single actor performs transitions, rejects or coalesces requests,
settles waiters and publishes status. No manager mutex is held across I/O. Native
acquisition, readiness/monitoring and termination execute on workers and return
generation/operation-tagged completions through that channel. A pending launch
cannot be replaced or retired before its single acquisition acknowledgement.
Cancellation during acquisition therefore still transfers any acquired boundary
to the core for cleanup, without authorizing RUN.

The 90-second startup deadline begins when the actor dispatches acquisition,
not after acquisition finishes. Stop/shutdown immediately invalidate startup,
set the shared cancellation flag and dispatch owned cleanup when available.
Readiness waits check cancellation every 25ms between observations; in-flight
HTTP uses a 350ms observation deadline (100ms connect, 50ms per read/write).
An in-flight read may exceed that deadline by one 50ms interval plus scheduling
latency; it cannot extend into an unbounded response/body wait. Native exchanges
retain their existing bounded handshake deadlines (three seconds per exchange),
so cancellation does not interrupt an already executing kernel/control call.
Status and subsequent requests remain serviceable by the actor during those calls.
Native capability mutexes serialize private exchanges, not lifecycle authority.

Same-site Start coalesces while Starting/Running. Other incompatible Start is
rejected. Repeated Stop never resets cleanup budgets. Retry is explicit. Selection
requests stop the current generation, block overlapping starts/selections, and
change identity only after verified Idle. Cleanup failure preserves selection
and rejects replacement. This does not implement DH-03 picker or preference
transactions: the existing command supplies its preference-write callback,
which the actor invokes after verified cleanup and before changing selection.
A write failure retains the old selection, but does not restore its stopped
server, preserving the existing ordering/remaining DH-03 workflow defect.

Rejected readiness, monitor and cleanup completions never change state. An
unexpected rejected launch carrying ownership is defensively retained by the
same actor, exposed as an internal cleanup failure, and blocks replacement,
starts and exit. Production dispatch produces one such completion per pending
launch, so this is an invariant-fault path rather than another lifecycle or a
PID-based recovery mechanism. No uncertain ownership is silently dropped.

### Native listener ownership and HTTP readiness

Both adapters preserve the consumer's installed Node/npm and `npm run dev`
semantics, `ATELIER_STUDIO=1`, fixed `127.0.0.1:5173`, `--strictPort`, existing
private protocol and containment-before-RUN ordering. There is no direct-child
production fallback. Unsupported systems return an actionable error referring
to the standalone local Studio workflow. The Node 24 requirement remains ADR 0012.

The production observation is:

1. Check cancellation and the native launcher's live ownership boundary.
2. Obtain positive native ownership evidence for the listening endpoint.
3. Probe HTTP `/studio` on the fixed numeric IPv4 loopback endpoint; accept only
   a bounded HTTP/1.0 or HTTP/1.1 response with status 200–399. No DNS, proxy,
   redirect following, unbounded body read or bare TCP-success shortcut is used.
4. Obtain native listener evidence again while retaining the first observation's
   process handle/pidfd; check launcher/boundary state again.
5. Require matching evidence and an uncancelled current ticket before Running.
   The actor rejects a completion whose authorization was revoked meanwhile.

Linux enumerates listening entries in `/proc/net/tcp` and `tcp6`, requires one
strict IPv4-loopback socket inode, and finds its FD in a process with the current
pinned leader's group **and** ancestry to the retained direct supervisor. It opens
an observation-only pidfd, compares `/proc/<pid>/stat` start identity before/after,
rechecks ancestry and socket rows, and retains that fd across HTTP. A remembered
PGID alone cannot establish listener ownership. Process disappearance or unreadable
identity cannot become positive proof. Wildcard, IPv6, additional conflicting or
unattributable listeners fail closed. No discovered process is signalled.

Windows enumerates IPv4 and IPv6 native owner-PID listener tables with
`GetExtendedTcpTable`. It requires exactly one IPv4 `127.0.0.1` LISTEN row,
opens a process handle with query/synchronize rights, verifies PID, creation time,
liveness and `IsProcessInJob` against the retained Job Object, then re-reads the
table with that handle still open. The supervisor must remain live and in that
same job. Evidence acquisition never supplies termination authority. Native table
errors, non-membership, other listeners, disappearance and identity changes fail
closed. The existing job handle remains the only production termination boundary.

The Windows-only features added to `windows-sys = 0.61.2` are
`Win32_NetworkManagement_IpHelper` (native owner-PID TCP tables and row types) and
`Win32_Networking_WinSock` (native address-family constants). Existing features,
libc version and all package resolutions/checksums are preserved. See Microsoft's
[GetExtendedTcpTable contract](https://learn.microsoft.com/en-us/windows/win32/api/iphlpapi/nf-iphlpapi-getextendedtcptable)
and [owner-PID row identity/byte order](https://learn.microsoft.com/en-us/windows/win32/api/tcpmib/ns-tcpmib-mib_tcprow_owner_pid).

After Running, the same authorized observation worker monitors the launcher,
listener and HTTP endpoint every approximately 250ms. Launcher exit, listener
replacement/disappearance, conflicting ownership or endpoint loss returns
`RunFailed` to the core and uses normal owned cleanup. This new completion is
accepted only for the current Running generation; ownership loss remains a
fail-closed CleanupFailed outcome without reconstructed authority.

**Observation limits:** native socket tables, process metadata and HTTP are
separate observations, not a kernel-atomic proof of which process served every
byte. A listener can disappear/reappear between observations. Linux socket inodes
and process start identities reduce reuse ambiguity; Windows pins process handles
and job membership but cannot distinguish a same-process close/rebind of the same
endpoint. An adversarial close/rebind between matching observations cannot be
excluded. Ongoing monitoring narrows but does not eliminate that interval. This
is ownership verification for the supported npm/shell/Vite chain, not a sandbox
for malicious consumer scripts. Linux `/proc`/pidfd availability and visibility,
Windows TCP-table/process-query access and job support are prerequisites; their
absence refuses readiness. IPv6/wildcard Vite configurations are deliberately not
accepted by this IPv4-loopback launch contract. Prior Linux escaped-group and
supervisor-loss limitations, and Windows enclosing-job/console restrictions,
remain as documented above. Native execution must qualify these observations.

### Stop, status, tray and normal exit

All Stop sources execute the same core effects: five-second graceful termination
and whole-boundary verification, then five-second forced termination/verification.
Existing native protocol transport/handshake overhead is separate from those
shutdown budgets (Linux's reply allowance includes up to three additional seconds).
A successful signal, launcher exit, closed socket or failed HTTP never becomes
cleanup success. Incomplete cleanup retains ownership, errors and generation;
explicit Retry cleanup operates on that same capability. Lost authority blocks
retry rather than guessing a new target. Unsafe port/name-based termination advice
has been removed from the production command path.

`get_status`, command replies and `lifecycle-status` events use the same actor
snapshot: `phase`, monotonic `revision`, generation, selected site, `closing`,
original/cleanup error, compatibility `server_running` and existing URLs.
`server_running` means core Running after owned HTTP readiness; it is not a port
probe. Last-completed failures survive successful cleanup/retry. Phases are
`idle`, `starting`, `running`, `stopping`, `cleanup_failed`. The controller uses
one revision reducer for event, poll and command responses. Older responses cannot
replace newer state or announce stopped success. Stop is available during
Starting; CleanupFailed exposes Retry and disables incompatible replacement/start.
No styling/layout or preview opener/window-navigation repair is included.

Tray Open studio, preview prerequisites, Stop, Retry and Quit use the same
manager. Native failures emit the controller error event, focus/show an existing
controller where available, and display a native diagnostic dialog. Tray menu
callbacks never wait synchronously for readiness/cleanup. Existing folder-opening
and browser-opener behavior remains; DH-02 must qualify/fix actual preview opening.

Tray Quit enqueues shutdown synchronously before awaiting its result. Actual
`RunEvent::ExitRequested` prevents normal exit until the manager verifies Idle.
Closing the final application window is deferred through that gate, preserving
the window if cleanup fails. Closing one of multiple windows stays an ordinary
window closure. No new close-to-hide policy is introduced; showing/focusing a
controller is separate from closing or quitting. On successful cleanup, an
exit-permitted flag allows the programmatic exit event through. A separate
in-flight flag prevents recursive exit requests/duplicate cleanup. These flags
cannot authorize a server launch; the core's closing state rejects every future
start. After a failed Quit, Retry cleanup remains available; choose Quit again
once retry succeeds. Shutdown also cancels a pending site replacement.
Unexpected Desktop process loss uses the preserved native EOF/job-last-handle
contracts, not this normal exit gate. Forced OS termination cannot be deferred.
Actual Tauri window/tray/dialog behavior remains a DH-01E GUI qualification gate.

### Native CI configuration

`.github/workflows/desktop-lifecycle.yml` adds independent Ubuntu 24.04 and
native Windows jobs, without path filters or replacing `.github/workflows/ci.yml`.
The existing canonical npm validation and native Windows cross-spawn job are
unchanged. The new jobs select Node 24 and stable Rust, record toolchains,
install Linux Tauri prerequisites in CI only, and use the Windows runner's native
MSVC/SDK prerequisites (headless tests do not instantiate WebView2). Cargo always uses the existing lock with
`--locked`. CI dependency downloads are allowed; local verification uses offline
Cargo. No package/target/component installation was performed locally.

The workflow builds the actual platform binary; runs core, actor, readiness-policy
and native ownership tests serially; and runs production integration fixtures.
Windows additionally builds controller assets and the release Windows-subsystem
binary, then reruns the native tests with that release supervisor to cover private
console/BREAK behavior. Test steps and jobs have explicit timeouts; the matrix
continues the other platform if one fails. Fixtures retain independent emergency
cleanup and deadlines. The workflow has not been dispatched or observed running;
writing it does not qualify Windows. GUI operation is not part of this CI job.

### DH-01D local evidence and remaining gates

Repository verified at branch `fix/desktop-process-lifecycle`, HEAD/canonical
baseline `14687ed3255ec9c401b4169930e4cc1bbe871e00`; earlier uncommitted DH-01A/B/C
changes preserved. Issue #380 was read through the connected GitHub tool and
remains open with the expected DSK-010 scope.

- Focused offline/locked Rust unit tests: **59 passed, zero failed**, 0.51s test
  execution: 37 core (the previous 34 plus three monitor regressions), 15 production
  actor tests, six readiness-observation policy tests and the preserved Linux
  identity test. Threaded actor tests exercise real effect dispatch, timeout,
  Stop/shutdown cancellation, cleanup failure/escalation and retry using injected
  boundaries; deterministic tests cover replacement, coalescing, stale results,
  error retention, exit gating and preservation of existing preference-write
  ordering. Mock observation tests do not qualify real HTTP
  or platform listener evidence.
- Linux production native test compiled and was attempted:
  `production_manager_owned_http_readiness_stop_and_three_restarts`. **Zero native
  assertions qualified**: the first disposable loopback `TcpListener::bind`
  failed with `EPERM` / `Operation not permitted`. Result: one blocked/failing
  attempt, 25 other native tests filtered out. No sandbox bypass was attempted.
  The full current 26-test Linux native target needs host execution. Earlier
  maintainer-supplied DH-01B **20/20 in 16.33s** remains retained historical
  qualification; it does not qualify DH-01D's added listener/manager behavior.
- Final `cargo +stable check --locked --offline --all-targets` passed, compiling
  Linux production and test targets. Native CI YAML parsed successfully; its
  platform matrix, absence of path exclusions, locked Cargo commands and bounded
  Cargo steps were checked. No CI execution is claimed.
- Controller feedback tests: **8/8 passed** when invoked directly with Node 24;
  Desktop `tsc -p desktop/tsconfig.json` passed. Root `npm run check` passed with
  **zero errors and zero warnings**, after correcting the new test's typing.
- Windows: **NOT_COMPILED / NOT_TESTED**. Only the Linux Rust target is installed,
  Windows bindings are not cached, and no Windows compiler/SDK/runtime is available
  here. Current Windows source adds five production integration regressions to
  DH-01C's 29 native tests (34 qualification tests plus one ignored helper).
  Debug and release native Windows execution are both still required.
- Rustfmt is unavailable in the installed stable toolchain; it was not installed.
  No full npm suite, production web build, GUI execution, canonical-site fixture,
  publication/deployment, workflow dispatch, commit, push or PR creation occurred.

### Host qualification commands and DH-01E preparation

On an already provisioned Linux host, from the repository root:

```bash
cargo +stable check --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --all-targets
cargo +stable test --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --lib lifecycle:: -- --test-threads=1
cargo +stable test --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --test linux_lifecycle -- --test-threads=1 --nocapture
node test/desktop-lifecycle-status.test.js
./desktop/node_modules/.bin/tsc -p desktop/tsconfig.json
```

The last Rust command is the minimal new host-native gate; it runs the preserved
20 supervisor tests and six production-manager native tests with disposable
synthetic sites/ports. Record timing, toolchain, process identities, HTTP and
socket evidence. Do not remove assertions or skip failures to accommodate a host.
Use the configured native CI job when its dependencies are not already cached;
`--offline` is appropriate only with pre-provisioned caches.

On an already provisioned native Windows host (PowerShell):

```powershell
cargo +stable build --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --bin atelier-desktop
if ($LASTEXITCODE -ne 0) { throw 'Windows debug build failed' }
$env:ATELIER_WINDOWS_SUPERVISOR_EXE = (Resolve-Path desktop/src-tauri/target/debug/atelier-desktop.exe).Path
cargo +stable test --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --lib lifecycle:: -- --test-threads=1 --nocapture
if ($LASTEXITCODE -ne 0) { throw 'Windows debug lifecycle failed' }
# Use controller assets prepared in isolation or by the native CI job.
cargo +stable build --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --release --bin atelier-desktop
if ($LASTEXITCODE -ne 0) { throw 'Windows release build failed' }
$env:ATELIER_WINDOWS_SUPERVISOR_EXE = (Resolve-Path desktop/src-tauri/target/release/atelier-desktop.exe).Path
cargo +stable test --manifest-path desktop/src-tauri/Cargo.toml --locked --offline --release --lib lifecycle:: -- --test-threads=1 --nocapture
if ($LASTEXITCODE -ne 0) { throw 'Windows release/private-console lifecycle failed' }
```

Expect 92 Windows library qualification tests plus one ignored subprocess helper
(37 core, 15 actor, six observation-policy, 34 native); do not invoke the helper
manually. Run the existing native cross-spawn job separately. Both native matrices
must pass before treating the DH-01D implementation as host-qualified.

DH-01E is **procedure-ready, execution-blocked pending host qualification**:

1. Prepare two disposable client sites A/B outside the canonical checkout with
   synthetic content, supported Node 24, consumer `npm run dev` and installed
   dependencies. Use local file copies/scaffold outputs; no Git remotes, remote
   credentials, `.vercel` linkage or deployment integrations. Verify `git remote -v`
   is empty if using disposable local Git history. Capture canonical content/tree
   fingerprints before and after the entire procedure.
2. Isolate application preferences before the first GUI invocation. On Linux use
   a disposable OS user or verified temporary `XDG_DATA_HOME`, `XDG_CONFIG_HOME`
   and `XDG_CACHE_HOME` with no existing Desktop preference record. On Windows
   use a disposable OS account/profile and record the actual resolved application
   data/preferences location. Do not assume changing a browser storage key or
   site folder isolates Tauri app data. Verify the app resolves the disposable
   preference directory before selection/save actions. No GUI invocation is
   authorized/performed by DH-01D.
3. Use one Desktop instance. Observe generation, revision, launcher/descendant
   identities, owned listener, HTTP and UI for controller and tray Start/Stop,
   three restart cycles, A→B replacement, startup cancellation, timeout, launcher
   exit, listener loss, cleanup failure/retry, Quit, final-window closure and
   actual application exit. Distinguish closing one of multiple windows, hiding,
   tray Quit and forced Desktop loss. Verify failed cleanup keeps a retry surface
   and never reports stopped or admits replacement.
4. Run an independently owned unrelated process/server on another port and a
   separate case occupying 5173. Confirm both survive every owned cleanup; record
   independent authority for their eventual test cleanup. Use only ownership-safe
   emergency cleanup. Never use a canonical/client production checkout or
   name/port-based termination. Record 5s graceful/5s forced budgets separately
   from transport overhead and actual elapsed observations.
5. Keep preview opening and general picker/persistence/UI redesign findings
   separate (DH-02/03/04). Do not invoke publication or deployment in this runtime
   procedure. Retain per-OS evidence and failures; source/CI success cannot replace
   the actual GUI acceptance evidence required to close DSK-010.
