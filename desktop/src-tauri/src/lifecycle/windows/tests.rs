//! Native Windows qualification only. Run serially with an already built trusted
//! supervisor executable supplied by ATELIER_WINDOWS_SUPERVISOR_EXE.
//! Every process fixture is created in an independent enclosing emergency job.
use super::*;
use windows_sys::Win32::System::SystemServices::JOB_OBJECT_TERMINATE;
use crate::lifecycle::{Completion, Effect, Lifecycle, Phase};
use std::path::PathBuf;
use std::sync::{Arc, Condvar, atomic::AtomicUsize};
use std::thread::JoinHandle;
const LIMIT: Duration = Duration::from_secs(8);
const SHORT: Duration = Duration::from_millis(300);
static NEXT: AtomicUsize = AtomicUsize::new(0);
fn until(mut predicate: impl FnMut() -> bool) {
    let end = Instant::now() + LIMIT;
    while !predicate() {
        assert!(Instant::now() < end, "bounded native fixture deadline");
        std::thread::sleep(TICK);
    }
}
fn executable() -> PathBuf {
    std::env::var_os("ATELIER_WINDOWS_SUPERVISOR_EXE").map(PathBuf::from)
        .filter(|p| p.is_absolute() && p.is_file()).expect("set ATELIER_WINDOWS_SUPERVISOR_EXE to the built Desktop .exe; only its headless entry is used")
}
fn ticket(effects: &[Effect]) -> Ticket {
    effects.iter().find_map(|effect| match effect {
        Effect::Launch { ticket, .. } | Effect::AwaitReadiness { ticket } | Effect::Terminate { ticket, .. } => Some(*ticket), _ => None,
    }).unwrap()
}
struct Site(PathBuf);
impl Site {
    fn new(mode: &str) -> Self {
        let root = std::env::temp_dir().join(format!("DH01C %literal% ! & ( ) ^ {} {}",
            std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed)));
        std::fs::create_dir(&root).unwrap();
        std::fs::write(root.join("package.json"), r#"{"private":true,"scripts":{"dev":"node fixture.cjs"}}"#).unwrap();
        std::fs::write(root.join("fixture.cjs"), include_str!("../../../tests/fixtures/windows_process.cjs")).unwrap();
        std::fs::write(root.join("mode.txt"), mode).unwrap();
        Self(root)
    }
    fn identity(&self) -> SiteIdentity {
        SiteIdentity::from_canonical_path(std::fs::canonicalize(&self.0).unwrap()).unwrap()
    }
    fn records(&self) -> Vec<serde_json::Value> {
        std::fs::read_dir(&self.0).unwrap().filter_map(|entry| {
            let entry = entry.ok()?;
            if !entry.file_name().to_string_lossy().starts_with("process-") { return None; }
            serde_json::from_slice(&std::fs::read(entry.path()).ok()?).ok()
        }).collect()
    }
    fn ready(&self) { until(|| self.records().len() >= 2); }
    fn marker(&self, prefix: &str) -> bool {
        std::fs::read_dir(&self.0).unwrap().any(|e| e.unwrap().file_name().to_string_lossy().starts_with(prefix))
    }
}
impl Drop for Site {
    fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
}
fn duplicate(handle: HANDLE) -> OwnedHandle {
    let mut copy = null_mut();
    ok(unsafe { DuplicateHandle(GetCurrentProcess(), handle, GetCurrentProcess(), &mut copy, 0, 0, DUPLICATE_SAME_ACCESS) }).unwrap();
    own(copy).unwrap()
}
/// A *different*, enclosing job provides emergency authority independently of
/// the tested inner capability. Its duplicate is confined to this watchdog and
/// cannot delay the inner job's kill-on-close behavior.
struct Emergency { job: Job, stop: Arc<(Mutex<bool>, Condvar)>, worker: Option<JoinHandle<()>> }
impl Emergency {
    fn new() -> Self {
        let job = Job::create().unwrap();
        let copy = Job(duplicate(raw(&job.0)));
        let stop = Arc::new((Mutex::new(false), Condvar::new()));
        let worker_stop = stop.clone();
        let worker = std::thread::spawn(move || {
            let (lock, wake) = &*worker_stop;
            let (done, _) = wake.wait_timeout_while(lock.lock().unwrap(), Duration::from_secs(30), |done| !*done).unwrap();
            if !*done { let _ = copy.kill(); }
        });
        Self { job, stop, worker: Some(worker) }
    }
}
impl Drop for Emergency {
    fn drop(&mut self) {
        let _ = self.job.kill();
        let (lock, wake) = &*self.stop;
        *lock.lock().unwrap() = true; wake.notify_one();
        let _ = self.worker.take().unwrap().join();
    }
}
fn open_member(job: &Job, pid: u32) -> OwnedHandle {
    // Test observations alone may start from fixture PIDs. Check native job
    // membership *before* any action, then keep the actual HANDLE. Never use a
    // name, PID or port alone to terminate even emergency test processes.
    let handle = own(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE |
        PROCESS_DUP_HANDLE | PROCESS_SYNCHRONIZE, 0, pid) }).unwrap();
    assert!(job.contains(raw(&handle)).unwrap());
    handle
}
fn members(job: &Job) -> Vec<OwnedHandle> {
    let mut buffer = vec![0usize; 258];
    ok(unsafe { QueryInformationJobObject(raw(&job.0), JobObjectBasicProcessIdList,
        buffer.as_mut_ptr().cast(), (buffer.len() * size_of::<usize>()) as u32, null_mut()) }).unwrap();
    let list = buffer.as_ptr().cast::<JOBOBJECT_BASIC_PROCESS_ID_LIST>();
    let count = unsafe { (*list).NumberOfProcessIdsInList } as usize;
    assert!(count <= 128);
    let ids = unsafe { std::slice::from_raw_parts((*list).ProcessIdList.as_ptr(), count) };
    ids.iter().map(|pid| open_member(job, *pid as u32)).collect()
}
fn image(process: &OwnedHandle) -> String {
    let mut buffer = vec![0; 32768]; let mut length = buffer.len() as u32;
    ok(unsafe { QueryFullProcessImageNameW(raw(process), 0, buffer.as_mut_ptr(), &mut length) }).unwrap();
    String::from_utf16_lossy(&buffer[..length as usize]).to_lowercase()
}
fn is_exited(handle: &OwnedHandle) -> bool { unsafe { WaitForSingleObject(raw(handle), 0) == WAIT_OBJECT_0 } }
struct Run {
    owned: Option<WindowsOwnership>,
    emergency: Emergency,
    site: Site,
    next: Ticket,
}
impl Run {
    fn new(mode: &str) -> Self {
        let site = Site::new(mode); let emergency = Emergency::new();
        let mut core: Lifecycle<WindowsOwnership> = Lifecycle::default();
        let launch = ticket(&core.start(site.identity()).unwrap().1);
        let owned = WindowsOwnership::spawn_in(&executable(), &site.identity(), launch, free_port(), &[raw(&emergency.job.0)]).unwrap();
        {
            let control = owned.control.lock().unwrap();
            eprintln!("supervisor creation=success handshake={:?}; {}", control.startup_failure, control.supervisor.diagnostic());
            assert!(control.startup_failure.is_none(), "native supervisor handshake required: {:?}", control.startup_failure);
        }
        Self { owned: Some(owned), emergency, site, next: Ticket { operation: launch.operation + 1, ..launch } }
    }
    fn owned(&self) -> &WindowsOwnership { self.owned.as_ref().unwrap() }
    fn next(&mut self) -> Ticket {
        let ticket = self.next; self.next.operation += 1; ticket
    }
    fn start(&mut self) {
        let ticket = self.next();
        assert_eq!(self.owned().poll_readiness(ticket, &AtomicBool::new(false)), ReadinessObservation::AwaitingSocketOwnerEvidence);
        self.site.ready();
    }
    fn terminate(&mut self, mode: Termination, budget: Duration) -> CleanupResult {
        let ticket = self.next(); self.owned().terminate(ticket, mode, budget)
    }
    fn force(&mut self) {
        assert!(matches!(self.terminate(Termination::Forced, Duration::from_secs(2)), CleanupResult::Verified));
        assert_eq!(self.owned().control.lock().unwrap().job.active().unwrap(), 0);
    }
}
fn free_port() -> u16 {
    std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0)).unwrap().local_addr().unwrap().port()
}
/// Raw handshake fixture, still created with containment and independent guard.
struct RawRun {
    channel: Option<Channel>, process: Process, job: Job, emergency: Emergency, site: Site, hello: Frame,
    child_slots: [usize; 2], child_probes: [OwnedHandle; 2],
}
impl RawRun {
    fn new() -> Self {
        let site = Site::new("refuse"); let emergency = Emergency::new(); let job = Job::create().unwrap();
        let (parent, child) = Channel::pair().unwrap();
        let handles = [raw(&child.read), raw(&child.write)];
        let child_probes = [duplicate(handles[0]), duplicate(handles[1])];
        let args = [MODE.into(), "1".into(), "1".into(), free_port().to_string().into(), site.0.as_os_str().to_owned(),
            (handles[0] as usize).to_string().into(), (handles[1] as usize).to_string().into()];
        let process = create_process(&executable(), &args, &[raw(&emergency.job.0), raw(&job.0)], &handles).unwrap();
        drop(child);
        let hello = parent.receive(Instant::now() + HANDSHAKE).unwrap();
        assert_eq!((hello.kind, hello.generation, hello.operation, hello.value), (HELLO, 1, 1, 0));
        Self { channel: Some(parent), process, job, emergency, site, hello,
            child_slots: handles.map(|h| h as usize), child_probes }
    }
    fn acquire(&self) {
        let response = self.channel.as_ref().unwrap().exchange(Frame { kind: ACQUIRE, ..self.hello }, Instant::now() + HANDSHAKE).unwrap();
        assert_eq!(response.kind, OWNED);
    }
    fn gone(&self) {
        until(|| self.job.active().unwrap() == 0);
        assert!(self.process.exited().unwrap()); assert!(self.site.records().is_empty());
    }
}

