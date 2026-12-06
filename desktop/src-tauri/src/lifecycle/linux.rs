//! DH-01B. Blocking native effects, never an independent lifecycle manager.
//! The production actor dispatches these effects outside its transition loop.
use super::{CleanupResult, Failure, LaunchResult, SiteIdentity, Termination, Ticket};
use std::io::{self, Read, Write};
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd, RawFd};
use std::os::unix::net::UnixStream;
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::{atomic::{AtomicBool, Ordering}, Mutex};
use std::time::{Duration, Instant};

const MODE: &str = "--atelier-private-dev-supervisor-v1";
const CONTROL_FD: RawFd = 3;
const HANDSHAKE: Duration = Duration::from_secs(3);
const TICK: Duration = Duration::from_millis(10);
const MAGIC: &[u8; 8] = b"ATLRDH1B";
const HELLO: u64 = 1;
const ACQUIRE: u64 = 2;
const OWNED: u64 = 3;
const RUN: u64 = 4;
const STATUS: u64 = 5;
const TERM: u64 = 6;
const KILL: u64 = 7;
const VERIFIED: u64 = 8;
const INCOMPLETE: u64 = 9;
const LOST: u64 = 10;
const LIVE: u64 = 12;
const EXITED: u64 = 13;

fn os_ok(value: libc::c_int) -> io::Result<()> {
    if value == -1 { Err(io::Error::last_os_error()) } else { Ok(()) }
}

/// Private capability: only acquired from a still-unreaped direct child.
/// No constructor accepts a user-supplied PID or PGID.
#[derive(Debug)]
struct PidFd(OwnedFd);
impl PidFd {
    fn child(pid: libc::pid_t) -> io::Result<Self> {
        if pid <= 1 { return Err(io::Error::new(io::ErrorKind::InvalidInput, "invalid child")); }
        // WNOWAIT also proves that the PID still refers to our unreaped child.
        exited(pid)?;
        let fd = unsafe { libc::syscall(libc::SYS_pidfd_open, pid, 0) };
        if fd < 0 { return Err(io::Error::last_os_error()); }
        Ok(Self(unsafe { OwnedFd::from_raw_fd(fd as RawFd) }))
    }
    fn signal(&self, signal: i32) -> io::Result<()> {
        os_ok(unsafe { libc::syscall(libc::SYS_pidfd_send_signal,
            self.0.as_raw_fd(), signal, std::ptr::null::<libc::siginfo_t>(), 0) as i32 })
    }
}

fn exited(pid: libc::pid_t) -> io::Result<bool> {
    let mut info: libc::siginfo_t = unsafe { std::mem::zeroed() };
    os_ok(unsafe { libc::waitid(libc::P_PID, pid as u32, &mut info,
        libc::WEXITED | libc::WNOHANG | libc::WNOWAIT) })?;
    Ok(unsafe { info.si_pid() } == pid)
}

#[derive(Clone, Copy, Debug)]
struct Frame { kind: u64, generation: u64, operation: u64, value: u64 }
impl Frame {
    fn for_ticket(kind: u64, ticket: Ticket, value: u64) -> Self {
        Self { kind, generation: ticket.generation.0, operation: ticket.operation, value }
    }
    fn send(self, stream: &mut UnixStream) -> io::Result<()> {
        let mut bytes = [0; 40];
        bytes[..8].copy_from_slice(MAGIC);
        for (i, n) in [self.kind, self.generation, self.operation, self.value].iter().enumerate() {
            bytes[8 + i * 8..16 + i * 8].copy_from_slice(&n.to_le_bytes());
        }
        stream.write_all(&bytes)
    }
    fn receive(stream: &mut UnixStream) -> io::Result<Self> {
        // A partial frame has the same bounded deadline as an absent frame.
        let mut bytes = [0; 40];
        let deadline = Instant::now() + stream.read_timeout()?.unwrap_or(HANDSHAKE);
        let mut used = 0;
        while used < bytes.len() {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() { return Err(io::Error::new(io::ErrorKind::TimedOut, "frame deadline")); }
            stream.set_read_timeout(Some(remaining))?;
            match stream.read(&mut bytes[used..]) {
                Ok(0) => return Err(io::Error::new(io::ErrorKind::UnexpectedEof, "partial frame or EOF")),
                Ok(n) => used += n,
                Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
                Err(error) => return Err(error),
            }
        }
        if Instant::now() >= deadline {
            return Err(io::Error::new(io::ErrorKind::TimedOut, "frame deadline"));
        }
        if &bytes[..8] != MAGIC { return Err(protocol()); }
        let n = |i: usize| u64::from_le_bytes(bytes[8 + i * 8..16 + i * 8].try_into().unwrap());
        Ok(Self { kind: n(0), generation: n(1), operation: n(2), value: n(3) })
    }
    fn matches(self, other: Self) -> bool {
        self.generation == other.generation && self.operation == other.operation
    }
}
fn protocol() -> io::Error { io::Error::new(io::ErrorKind::InvalidData, "private supervisor protocol") }
fn timeout(stream: &UnixStream, duration: Duration) -> io::Result<()> {
    let duration = duration.max(Duration::from_millis(1));
    stream.set_read_timeout(Some(duration))?;
    stream.set_write_timeout(Some(duration))
}

