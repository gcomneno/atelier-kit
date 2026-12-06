//! DH-01C: private Windows native effects for the DH-01A manager.
//! Dispatched by the production actor; native exchanges never lock that actor.
use super::{CleanupResult, Failure, Generation, LaunchResult, SiteIdentity, Termination, Ticket};
use std::alloc::{alloc_zeroed, dealloc, Layout};
use std::ffi::{c_void, OsStr, OsString};
use std::io;
use std::mem::{size_of, size_of_val, zeroed};
use std::os::windows::ffi::OsStrExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::path::Path;
use std::ptr::{null, null_mut, NonNull};
use std::sync::{atomic::{AtomicBool, Ordering}, Mutex};
use std::time::{Duration, Instant};
use windows_sys::Win32::{
    Foundation::*,
    NetworkManagement::IpHelper::{GetExtendedTcpTable, MIB_TCPROW_OWNER_PID, MIB_TCP6ROW_OWNER_PID, TCP_TABLE_OWNER_PID_LISTENER},
    Networking::WinSock::{AF_INET, AF_INET6},
    Security::SECURITY_ATTRIBUTES,
    Storage::FileSystem::{CreateFileW, GetFileType, ReadFile, WriteFile, FILE_TYPE_PIPE,
        FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL},
    System::{Console::*, JobObjects::*, Pipes::*, SystemInformation::GetSystemDirectoryW, Threading::*},
};

const MODE: &str = "--atelier-private-dev-supervisor-v1";
const MAGIC: &[u8; 8] = b"ATLRDH1C";
const HANDSHAKE: Duration = Duration::from_secs(3);
const TICK: Duration = Duration::from_millis(5);
const HELLO: u64 = 1;
const ACQUIRE: u64 = 2;
const OWNED: u64 = 3;
const RUN: u64 = 4;
const STATUS: u64 = 5;
const TERM: u64 = 6;
const ACK: u64 = 7;
const LIVE: u64 = 12;
const EXITED: u64 = 13;
const FAILED: u64 = 14;

fn ok(value: i32) -> io::Result<()> {
    if value == 0 { Err(io::Error::last_os_error()) } else { Ok(()) }
}
fn protocol() -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, "private Windows supervisor protocol")
}
fn raw(handle: &OwnedHandle) -> HANDLE { handle.as_raw_handle() }
fn own(handle: HANDLE) -> io::Result<OwnedHandle> {
    if handle.is_null() || handle == INVALID_HANDLE_VALUE { return Err(io::Error::last_os_error()); }
    Ok(unsafe { OwnedHandle::from_raw_handle(handle) })
}
fn non_inheritable(handle: &OwnedHandle) -> io::Result<()> {
    ok(unsafe { SetHandleInformation(raw(handle), HANDLE_FLAG_INHERIT, 0) })
}

/// The sole production job handle. It is never inherited or duplicated, even
/// with reduced rights: *any* surviving duplicate delays kill-on-last-close.
#[derive(Debug)]
struct Job(OwnedHandle);
impl Job {
    fn create() -> io::Result<Self> {
        let job = Self(own(unsafe { CreateJobObjectW(null(), null()) })?);
        non_inheritable(&job.0)?;
        let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = unsafe { zeroed() };
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        ok(unsafe { SetInformationJobObject(raw(&job.0), JobObjectExtendedLimitInformation,
            &limits as *const _ as *const c_void, size_of_val(&limits) as u32) })?;
        // Read back the exact policy; never enable either breakaway flag.
        check_limits(raw(&job.0))?;
        Ok(job)
    }
    fn active(&self) -> io::Result<u32> {
        let mut accounting: JOBOBJECT_BASIC_ACCOUNTING_INFORMATION = unsafe { zeroed() };
        ok(unsafe { QueryInformationJobObject(raw(&self.0), JobObjectBasicAccountingInformation,
            &mut accounting as *mut _ as *mut c_void, size_of_val(&accounting) as u32, null_mut()) })?;
        Ok(accounting.ActiveProcesses)
    }
    fn verify_supervisor(&self, process: &Process) -> io::Result<()> {
        if !self.contains(raw(&process.handle))? || self.active()? != 1 { return Err(protocol()); }
        Ok(())
    }
    fn kill(&self) -> io::Result<()> {
        ok(unsafe { TerminateJobObject(raw(&self.0), 70) })
    }
    fn contains(&self, process: HANDLE) -> io::Result<bool> {
        let mut member = 0;
        ok(unsafe { IsProcessInJob(process, raw(&self.0), &mut member) })?;
        Ok(member != 0)
    }
}
fn check_limits(job: HANDLE) -> io::Result<()> {
    let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = unsafe { zeroed() };
    ok(unsafe { QueryInformationJobObject(job, JobObjectExtendedLimitInformation,
        &mut limits as *mut _ as *mut c_void, size_of_val(&limits) as u32, null_mut()) })?;
    if limits.BasicLimitInformation.LimitFlags != JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE {
        return Err(protocol());
    }
    Ok(())
}