// Hold another contained process without RUN or a duplicate job handle. Its
// private channel controls when it exits, independently of console BREAK.
fn held_supervisor(job: &Job, site: &Site) -> (Process, Channel) {
    let (parent, child) = Channel::pair().unwrap();
    let handles = [raw(&child.read), raw(&child.write)];
    let args = [MODE.into(), "1".into(), "1".into(), free_port().to_string().into(), site.0.as_os_str().to_owned(),
        (handles[0] as usize).to_string().into(), (handles[1] as usize).to_string().into()];
    let process = create_process(&executable(), &args, &[raw(&job.0)], &handles).unwrap();
    drop(child);
    let hello = parent.receive(Instant::now() + HANDSHAKE).unwrap();
    assert_eq!((hello.kind, hello.generation, hello.operation, hello.value), (HELLO, 1, 1, 0));
    let response = parent.exchange(Frame { kind: ACQUIRE, ..hello }, Instant::now() + HANDSHAKE).unwrap();
    assert_eq!((response.kind, response.value), (OWNED, 0));
    (process, parent)
}

#[test]
fn explicit_startup_accounting_rejects_nonmember_and_extra_members() {
    let run = RawRun::new();
    run.job.verify_supervisor(&run.process).unwrap();
    let unrelated = Job::create().unwrap();
    assert!(unrelated.verify_supervisor(&run.process).is_err());
    let (extra, channel) = held_supervisor(&run.job, &run.site);
    assert_eq!(run.job.active().unwrap(), 2);
    assert!(run.job.verify_supervisor(&run.process).is_err());
    assert!(run.site.records().is_empty());
    drop(channel); until(|| extra.exited().unwrap());
    until(|| run.job.active().unwrap() == 1);
    run.job.verify_supervisor(&run.process).unwrap();
    run.acquire();
}