#[derive(Debug)]
struct Control {
    stream: Option<UnixStream>,
    child: Option<Child>,
    _pidfd: PidFd,
    last_operation: u64,
    launched: bool,
    leader: Option<i32>,
    port: u16,
    verified: bool,
    startup_failure: Option<Failure>,
}

impl Drop for Control {
    fn drop(&mut self) {
        self.stream.take();
        if let Some(mut child) = self.child.take() {
            // Reap only our direct supervisor. This worker provides no cleanup
            // result to the core and never signals or reconstructs authority.
            if child.try_wait().ok().flatten().is_none() {
                std::thread::spawn(move || { let _ = child.wait(); });
            }
        }
    }
}

/// Move this capability into `LaunchResult::Owned`. The manager retains it after
/// incomplete cleanup. Dropping it closes the channel; that requests autonomous
/// supervisor cleanup but is deliberately NOT cleanup evidence for the manager.
#[derive(Debug)]
pub struct LinuxOwnership {
    generation: super::Generation,
    control: Mutex<Control>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum ReadinessObservation {
    /// No Ready result exists until DH-01D supplies socket ownership + HTTP proof.
    AwaitingSocketOwnerEvidence,
    Cancelled,
    Failed(Failure),
}

impl LinuxOwnership {
    /// `executable` is the trusted Desktop executable, not a command supplied by
    /// page/form state. Canonicalization and serialized effect dispatch belong
    /// to the caller. Only npm's fixed dev invocation is available to the child.
    pub fn acquire(executable: &Path, site: &SiteIdentity, ticket: Ticket, port: u16) -> LaunchResult<Self> {
        if port == 0 { return LaunchResult::NotLaunched(Failure::Spawn("invalid port".into())); }
        match Self::spawn(executable, site, ticket, port) {
            Ok(owned) => LaunchResult::Owned(owned),
            Err(error) => LaunchResult::NotLaunched(Failure::Spawn(error.to_string())),
        }
    }
    fn spawn(executable: &Path, site: &SiteIdentity, ticket: Ticket, port: u16) -> io::Result<Self> {
        let (mut parent, child_channel) = UnixStream::pair()?;
        timeout(&parent, HANDSHAKE)?;
        let fd = child_channel.as_raw_fd();
        let mut command = Command::new(executable);
        command.args([MODE, &ticket.generation.0.to_string(), &ticket.operation.to_string(), &port.to_string()])
            .arg(site.path()).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        unsafe {
            command.pre_exec(move || {
                os_ok(libc::setpgid(0, 0))?;
                if fd != CONTROL_FD { os_ok(libc::dup2(fd, CONTROL_FD))?; }
                os_ok(libc::fcntl(CONTROL_FD, libc::F_SETFD, 0))
            });
        }
        let mut child = command.spawn()?;
        drop(child_channel);
        let pidfd = match PidFd::child(child.id() as i32) {
            Ok(fd) => fd,
            Err(error) => {
                // No ACQUIRE has been sent: no npm process can exist. EOF lets
                // the fresh supervisor exit; retain direct Child until reaped.
                drop(parent);
                child.wait()?;
                return Err(error);
            }
        };
        let hello = Frame::for_ticket(HELLO, ticket, 0);
        let handshake = (|| {
            let response = Frame::receive(&mut parent)?;
            if !response.matches(hello) || response.kind != HELLO || response.value != 0 { return Err(protocol()); }
            Frame::for_ticket(ACQUIRE, ticket, 0).send(&mut parent)?;
            let response = Frame::receive(&mut parent)?;
            if !response.matches(hello) || response.kind != OWNED || response.value <= 1 || response.value > i32::MAX as u64 { return Err(protocol()); }
            Ok(response.value as i32)
        })();
        // A failed handshake after spawn is still an owned capability. Never
        // translate uncertain native acquisition into a false NotLaunched proof.
        Ok(Self { generation: ticket.generation, control: Mutex::new(Control {
            stream: Some(parent), child: Some(child), _pidfd: pidfd, last_operation: ticket.operation,
            launched: false, leader: handshake.as_ref().ok().copied(), port, verified: false,
            startup_failure: handshake.err().map(|e: io::Error| Failure::Startup(e.to_string())),
        }) })
    }
    fn valid(&self, control: &Control, ticket: Ticket) -> bool {
        ticket.generation == self.generation && ticket.operation >= control.last_operation
    }
    /// Authorizes the gated npm exec, then observes launcher/cancellation state.
    /// A bind conflict never creates authority over the listener. DH-01D must
    /// still implement race-safe socket-owner evidence and deadline-bound HTTP.
    pub fn poll_readiness(&self, ticket: Ticket, cancelled: &AtomicBool) -> ReadinessObservation {
        let mut control = self.control.lock().unwrap();
        if !self.valid(&control, ticket) { return ReadinessObservation::Failed(Failure::OwnershipLost); }
        if cancelled.load(Ordering::Acquire) { return ReadinessObservation::Cancelled; }
        if let Some(error) = &control.startup_failure { return ReadinessObservation::Failed(error.clone()); }
        if !control.launched {
            match std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, control.port)) {
                Ok(listener) => drop(listener),
                Err(error) if error.kind() == io::ErrorKind::AddrInUse =>
                    return ReadinessObservation::Failed(Failure::PortConflict),
                Err(error) => return ReadinessObservation::Failed(Failure::Verification(format!("listener preflight unavailable: {error}"))),
            }
        }
        let kind = if control.launched { STATUS } else { RUN };
        control.last_operation = ticket.operation;
        let result = exchange(&mut control, Frame::for_ticket(kind, ticket, 0), HANDSHAKE);
        match result {
            Ok(frame) if frame.kind == LIVE && frame.value == 0 => {
                control.launched = true;
                if cancelled.load(Ordering::Acquire) { ReadinessObservation::Cancelled }
                else { ReadinessObservation::AwaitingSocketOwnerEvidence }
            }
            Ok(frame) if frame.kind == EXITED => ReadinessObservation::Failed(Failure::LauncherExited),
            _ => ReadinessObservation::Failed(Failure::OwnershipLost),
        }
    }
    /// Run one core Terminate effect. Escalation is requested by the existing
    /// manager, not invented here. EOF cleanup uses the same production budgets.
    pub fn terminate(&self, ticket: Ticket, mode: Termination, budget: Duration) -> CleanupResult {
        let mut control = self.control.lock().unwrap();
        if !self.valid(&control, ticket) { return CleanupResult::OwnershipLost; }
        if control.verified { return CleanupResult::Verified; }
        control.last_operation = ticket.operation;
        let millis = budget.as_millis();
        if millis == 0 || millis > 5000 {
            return CleanupResult::Incomplete(Failure::Termination("budget must be 1..5000ms".into()));
        }
        let kind = match mode { Termination::Graceful => TERM, Termination::Forced => KILL };
        let result = exchange(&mut control, Frame::for_ticket(kind, ticket, millis as u64), budget + HANDSHAKE);
        match result {
            Ok(frame) if frame.kind == VERIFIED && frame.value == 0 => {
                // Supervisor sends proof only after its child set is empty.
                control.verified = true;
                CleanupResult::Verified
            }
            Ok(frame) if frame.kind == INCOMPLETE => CleanupResult::Incomplete(Failure::Verification(
                "owned children remain or verification failed; supervisor retains anchor".into())),
            Ok(frame) if frame.kind == LOST => CleanupResult::OwnershipLost,
            _ => {
                control.stream.take(); // autonomous cleanup, while retaining direct child identity
                match control.child.as_mut().unwrap().try_wait() {
                    Ok(Some(status)) if status.success() => { control.verified = true; CleanupResult::Verified }
                    _ => CleanupResult::OwnershipLost,
                }
            }
        }
    }
}
/// Observation only: this pidfd is never used to signal a discovered process.
/// The identity and socket inode must match again around the HTTP observation.
#[derive(Debug)]
pub struct ListenerEvidence {
    identity: (u64, i32, u64),
    _process: OwnedFd,
}
impl PartialEq for ListenerEvidence {
    fn eq(&self, other: &Self) -> bool { self.identity == other.identity }
}
impl Eq for ListenerEvidence {}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct ProcessIdentity { parent: i32, group: i32, start: u64 }
fn process_identity(pid: i32) -> io::Result<ProcessIdentity> {
    let text = std::fs::read_to_string(format!("/proc/{pid}/stat"))?;
    let fields: Vec<_> = text.rsplit_once(") ").ok_or_else(protocol)?.1.split_whitespace().collect();
    let number = |i: usize| fields.get(i).ok_or_else(protocol)?.parse::<u64>().map_err(|_| protocol());
    Ok(ProcessIdentity { parent: number(1)? as i32, group: number(2)? as i32, start: number(19)? })
}
fn socket_rows(port: u16) -> io::Result<Vec<(String, u64)>> {
    let mut result = vec![];
    for table in ["tcp", "tcp6"] {
        let text = std::fs::read_to_string(format!("/proc/net/{table}"))?;
        for line in text.lines().skip(1) {
            let fields: Vec<_> = line.split_whitespace().collect();
            if fields.get(3) != Some(&"0A") { continue; }
            let (addr, local_port) = fields.get(1).and_then(|s| s.split_once(':')).ok_or_else(protocol)?;
            if u16::from_str_radix(local_port, 16).map_err(|_| protocol())? != port { continue; }
            result.push((addr.to_owned(), fields.get(9).ok_or_else(protocol)?.parse().map_err(|_| protocol())?));
        }
    }
    result.sort();
    Ok(result)
}
fn descendant(pid: i32, supervisor: i32, leader: i32) -> io::Result<bool> {
    let mut current = pid;
    for _ in 0..128 {
        if current == supervisor { return Ok(true); }
        if current <= 1 { return Ok(false); }
        let identity = process_identity(current)?;
        // Supported npm/Vite descendants must remain in the pinned boundary.
        if identity.group != leader { return Ok(false); }
        current = identity.parent;
    }
    Ok(false)
}
impl LinuxOwnership {
    pub fn listener_evidence(&self, ticket: Ticket) -> Result<Option<ListenerEvidence>, Failure> {
        self.listener_inner(ticket).map_err(|error| Failure::Verification(format!("Linux listener ownership unavailable: {error}")))
            .and_then(|result| result)
    }
    fn listener_inner(&self, ticket: Ticket) -> io::Result<Result<Option<ListenerEvidence>, Failure>> {
        let control = self.control.lock().unwrap();
        if !self.valid(&control, ticket) || control.verified || !control.launched { return Err(protocol()); }
        let supervisor = control.child.as_ref().ok_or_else(protocol)?.id() as i32;
        let leader = control.leader.ok_or_else(protocol)?;
        if exited(supervisor)? { return Err(protocol()); }
        let rows = socket_rows(control.port)?;
        if rows.is_empty() { return Ok(Ok(None)); }
        // Strict IPv4 loopback only. Wildcard, IPv6 and additional listeners
        // cannot be silently ignored even if one loopback endpoint responds.
        if rows.len() != 1 || rows[0].0 != "0100007F" || rows[0].1 == 0 {
            return Ok(Err(Failure::PortConflict));
        }
        let inode = rows[0].1;
        for entry in std::fs::read_dir("/proc")? {
            let entry = entry?;
            let Some(pid) = entry.file_name().to_str().and_then(|v| v.parse::<i32>().ok()) else { continue; };
            let Ok(identity) = process_identity(pid) else { continue; };
            if identity.group != leader || !descendant(pid, supervisor, leader).unwrap_or(false) { continue; }
            let fd = unsafe { libc::syscall(libc::SYS_pidfd_open, pid, 0) } as i32;
            if fd < 0 { continue; }
            let process = unsafe { OwnedFd::from_raw_fd(fd) };
            if process_identity(pid).ok() != Some(identity) { continue; }
            let Ok(fds) = std::fs::read_dir(format!("/proc/{pid}/fd")) else { continue; };
            for fd in fds {
                let fd = fd?;
                if std::fs::read_link(fd.path()).ok().as_deref() != Some(Path::new(&format!("socket:[{inode}]"))) { continue; }
                if process_identity(pid).ok() != Some(identity)
                    || !descendant(pid, supervisor, leader).unwrap_or(false)
                    || socket_rows(control.port)? != rows { return Err(protocol()); }
                return Ok(Ok(Some(ListenerEvidence { identity: (inode, pid, identity.start), _process: process })));
            }
        }
        // A socket exists but cannot be positively attributed. Never adopt it.
        Ok(Err(Failure::PortConflict))
    }
}