/// Correctly aligned Win32 attribute storage. Values referenced by attributes
/// remain alive until after CreateProcessW and list destruction.
struct Attributes { memory: NonNull<c_void>, layout: Layout }
impl Attributes {
    fn new(count: u32) -> io::Result<Self> {
        let mut bytes = 0;
        let result = unsafe { InitializeProcThreadAttributeList(null_mut(), count, 0, &mut bytes) };
        if result != 0 || unsafe { GetLastError() } != ERROR_INSUFFICIENT_BUFFER || bytes == 0 {
            return Err(io::Error::last_os_error());
        }
        let layout = Layout::from_size_align(bytes, 16).map_err(|_| protocol())?;
        let memory = NonNull::new(unsafe { alloc_zeroed(layout) }.cast::<c_void>())
            .ok_or_else(|| io::Error::other("attribute allocation failed"))?;
        if let Err(error) = ok(unsafe { InitializeProcThreadAttributeList(memory.as_ptr(), count, 0, &mut bytes) }) {
            unsafe { dealloc(memory.as_ptr().cast(), layout); }
            return Err(error);
        }
        Ok(Self { memory, layout })
    }
    fn set(&self, key: u32, values: &[HANDLE]) -> io::Result<()> {
        ok(unsafe { UpdateProcThreadAttribute(self.memory.as_ptr(), 0, key as usize,
            values.as_ptr() as *const c_void, size_of_val(values), null_mut(), null()) })
    }
}
impl Drop for Attributes {
    fn drop(&mut self) {
        unsafe {
            DeleteProcThreadAttributeList(self.memory.as_ptr());
            dealloc(self.memory.as_ptr().cast(), self.layout);
        }
    }
}
fn wide(value: &OsStr) -> io::Result<Vec<u16>> {
    let mut units: Vec<_> = value.encode_wide().collect();
    if units.iter().any(|c| matches!(*c, 0 | 10 | 13)) { return Err(protocol()); }
    units.push(0);
    Ok(units)
}
/// CRT argv quoting for the trusted .exe only. No shell consumes this text.
fn argv(arguments: &[OsString]) -> io::Result<Vec<u16>> {
    let mut result = Vec::new();
    for arg in arguments {
        if !result.is_empty() { result.push(32); }
        result.push(34);
        let mut slashes = 0;
        for c in wide(arg)?.into_iter().take(arg.encode_wide().count()) {
            if c == 92 { slashes += 1; continue; }
            if c == 34 {
                result.extend(std::iter::repeat_n(92, slashes * 2 + 1));
            } else {
                result.extend(std::iter::repeat_n(92, slashes));
            }
            result.push(c);
            slashes = 0;
        }
        result.extend(std::iter::repeat_n(92, slashes * 2));
        result.push(34);
    }
    result.push(0);
    if result.len() > 32767 { return Err(protocol()); }
    Ok(result)
}
#[derive(Debug)]
struct Process { handle: OwnedHandle, id: u32 }
impl Process {
    // Observations only: never wait for exit or infer authority from an exit code.
    fn diagnostic(&self) -> String {
        let state = self.exited();
        let mut code = 0;
        let exit_code = ok(unsafe { GetExitCodeProcess(raw(&self.handle), &mut code) }).map(|()| code);
        format!("child_pid={} exited={state:?} exit_code={exit_code:?}", self.id)
    }
    fn exited(&self) -> io::Result<bool> {
        match unsafe { WaitForSingleObject(raw(&self.handle), 0) } {
            WAIT_OBJECT_0 => Ok(true), WAIT_TIMEOUT => Ok(false), _ => Err(io::Error::last_os_error()),
        }
    }
}
/// All containment is established by the kernel as part of process creation.
/// No AssignProcessToJobObject, suspended/resume interval, or fallback exists.
fn create_process(executable: &Path, args: &[OsString], jobs: &[HANDLE], handles: &[HANDLE]) -> io::Result<Process> {
    if jobs.is_empty() { return Err(protocol()); }
    let mut command = vec![executable.as_os_str().to_owned()];
    command.extend_from_slice(args);
    let mut command = argv(&command)?;
    let executable = wide(executable.as_os_str())?;
    let attributes = Attributes::new(if handles.is_empty() { 1 } else { 2 })?;
    attributes.set(PROC_THREAD_ATTRIBUTE_JOB_LIST, jobs)?;
    if !handles.is_empty() { attributes.set(PROC_THREAD_ATTRIBUTE_HANDLE_LIST, handles)?; }
    let mut startup: STARTUPINFOEXW = unsafe { zeroed() };
    startup.StartupInfo.cb = size_of::<STARTUPINFOEXW>() as u32;
    startup.StartupInfo.dwFlags = STARTF_USESHOWWINDOW;
    startup.StartupInfo.wShowWindow = 0; // hide only this newly allocated console
    startup.lpAttributeList = attributes.memory.as_ptr();
    let mut info: PROCESS_INFORMATION = unsafe { zeroed() };
    ok(unsafe { CreateProcessW(executable.as_ptr(), command.as_mut_ptr(), null(), null(),
        i32::from(!handles.is_empty()), EXTENDED_STARTUPINFO_PRESENT | CREATE_NEW_CONSOLE,
        null(), null(), &startup.StartupInfo, &mut info) })?;
    // Win32 supplies both handles on success. Establish RAII before any fallible work.
    let process = unsafe { OwnedHandle::from_raw_handle(info.hProcess) };
    let _thread = unsafe { OwnedHandle::from_raw_handle(info.hThread) };
    Ok(Process { handle: process, id: info.dwProcessId })
}

