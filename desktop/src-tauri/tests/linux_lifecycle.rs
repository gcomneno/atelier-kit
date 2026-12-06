#![cfg(target_os = "linux")]
//! Isolated npm -> shell -> Python fixtures. No GUI, canonical site or host-wide
//! signaling. Each Python process has its own SIGALRM emergency deadline; Drop
//! also uses start-time-checked pidfds from fixture records for emergency cleanup.
use atelier_desktop_lib::lifecycle::{
    linux::{LinuxOwnership, ReadinessObservation}, CleanupResult, Completion, Effect,
    Failure, LaunchResult, Lifecycle, Phase, SiteIdentity, Termination, Ticket,
};
use std::io::{Read, Write};
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::os::unix::net::UnixStream;
use std::os::unix::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::{Duration, Instant};
const EXE: &str = env!("CARGO_BIN_EXE_atelier-desktop");
const MODE: &str = "--atelier-private-dev-supervisor-v1";
const SHORT: Duration = Duration::from_millis(180);
const LIMIT: Duration = Duration::from_secs(8);
static NEXT: AtomicUsize = AtomicUsize::new(0);

fn until(mut predicate: impl FnMut() -> bool) {
    let deadline = Instant::now() + LIMIT;
    while !predicate() {
        assert!(Instant::now() < deadline, "native fixture deadline");
        std::thread::sleep(Duration::from_millis(10));
    }
}
fn pidfd(pid: i32) -> Option<OwnedFd> {
    let fd = unsafe { libc::syscall(libc::SYS_pidfd_open, pid, 0) } as i32;
    (fd >= 0).then(|| unsafe { OwnedFd::from_raw_fd(fd) })
}
fn start_time(pid: i32) -> Option<String> {
    let text = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
    Some(text.rsplit_once(") ")?.1.split_whitespace().nth(19)?.into())
}
fn emergency_recorded(site: &Site) {
    for (pid, start) in site.records() {
        if let Some(fd) = pidfd(pid) {
            if start_time(pid).as_ref() == Some(&start) {
                unsafe { libc::syscall(libc::SYS_pidfd_send_signal, fd.as_raw_fd(), libc::SIGKILL,
                    std::ptr::null::<libc::siginfo_t>(), 0); }
            }
        }
    }
}
struct DirectChild(Child);
impl Drop for DirectChild {
    fn drop(&mut self) {
        if self.0.try_wait().ok().flatten().is_some() { return; }
        // This direct child has never been reaped; use a pidfd even in fixtures.
        if let Some(fd) = pidfd(self.0.id() as i32) {
            unsafe { libc::syscall(libc::SYS_pidfd_send_signal, fd.as_raw_fd(), libc::SIGKILL,
                std::ptr::null::<libc::siginfo_t>(), 0); }
        }
        let deadline = Instant::now() + LIMIT;
        while self.0.try_wait().ok().flatten().is_none() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(10));
        }
    }
}