fn exchange(control: &mut Control, request: Frame, budget: Duration) -> io::Result<Frame> {
    let stream = control.stream.as_mut().ok_or_else(protocol)?;
    timeout(stream, budget)?;
    request.send(stream)?;
    let response = Frame::receive(stream)?;
    if !response.matches(request) { return Err(protocol()); }
    Ok(response)
}

/// Entered from main before any Tauri initialization. A recognized but invalid
/// invocation exits; it can never fall through into the GUI or execute a command.
pub fn private_entry() -> Option<i32> {
    let args: Vec<_> = std::env::args_os().collect();
    if args.get(1).is_none_or(|a| a != MODE) { return None; }
    Some(supervisor_entry(&args).unwrap_or(70))
}
fn supervisor_entry(args: &[std::ffi::OsString]) -> io::Result<i32> {
    if args.len() != 6 { return Err(protocol()); }
    let number = |i: usize| args[i].to_str().and_then(|v| v.parse::<u64>().ok()).filter(|v| *v > 0).ok_or_else(protocol);
    let generation = number(2)?;
    let operation = number(3)?;
    let port = u16::try_from(number(4)?).map_err(|_| protocol())?;
    let site = std::fs::canonicalize(Path::new(&args[5]))?;
    if !site.is_dir() { return Err(protocol()); }
    let pid = unsafe { libc::getpid() };
    if unsafe { libc::getpgrp() } != pid { return Err(protocol()); }
    let mut peer: libc::ucred = unsafe { std::mem::zeroed() };
    let mut length = std::mem::size_of_val(&peer) as libc::socklen_t;
    os_ok(unsafe { libc::getsockopt(CONTROL_FD, libc::SOL_SOCKET, libc::SO_PEERCRED,
        &mut peer as *mut _ as *mut _, &mut length) })?;
    if peer.pid != unsafe { libc::getppid() } || peer.uid != unsafe { libc::getuid() } { return Err(protocol()); }
    os_ok(unsafe { libc::fcntl(CONTROL_FD, libc::F_SETFD, libc::FD_CLOEXEC) })?;
    // This executable is single threaded and has no other application children.
    os_ok(unsafe { libc::prctl(libc::PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) })?;
    unsafe { libc::signal(libc::SIGCHLD, libc::SIG_DFL); }
    let mut stream = unsafe { UnixStream::from_raw_fd(CONTROL_FD) };
    timeout(&stream, HANDSHAKE)?;
    let hello = Frame { kind: HELLO, generation, operation, value: 0 };
    hello.send(&mut stream)?;
    let acquire = match Frame::receive(&mut stream) { Ok(frame) => frame, Err(_) => return Ok(0) };
    if !acquire.matches(hello) || acquire.kind != ACQUIRE || acquire.value != 0 { return Ok(0); }
    let mut boundary = Boundary::create(&site, port, stream.as_raw_fd())?;
    let owned = Frame { kind: OWNED, value: boundary.leader as u64, ..hello };
    if owned.send(&mut stream).is_err() { return Ok(boundary.parent_lost()); }
    // One fixed frame at a time. Idle poll timeout is harmless; a partial frame
    // uses a separate absolute deadline and cannot be extended by trickling bytes.
    stream.set_nonblocking(true)?;
    let mut buffer = [0; 40];
    let mut used = 0;
    let mut partial_deadline = None;
    let mut last_operation = operation;
    loop {
        if partial_deadline.is_some_and(|deadline| Instant::now() >= deadline) {
            return Ok(boundary.parent_lost());
        }
        match stream.read(&mut buffer[used..]) {
            Ok(0) => return Ok(boundary.parent_lost()),
            Ok(n) => {
                used += n;
                partial_deadline.get_or_insert(Instant::now() + HANDSHAKE);
                if used == buffer.len() {
                    if partial_deadline.is_some_and(|deadline| Instant::now() >= deadline) {
                        return Ok(boundary.parent_lost());
                    }
                    let mut reader = &buffer[..];
                    let frame = decode(&mut reader)?;
                    if frame.generation != generation || frame.operation < last_operation
                        || (frame.operation == last_operation && frame.kind != STATUS) || frame.value > 5000 {
                        return Ok(boundary.parent_lost());
                    }
                    last_operation = frame.operation;
                    stream.set_nonblocking(false)?;
                    timeout(&stream, HANDSHAKE)?;
                    let result = match (frame.kind, frame.value) {
                        (RUN, 0) if boundary.gate.is_some() => {
                            boundary.release()?;
                            LIVE
                        }
                        (STATUS, 0) if boundary.gate.is_none() => if exited(boundary.leader)? { EXITED } else { LIVE },
                        (TERM | KILL, 1..=5000) => boundary.cleanup(
                            if frame.kind == TERM { libc::SIGTERM } else { libc::SIGKILL }, Duration::from_millis(frame.value)),
                        _ => return Ok(boundary.parent_lost()),
                    };
                    if (Frame { kind: result, value: 0, ..frame }).send(&mut stream).is_err() { return Ok(boundary.parent_lost()); }
                    if result == VERIFIED { return Ok(0); }
                    stream.set_nonblocking(true)?;
                    used = 0;
                    partial_deadline = None;
                }
            }
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => {}
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(_) => return Ok(boundary.parent_lost()),
        }
        if partial_deadline.is_some_and(|deadline| Instant::now() >= deadline) { return Ok(boundary.parent_lost()); }
        std::thread::sleep(TICK);
    }
}
fn decode(reader: &mut &[u8]) -> io::Result<Frame> {
    let mut bytes = [0; 40];
    reader.read_exact(&mut bytes)?;
    if &bytes[..8] != MAGIC { return Err(protocol()); }
    let n = |i: usize| u64::from_le_bytes(bytes[8 + 8*i..16 + 8*i].try_into().unwrap());
    Ok(Frame { kind: n(0), generation: n(1), operation: n(2), value: n(3) })
}