fn launch_npm(site: &Path, port: u16) -> io::Result<Process> {
    // Resolve cmd from the system directory, never COMSPEC or the selected site.
    let mut system = vec![0u16; 32768];
    let length = unsafe { GetSystemDirectoryW(system.as_mut_ptr(), system.len() as u32) } as usize;
    if length == 0 || length >= system.len() { return Err(io::Error::last_os_error()); }
    system.truncate(length);
    system.extend("\\cmd.exe".encode_utf16()); system.push(0);
    // Only constants and a u16 decimal are interpolated. The cwd, PATH and site
    // paths are never shell text. Preserve /d /e:on /v:off /s /c and batch quote
    // boundaries; do not reimplement cross-spawn's general argument escaping.
    let text = format!("cmd.exe /d /e:on /v:off /s /c \"\"npm.cmd\" \"run\" \"dev\" \"--\" \"--host\" \"127.0.0.1\" \"--port\" \"{port}\" \"--strictPort\"\"");
    let mut command = wide(OsStr::new(&text))?;
    let directory = wide(site.as_os_str())?;
    // This is the single-threaded private supervisor's environment only.
    std::env::set_var("ATELIER_STUDIO", "1");
    let security = SECURITY_ATTRIBUTES { nLength: size_of::<SECURITY_ATTRIBUTES>() as u32,
        lpSecurityDescriptor: null_mut(), bInheritHandle: 1 };
    let name = wide(OsStr::new("NUL"))?;
    let stdio = own(unsafe { CreateFileW(name.as_ptr(), GENERIC_READ | GENERIC_WRITE,
        FILE_SHARE_READ | FILE_SHARE_WRITE, &security, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, null_mut()) })?;
    let handles = [raw(&stdio)];
    let attributes = Attributes::new(1)?;
    attributes.set(PROC_THREAD_ATTRIBUTE_HANDLE_LIST, &handles)?;
    let mut startup: STARTUPINFOEXW = unsafe { zeroed() };
    startup.StartupInfo.cb = size_of::<STARTUPINFOEXW>() as u32;
    startup.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
    startup.StartupInfo.hStdInput = raw(&stdio);
    startup.StartupInfo.hStdOutput = raw(&stdio);
    startup.StartupInfo.hStdError = raw(&stdio);
    startup.lpAttributeList = attributes.memory.as_ptr();
    let mut info: PROCESS_INFORMATION = unsafe { zeroed() };
    // Inherit the supervisor's immediate job automatically. No breakaway flag
    // or post-creation assignment; the console is shared but the group is new.
    ok(unsafe { CreateProcessW(system.as_ptr(), command.as_mut_ptr(), null(), null(), 1,
        EXTENDED_STARTUPINFO_PRESENT | CREATE_NEW_PROCESS_GROUP, null(), directory.as_ptr(),
        &startup.StartupInfo, &mut info) })?;
    let handle = unsafe { OwnedHandle::from_raw_handle(info.hProcess) };
    let _thread = unsafe { OwnedHandle::from_raw_handle(info.hThread) };
    Ok(Process { handle, id: info.dwProcessId })
}

