use super::*;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
static NEXT: AtomicUsize = AtomicUsize::new(0);
#[derive(Debug)]
struct Fake { cleanup_fails: Arc<AtomicBool>, terminations: Arc<AtomicUsize> }
impl Boundary for Fake {
    type Evidence = ();
    fn poll(&self, _: Ticket, _: &AtomicBool) -> Result<(), Failure> { Ok(()) }
    fn listener(&self, _: Ticket) -> Result<Option<()>, Failure> { Ok(None) }
    fn terminate(&self, _: Ticket, _: Termination, _: Duration) -> CleanupResult {
        self.terminations.fetch_add(1, Ordering::SeqCst);
        if self.cleanup_fails.load(Ordering::Acquire) { CleanupResult::Incomplete(Failure::Verification("injected".into())) }
        else { CleanupResult::Verified }
    }
}
struct Site(PathBuf);
impl Site {
    fn new() -> Self {
        let root = std::env::temp_dir().join(format!("dh01d-actor-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed)));
        std::fs::create_dir_all(root.join("config")).unwrap();
        std::fs::write(root.join("config/site.yaml"), "name: disposable\n").unwrap();
        Self(root.canonicalize().unwrap())
    }
    fn identity(&self) -> SiteIdentity { SiteIdentity::from_canonical_path(self.0.clone()).unwrap() }
}
impl Drop for Site { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }
fn reply() -> (Responder, mpsc::Receiver<Reply>) { mpsc::channel() }
fn ticket(effects: &[Effect]) -> Ticket {
    effects.iter().find_map(|e| match e {
        Effect::Launch { ticket, .. } | Effect::AwaitReadiness { ticket } | Effect::Terminate { ticket, .. } => Some(*ticket), _ => None,
    }).unwrap()
}
struct Harness { actor: Actor<Fake>, _site: Site, fails: Arc<AtomicBool>, terms: Arc<AtomicUsize> }
impl Harness {
    fn new() -> Self {
        let site = Site::new(); let (send, _) = mpsc::channel();
        Self { actor: Actor { core: Lifecycle::default(), selected: Some(site.identity()), no_clients: false, send,
            waiters: vec![], cancel: Some(Arc::new(AtomicBool::new(false))), port: 5173,
            startup_budget: Duration::from_secs(90), startup_deadline: None,
            launch: Arc::new(|_, _| unreachable!()), rejected: vec![] }, _site: site,
            fails: Arc::new(AtomicBool::new(false)), terms: Arc::new(AtomicUsize::new(0)) }
    }
    fn operation(&mut self, op: Operation) -> (Vec<Effect>, mpsc::Receiver<Reply>) {
        let (send, receive) = reply(); let effects = self.actor.receive(Message::Operation(op, send));
        self.actor.settle(); (effects, receive)
    }
    fn complete(&mut self, completion: Completion<Arc<Fake>>) -> Vec<Effect> {
        let effects = self.actor.receive(Message::Complete(completion)); self.actor.settle(); effects
    }
    fn starting(&mut self) -> (Ticket, mpsc::Receiver<Reply>) {
        let (effects, result) = self.operation(Operation::Start); let launch = ticket(&effects);
        let readiness = self.complete(Completion::LaunchFinished { ticket: launch,
            result: LaunchResult::Owned(Arc::new(Fake { cleanup_fails: self.fails.clone(), terminations: self.terms.clone() })) });
        (ticket(&readiness), result)
    }
    fn running(&mut self) -> Ticket {
        let (t, result) = self.starting(); self.complete(Completion::ReadinessFinished { ticket: t, result: Ok(()) });
        assert_eq!(result.try_recv().unwrap().unwrap().phase, "running"); t
    }
    fn failed_cleanup(&mut self) {
        let (effects, result) = self.operation(Operation::Stop);
        let effects = self.complete(Completion::CleanupFinished { ticket: ticket(&effects), result: CleanupResult::Incomplete(Failure::Termination("grace".into())) });
        self.complete(Completion::CleanupFinished { ticket: ticket(&effects), result: CleanupResult::Incomplete(Failure::Verification("force".into())) });
        assert!(result.try_recv().unwrap().is_err());
    }
}
#[test]
fn controller_and_tray_starts_coalesce_on_one_native_launch() {
    let mut h = Harness::new(); let (first, _) = h.operation(Operation::Start);
    let (tray, _) = h.operation(Operation::Start);
    assert_eq!(first.len(), 1); assert!(tray.is_empty()); assert_eq!(h.actor.core.snapshot().revision, 1);
}
#[test]
fn stop_cancels_pending_readiness_and_stale_ready_cannot_win() {
    let mut h = Harness::new(); let (readiness, started) = h.starting();
    let (effects, stopped) = h.operation(Operation::Stop);
    assert!(matches!(effects[0], Effect::CancelReadiness { .. }));
    // Execute cancellation only; fake termination completions are injected below.
    h.actor.dispatch(vec![effects[0].clone()]);
    assert!(h.actor.cancel.as_ref().unwrap().load(Ordering::Acquire));
    let rev = h.actor.status().revision;
    h.complete(Completion::ReadinessFinished { ticket: readiness, result: Ok(()) });
    assert_eq!(h.actor.status().revision, rev); assert_eq!(h.actor.status().phase, "stopping");
    h.complete(Completion::CleanupFinished { ticket: ticket(&effects), result: CleanupResult::Verified });
    assert!(started.try_recv().unwrap().is_err()); assert_eq!(stopped.try_recv().unwrap().unwrap().phase, "idle");
}
#[test]
fn launcher_exit_and_listener_replacement_use_normal_owned_cleanup() {
    for failure in [Failure::LauncherExited, Failure::PortConflict] {
        let mut h = Harness::new(); let t = h.running();
        let effects = h.complete(Completion::RunFailed { generation: t.generation, failure: failure.clone() });
        assert!(matches!(effects[0], Effect::Terminate { .. }));
        assert!(h.actor.status().original_error.unwrap().contains(&format!("{failure:?}")));
    }
}
#[test]
fn cleanup_failure_retains_boundary_and_explicit_retry_uses_same_capability() {
    let mut h = Harness::new(); h.running(); h.failed_cleanup();
    let generation = h.actor.status().generation;
    let (repeat, result) = h.operation(Operation::Stop); assert!(repeat.is_empty()); assert!(result.try_recv().unwrap().is_err());
    let (effects, retried) = h.operation(Operation::RetryCleanup);
    assert!(h.actor.core.ownership_for(ticket(&effects)).is_some());
    h.complete(Completion::CleanupFinished { ticket: ticket(&effects), result: CleanupResult::Verified });
    let status = retried.try_recv().unwrap().unwrap(); assert_eq!(status.phase, "idle"); assert_eq!(status.generation, generation);
    assert!(status.cleanup_error.is_some(), "prior evidence survives successful retry");
}
#[test]
fn failed_cleanup_blocks_site_replacement_and_start() {
    let mut h = Harness::new(); h.running(); h.failed_cleanup();
    let original = h.actor.status().site_path;
    let replacement = Site::new(); let (send, receive) = reply();
    assert!(h.actor.receive(Message::Select(replacement.0.clone(), Box::new(|_| Ok(())), send)).is_empty()); h.actor.settle();
    assert!(receive.try_recv().unwrap().is_err()); assert_eq!(h.actor.status().site_path, original);
    assert!(h.operation(Operation::Start).1.try_recv().unwrap().is_err());
}
#[test]
fn site_replacement_waits_for_verified_cleanup_and_rejects_overlapping_start() {
    let mut h = Harness::new(); h.running(); let before = h.actor.status();
    let replacement = Site::new(); let (send, receive) = reply();
    let effects = h.actor.receive(Message::Select(replacement.0.clone(), Box::new(|_| Ok(())), send)); h.actor.settle();
    assert_eq!(h.actor.status().site_path, before.site_path); assert!(receive.try_recv().is_err());
    assert!(h.operation(Operation::Start).1.try_recv().unwrap().is_err());
    h.complete(Completion::CleanupFinished { ticket: ticket(&effects), result: CleanupResult::Verified });
    let after = receive.try_recv().unwrap().unwrap(); assert_eq!(after.site_path, Some(replacement.0.to_string_lossy().into())); assert!(after.revision > before.revision);
}
#[test]
fn exit_during_launch_waits_for_acquisition_then_owned_cleanup() {
    let mut h = Harness::new(); let (launch, _) = h.operation(Operation::Start);
    let (cancel, shutdown) = h.operation(Operation::Shutdown); assert!(matches!(cancel[0], Effect::CancelLaunch { .. }));
    assert!(h.actor.status().closing); assert!(shutdown.try_recv().is_err());
    assert!(h.operation(Operation::Start).1.try_recv().unwrap().is_err());
    let effects = h.complete(Completion::LaunchFinished { ticket: ticket(&launch), result: LaunchResult::Owned(Arc::new(Fake { cleanup_fails: h.fails.clone(), terminations: h.terms.clone() })) });
    assert!(matches!(effects[0], Effect::Terminate { .. }));
    h.complete(Completion::CleanupFinished { ticket: ticket(&effects), result: CleanupResult::Verified });
    assert_eq!(shutdown.try_recv().unwrap().unwrap().phase, "idle");
}
#[test]
fn exit_failure_remains_visible_and_retry_does_not_reopen_start_authority() {
    let mut h = Harness::new(); h.running(); h.failed_cleanup();
    let (_, exit) = h.operation(Operation::Shutdown); assert!(exit.try_recv().unwrap().unwrap_err().contains("unverified"));
    let (retry, _) = h.operation(Operation::RetryCleanup);
    h.complete(Completion::CleanupFinished { ticket: ticket(&retry), result: CleanupResult::Verified });
    assert!(h.actor.status().closing); assert!(h.operation(Operation::Start).1.try_recv().unwrap().is_err());
    assert!(h.operation(Operation::Shutdown).1.try_recv().unwrap().is_ok());
}
#[test]
fn readiness_timeout_preserves_original_failure_after_verified_cleanup() {
    let mut h = Harness::new(); let (readiness, start) = h.starting();
    let effects = h.complete(Completion::ReadinessFinished { ticket: readiness, result: Err(Failure::ReadinessTimeout) });
    h.complete(Completion::CleanupFinished { ticket: ticket(&effects), result: CleanupResult::Verified });
    assert!(start.try_recv().unwrap().unwrap_err().contains("ReadinessTimeout")); assert_eq!(h.actor.status().phase, "idle");
}
#[test]
fn shutdown_cancels_pending_replacement() {
    let mut h = Harness::new(); h.running(); let site = Site::new(); let (send, receive) = reply();
    let effects = h.actor.receive(Message::Select(site.0.clone(), Box::new(|_| Ok(())), send));
    let (_, shutdown) = h.operation(Operation::Shutdown);
    h.complete(Completion::CleanupFinished { ticket: ticket(&effects), result: CleanupResult::Verified });
    assert!(receive.try_recv().unwrap().is_err()); assert!(shutdown.try_recv().unwrap().is_ok());
}
#[test]
fn threaded_actor_dispatches_acquisition_timeout_and_cleanup_without_blocking_status() {
    let site = Site::new(); let terms = Arc::new(AtomicUsize::new(0)); let called = terms.clone();
    let events = Arc::new(Mutex::new(Vec::new())); let published = events.clone();
    let manager = spawn_with(5173, Duration::from_millis(30), move |_, _| LaunchResult::Owned(Fake {
        cleanup_fails: Arc::new(AtomicBool::new(false)), terminations: called.clone(),
    }), move |s| published.lock().unwrap().push(s.phase));
    manager.select(site.0.clone()).unwrap(); let start_handle = manager.clone();
    let start = std::thread::spawn(move || start_handle.operation(Operation::Start));
    let deadline = Instant::now() + Duration::from_secs(2);
    while !events.lock().unwrap().contains(&"starting") { assert!(Instant::now() < deadline); std::thread::yield_now(); }
    let status = manager.status().unwrap(); assert!(matches!(status.phase, "starting" | "stopping" | "idle"));
    assert!(start.join().unwrap().unwrap_err().contains("ReadinessTimeout"));
    assert_eq!(terms.load(Ordering::Acquire), 1); assert_eq!(manager.status().unwrap().phase, "idle");
    manager.operation(Operation::Shutdown).unwrap();
}
#[test]
fn threaded_actor_stop_and_tray_shutdown_cancel_startup() {
    let site = Site::new(); let terms = Arc::new(AtomicUsize::new(0)); let called = terms.clone();
    let manager = spawn_with(5173, Duration::from_secs(90), move |_, _| LaunchResult::Owned(Fake {
        cleanup_fails: Arc::new(AtomicBool::new(false)), terminations: called.clone(),
    }), |_| {});
    manager.select(site.0.clone()).unwrap(); let starter = manager.clone();
    let start = std::thread::spawn(move || starter.operation(Operation::Start));
    let end = Instant::now() + Duration::from_secs(2);
    while manager.status().unwrap().phase == "idle" { assert!(Instant::now() < end); std::thread::yield_now(); }
    let stop = manager.clone(); let stopping = std::thread::spawn(move || stop.operation(Operation::Stop));
    assert_eq!(manager.begin_shutdown().recv_timeout(Duration::from_secs(2)).unwrap().unwrap().phase, "idle");
    assert!(start.join().unwrap().is_err()); assert_eq!(stopping.join().unwrap().unwrap().phase, "idle");
    assert!(terms.load(Ordering::Acquire) <= 1); assert!(manager.operation(Operation::Start).is_err());
}
#[test]
fn threaded_cleanup_failure_and_retry_use_native_workers_and_same_generation() {
    let site = Site::new(); let fails = Arc::new(AtomicBool::new(true)); let fail_worker = fails.clone();
    let terms = Arc::new(AtomicUsize::new(0)); let called = terms.clone();
    let manager = spawn_with(5173, Duration::from_millis(30), move |_, _| LaunchResult::Owned(Fake {
        cleanup_fails: fail_worker.clone(), terminations: called.clone(),
    }), |_| {});
    manager.select(site.0.clone()).unwrap();
    assert!(manager.operation(Operation::Start).unwrap_err().contains("unverified"));
    let failed = manager.status().unwrap(); assert_eq!(failed.phase, "cleanup_failed"); assert_eq!(terms.load(Ordering::Acquire), 2);
    assert!(manager.select(Site::new().0.clone()).is_err());
    fails.store(false, Ordering::Release);
    let retried = manager.operation(Operation::RetryCleanup).unwrap(); assert_eq!(retried.phase, "idle");
    assert_eq!(retried.generation, failed.generation); assert_eq!(terms.load(Ordering::Acquire), 3);
    manager.operation(Operation::Shutdown).unwrap();
}
#[test]
fn unexpected_stale_ownership_is_retained_and_never_reported_as_idle_success() {
    let mut h = Harness::new(); let stale = h.running();
    let (effects, stopped) = h.operation(Operation::Stop);
    h.complete(Completion::CleanupFinished { ticket: ticket(&effects), result: CleanupResult::Verified });
    assert!(stopped.try_recv().unwrap().is_ok());
    let retained = Arc::new(Fake { cleanup_fails: h.fails.clone(), terminations: h.terms.clone() });
    h.complete(Completion::LaunchFinished { ticket: stale, result: LaunchResult::Owned(retained.clone()) });
    assert_eq!(Arc::strong_count(&retained), 2);
    assert_eq!(h.actor.status().phase, "cleanup_failed");
    assert!(h.operation(Operation::Stop).1.try_recv().unwrap().is_err());
    assert!(h.operation(Operation::Shutdown).1.try_recv().unwrap().is_err());
    assert!(h.operation(Operation::Start).1.try_recv().unwrap().is_err());
}
#[test]
fn preference_write_stays_after_cleanup_and_before_selection_without_transactional_changes() {
    let mut h = Harness::new(); h.running(); let before = h.actor.status().site_path;
    let replacement = Site::new(); let written = Arc::new(AtomicBool::new(false)); let recorded = written.clone();
    let (send, receive) = reply();
    let effects = h.actor.receive(Message::Select(replacement.0.clone(), Box::new(move |_| {
        recorded.store(true, Ordering::Release); Err("injected preference write failure".into())
    }), send)); h.actor.settle();
    assert!(!written.load(Ordering::Acquire));
    h.complete(Completion::CleanupFinished { ticket: ticket(&effects), result: CleanupResult::Verified });
    assert!(written.load(Ordering::Acquire)); assert!(receive.try_recv().unwrap().is_err());
    assert_eq!(h.actor.status().site_path, before); assert_eq!(h.actor.status().phase, "idle");
}