struct Boundary {
    leader: i32,
    _pidfd: PidFd,
    gate: Option<UnixStream>,
    empty: bool,
}
impl Boundary {
    fn create(site: &Path, port: u16, control: RawFd) -> io::Result<Self> {
        let (parent, mut child) = UnixStream::pair()?;
        timeout(&parent, HANDSHAKE)?;
        let pid = unsafe { libc::fork() };
        if pid < 0 { return Err(io::Error::last_os_error()); }
        if pid == 0 {
            // Single-threaded private supervisor only. No Tauri or test harness
            // process forks here. Close the control endpoint before waiting/exec.
            unsafe { libc::close(control); }
            drop(parent);
            // Exec preserves ignored signals and blocked masks. Do not inherit
            // Desktop's signal policy into the supported npm/shell chain.
            let mut mask: libc::sigset_t = unsafe { std::mem::zeroed() };
            unsafe {
                libc::sigemptyset(&mut mask);
                libc::sigprocmask(libc::SIG_SETMASK, &mask, std::ptr::null_mut());
                libc::signal(libc::SIGTERM, libc::SIG_DFL);
                libc::signal(libc::SIGINT, libc::SIG_DFL);
            }
            if os_ok(unsafe { libc::setpgid(0, 0) }).is_err() { unsafe { libc::_exit(71) } }
            if child.write_all(b"O").is_err() { unsafe { libc::_exit(72) } }
            let mut go = [0];
            if child.read_exact(&mut go).is_err() || go != *b"G" { unsafe { libc::_exit(0) } }
            drop(child);
            let _error = Command::new("npm").args(["run", "dev", "--", "--host", "127.0.0.1", "--port", &port.to_string(), "--strictPort"])
                .current_dir(site).env("ATELIER_STUDIO", "1").exec();
            unsafe { libc::_exit(127) }
        }
        drop(child);
        // The unreaped direct child pins both PID and PGID even if it exits.
        let pidfd = match PidFd::child(pid) {
            Ok(fd) => fd,
            Err(error) => {
                drop(parent); // gated child cannot exec
                unsafe { libc::waitpid(pid, std::ptr::null_mut(), 0); }
                return Err(error);
            }
        };
        let mut result = Self { leader: pid, _pidfd: pidfd, gate: Some(parent), empty: false };
        let mut ack = [0];
        if result.gate.as_mut().unwrap().read_exact(&mut ack).is_err() || ack != *b"O"
            || unsafe { libc::getpgid(pid) } != pid {
            result.gate.take();
            let _ = result._pidfd.signal(libc::SIGKILL);
            result.parent_lost();
            return Err(protocol());
        }
        Ok(result)
    }
    fn release(&mut self) -> io::Result<()> {
        let mut gate = self.gate.take().ok_or_else(protocol)?;
        gate.write_all(b"G")
    }
    fn cleanup(&mut self, signal: i32, budget: Duration) -> u64 {
        if self.empty { return VERIFIED; }
        // Closing the exec gate proves no launch can occur after verification.
        self.gate.take();
        let deadline = Instant::now() + budget;
        loop {
            // ECHILD means someone reaped our anchor: never signal that number.
            let leader_exited = match exited(self.leader) { Ok(v) => v, Err(_) => return LOST };
            if self.leader <= 1 || unsafe { libc::getpgid(self.leader) } != self.leader
                || self.leader == unsafe { libc::getpgrp() } { return LOST; }
            // The unreaped group leader reserves this identity through every
            // group-directed operation, including retries and repeated SIGKILL.
            if let Err(error) = os_ok(unsafe { libc::kill(-self.leader, signal) }) {
                if error.raw_os_error() != Some(libc::ESRCH) { return INCOMPLETE; }
            }
            let children = match own_children() { Ok(v) => v, Err(_) => return INCOMPLETE };
            let mut live = false;
            for child in children {
                if child == self.leader { continue; }
                match exited(child) {
                    Ok(true) => {
                        // Only the isolated supervisor's own children. Never
                        // waitpid(-1) in the Desktop application process.
                        if unsafe { libc::waitpid(child, std::ptr::null_mut(), libc::WNOHANG) } != child { return INCOMPLETE; }
                    }
                    Ok(false) => {
                        live = true;
                        // Escaped groups are outside supported containment. Do
                        // not silently claim success or adopt another PGID.
                        if unsafe { libc::getpgid(child) } != self.leader { return INCOMPLETE; }
                    }
                    Err(_) => return INCOMPLETE,
                }
            }
            if leader_exited && !live {
                // All orphaning/reparenting happens before exit becomes waitable.
                // Re-read after reaping: an empty child set except the zombie
                // anchor proves no remaining descendant can fork another child.
                if own_children().is_ok_and(|children| children == vec![self.leader]) {
                    // No more group operations beyond this point. Release last.
                    if unsafe { libc::waitpid(self.leader, std::ptr::null_mut(), libc::WNOHANG) } != self.leader { return LOST; }
                    if !own_children().is_ok_and(|v| v.is_empty()) { return INCOMPLETE; }
                    self.empty = true;
                    return VERIFIED;
                }
            }
            if Instant::now() >= deadline { return INCOMPLETE; }
            std::thread::sleep(TICK.min(deadline.saturating_duration_since(Instant::now())));
        }
    }
    fn parent_lost(&mut self) -> i32 {
        if self.cleanup(libc::SIGTERM, super::GRACEFUL_BUDGET) == VERIFIED { return 0; }
        let result = self.cleanup(libc::SIGKILL, super::FORCED_VERIFICATION_BUDGET);
        if result == VERIFIED { return 0; }
        if result == LOST { return 74; }
        // No Desktop remains to retry. Keep subreaper and anchor alive, retrying
        // bounded forced passes. Uninterruptible/escaped children never become
        // a false success. Supervisor SIGKILL cannot be contained by this design.
        loop {
            std::thread::sleep(Duration::from_secs(1));
            match self.cleanup(libc::SIGKILL, super::FORCED_VERIFICATION_BUDGET) {
                VERIFIED => return 0,
                LOST => return 74,
                _ => {}
            }
        }
    }
}
impl Drop for Boundary {
    fn drop(&mut self) {
        if !self.empty { self.parent_lost(); }
    }
}
fn own_children() -> io::Result<Vec<i32>> {
    let pid = unsafe { libc::getpid() };
    std::fs::read_to_string(format!("/proc/self/task/{pid}/children"))?.split_whitespace()
        .map(|s| s.parse().map_err(|_| protocol())).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn invalid_or_non_child_pid_cannot_create_individual_signal_authority() {
        assert!(PidFd::child(0).is_err());
        assert!(PidFd::child(-1).is_err());
        assert!(PidFd::child(unsafe { libc::getpid() }).is_err());
    }
}