#[derive(Clone, Copy, Debug)]
struct Frame { kind: u64, generation: u64, operation: u64, value: u64 }
impl Frame {
    fn new(kind: u64, ticket: Ticket, value: u64) -> Self {
        Self { kind, generation: ticket.generation.0, operation: ticket.operation, value }
    }
    fn bytes(self) -> [u8; 40] {
        let mut bytes = [0; 40]; bytes[..8].copy_from_slice(MAGIC);
        for (i, n) in [self.kind, self.generation, self.operation, self.value].iter().enumerate() {
            bytes[8 + 8*i..16 + 8*i].copy_from_slice(&n.to_le_bytes());
        }
        bytes
    }
    fn decode(bytes: &[u8; 40]) -> io::Result<Self> {
        if &bytes[..8] != MAGIC { return Err(protocol()); }
        let n = |i: usize| u64::from_le_bytes(bytes[8 + i*8..16 + i*8].try_into().unwrap());
        Ok(Self { kind: n(0), generation: n(1), operation: n(2), value: n(3) })
    }
    fn matches(self, other: Self) -> bool {
        self.generation == other.generation && self.operation == other.operation
    }
}
#[derive(Debug)]
struct Channel { read: OwnedHandle, write: OwnedHandle }
fn pipe() -> io::Result<(OwnedHandle, OwnedHandle)> {
    let security = SECURITY_ATTRIBUTES { nLength: size_of::<SECURITY_ATTRIBUTES>() as u32,
        lpSecurityDescriptor: null_mut(), bInheritHandle: 1 };
    let (mut read, mut write) = (null_mut(), null_mut());
    ok(unsafe { CreatePipe(&mut read, &mut write, &security, 4096) })?;
    // Both are valid after success; owning them cannot fail.
    Ok(unsafe { (OwnedHandle::from_raw_handle(read), OwnedHandle::from_raw_handle(write)) })
}
impl Channel {
    fn pair() -> io::Result<(Self, Self)> {
        let (child_read, parent_write) = pipe()?;
        let (parent_read, child_write) = pipe()?;
        non_inheritable(&parent_read)?; non_inheritable(&parent_write)?;
        Ok((Self { read: parent_read, write: parent_write }, Self { read: child_read, write: child_write }))
    }
    fn send(&self, frame: Frame) -> io::Result<()> {
        let bytes = frame.bytes();
        let mut written = 0;
        // Stop-and-wait: at most one 40-byte request/reply is outstanding in
        // each 4096-byte pipe. No arbitrary payload, queued writes or retry loop.
        ok(unsafe { WriteFile(raw(&self.write), bytes.as_ptr(), 40, &mut written, null_mut()) })?;
        if written != 40 { return Err(protocol()); }
        Ok(())
    }
    fn receive(&self, deadline: Instant) -> io::Result<Frame> {
        let mut pending = Pending::default();
        loop {
            if Instant::now() >= deadline { return Err(io::Error::new(io::ErrorKind::TimedOut, "frame deadline")); }
            if let Some(frame) = pending.poll(self)? {
                if Instant::now() >= deadline { return Err(io::Error::new(io::ErrorKind::TimedOut, "frame deadline")); }
                return Ok(frame);
            }
            std::thread::sleep(TICK);
        }
    }
    fn exchange(&self, frame: Frame, deadline: Instant) -> io::Result<Frame> {
        if Instant::now() >= deadline { return Err(io::Error::new(io::ErrorKind::TimedOut, "exchange deadline")); }
        self.send(frame)?;
        let response = self.receive(deadline)?;
        if !response.matches(frame) { return Err(protocol()); }
        Ok(response)
    }
}
struct Pending { bytes: [u8; 40], used: usize, deadline: Option<Instant> }
impl Default for Pending {
    fn default() -> Self { Self { bytes: [0; 40], used: 0, deadline: None } }
}
impl Pending {
    fn poll(&mut self, channel: &Channel) -> io::Result<Option<Frame>> {
        if self.deadline.is_some_and(|end| Instant::now() >= end) {
            return Err(io::Error::new(io::ErrorKind::TimedOut, "partial frame deadline"));
        }
        let mut available = 0;
        ok(unsafe { PeekNamedPipe(raw(&channel.read), null_mut(), 0, null_mut(), &mut available, null_mut()) })?;
        if available == 0 { return Ok(None); }
        // There is only one reader; reading at most the available bytes cannot block.
        let count = (available as usize).min(40 - self.used);
        let mut read = 0;
        ok(unsafe { ReadFile(raw(&channel.read), self.bytes[self.used..].as_mut_ptr(), count as u32, &mut read, null_mut()) })?;
        if read == 0 { return Err(protocol()); }
        self.used += read as usize;
        self.deadline.get_or_insert(Instant::now() + HANDSHAKE);
        if self.used != 40 { return Ok(None); }
        if self.deadline.is_some_and(|end| Instant::now() >= end) { return Err(protocol()); }
        let result = Frame::decode(&self.bytes)?;
        *self = Self::default();
        Ok(Some(result))
    }
}