#[test]
fn term_waits_for_parent_drain_confirmation_without_implicit_accounting() {
    let mut run = RawRun::new(); run.acquire();
    let response = run.channel.as_ref().unwrap().exchange(
        Frame { kind: TERM, operation: 2, value: SHORT.as_millis() as u64, ..run.hello }, Instant::now() + SHORT).unwrap();
    assert_eq!((response.kind, response.value), (ACK, 0));
    // Even with no launcher/descendants, only Desktop may finish the drain.
    std::thread::sleep(SHORT);
    assert!(!run.process.exited().unwrap());
    assert_eq!(run.job.active().unwrap(), 1);
    run.channel.take(); run.gone();
    let mut code = 0;
    ok(unsafe { GetExitCodeProcess(raw(&run.process.handle), &mut code) }).unwrap();
    assert_eq!(code, 0);
}

#[test]
fn parent_grace_waits_for_all_members_and_retains_same_job_for_graceful_retry() {
    let mut run = Run::new("graceful"); run.start();
    let (extra, channel, job_handle) = {
        let c = run.owned().control.lock().unwrap();
        let (extra, channel) = held_supervisor(&c.job, &run.site);
        (extra, channel, raw(&c.job.0))
    };
    assert!(matches!(run.terminate(Termination::Graceful, SHORT), CleanupResult::Incomplete(_)));
    assert!(run.site.marker("break-"));
    until(|| run.owned().control.lock().unwrap().job.active().unwrap() == 2);
    {
        let c = run.owned().control.lock().unwrap();
        assert_eq!(raw(&c.job.0), job_handle);
        assert!(c.channel.is_some());
        assert!(!c.supervisor.exited().unwrap());
        assert!(!extra.exited().unwrap());
    }
    let ticket = run.next();
    assert_eq!(run.owned().poll_readiness(ticket, &AtomicBool::new(false)),
        ReadinessObservation::Failed(Failure::Startup("cleanup already requested".into())));
    drop(channel); until(|| extra.exited().unwrap());
    assert!(matches!(run.terminate(Termination::Graceful, Duration::from_secs(3)), CleanupResult::Verified));
    let c = run.owned().control.lock().unwrap();
    assert_eq!(raw(&c.job.0), job_handle);
    assert_eq!(c.job.active().unwrap(), 0);
    assert!(c.supervisor.exited().unwrap());
    let mut code = 0;
    ok(unsafe { GetExitCodeProcess(raw(&c.supervisor.handle), &mut code) }).unwrap();
    assert_eq!(code, 0, "supervisor completed the parent-coordinated drain normally");
}

#[test]
fn lone_remaining_member_after_supervisor_loss_is_not_cleanup_success() {
    let mut run = Run::new("refuse");
    let (extra, channel) = {
        let c = run.owned().control.lock().unwrap();
        let held = held_supervisor(&c.job, &run.site);
        ok(unsafe { TerminateProcess(raw(&c.supervisor.handle), 71) }).unwrap();
        until(|| c.supervisor.exited().unwrap() && c.job.active().unwrap() == 1);
        held
    };
    assert!(matches!(run.terminate(Termination::Graceful, SHORT), CleanupResult::Incomplete(_)));
    assert!(!extra.exited().unwrap());
    assert_eq!(run.owned().control.lock().unwrap().job.active().unwrap(), 1);
    drop(channel); until(|| extra.exited().unwrap());
    run.force();
}