struct Site(PathBuf);
impl Site {
    fn new(mode: &str) -> Self {
        let path = std::env::temp_dir().join(format!("atelier-dh01b-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed)));
        std::fs::create_dir(&path).unwrap();
        std::fs::write(path.join("package.json"), r#"{"private":true,"scripts":{"dev":"/usr/bin/python3 fixture.py"}}"#).unwrap();
        std::fs::write(path.join("mode"), mode).unwrap();
        std::fs::write(path.join("fixture.py"), include_str!("fixtures/linux_process.py")).unwrap();
        Self(path)
    }
    fn identity(&self) -> SiteIdentity { SiteIdentity::from_canonical_path(std::fs::canonicalize(&self.0).unwrap()).unwrap() }
    fn records(&self) -> Vec<(i32, String)> {
        std::fs::read_to_string(self.0.join("identities")).unwrap_or_default().lines()
            .filter_map(|line| { let (pid, start) = line.split_once(' ')?; Some((pid.parse().ok()?, start.into())) }).collect()
    }
    fn ready(&self) { until(|| self.0.join("ready").exists()); }
    fn gone(&self) { until(|| self.records().iter().all(|(pid, time)| start_time(*pid).as_ref() != Some(time))); }
}
impl Drop for Site {
    fn drop(&mut self) {
        emergency_recorded(self);
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn frame(kind: u64, generation: u64, operation: u64, value: u64) -> [u8; 40] {
    let mut bytes = [0; 40]; bytes[..8].copy_from_slice(b"ATLRDH1B");
    for (i, n) in [kind, generation, operation, value].iter().enumerate() {
        bytes[8+i*8..16+i*8].copy_from_slice(&n.to_le_bytes());
    }
    bytes
}
fn receive(stream: &mut UnixStream) -> [u64; 4] {
    let mut bytes = [0; 40]; stream.read_exact(&mut bytes).unwrap();
    assert_eq!(&bytes[..8], b"ATLRDH1B");
    std::array::from_fn(|i| u64::from_le_bytes(bytes[8+i*8..16+i*8].try_into().unwrap()))
}
struct Supervisor { stream: Option<UnixStream>, child: Child, site: Site, leader: i32, leader_fd: Option<OwnedFd>, sequence: u64 }
impl Supervisor {
    fn spawn(mode: &str) -> Self {
        let site = Site::new(mode);
        let (parent, child_channel) = UnixStream::pair().unwrap();
        parent.set_read_timeout(Some(LIMIT))
            .expect("HOST QUALIFICATION REQUIRED: AF_UNIX SO_RCVTIMEO unavailable (sandbox EPERM)");
        parent.set_write_timeout(Some(LIMIT))
            .expect("HOST QUALIFICATION REQUIRED: AF_UNIX SO_SNDTIMEO unavailable (sandbox EPERM)");
        let fd = child_channel.as_raw_fd();
        let mut command = Command::new(EXE);
        command.args([MODE, "1", "1", "5173"]).arg(&site.0)
            .env("npm_config_cache", site.0.join(".npm-cache"))
            .env("npm_config_update_notifier", "false")
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        if mode == "missing-npm" { command.env("PATH", "/atelier-dh01b-no-programs"); }
        unsafe { command.pre_exec(move || {
            if libc::setpgid(0, 0) < 0 { return Err(std::io::Error::last_os_error()); }
            if fd != 3 && libc::dup2(fd, 3) < 0 { return Err(std::io::Error::last_os_error()); }
            if libc::fcntl(3, libc::F_SETFD, 0) < 0 { return Err(std::io::Error::last_os_error()); }
            Ok(())
        }); }
        let child = command.spawn().unwrap(); drop(child_channel);
        Self { stream: Some(parent), child, site, leader: 0, leader_fd: None, sequence: 1 }
    }
    fn acquire(mode: &str) -> Self {
        let mut s = Self::spawn(mode);
        assert_eq!(receive(s.stream.as_mut().unwrap()), [1, 1, 1, 0]);
        s.stream.as_mut().unwrap().write_all(&frame(2, 1, 1, 0)).unwrap();
        let owned = receive(s.stream.as_mut().unwrap()); assert_eq!(&owned[..3], &[3,1,1]);
        s.leader = owned[3] as i32; assert!(s.leader > 1);
        s.leader_fd = Some(pidfd(s.leader).expect("owned fixture leader pidfd"));
        s
    }
    fn request(&mut self, kind: u64, value: u64) -> u64 {
        self.sequence += 1;
        let stream = self.stream.as_mut().unwrap();
        stream.write_all(&frame(kind, 1, self.sequence, value)).unwrap();
        let result = receive(stream); assert_eq!(result[1], 1); assert_eq!(result[2], self.sequence);
        result[0]
    }
    fn start(&mut self) { assert_eq!(self.request(4, 0), 12); self.site.ready(); }
    fn exited(&mut self) { until(|| self.child.try_wait().unwrap().is_some()); }
    fn cleanup(&mut self) {
        let graceful = self.request(6, 180);
        if graceful != 8 { assert_eq!(graceful, 9); assert_eq!(self.request(7, 1000), 8); }
        self.exited(); self.site.gone();
    }
}
impl Drop for Supervisor {
    fn drop(&mut self) {
        self.stream.take();
        // Independent fixture cleanup does not rely on supervisor correctness.
        emergency_recorded(&self.site);
        if self.child.try_wait().ok().flatten().is_none() {
            if let Some(fd) = &self.leader_fd {
                unsafe { libc::syscall(libc::SYS_pidfd_send_signal, fd.as_raw_fd(), libc::SIGKILL,
                    std::ptr::null::<libc::siginfo_t>(), 0); }
            }
        }
        let deadline = Instant::now() + LIMIT;
        while self.child.try_wait().ok().flatten().is_none() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(10));
        }
        if self.child.try_wait().ok().flatten().is_none() {
            // Direct Child remains unreaped: its PID cannot have been recycled.
            if let Some(fd) = pidfd(self.child.id() as i32) {
                unsafe { libc::syscall(libc::SYS_pidfd_send_signal, fd.as_raw_fd(), libc::SIGKILL,
                    std::ptr::null::<libc::siginfo_t>(), 0); }
            }
            let _ = self.child.wait();
        }
    }
}

#[test]
fn dedicated_groups_and_real_npm_shell_descendant_chain() {
    let mut s = Supervisor::acquire("graceful");
    let enclosing = unsafe { libc::getpgrp() };
    assert_eq!(unsafe { libc::getpgid(s.child.id() as i32) }, s.child.id() as i32);
    assert_eq!(unsafe { libc::getpgid(s.leader) }, s.leader);
    assert_ne!(s.leader, enclosing); assert_ne!(s.leader, s.child.id() as i32);
    assert!(!s.site.0.join("ready").exists(), "exec must remain gated");
    s.start();
    assert!(s.site.records().len() >= 4, "npm, shell, Python launcher and worker");
    for (pid, _) in s.site.records() { assert_eq!(unsafe { libc::getpgid(pid) }, s.leader); }
    assert!(std::fs::read_to_string(s.site.0.join("contract")).unwrap().contains("ATELIER_STUDIO=1 strictPort host=127.0.0.1"));
    s.cleanup(); assert_eq!(unsafe { libc::getpgrp() }, enclosing);
}
#[test]
fn graceful_termination_reaps_every_descendant() {
    let mut s = Supervisor::acquire("graceful"); s.start();
    assert_eq!(s.request(6, 1000), 8); s.exited(); s.site.gone();
    assert!(!PathBuf::from(format!("/proc/{}", s.leader)).exists());
}
#[test]
fn launcher_exit_keeps_anchor_and_descendant_authority() {
    let mut s = Supervisor::acquire("launcher-exit"); s.start();
    until(|| s.request(5, 0) == 13);
    assert_eq!(unsafe { libc::getpgid(s.leader) }, s.leader, "zombie pins PGID");
    assert!(s.site.records().iter().any(|(pid, _)| *pid != s.leader && PathBuf::from(format!("/proc/{pid}")).exists()));
    s.cleanup();
}
#[test]
fn refusal_requires_bounded_force_and_anchor_survives_incomplete_cleanup() {
    let mut s = Supervisor::acquire("refuse"); s.start();
    let start = Instant::now(); assert_eq!(s.request(6, 180), 9);
    assert!(start.elapsed() < Duration::from_secs(2));
    assert_eq!(unsafe { libc::getpgid(s.leader) }, s.leader);
    assert_eq!(s.request(7, 1000), 8); s.exited(); s.site.gone();
}
#[test]
fn descendants_created_during_shutdown_are_verified_and_reaped() {
    let mut s = Supervisor::acquire("fork-on-term"); s.start();
    assert_eq!(s.request(6, 180), 9);
    until(|| s.site.0.join("forked").exists());
    assert_eq!(s.request(7, 1000), 8); s.exited(); s.site.gone();
}
#[test]
fn desktop_control_eof_cleans_up_while_supervisor_remains_alive() {
    let mut s = Supervisor::acquire("refuse"); s.start();
    s.stream.take();
    std::thread::sleep(Duration::from_millis(100));
    assert!(s.child.try_wait().unwrap().is_none(), "supervisor must outlive cleanup");
    s.exited(); s.site.gone();
    assert!(s.child.wait().unwrap().success());
}
#[test]
fn control_endpoint_is_not_inherited_by_npm_or_descendants() {
    let mut s = Supervisor::acquire("graceful"); s.start();
    let supervisor_fd = std::fs::read_link(format!("/proc/{}/fd/3", s.child.id())).unwrap();
    let desktop_fd = std::fs::read_link(format!("/proc/self/fd/{}", s.stream.as_ref().unwrap().as_raw_fd())).unwrap();
    for (pid, _) in s.site.records() {
        for entry in std::fs::read_dir(format!("/proc/{pid}/fd")).unwrap() {
            let entry = entry.unwrap();
            let target = std::fs::read_link(entry.path()).ok();
            assert_ne!(target.as_ref(), Some(&supervisor_fd));
            assert_ne!(target.as_ref(), Some(&desktop_fd));
        }
    }
    s.stream.take(); s.exited(); s.site.gone();
}
#[test]
fn handshake_eof_never_executes_npm() {
    let mut s = Supervisor::spawn("graceful");
    assert_eq!(receive(s.stream.as_mut().unwrap()), [1,1,1,0]);
    s.stream.take(); s.exited(); assert!(s.site.records().is_empty());
}
#[test]
fn invalid_private_entry_does_not_initialize_tauri() {
    let mut child = DirectChild(Command::new(EXE).arg(MODE).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().unwrap());
    until(|| child.0.try_wait().unwrap().is_some()); assert!(!child.0.wait().unwrap().success());
}
#[test]
fn malformed_partial_and_stale_control_messages_fail_closed() {
    for variant in [0,1,2,3] {
        let mut s = Supervisor::acquire("graceful"); s.start();
        let mut invalid = frame(6, 1, s.sequence + 1, 180);
        match variant { 0 => invalid[0] = 0, 1 => invalid = frame(6, 2, 3, 180),
            2 => invalid = frame(6, 1, 1, 180), _ => {} }
        s.stream.as_mut().unwrap().write_all(if variant == 3 { &invalid[..9] } else { &invalid }).unwrap();
        // Keep the channel open: a partial message must time out, not await EOF forever.
        s.exited(); s.site.gone();
    }
}
#[test]
fn invalid_handshake_and_handshake_deadline_never_exec_npm() {
    for malformed in [true, false] {
        let mut s = Supervisor::spawn("graceful"); receive(s.stream.as_mut().unwrap());
        if malformed { s.stream.as_mut().unwrap().write_all(&frame(4,1,1,0)).unwrap(); }
        s.exited(); assert!(s.site.records().is_empty());
    }
}
#[test]
fn foreign_listener_conflict_never_adopts_or_signals_listener() {
    let listener = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 5173))
        .expect("HOST QUALIFICATION REQUIRED: sandbox may deny IPv4 bind (EPERM)");
    let site = Site::new("graceful"); let mut manager = Lifecycle::default();
    let launch = ticket(&manager.start(site.identity()).unwrap().1);
    let result = LinuxOwnership::acquire(PathBuf::from(EXE).as_path(), &site.identity(), launch, 5173);
    let ready = ticket(&manager.complete(Completion::LaunchFinished { ticket: launch, result }).unwrap());
    assert_eq!(manager.ownership_for(ready).unwrap().poll_readiness(ready, &AtomicBool::new(false)),
        ReadinessObservation::Failed(Failure::PortConflict));
    assert!(site.records().is_empty());
    let stop = ticket(&manager.stop());
    let result = manager.ownership_for(stop).unwrap().terminate(stop, Termination::Graceful, SHORT);
    assert!(matches!(result, CleanupResult::Verified));
    manager.complete(Completion::CleanupFinished { ticket: stop, result }).unwrap();
    assert!(listener.local_addr().is_ok());
}
#[test]
fn unrelated_sibling_and_enclosing_group_survive_owned_cleanup() {
    let sibling_site = Site::new("refuse");
    let mut sibling = DirectChild(Command::new("/usr/bin/python3").arg("fixture.py").arg("sibling").current_dir(&sibling_site.0).spawn().unwrap());
    sibling_site.ready();
    let mut s = Supervisor::acquire("refuse"); s.start(); s.cleanup();
    assert!(sibling.0.try_wait().unwrap().is_none());
    assert_eq!(unsafe { libc::getpgid(sibling.0.id() as i32) }, unsafe { libc::getpgrp() });
    emergency_recorded(&sibling_site); until(|| sibling.0.try_wait().unwrap().is_some());
}
#[test]
fn escaped_group_is_incomplete_retains_anchor_and_allows_safe_retry() {
    let mut s = Supervisor::acquire("escape"); s.start();
    assert_eq!(s.request(6, 180), 9); assert_eq!(s.request(7, 180), 9);
    assert_eq!(unsafe { libc::getpgid(s.leader) }, s.leader);
    emergency_recorded(&s.site);
    assert_eq!(s.request(7, 1000), 8); s.exited(); s.site.gone();
}
fn ticket(effects: &[Effect]) -> Ticket {
    effects.iter().find_map(|e| match e {
        Effect::Launch { ticket, .. } | Effect::AwaitReadiness { ticket } | Effect::Terminate { ticket, .. } => Some(*ticket), _ => None
    }).unwrap()
}
#[test]
fn native_capability_transfers_to_actual_core_and_cancellation_does_not_exec() {
    let site = Site::new("graceful"); let mut manager = Lifecycle::default();
    let launch = ticket(&manager.start(site.identity()).unwrap().1);
    let result = LinuxOwnership::acquire(PathBuf::from(EXE).as_path(), &site.identity(), launch, 5173);
    assert!(matches!(result, LaunchResult::Owned(_)), "native acquisition unavailable: {result:?}");
    let readiness = ticket(&manager.complete(Completion::LaunchFinished { ticket: launch, result }).unwrap());
    let capability = manager.ownership_for(readiness).unwrap();
    assert_eq!(capability.poll_readiness(readiness, &AtomicBool::new(true)), ReadinessObservation::Cancelled);
    assert!(site.records().is_empty());
    let cleanup = ticket(&manager.stop());
    let result = manager.ownership_for(cleanup).unwrap().terminate(cleanup, Termination::Graceful, SHORT);
    assert!(matches!(result, CleanupResult::Verified));
    manager.complete(Completion::CleanupFinished { ticket: cleanup, result }).unwrap();
    assert_eq!(manager.snapshot().phase, Phase::Idle);
}
#[test]
fn invalid_generation_and_budget_do_not_signal_valid_native_run() {
    let site = Site::new("refuse"); let mut manager = Lifecycle::default();
    let launch = ticket(&manager.start(site.identity()).unwrap().1);
    let result = LinuxOwnership::acquire(PathBuf::from(EXE).as_path(), &site.identity(), launch, 5173);
    assert!(matches!(result, LaunchResult::Owned(_)), "native acquisition unavailable: {result:?}");
    let ready = ticket(&manager.complete(Completion::LaunchFinished { ticket: launch, result }).unwrap());
    // Keep exec gated: generation/budget rejection must not authorize npm.
    // Obtain a genuinely different generation without exposing numeric constructors.
    let mut other: Lifecycle<()> = Lifecycle::default();
    let old = ticket(&other.start(site.identity()).unwrap().1);
    other.complete(Completion::LaunchFinished { ticket: old, result: LaunchResult::NotLaunched(Failure::Spawn("fixture".into())) }).unwrap();
    let foreign = ticket(&other.start(site.identity()).unwrap().1);
    let owned = manager.ownership_for(ready).unwrap();
    assert!(matches!(owned.terminate(foreign, Termination::Forced, SHORT), CleanupResult::OwnershipLost));
    assert!(matches!(owned.terminate(ready, Termination::Forced, Duration::ZERO), CleanupResult::Incomplete(_)));
    assert!(site.records().is_empty());
    let stop = ticket(&manager.stop());
    let result = manager.ownership_for(stop).unwrap().terminate(stop, Termination::Graceful, SHORT);
    assert!(matches!(result, CleanupResult::Verified));
    manager.complete(Completion::CleanupFinished { ticket: stop, result }).unwrap(); site.gone();
}

#[test]
fn forced_cleanup_of_gated_launcher_never_authorizes_exec() {
    let mut s = Supervisor::acquire("graceful");
    assert_eq!(s.request(7, 1000), 8);
    s.exited(); assert!(s.site.records().is_empty());
}
#[test]
fn parent_loss_after_acquisition_but_before_exec_cleans_boundary() {
    let mut s = Supervisor::acquire("graceful");
    let leader = s.leader;
    s.stream.take(); s.exited();
    assert!(!PathBuf::from(format!("/proc/{leader}")).exists());
    assert!(s.site.records().is_empty());
}
#[test]
fn invalid_command_before_authorization_cleans_without_launch() {
    let mut s = Supervisor::acquire("graceful");
    s.stream.as_mut().unwrap().write_all(&frame(999,1,2,0)).unwrap();
    s.exited(); assert!(s.site.records().is_empty());
    assert!(!PathBuf::from(format!("/proc/{}", s.leader)).exists());
}
#[test]
fn executable_failure_retains_anchor_until_verified_cleanup() {
    let mut s = Supervisor::acquire("missing-npm");
    assert_eq!(s.request(4,0), 12);
    until(|| s.request(5,0) == 13);
    assert_eq!(unsafe { libc::getpgid(s.leader) }, s.leader);
    assert_eq!(s.request(6,1000), 8); s.exited();
}

// DH-01D: real production actor -> native supervisor -> owned HTTP endpoint.
use atelier_desktop_lib::lifecycle::manager::{self, ManagerHandle, Operation};
fn http_site(mode: &str) -> Site {
    let site = Site::new("graceful");
    std::fs::create_dir(site.0.join("config")).unwrap();
    std::fs::write(site.0.join("config/site.yaml"), "name: disposable\n").unwrap();
    std::fs::write(site.0.join("package.json"), r#"{"private":true,"scripts":{"dev":"node lifecycle-http.cjs"}}"#).unwrap();
    std::fs::write(site.0.join("http-mode"), mode).unwrap();
    std::fs::write(site.0.join("lifecycle-http.cjs"), include_str!("fixtures/lifecycle_http.cjs")).unwrap();
    site
}
fn manager_for(site: &Site, port: u16, budget: Duration) -> ManagerHandle {
    let manager = manager::spawn(PathBuf::from(EXE), port, budget, |_| {});
    manager.select(site.0.clone()).unwrap(); manager
}
fn available_port() -> u16 {
    std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0)).expect("HOST QUALIFICATION REQUIRED: loopback bind unavailable").local_addr().unwrap().port()
}
#[test]
fn production_manager_owned_http_readiness_stop_and_three_restarts() {
    let site = http_site("http"); let port = available_port(); let manager = manager_for(&site, port, Duration::from_secs(5));
    let foreign = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0)).unwrap();
    let mut revision = 0;
    for _ in 0..3 {
        let status = manager.bounded_operation(Operation::Start).unwrap(); assert_eq!(status.phase, "running"); assert!(status.revision > revision);
        assert_eq!(std::fs::read_to_string(site.0.join("http-observed")).unwrap(), "/studio");
        let stopped = manager.bounded_operation(Operation::Stop).unwrap(); assert_eq!(stopped.phase, "idle"); assert!(!stopped.server_running);
        revision = stopped.revision; site.gone();
        assert!(std::net::TcpStream::connect((std::net::Ipv4Addr::LOCALHOST, port)).is_err());
        assert!(std::net::TcpStream::connect(foreign.local_addr().unwrap()).is_ok(), "unrelated listener survives");
    }
    manager.bounded_operation(Operation::Shutdown).unwrap();
}
#[test]
fn production_manager_rejects_foreign_listener_without_touching_it() {
    let site = http_site("http"); let foreign = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0)).unwrap();
    let port = foreign.local_addr().unwrap().port(); let manager = manager_for(&site, port, Duration::from_secs(3));
    assert!(manager.bounded_operation(Operation::Start).unwrap_err().contains("PortConflict"));
    assert_eq!(manager.bounded_status().unwrap().phase, "idle"); assert!(site.records().is_empty());
    assert!(std::net::TcpStream::connect(foreign.local_addr().unwrap()).is_ok()); manager.bounded_operation(Operation::Shutdown).unwrap();
}
#[test]
fn production_manager_requires_http_and_cleans_readiness_timeout() {
    for mode in ["no-http", "tcp-only"] {
        let site = http_site(mode); let port = available_port(); let manager = manager_for(&site, port, Duration::from_secs(3));
        assert!(manager.bounded_operation(Operation::Start).unwrap_err().contains("ReadinessTimeout"));
        assert!(site.0.join("http-process").exists(), "must exercise a launched fixture, not a pre-exec timeout");
        if mode == "tcp-only" { assert!(site.0.join("http-listening").exists(), "TCP-only fixture actually listened"); }
        assert_eq!(manager.bounded_status().unwrap().phase, "idle"); site.gone(); manager.bounded_operation(Operation::Shutdown).unwrap();
    }
}
#[test]
fn production_manager_startup_cancellation_and_exit_are_responsive() {
    for op in [Operation::Stop, Operation::Shutdown] {
        let site = http_site("no-http"); let port = available_port(); let manager = manager_for(&site, port, Duration::from_secs(90));
        let starter = manager.clone(); let starting = std::thread::spawn(move || starter.bounded_operation(Operation::Start));
        until(|| manager.bounded_status().unwrap().phase == "starting");
        let now = Instant::now(); assert_eq!(manager.bounded_operation(op).unwrap().phase, "idle");
        assert!(now.elapsed() < Duration::from_secs(8)); assert!(starting.join().unwrap().is_err()); site.gone();
        manager.bounded_operation(Operation::Shutdown).unwrap();
    }
}
#[test]
fn production_manager_detects_unexpected_launcher_exit_and_listener_loss() {
    for marker in ["exit-launcher", "close-listener"] {
        let site = http_site("http"); let port = available_port(); let manager = manager_for(&site, port, Duration::from_secs(5));
        assert_eq!(manager.bounded_operation(Operation::Start).unwrap().phase, "running");
        std::fs::write(site.0.join(marker), "").unwrap();
        until(|| manager.bounded_status().unwrap().phase == "idle"); assert!(manager.bounded_status().unwrap().original_error.is_some());
        site.gone(); manager.bounded_operation(Operation::Shutdown).unwrap();
    }
}
#[test]
fn production_manager_verifies_forced_cleanup_with_production_budgets() {
    let site = http_site("refuse"); let port = available_port(); let manager = manager_for(&site, port, Duration::from_secs(5));
    manager.bounded_operation(Operation::Start).unwrap(); let now = Instant::now();
    assert_eq!(manager.bounded_operation(Operation::Stop).unwrap().phase, "idle");
    assert!(now.elapsed() >= Duration::from_secs(5)); assert!(now.elapsed() < Duration::from_secs(11));
    site.gone(); manager.bounded_operation(Operation::Shutdown).unwrap();
}

trait BoundedManager {
    fn bounded_operation(&self, op: Operation) -> manager::Reply;
    fn bounded_status(&self) -> manager::Reply;
}
fn bounded_request(handle: ManagerHandle, request: impl FnOnce(ManagerHandle) -> manager::Reply + Send + 'static) -> manager::Reply {
    let (send, receive) = std::sync::mpsc::channel();
    std::thread::spawn(move || { let _ = send.send(request(handle)); });
    receive.recv_timeout(Duration::from_secs(20)).expect("native manager request deadline; fixture emergency cleanup remains independent")
}
impl BoundedManager for ManagerHandle {
    fn bounded_operation(&self, op: Operation) -> manager::Reply { bounded_request(self.clone(), move |h| h.operation(op)) }
    fn bounded_status(&self) -> manager::Reply { bounded_request(self.clone(), |h| h.status()) }
}