#[derive(Debug)]
struct Control {
    channel: Option<Channel>,
    supervisor: Process,
    job: Job,
    last_operation: u64,
    launched: bool,
    closing: bool,
    port: u16,
    startup_failure: Option<Failure>,
}
/// Move into LaunchResult::Owned. Incomplete cleanup retains this exact job.
/// Drop closes the sole job handle (emergency cleanup), never lifecycle proof.
#[derive(Debug)]
pub struct WindowsOwnership { generation: Generation, control: Mutex<Control> }
#[derive(Debug, PartialEq, Eq)]
pub enum ReadinessObservation { AwaitingSocketOwnerEvidence, Cancelled, Failed(Failure) }
impl WindowsOwnership {
    pub fn acquire(executable: &Path, site: &SiteIdentity, ticket: Ticket, port: u16) -> LaunchResult<Self> {
        if port == 0 { return LaunchResult::NotLaunched(Failure::Spawn("invalid port".into())); }
        match Self::spawn_in(executable, site, ticket, port, &[]) {
            Ok(owned) => LaunchResult::Owned(owned),
            Err(error) => LaunchResult::NotLaunched(Failure::Spawn(error.to_string())),
        }
    }
    // Additional enclosing jobs are private native-test emergency boundaries.
    // Production passes none; no public/browser input can specify a job.
    fn spawn_in(executable: &Path, site: &SiteIdentity, ticket: Ticket, port: u16, enclosing: &[HANDLE]) -> io::Result<Self> {
        let job = Job::create()?;
        let (parent, child) = Channel::pair()?;
        let handles = [raw(&child.read), raw(&child.write)];
        let mut jobs = enclosing.to_vec(); jobs.push(raw(&job.0));
        let args = [OsString::from(MODE), ticket.generation.0.to_string().into(),
            ticket.operation.to_string().into(), port.to_string().into(), site.path().as_os_str().to_owned(),
            (handles[0] as usize).to_string().into(), (handles[1] as usize).to_string().into()];
        let supervisor = create_process(executable, &args, &jobs, &handles)?;
        drop(child); // EOF must not be delayed by a parent copy of either child end
        // After successful creation *every* subsequent error returns ownership.
        // No process or job can be erased by reporting NotLaunched here.
        let mut phase = "verify job membership and initial population";
        let handshake = (|| {
            // Desktop alone has the authoritative job handle. No ACQUIRE (or
            // later RUN) is authorized without explicit one-member accounting.
            job.verify_supervisor(&supervisor)?;
            phase = "receive HELLO";
            let hello = parent.receive(Instant::now() + HANDSHAKE)?;
            if !hello.matches(Frame::new(HELLO, ticket, 0)) || hello.kind != HELLO || hello.value != 0 { return Err(protocol()); }
            phase = "ACQUIRE / receive OWNED";
            let response = parent.exchange(Frame::new(ACQUIRE, ticket, 0), Instant::now() + HANDSHAKE)?;
            if response.kind != OWNED || response.value != 0 { return Err(protocol()); }
            Ok(())
        })();
        let startup_failure = handshake.err().map(|error: io::Error| {
            let diagnostic = format!("Windows supervisor handshake phase={phase}: {error}; {}", supervisor.diagnostic());
            eprintln!("{diagnostic}");
            Failure::Startup(diagnostic)
        });
        // A failed exchange is never reused: a delayed reply cannot satisfy a later request.
        let channel = if startup_failure.is_none() { Some(parent) } else { None };
        Ok(Self { generation: ticket.generation, control: Mutex::new(Control {
            channel, supervisor, job, last_operation: ticket.operation, launched: false,
            closing: false, port, startup_failure,
        }) })
    }
    fn valid(&self, control: &Control, ticket: Ticket) -> bool {
        ticket.generation == self.generation && ticket.operation >= control.last_operation
    }
    pub fn poll_readiness(&self, ticket: Ticket, cancelled: &AtomicBool) -> ReadinessObservation {
        let mut control = self.control.lock().unwrap();
        if !self.valid(&control, ticket) { return ReadinessObservation::Failed(Failure::OwnershipLost); }
        if cancelled.load(Ordering::Acquire) { return ReadinessObservation::Cancelled; }
        if control.closing { return ReadinessObservation::Failed(Failure::Startup("cleanup already requested".into())); }
        if let Some(error) = &control.startup_failure { return ReadinessObservation::Failed(error.clone()); }
        if !control.launched {
            match std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, control.port)) {
                Ok(listener) => drop(listener),
                Err(error) if error.kind() == io::ErrorKind::AddrInUse => return ReadinessObservation::Failed(Failure::PortConflict),
                Err(error) => return ReadinessObservation::Failed(Failure::Verification(error.to_string())),
            }
        }
        control.last_operation = ticket.operation;
        let kind = if control.launched { STATUS } else { RUN };
        let result = exchange(&mut control, Frame::new(kind, ticket, 0), Instant::now() + HANDSHAKE);
        match result {
            Ok(response) if response.kind == LIVE && response.value > 0 && response.value <= u32::MAX as u64 => {
                control.launched = true;
                if cancelled.load(Ordering::Acquire) { ReadinessObservation::Cancelled }
                else { ReadinessObservation::AwaitingSocketOwnerEvidence }
            }
            Ok(response) if response.kind == EXITED && response.value == 0 => ReadinessObservation::Failed(Failure::LauncherExited),
            _ => {
                control.channel.take();
                let failure = Failure::Startup("private supervisor unavailable; job retained".into());
                control.startup_failure = Some(failure.clone());
                ReadinessObservation::Failed(failure)
            }
        }
    }
    /// Effect budgets include signaling and positive job-empty verification.
    /// Only the DH-01A manager schedules escalation and retries.
    pub fn terminate(&self, ticket: Ticket, mode: Termination, budget: Duration) -> CleanupResult {
        let mut control = self.control.lock().unwrap();
        if !self.valid(&control, ticket) { return CleanupResult::OwnershipLost; }
        if budget.as_millis() == 0 || budget > super::FORCED_VERIFICATION_BUDGET {
            return CleanupResult::Incomplete(Failure::Termination("budget must be 1..5000ms".into()));
        }
        let deadline = Instant::now() + budget;
        control.last_operation = ticket.operation;
        control.closing = true; // irrevocably disables RUN even if shutdown is incomplete
        match control.job.active() {
            Ok(0) => return CleanupResult::Verified,
            Err(error) => return CleanupResult::Incomplete(Failure::Verification(error.to_string())),
            _ => {}
        }
        let signal = match mode {
            Termination::Forced => control.job.kill(),
            Termination::Graceful => exchange(&mut control, Frame::new(TERM, ticket, budget.as_millis() as u64), deadline)
                .and_then(|frame| if frame.kind == ACK && frame.value == 0 { Ok(()) } else { Err(protocol()) }),
        };
        // A successful delivery/API result is never completion. The native job
        // includes the supervisor, npm, cmd and all still-forking descendants.
        loop {
            match control.job.active() {
                Ok(0) => { control.channel.take(); return CleanupResult::Verified; }
                Ok(1) if mode == Termination::Graceful => {
                    match control.supervisor.exited() {
                        Ok(false) => {
                            // Only the supervisor remains: closing the private
                            // channel releases its drain wait. Keep the sole job
                            // handle and require a subsequent positive zero count.
                            control.channel.take();
                        }
                        Ok(true) => {} // the last member is still a descendant
                        Err(error) => return CleanupResult::Incomplete(Failure::Verification(error.to_string())),
                    }
                }
                Err(error) => return CleanupResult::Incomplete(Failure::Verification(error.to_string())),
                _ => {}
            }
            if Instant::now() >= deadline {
                return CleanupResult::Incomplete(Failure::Verification(match signal {
                    Err(error) => format!("signal failed; job retained: {error}"),
                    Ok(()) => "active job members remain; job retained".into(),
                }));
            }
            std::thread::sleep(TICK.min(deadline.saturating_duration_since(Instant::now())));
        }
    }
    /// DH-01D may check an independently acquired, still-open process handle.
    /// This does not discover a listener or prove socket/HTTP readiness. No PID
    /// is accepted and this function cannot create/replace ownership.
    pub fn contains_process(&self, ticket: Ticket, process: &OwnedHandle) -> io::Result<bool> {
        let control = self.control.lock().unwrap();
        if !self.valid(&control, ticket) || control.closing { return Err(protocol()); }
        control.job.contains(raw(process))
    }
}
/// Retaining the process handle pins identity across TCP table and HTTP probes.
/// No discovered PID is ever used for termination.
#[derive(Debug)]
pub struct ListenerEvidence { pid: u32, created: u64, _process: OwnedHandle }
impl PartialEq for ListenerEvidence {
    fn eq(&self, other: &Self) -> bool { self.pid == other.pid && self.created == other.created }
}
impl Eq for ListenerEvidence {}
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
struct ListenerRow { family: u32, address: Vec<u8>, port: u16, pid: u32, state: u32 }
fn tcp_listeners(port: u16) -> io::Result<Vec<ListenerRow>> {
    let mut result = vec![];
    for family in [AF_INET as u32, AF_INET6 as u32] {
        let mut bytes = 0;
        let first = unsafe { GetExtendedTcpTable(null_mut(), &mut bytes, 0, family, TCP_TABLE_OWNER_PID_LISTENER, 0) };
        if first != ERROR_INSUFFICIENT_BUFFER { return Err(io::Error::from_raw_os_error(first as i32)); }
        // Bounded retry for concurrent table growth. DWORD storage is aligned
        // for both native row types; bounds checked before every unaligned read.
        let mut table = Vec::<u32>::new();
        let mut used = 0;
        for attempt in 0..3 {
            if bytes > 16 * 1024 * 1024 || bytes < 4 { return Err(protocol()); }
            table.resize((bytes as usize + 3) / 4, 0);
            let capacity = table.len() * 4;
            bytes = capacity as u32;
            let status = unsafe { GetExtendedTcpTable(table.as_mut_ptr().cast(), &mut bytes, 0, family, TCP_TABLE_OWNER_PID_LISTENER, 0) };
            if status == ERROR_INSUFFICIENT_BUFFER && attempt < 2 { continue; }
            if status != 0 { return Err(io::Error::from_raw_os_error(status as i32)); }
            if bytes as usize > capacity { return Err(protocol()); }
            used = bytes as usize;
            break;
        }
        let count = *table.first().ok_or_else(protocol)? as usize;
        let row_size = if family == AF_INET as u32 { size_of::<MIB_TCPROW_OWNER_PID>() } else { size_of::<MIB_TCP6ROW_OWNER_PID>() };
        if used < 4 || count > (used - 4) / row_size { return Err(protocol()); }
        for index in 0..count {
            let ptr = unsafe { table.as_ptr().cast::<u8>().add(4 + index * row_size) };
            let row = if family == AF_INET as u32 {
                let row = unsafe { std::ptr::read_unaligned(ptr.cast::<MIB_TCPROW_OWNER_PID>()) };
                ListenerRow { family, address: row.dwLocalAddr.to_ne_bytes().to_vec(),
                    port: u16::from_be(row.dwLocalPort as u16), pid: row.dwOwningPid, state: row.dwState }
            } else {
                let row = unsafe { std::ptr::read_unaligned(ptr.cast::<MIB_TCP6ROW_OWNER_PID>()) };
                ListenerRow { family, address: row.ucLocalAddr.to_vec(),
                    port: u16::from_be(row.dwLocalPort as u16), pid: row.dwOwningPid, state: row.dwState }
            };
            if row.port == port { result.push(row); }
        }
    }
    result.sort();
    Ok(result)
}
fn creation_time(process: &OwnedHandle) -> io::Result<u64> {
    let (mut created, mut exit, mut kernel, mut user): (FILETIME, FILETIME, FILETIME, FILETIME) = unsafe { zeroed() };
    ok(unsafe { GetProcessTimes(raw(process), &mut created, &mut exit, &mut kernel, &mut user) })?;
    Ok((created.dwHighDateTime as u64) << 32 | created.dwLowDateTime as u64)
}
impl WindowsOwnership {
    pub fn listener_evidence(&self, ticket: Ticket) -> Result<Option<ListenerEvidence>, Failure> {
        self.listener_inner(ticket).map_err(|error| Failure::Verification(format!("Windows listener ownership unavailable; job retained: {error}")))
            .and_then(|result| result)
    }
    fn listener_inner(&self, ticket: Ticket) -> io::Result<Result<Option<ListenerEvidence>, Failure>> {
        let control = self.control.lock().unwrap();
        if !self.valid(&control, ticket) || control.closing || !control.launched { return Err(protocol()); }
        if control.supervisor.exited()? || !control.job.contains(raw(&control.supervisor.handle))? { return Err(protocol()); }
        let rows = tcp_listeners(control.port)?;
        if rows.is_empty() { return Ok(Ok(None)); }
        if rows.len() != 1 || rows[0].family != AF_INET as u32 || rows[0].address != [127, 0, 0, 1]
            || rows[0].state != 2 || rows[0].pid == 0 { return Ok(Err(Failure::PortConflict)); }
        let pid = rows[0].pid;
        let process = own(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE, 0, pid) })?;
        if unsafe { GetProcessId(raw(&process)) } != pid
            || unsafe { WaitForSingleObject(raw(&process), 0) } != WAIT_TIMEOUT
            || !control.job.contains(raw(&process))? { return Ok(Err(Failure::PortConflict)); }
        let created = creation_time(&process)?;
        // Re-read the table with the native identity still pinned. A recycled
        // PID cannot make a foreign process a member of this retained job.
        if tcp_listeners(control.port)? != rows || creation_time(&process)? != created
            || unsafe { WaitForSingleObject(raw(&process), 0) } != WAIT_TIMEOUT
            || !control.job.contains(raw(&process))? { return Err(protocol()); }
        Ok(Ok(Some(ListenerEvidence { pid, created, _process: process })))
    }
}