#[test]
fn creation_time_containment_and_explicit_authorization() {
    let mut run = Run::new("refuse");
    {
        let c = run.owned().control.lock().unwrap();
        assert_eq!(c.job.active().unwrap(), 1);
        assert!(c.job.contains(raw(&c.supervisor.handle)).unwrap());
        check_limits(raw(&c.job.0)).unwrap();
        assert!(!c.supervisor.exited().unwrap());
    }
    std::thread::sleep(Duration::from_millis(100)); assert!(run.site.records().is_empty());
    run.force(); assert!(run.site.records().is_empty());
}
#[test]
fn real_npm_cmd_node_membership_and_fixed_invocation() {
    let mut run = Run::new("refuse"); run.start();
    let c = run.owned().control.lock().unwrap();
    let handles = members(&c.job);
    let images: Vec<_> = handles.iter().map(image).collect();
    assert!(images.iter().filter(|s| s.ends_with("\\cmd.exe")).count() >= 2, "{images:?}");
    assert!(images.iter().filter(|s| s.ends_with("\\node.exe")).count() >= 3, "{images:?}");
    for record in run.site.records() {
        let process = open_member(&c.job, record["pid"].as_u64().unwrap() as u32);
        assert!(!is_exited(&process)); assert_eq!(record["studio"], "1");
        if record["role"] == "root" {
            assert_eq!(record["args"], serde_json::json!(["--host", "127.0.0.1", "--port", c.port.to_string(), "--strictPort"]));
        }
    }
    drop(c); run.force();
}
#[test]
fn graceful_break_is_observed_and_job_reaches_zero() {
    let mut run = Run::new("graceful"); run.start();
    assert!(matches!(run.terminate(Termination::Graceful, Duration::from_secs(3)), CleanupResult::Verified));
    assert!(run.site.marker("break-"));
    assert_eq!(run.owned().control.lock().unwrap().job.active().unwrap(), 0);
}
#[test]
fn graceful_refusal_retains_job_then_forces_with_positive_verification() {
    let mut run = Run::new("refuse"); run.start();
    assert!(matches!(run.terminate(Termination::Graceful, SHORT), CleanupResult::Incomplete(_)));
    assert!(run.site.marker("break-"));
    assert!(run.owned().control.lock().unwrap().job.active().unwrap() > 0);
    run.force();
    assert!(matches!(run.terminate(Termination::Forced, SHORT), CleanupResult::Verified));
}
#[test]
fn descendants_created_during_shutdown_remain_contained() {
    let mut run = Run::new("fork-on-break"); run.start();
    assert!(matches!(run.terminate(Termination::Graceful, SHORT), CleanupResult::Incomplete(_)));
    until(|| run.site.records().iter().any(|r| r["role"] == "late"));
    let c = run.owned().control.lock().unwrap();
    let handles: Vec<_> = run.site.records().iter().map(|r| open_member(&c.job, r["pid"].as_u64().unwrap() as u32)).collect();
    drop(c); run.force(); assert!(handles.iter().all(is_exited));
}
#[test]
fn exited_launcher_does_not_release_descendant_ownership() {
    let mut run = Run::new("refuse"); run.start();
    let ticket = run.next();
    let launcher = {
        let mut c = run.owned().control.lock().unwrap();
        let response = exchange(&mut c, Frame::new(STATUS, ticket, 0), Instant::now() + HANDSHAKE).unwrap();
        open_member(&c.job, response.value as u32)
    };
    ok(unsafe { TerminateProcess(raw(&launcher), 71) }).unwrap(); until(|| is_exited(&launcher));
    let ticket = run.next();
    assert_eq!(run.owned().poll_readiness(ticket, &AtomicBool::new(false)), ReadinessObservation::Failed(Failure::LauncherExited));
    assert!(run.owned().control.lock().unwrap().job.active().unwrap() > 1);
    run.force();
}
#[test]
fn supervisor_exit_does_not_lose_job_authority() {
    let mut run = Run::new("refuse"); run.start();
    {
        let c = run.owned().control.lock().unwrap();
        ok(unsafe { TerminateProcess(raw(&c.supervisor.handle), 71) }).unwrap();
        until(|| c.supervisor.exited().unwrap()); assert!(c.job.active().unwrap() > 0);
    }
    assert!(matches!(run.terminate(Termination::Graceful, SHORT), CleanupResult::Incomplete(_)));
    run.force();
}
#[test]
fn private_job_handle_is_not_inherited_and_drop_kills_descendants() {
    let mut run = Run::new("refuse"); run.start();
    let handles = {
        let c = run.owned().control.lock().unwrap();
        let mut flags = 0;
        ok(unsafe { GetHandleInformation(raw(&c.job.0), &mut flags) }).unwrap();
        assert_eq!(flags & HANDLE_FLAG_INHERIT, 0); members(&c.job)
    };
    run.owned.take(); until(|| handles.iter().all(is_exited));
    assert_eq!(run.emergency.job.active().unwrap(), 0);
}
#[test]
fn invalid_and_stale_generation_cannot_execute_or_signal() {
    let mut run = Run::new("refuse");
    let foreign = Ticket { generation: Generation(2), operation: run.next.operation };
    assert_eq!(run.owned().poll_readiness(foreign, &AtomicBool::new(false)), ReadinessObservation::Failed(Failure::OwnershipLost));
    assert!(matches!(run.owned().terminate(foreign, Termination::Forced, SHORT), CleanupResult::OwnershipLost));
    assert!(matches!(run.owned().terminate(run.next, Termination::Forced, Duration::ZERO), CleanupResult::Incomplete(_)));
    run.start();
    let stale = Ticket { operation: 1, ..run.next };
    assert!(matches!(run.owned().terminate(stale, Termination::Forced, SHORT), CleanupResult::OwnershipLost)); run.force();
}
#[test]
fn cancelled_readiness_does_not_authorize_npm() {
    let mut run = Run::new("refuse"); let ticket = run.next();
    assert_eq!(run.owned().poll_readiness(ticket, &AtomicBool::new(true)), ReadinessObservation::Cancelled);
    assert!(run.site.records().is_empty()); run.force();
}
#[test]
fn parent_channel_eof_before_acquire_never_executes() {
    let mut run = RawRun::new(); run.channel.take(); run.gone();
}
#[test]
fn parent_channel_eof_after_acquire_never_executes() {
    let mut run = RawRun::new(); run.acquire(); run.channel.take(); run.gone();
}
#[test]
fn malformed_stale_unknown_and_partial_messages_fail_closed() {
    for variant in 0..6 {
        let run = RawRun::new(); run.acquire();
        let mut frame = Frame { kind: RUN, operation: 2, ..run.hello }.bytes();
        match variant {
            0 => frame[0] = 0,
            1 => frame = Frame { generation: 2, kind: RUN, operation: 2, ..run.hello }.bytes(),
            2 => frame = Frame { kind: RUN, ..run.hello }.bytes(),
            3 => frame = Frame { kind: 999, operation: 2, ..run.hello }.bytes(),
            4 => frame = Frame { kind: RUN, operation: 2, value: 1, ..run.hello }.bytes(),
            _ => {}
        }
        let mut written = 0;
        ok(unsafe { WriteFile(raw(&run.channel.as_ref().unwrap().write), frame.as_ptr(), if variant == 5 { 9 } else { 40 }, &mut written, null_mut()) }).unwrap();
        run.gone();
    }
}
#[test]
fn failed_handshake_and_deadline_never_authorize_execution() {
    for bad_frame in [true, false] {
        let run = RawRun::new();
        if bad_frame { run.channel.as_ref().unwrap().send(Frame { kind: RUN, ..run.hello }).unwrap(); }
        run.gone();
    }
}
#[test]
fn failed_partial_initialization_releases_handles_and_no_process() {
    let emergency = Emergency::new(); let site = Site::new("refuse");
    let ticket = Ticket { generation: Generation(1), operation: 1 };
    let before = handle_count();
    for iteration in 0..5 {
        let iteration_before = handle_count();
        let result = WindowsOwnership::spawn_in(&site.0.join("missing.exe"), &site.identity(), ticket, free_port(), &[raw(&emergency.job.0)]);
        let iteration_after = handle_count();
        eprintln!("partial initialization iteration={iteration} baseline={before} handles_before={iteration_before} handles_after={iteration_after} creation={result:?}");
        assert!(result.is_err());
    }
    assert_eq!(emergency.job.active().unwrap(), 0);
    assert_eq!(handle_count(), before);
}
#[test]
fn failed_post_creation_handshake_returns_retained_capability() {
    let site = Site::new("refuse"); let emergency = Emergency::new();
    let nonexistent = SiteIdentity::from_canonical_path(site.0.join("missing-site")).unwrap();
    let owned = WindowsOwnership::spawn_in(&executable(), &nonexistent,
        Ticket { generation: Generation(1), operation: 1 }, free_port(), &[raw(&emergency.job.0)]).unwrap();
    assert!(owned.control.lock().unwrap().startup_failure.is_some());
    assert!(matches!(owned.terminate(Ticket { generation: Generation(1), operation: 2 }, Termination::Forced, SHORT), CleanupResult::Verified));
    assert!(site.records().is_empty());
}
#[test]
fn incompatible_job_limits_refuse_creation_without_fallback() {
    let run = RawRun::new();
    // Freeze the independent enclosing job at its current population. A new
    // member cannot be admitted; JOB_LIST creation must fail, never spawn bare.
    let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = unsafe { zeroed() };
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_ACTIVE_PROCESS;
    limits.BasicLimitInformation.ActiveProcessLimit = 1;
    ok(unsafe { SetInformationJobObject(raw(&run.emergency.job.0), JobObjectExtendedLimitInformation,
        &limits as *const _ as *const c_void, size_of_val(&limits) as u32) }).unwrap();
    let result = WindowsOwnership::spawn_in(&executable(), &run.site.identity(),
        Ticket { generation: Generation(2), operation: 1 }, free_port(), &[raw(&run.emergency.job.0)]);
    assert!(result.is_err()); assert!(run.site.records().is_empty());
}
#[test]
fn incompatible_nested_ui_job_refuses_creation_without_fallback() {
    let emergency = Emergency::new(); let site = Site::new("refuse");
    let limits = JOBOBJECT_BASIC_UI_RESTRICTIONS { UIRestrictionsClass: JOB_OBJECT_UILIMIT_HANDLES };
    ok(unsafe { SetInformationJobObject(raw(&emergency.job.0), JobObjectBasicUIRestrictions,
        &limits as *const _ as *const c_void, size_of_val(&limits) as u32) }).unwrap();
    let result = WindowsOwnership::spawn_in(&executable(), &site.identity(),
        Ticket { generation: Generation(1), operation: 1 }, free_port(), &[raw(&emergency.job.0)]);
    match &result {
        Err(error) => eprintln!("nested UI job creation=failed error={error:?} handshake=not started"),
        Ok(owned) => {
            let control = owned.control.lock().unwrap();
            eprintln!("nested UI job creation=success handshake={} startup_failure={:?}; {}",
                if control.startup_failure.is_none() { "success" } else { "failed" },
                control.startup_failure, control.supervisor.diagnostic());
        }
    }
    assert!(result.is_err(), "incompatible job hierarchy must not execute a supervisor");
    assert_eq!(emergency.job.active().unwrap(), 0); assert!(site.records().is_empty());
}
#[test]
fn invalid_private_entry_exits_without_initializing_tauri() {
    let emergency = Emergency::new();
    let process = create_process(&executable(), &[MODE.into()], &[raw(&emergency.job.0)], &[]).unwrap();
    until(|| process.exited().unwrap());
    let mut code = 0;
    ok(unsafe { GetExitCodeProcess(raw(&process.handle), &mut code) }).unwrap();
    assert_ne!(code, 0); until(|| emergency.job.active().unwrap() == 0);
}
#[test]
fn verification_failure_cannot_report_success_from_termination_api_alone() {
    let mut run = Run::new("refuse"); run.start();
    // Test-only rights fault: hold the original job, while the adapter gets a
    // real same-object TERMINATE-only handle. QueryInformation must fail, even
    // though TerminateJobObject has succeeded. Production never duplicates jobs.
    let original = {
        let mut c = run.owned().control.lock().unwrap();
        let mut denied = null_mut();
        ok(unsafe { DuplicateHandle(GetCurrentProcess(), raw(&c.job.0), GetCurrentProcess(),
            &mut denied, JOB_OBJECT_TERMINATE, 0, 0) }).unwrap();
        c.job.kill().unwrap();
        std::mem::replace(&mut c.job, Job(own(denied).unwrap()))
    };
    assert!(matches!(run.terminate(Termination::Forced, SHORT), CleanupResult::Incomplete(_)));
    {
        let mut c = run.owned().control.lock().unwrap();
        assert_eq!(unsafe { CompareObjectHandles(raw(&c.job.0), raw(&original.0)) }, 1);
        c.job = original;
    }
    run.force();
}
#[test]
fn foreign_process_and_listener_survive_owned_cleanup() {
    let listener = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0)).unwrap();
    let mut foreign = Run::new("refuse"); foreign.start();
    let mut owned = Run::new("refuse"); owned.start(); owned.force();
    assert!(foreign.owned().control.lock().unwrap().job.active().unwrap() > 1);
    assert!(listener.local_addr().is_ok()); foreign.force();
}
#[test]
fn conflicting_listener_is_not_adopted_and_readiness_has_no_tcp_success() {
    let listener = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0)).unwrap();
    let mut run = Run::new("refuse");
    run.owned().control.lock().unwrap().port = listener.local_addr().unwrap().port();
    let ticket = run.next();
    assert_eq!(run.owned().poll_readiness(ticket, &AtomicBool::new(false)), ReadinessObservation::Failed(Failure::PortConflict));
    assert!(run.site.records().is_empty()); run.force(); assert!(listener.local_addr().is_ok());
}
#[test]
fn core_retains_same_job_after_incomplete_cleanup_and_accepts_retry() {
    let mut run = Run::new("refuse");
    let mut core = Lifecycle::default();
    let launch = ticket(&core.start(run.site.identity()).unwrap().1);
    let ready = ticket(&core.complete(Completion::LaunchFinished { ticket: launch,
        result: LaunchResult::Owned(run.owned.take().unwrap()) }).unwrap());
    assert_eq!(core.ownership_for(ready).unwrap().poll_readiness(ready, &AtomicBool::new(false)), ReadinessObservation::AwaitingSocketOwnerEvidence);
    run.site.ready();
    let stop = ticket(&core.stop());
    let result = core.ownership_for(stop).unwrap().terminate(stop, Termination::Graceful, SHORT);
    assert!(matches!(result, CleanupResult::Incomplete(_)));
    let forced = ticket(&core.complete(Completion::CleanupFinished { ticket: stop, result }).unwrap());
    // Inject an unavailable verification deadline, not a second authority.
    let result = core.ownership_for(forced).unwrap().terminate(forced, Termination::Forced, Duration::ZERO);
    core.complete(Completion::CleanupFinished { ticket: forced, result }).unwrap();
    assert_eq!(core.snapshot().phase, Phase::CleanupFailed);
    let retry = ticket(&core.retry_cleanup().unwrap());
    let result = core.ownership_for(retry).unwrap().terminate(retry, Termination::Graceful, SHORT);
    assert!(matches!(result, CleanupResult::Incomplete(_)));
    let forced = ticket(&core.complete(Completion::CleanupFinished { ticket: retry, result }).unwrap());
    let result = core.ownership_for(forced).unwrap().terminate(forced, Termination::Forced, Duration::from_secs(2));
    assert!(matches!(result, CleanupResult::Verified));
    core.complete(Completion::CleanupFinished { ticket: forced, result }).unwrap();
    assert_eq!(core.snapshot().phase, Phase::Idle);
    assert_eq!(run.emergency.job.active().unwrap(), 0);
}
fn handle_count() -> u32 {
    let mut count = 0; ok(unsafe { GetProcessHandleCount(GetCurrentProcess(), &mut count) }).unwrap(); count
}
#[test]
fn native_handles_are_released_after_repeated_cleanup() {
    // Warm up the harness before measuring handles, including watchdog threads.
    { let mut warm = Run::new("refuse"); warm.force(); }
    let before = handle_count();
    for _ in 0..4 { let mut run = Run::new("refuse"); run.start(); run.force(); }
    assert_eq!(handle_count(), before);
}

