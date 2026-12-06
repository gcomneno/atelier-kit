# Desktop lifecycle — DH-01-LINUX delivery

## Current scope and authority

P0 is Visitor and standalone Studio; P1 is Desktop Linux; P2 Desktop Windows hardening is suspended; P3 Desktop macOS hardening is backlog. Windows and macOS are not lifecycle-qualified. Prefer standalone Studio (`npm run studio:launch`) for operator handoff while Desktop qualification remains incomplete.

This delivery extracts the existing Linux implementation from `fix/desktop-process-lifecycle` at `718719c`, against `main` at `14687ed`, onto `fix/desktop-linux-lifecycle`. Draft PR #381 and its source branch remain separate and unchanged. It introduces no Windows adapter, Windows native tests or Windows fixtures. Fresh Linux qualification and the superseding closure decision are recorded below; historical results remain separate from results for this extraction.

`lib.rs` compiles the lifecycle module and its commands, tray and normal-exit integration only on Linux. All other targets retain the baseline backend. They launch npm (`npm.cmd` on Windows), kill/wait only the retained direct child, and use TCP connectivity as readiness/status. Descendant cleanup and listener identity/HTTP readiness are not guaranteed there. No Windows or macOS build, package or lifecycle qualification is claimed. Historical Windows evidence remains **69 passed, 27 failed, 1 ignored**; release qualification is incomplete. The experimental Windows backend remains on the source branch.

## Linux runtime requirements and fail-closed behavior

Linux requires the Desktop build/runtime dependencies in [desktop/README.md](../../desktop/README.md), Node 24/npm, working Unix socket credentials, process groups, subreaper support, pidfd_open/pidfd_send_signal and accessible `/proc` process/socket ownership evidence. Restricted containers, namespaces or sandbox policies may deny these facilities. Native integration fixtures also require Python 3.

Acquisition uses the existing private supervisor entry before Tauri startup. The supervisor establishes containment and acquires ownership before authorizing npm execution. Missing native facilities, failed handshake, unavailable/ambiguous ownership or readiness evidence fail closed. There is no Linux baseline/legacy fallback and no port/name-based termination fallback. This supports the npm/shell/Vite lifecycle, not a sandbox for arbitrary consumer scripts.

The retained core and serialized actor own generation/operation-tagged completions and native capabilities. Owned listener evidence must match before and after successful HTTP `/studio` readiness. TCP connectivity alone cannot authorize Running. Stop performs five seconds of graceful cleanup/verification followed by five seconds of forced cleanup/verification, with native transport overhead separate. Cleanup failure retains ownership and diagnostics, blocks replacement/start and exposes explicit Retry cleanup. Lost ownership cannot be reconstructed from a PID or port.

Commands, tray actions and normal application exit use that actor. Normal exit/final-window close waits for verified cleanup; failure keeps the control surface available. Forced OS termination cannot be deferred. Fresh real-host final-window shutdown passed as recorded below. Tray visibility and tray actions remain **NOT_VERIFIED**; delivery is explicitly approved without completed interactive tray qualification.

## Backend protocol selection

`get_backend_protocol` explicitly returns `linux-lifecycle-v1` from the Linux backend or `baseline-v1` from the non-Linux backend. The controller negotiates this before enabling actions. Unknown/failed negotiation leaves actions disabled; there is no error-based fallback or inference from browser OS/user agent. Only the Linux protocol enables lifecycle events, polling, revision reduction, phases and cleanup retry. The baseline protocol retains existing running/stopped feedback and command behavior.

## Dependency and verification scope

The only direct dependency change is Linux-targeted `libc = "=0.2.186"` and its existing Cargo.lock package dependency edge. No package version/checksum or npm dependency changes are needed. `desktop-lifecycle.yml` qualifies Linux on Ubuntu 24.04 with locked Cargo dependencies, existing core/actor/readiness/native tests, and focused frontend tests. The canonical `ci.yml` and Windows cross-spawn tests remain unchanged. No Windows native Desktop job is delivered here.

The earlier extraction step used focused protocol/platform regression checks and `git diff --check`, without refreshing full/native/interactive qualification. The fresh qualification below supersedes that pending delivery gate; it does not establish production packaging or deployment qualification.

## Fresh Linux qualification and superseding closure decision — 2026-12-06

The operator-approved final evidence qualifies the extracted DH-01-LINUX delivery
on `fix/desktop-linux-lifecycle`, separately from the historical source-work runs.
This documentation consolidation records supplied evidence; it does not rerun tests.

| Fresh qualification | Result |
| --- | --- |
| Lifecycle Rust tests | 59 passed, zero failures |
| Native Linux integration | 26 passed, zero failures |
| Canonical `npm test` | PASS |
| Static check | PASS |
| Content validation | PASS |
| Application build | PASS |
| Desktop frontend build | PASS |
| Native Tauri debug build | PASS |
| Desktop startup | PASS |
| Studio startup with disposable `site-a` | PASS |
| Final-window shutdown | PASS |
| Desktop exit status | 0 |
| Fixture residual processes (fixture cwd scan) | 0 |
| Port 5173 listeners | None |

Interactive shutdown ran on the real Linux host, without PID namespace isolation,
Ctrl+C, manual process termination or explicit **Stop dev server**. The independent
shutdown observation is limited to the fixture cwd scan and listener check; it
is not an exhaustive process-enumeration or universal descendant-containment claim.

**Superseding closure decision:** DH-01-LINUX delivery documentation gate is
**PASS** on this approved evidence. DSK-010 is **corrected on Linux within the
qualified scope**, preserving the native authority limitations below. This
supersedes the earlier pending independent-shutdown delivery gate and the
requirement to complete interactive tray qualification before this delivery.
Tray visibility and tray actions remain **NOT_VERIFIED**; the operator explicitly
approved delivery with that residual. Untested interactive scenarios are not PASS.
The historical isolated shutdown limitation remains historical evidence.

Existing Sharp tracing warnings remain deferred to Vercel packaging qualification.
The existing AppIndicator deprecation warning remains, and the existing
default-window sizing defect remains deferred. No packaging/deployment or broader
Desktop feature qualification is implied. Windows and macOS retain baseline
behavior: Windows experimental qualification is suspended at **69 passed, 27 failed,
1 ignored**, Windows release qualification is incomplete, and macOS remains backlog.
PR #381 and its source branch remain untouched by this delivery consolidation.

## Historical Linux qualification from the source work

The following accepted evidence is preserved from the DH-01E.5A dossier in `718719c`. Its source-work counts and observations are historical; they do not qualify DH-01-LINUX afresh.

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


## Historical Linux adapter implementation and milestone evidence

The following DH-01B milestone description is retained from the source dossier. References to later DH phases and pending gates describe that milestone, not new implementation requests. Current delivery scope and pending gates above supersede historical platform recommendations.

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