fn exchange(control: &mut Control, frame: Frame, deadline: Instant) -> io::Result<Frame> {
    let result = control.channel.as_ref().ok_or_else(protocol)?.exchange(frame, deadline);
    if result.is_err() { control.channel.take(); }
    result
}

/// Recognized invalid invocations always exit before Tauri initialization.
pub fn private_entry() -> Option<i32> {
    let args: Vec<_> = std::env::args_os().collect();
    if args.get(1).is_none_or(|a| a != MODE) { return None; }
    Some(supervisor_entry(&args).unwrap_or(70))
}
fn private_console() -> io::Result<()> {
    let mut pids = [0; 2];
    let count = unsafe { GetConsoleProcessList(pids.as_mut_ptr(), pids.len() as u32) };
    if count == 0 {
        // A release Windows-subsystem executable may have no console despite
        // CREATE_NEW_CONSOLE. Allocate one here, never attach or FreeConsole.
        ok(unsafe { AllocConsole() })?;
        let count = unsafe { GetConsoleProcessList(pids.as_mut_ptr(), pids.len() as u32) };
        if count != 1 || pids[0] != unsafe { GetCurrentProcessId() } { return Err(protocol()); }
    } else if count != 1 || pids[0] != unsafe { GetCurrentProcessId() } {
        return Err(protocol()); // refuse any console containing another application
    }
    Ok(())
}
fn inherited_channel(args: &[OsString]) -> io::Result<Channel> {
    let handle = |index: usize| -> io::Result<HANDLE> {
        let value = args[index].to_str().and_then(|s| s.parse::<usize>().ok()).filter(|v| *v != 0).ok_or_else(protocol)?;
        let handle = value as HANDLE;
        let mut flags = 0;
        ok(unsafe { GetHandleInformation(handle, &mut flags) })?;
        if flags & HANDLE_FLAG_INHERIT == 0 || unsafe { GetFileType(handle) } != FILE_TYPE_PIPE { return Err(protocol()); }
        Ok(handle)
    };
    let read = handle(6)?; let write = handle(7)?;
    if read == write { return Err(protocol()); }
    let channel = Channel { read: own(read)?, write: own(write)? };
    non_inheritable(&channel.read)?; non_inheritable(&channel.write)?;
    Ok(channel)
}
// Startup-only exit codes. Runtime/control failures retain the existing code 70.
const STARTUP_ARGUMENTS: i32 = 71;
const STARTUP_CHANNEL: i32 = 72;
// 73/74 were implicit supervisor job checks; Desktop now verifies its explicit job.
const STARTUP_CONSOLE: i32 = 75;
const STARTUP_SITE: i32 = 76;
const STARTUP_HELLO: i32 = 77;
const STARTUP_ACQUIRE: i32 = 78;
const STARTUP_OWNED: i32 = 79;