// Inherited handle values retain their value in a child. Duplicate that exact
// slot back and compare the underlying object: slot reuse alone is not leakage.
fn assert_not_inherited(process: &OwnedHandle, forbidden: HANDLE) {
    let mut copy = null_mut();
    if unsafe { DuplicateHandle(raw(process), forbidden, GetCurrentProcess(), &mut copy, 0, 0, DUPLICATE_SAME_ACCESS) } != 0 {
        let copy = own(copy).unwrap();
        assert_eq!(unsafe { CompareObjectHandles(raw(&copy), forbidden) }, 0, "private handle inherited");
    }
}
#[test]
fn handle_allow_list_excludes_job_parent_channels_and_unrelated_handles() {
    let sentinel = own(unsafe { CreateEventW(null(), 1, 0, null()) }).unwrap();
    ok(unsafe { SetHandleInformation(raw(&sentinel), HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT) }).unwrap();
    let mut run = Run::new("refuse"); run.start();
    let c = run.owned().control.lock().unwrap();
    let channel = c.channel.as_ref().unwrap();
    let forbidden = [raw(&c.job.0), raw(&channel.read), raw(&channel.write), raw(&sentinel)];
    for process in members(&c.job) {
        for handle in forbidden { assert_not_inherited(&process, handle); }
    }
    drop(c); run.force();
}
#[test]
fn supervisor_control_endpoints_are_absent_from_npm_and_all_descendants() {
    let run = RawRun::new(); run.acquire();
    let response = run.channel.as_ref().unwrap().exchange(Frame { kind: RUN, operation: 2, ..run.hello }, Instant::now() + HANDSHAKE).unwrap();
    assert_eq!(response.kind, LIVE); run.site.ready();
    for process in members(&run.job) {
        if unsafe { GetProcessId(raw(&process)) } == run.process.id { continue; }
        for (slot, probe) in run.child_slots.iter().zip(&run.child_probes) {
            let mut copy = null_mut();
            if unsafe { DuplicateHandle(raw(&process), *slot as HANDLE, GetCurrentProcess(), &mut copy, 0, 0, DUPLICATE_SAME_ACCESS) } != 0 {
                let copy = own(copy).unwrap();
                assert_eq!(unsafe { CompareObjectHandles(raw(&copy), raw(probe)) }, 0, "supervisor endpoint inherited");
            }
        }
    }
    run.job.kill().unwrap(); until(|| run.job.active().unwrap() == 0);
}
#[test]
fn private_console_and_targeted_break_preserve_foreign_console_group() {
    let mut foreign = Run::new("refuse"); foreign.start();
    let mut owned = Run::new("graceful"); owned.start();
    assert!(matches!(owned.terminate(Termination::Graceful, Duration::from_secs(3)), CleanupResult::Verified));
    assert!(owned.site.marker("break-")); assert!(!foreign.site.marker("break-"));
    assert!(foreign.owned().control.lock().unwrap().job.active().unwrap() > 1);
    foreign.force();
}
#[test]
fn control_eof_after_launch_does_not_depend_on_descendant_inheritance() {
    let mut run = Run::new("refuse"); run.start();
    {
        let mut c = run.owned().control.lock().unwrap();
        c.channel.take(); until(|| c.supervisor.exited().unwrap());
        assert!(c.job.active().unwrap() > 0);
    }
    run.force();
}