fn supervisor_startup(args: &[OsString]) -> Result<(Channel, Frame, std::path::PathBuf, u16), i32> {
    if args.len() != 8 { return Err(STARTUP_ARGUMENTS); }
    let number = |i: usize| args[i].to_str().and_then(|v| v.parse::<u64>().ok()).filter(|v| *v > 0).ok_or(STARTUP_ARGUMENTS);
    let generation = number(2)?; let operation = number(3)?;
    let port = u16::try_from(number(4)?).map_err(|_| STARTUP_ARGUMENTS)?;
    let channel = inherited_channel(args).map_err(|_| STARTUP_CHANNEL)?;
    // Job policy, membership and accounting belong to Desktop's sole explicit
    // handle. ACQUIRE remains required after HELLO; this process holds no job handle.
    private_console().map_err(|_| STARTUP_CONSOLE)?;
    let site = std::fs::canonicalize(Path::new(&args[5])).map_err(|_| STARTUP_SITE)?;
    if !site.is_dir() { return Err(STARTUP_SITE); }
    let hello = Frame { kind: HELLO, generation, operation, value: 0 };
    channel.send(hello).map_err(|_| STARTUP_HELLO)?;
    let acquire = channel.receive(Instant::now() + HANDSHAKE).map_err(|_| STARTUP_ACQUIRE)?;
    if !acquire.matches(hello) || acquire.kind != ACQUIRE || acquire.value != 0 { return Err(STARTUP_ACQUIRE); }
    channel.send(Frame { kind: OWNED, ..hello }).map_err(|_| STARTUP_OWNED)?;
    Ok((channel, hello, site, port))
}
fn supervisor_entry(args: &[OsString]) -> io::Result<i32> {
    let (channel, hello, site, port) = match supervisor_startup(args) {
        Ok(startup) => startup,
        Err(code) => return Ok(code),
    };
    let Frame { generation, operation, .. } = hello;
    let mut launcher: Option<Process> = None;
    let mut last_operation = operation;
    let mut pending = Pending::default();
    let mut closing = false;
    loop {
        let frame = match pending.poll(&channel) {
            Ok(Some(frame)) => frame,
            Ok(None) => { std::thread::sleep(TICK); continue; }
            Err(error) => {
                // After TERM, Desktop keeps this channel open while descendants
                // drain. Only an observed EOF releases the wait normally; Desktop
                // still has to verify its job's final zero count. Malformed or
                // timed-out frames retain the fail-closed error path below.
                if closing && error.raw_os_error() == Some(ERROR_BROKEN_PIPE as i32) { return Ok(0); }
                // No controlling job handle exists here. On EOF request only
                // targeted grace; the retained Desktop capability forces cleanup,
                // or Desktop loss itself triggers kill-on-last-job-handle-close.
                if let Some(child) = &launcher { let _ = send_break(child); }
                return Ok(70);
            }
        };
        if frame.generation != generation || frame.operation < last_operation
            || (frame.operation == last_operation && frame.kind != STATUS) {
            if let Some(child) = &launcher { let _ = send_break(child); }
            return Err(protocol());
        }
        last_operation = frame.operation;
        let (kind, value) = match (frame.kind, frame.value) {
            (RUN, 0) if launcher.is_none() && !closing => {
                let child = launch_npm(&site, port)?;
                let pid = child.id;
                launcher = Some(child); // retain process handle even after exit; never reuse PID authority
                (LIVE, pid as u64)
            }
            (STATUS, 0) if launcher.is_some() && !closing => {
                let child = launcher.as_ref().unwrap();
                if child.exited()? { (EXITED, 0) } else { (LIVE, child.id as u64) }
            }
            (TERM, 1..=5000) => {
                closing = true;
                let delivered = launcher.as_ref().map(send_break).transpose();
                if delivered.is_ok() { (ACK, 0) } else { (FAILED, 0) }
            }
            _ => return Err(protocol()),
        };
        channel.send(Frame { kind, value, ..frame })?;
        // Never report VERIFIED from the child. Desktop independently queries
        // its actual job handle, including this supervisor's eventual exit.
    }
}
fn send_break(child: &Process) -> io::Result<()> {
    // The retained process HANDLE pins this exact group leader's process ID,
    // even if the launcher exited while descendants remain. Never group zero.
    if child.id == 0 { return Err(protocol()); }
    ok(unsafe { GenerateConsoleCtrlEvent(CTRL_BREAK_EVENT, child.id) })
}

#[cfg(test)]
mod tests;