#[test]
fn abrupt_desktop_process_loss_closes_inner_job_handle() {
    for authorized in [false, true] {
        let site = Site::new("refuse"); let emergency = Emergency::new();
        // The test executable's one ignored helper owns the inner adapter. It
        // runs no Tauri code. All descendants additionally belong to emergency.
        std::env::set_var("ATELIER_DH01C_OWNER_SITE", &site.0);
        std::env::set_var("ATELIER_DH01C_OWNER_AUTH", if authorized { "1" } else { "0" });
        let owner = create_process(&std::env::current_exe().unwrap(), &[
            "--exact".into(), "lifecycle::windows::tests::desktop_owner_fixture".into(), "--ignored".into(), "--nocapture".into(),
        ], &[raw(&emergency.job.0)], &[]).unwrap();
        std::env::remove_var("ATELIER_DH01C_OWNER_SITE");
        std::env::remove_var("ATELIER_DH01C_OWNER_AUTH");
        until(|| site.0.join("owner-ready").exists());
        if authorized { site.ready(); } else { assert!(site.records().is_empty()); }
        let handles = members(&emergency.job);
        ok(unsafe { TerminateProcess(raw(&owner.handle), 71) }).unwrap();
        until(|| handles.iter().all(is_exited));
        assert_eq!(emergency.job.active().unwrap(), 0);
        if !authorized { assert!(site.records().is_empty()); }
    }
}
#[test]
#[ignore = "subprocess fixture; called only by abrupt_desktop_process_loss_closes_inner_job_handle"]
fn desktop_owner_fixture() {
    let site = Site(PathBuf::from(std::env::var_os("ATELIER_DH01C_OWNER_SITE").unwrap()));
    let mut core: Lifecycle<WindowsOwnership> = Lifecycle::default();
    let launch = ticket(&core.start(site.identity()).unwrap().1);
    let owned = match WindowsOwnership::acquire(&executable(), &site.identity(), launch, free_port()) {
        LaunchResult::Owned(owned) => owned, result => panic!("{result:?}"),
    };
    if std::env::var("ATELIER_DH01C_OWNER_AUTH").unwrap() == "1" {
        let ready = Ticket { operation: 2, ..launch };
        assert_eq!(owned.poll_readiness(ready, &AtomicBool::new(false)), ReadinessObservation::AwaitingSocketOwnerEvidence);
        site.ready();
    }
    std::fs::write(site.0.join("owner-ready"), b"ready").unwrap();
    std::thread::sleep(Duration::from_secs(20)); // independent emergency lifetime
}

// DH-01D: production actor/effect path, with an independent enclosing job.
fn http_site(mode: &str) -> Site {
    let site = Site::new("graceful");
    std::fs::create_dir(site.0.join("config")).unwrap();
    std::fs::write(site.0.join("config/site.yaml"), "name: disposable\n").unwrap();
    std::fs::write(site.0.join("package.json"), r#"{"private":true,"scripts":{"dev":"node lifecycle-http.cjs"}}"#).unwrap();
    std::fs::write(site.0.join("http-mode"), mode).unwrap();
    std::fs::write(site.0.join("lifecycle-http.cjs"), include_str!("../../../tests/fixtures/lifecycle_http.cjs")).unwrap();
    site
}
fn http_manager(site: &Site, port: u16, budget: Duration) -> (crate::lifecycle::manager::ManagerHandle, Arc<Emergency>) {
    let emergency = Arc::new(Emergency::new()); let enclosing = emergency.clone();
    let manager = crate::lifecycle::manager::spawn_with(port, budget, move |site, ticket| {
        match WindowsOwnership::spawn_in(&executable(), site, ticket, port, &[raw(&enclosing.job.0)]) {
            Ok(owned) => LaunchResult::Owned(owned), Err(e) => LaunchResult::NotLaunched(Failure::Spawn(e.to_string())),
        }
    }, |_| {});
    manager.select(site.0.clone()).unwrap(); (manager, emergency)
}
fn manager_op(manager: &crate::lifecycle::manager::ManagerHandle, op: crate::lifecycle::manager::Operation) -> crate::lifecycle::manager::Reply {
    let manager = manager.clone(); let (send, receive) = std::sync::mpsc::channel();
    std::thread::spawn(move || { let _ = send.send(manager.operation(op)); });
    receive.recv_timeout(Duration::from_secs(20)).expect("bounded manager operation; independent outer-job watchdog remains armed")
}
#[test]
fn production_manager_native_job_listener_http_stop_and_restart() {
    use crate::lifecycle::manager::Operation;
    let site = http_site("http"); let port = free_port(); let (manager, emergency) = http_manager(&site, port, Duration::from_secs(5));
    let foreign = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0)).unwrap();
    for _ in 0..3 {
        assert_eq!(manager_op(&manager, Operation::Start).unwrap().phase, "running");
        assert_eq!(std::fs::read_to_string(site.0.join("http-observed")).unwrap(), "/studio");
        assert_eq!(manager_op(&manager, Operation::Stop).unwrap().phase, "idle");
        until(|| emergency.job.active().unwrap() == 0);
        assert!(std::net::TcpStream::connect((std::net::Ipv4Addr::LOCALHOST, port)).is_err());
        assert!(std::net::TcpStream::connect(foreign.local_addr().unwrap()).is_ok());
    }
    manager_op(&manager, Operation::Shutdown).unwrap();
}
#[test]
fn production_manager_foreign_listener_is_rejected_and_preserved() {
    use crate::lifecycle::manager::Operation;
    let site = http_site("http"); let foreign = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0)).unwrap();
    let (manager, emergency) = http_manager(&site, foreign.local_addr().unwrap().port(), Duration::from_secs(3));
    assert!(manager_op(&manager, Operation::Start).unwrap_err().contains("PortConflict"));
    until(|| emergency.job.active().unwrap() == 0);
    assert!(std::net::TcpStream::connect(foreign.local_addr().unwrap()).is_ok());
    manager_op(&manager, Operation::Shutdown).unwrap();
}
#[test]
fn production_manager_tcp_without_http_times_out_and_cleans_job() {
    use crate::lifecycle::manager::Operation;
    let site = http_site("tcp-only"); let (manager, emergency) = http_manager(&site, free_port(), Duration::from_secs(3));
    assert!(manager_op(&manager, Operation::Start).unwrap_err().contains("ReadinessTimeout"));
    assert!(site.0.join("http-listening").exists(), "TCP-only fixture actually listened; pre-exec timeout is not HTTP evidence");
    until(|| emergency.job.active().unwrap() == 0); manager_op(&manager, Operation::Shutdown).unwrap();
}
#[test]
fn production_manager_exit_during_startup_cancels_wait_and_verifies_job_empty() {
    use crate::lifecycle::manager::Operation;
    let site = http_site("no-http"); let (manager, emergency) = http_manager(&site, free_port(), Duration::from_secs(90));
    let starter = manager.clone(); let starting = std::thread::spawn(move || manager_op(&starter, Operation::Start));
    until(|| manager_status(&manager).phase == "starting");
    assert_eq!(manager_op(&manager, Operation::Shutdown).unwrap().phase, "idle");
    assert!(starting.join().unwrap().is_err()); until(|| emergency.job.active().unwrap() == 0);
    assert!(manager_op(&manager, Operation::Start).is_err());
}
#[test]
fn production_manager_launcher_exit_and_listener_loss_cleanup_entire_job() {
    use crate::lifecycle::manager::Operation;
    for marker in ["exit-launcher", "close-listener"] {
        let site = http_site("http"); let (manager, emergency) = http_manager(&site, free_port(), Duration::from_secs(5));
        assert_eq!(manager_op(&manager, Operation::Start).unwrap().phase, "running");
        std::fs::write(site.0.join(marker), "").unwrap();
        until(|| manager_status(&manager).phase == "idle");
        assert!(manager_status(&manager).original_error.is_some());
        until(|| emergency.job.active().unwrap() == 0); manager_op(&manager, Operation::Shutdown).unwrap();
    }
}
fn manager_status(manager: &crate::lifecycle::manager::ManagerHandle) -> crate::lifecycle::manager::Status {
    let manager = manager.clone(); let (send, receive) = std::sync::mpsc::channel();
    std::thread::spawn(move || { let _ = send.send(manager.status()); });
    receive.recv_timeout(LIMIT).expect("bounded manager status").unwrap()
}
