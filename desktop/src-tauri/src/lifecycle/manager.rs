//! One serialized owner for commands, selection, native completions and exit.
//! All native I/O runs on workers. A command waits on a reply, never a manager
//! mutex; cancellation is an atomic flag set by this actor before cleanup.
use super::readiness::{self, Boundary};
use super::*;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::{atomic::{AtomicBool, Ordering}, mpsc, Arc};
use std::time::{Duration, Instant};

#[derive(Clone, Debug, Serialize)]
pub struct Status {
    pub revision: u64,
    pub generation: Option<u64>,
    pub phase: &'static str,
    pub site_path: Option<String>,
    pub site_valid: bool,
    pub server_running: bool,
    pub closing: bool,
    pub original_error: Option<String>,
    pub cleanup_error: Option<String>,
    pub studio_url: String,
    pub preview_url: String,
}
pub type Reply = Result<Status, String>;
type Responder = mpsc::Sender<Reply>;
type PersistSelection = Box<dyn FnOnce(&Path) -> Result<(), String> + Send>;
#[derive(Clone, Copy, Debug)]
pub enum Operation { Start, Stop, RetryCleanup, Shutdown }
enum Message<B> {
    Operation(Operation, Responder),
    Select(PathBuf, PersistSelection, Responder),
    Status(Responder),
    ClientGone,
    Complete(Completion<Arc<B>>),
}
/// A clone is only a request endpoint. It contains no lifecycle/ownership state.
#[derive(Clone)]
pub struct ManagerHandle { send: Arc<dyn Fn(Command) + Send + Sync> }
struct Endpoint<B> { send: mpsc::Sender<Message<B>> }
impl<B> Drop for Endpoint<B> { fn drop(&mut self) { let _ = self.send.send(Message::ClientGone); } }
enum Command { Operation(Operation, Responder), Select(PathBuf, PersistSelection, Responder), Status(Responder) }
impl ManagerHandle {
    pub fn begin_shutdown(&self) -> mpsc::Receiver<Reply> {
        let (send, receive) = mpsc::channel();
        (self.send)(Command::Operation(Operation::Shutdown, send));
        receive
    }
    fn request(&self, command: impl FnOnce(Responder) -> Command) -> Reply {
        let (send, receive) = mpsc::channel();
        (self.send)(command(send));
        receive.recv().map_err(|_| "Lifecycle manager unavailable; cleanup is unverified. Keep Desktop open.".to_string())?
    }
    pub fn operation(&self, operation: Operation) -> Reply { self.request(|reply| Command::Operation(operation, reply)) }
    pub fn select(&self, path: PathBuf) -> Reply { self.select_with_persistence(path, |_| Ok(())) }
    pub fn select_with_persistence(&self, path: PathBuf, persist: impl FnOnce(&Path) -> Result<(), String> + Send + 'static) -> Reply {
        self.request(|reply| Command::Select(path, Box::new(persist), reply))
    }
    pub fn status(&self) -> Reply { self.request(Command::Status) }
}
#[cfg(target_os = "linux")]
type Native = super::linux::LinuxOwnership;
#[cfg(target_os = "windows")]
type Native = super::windows::WindowsOwnership;
#[cfg(not(any(target_os = "linux", target_os = "windows")))]
#[derive(Debug)]
struct Native;
#[cfg(not(any(target_os = "linux", target_os = "windows")))]
impl Boundary for Native {
    type Evidence = ();
    fn poll(&self, _: Ticket, _: &AtomicBool) -> Result<(), Failure> { Err(unsupported()) }
    fn listener(&self, _: Ticket) -> Result<Option<()>, Failure> { Err(unsupported()) }
    fn terminate(&self, _: Ticket, _: Termination, _: Duration) -> CleanupResult { CleanupResult::OwnershipLost }
}
#[cfg(not(any(target_os = "linux", target_os = "windows")))]
fn unsupported() -> Failure {
    Failure::Spawn("Native server containment is unavailable on this operating system. macOS containment is unresolved; use the documented standalone local Studio launcher instead.".into())
}

/// The executable and fixed endpoint are trusted application configuration.
/// Tests use disposable sites/ports and the same actor/native effect path.
pub fn spawn(executable: PathBuf, port: u16, startup_budget: Duration, publish: impl Fn(Status) + Send + 'static) -> ManagerHandle {
    spawn_with(port, startup_budget, move |site, ticket| {
        #[cfg(any(target_os = "linux", target_os = "windows"))]
        { Native::acquire(&executable, site, ticket, port) }
        #[cfg(not(any(target_os = "linux", target_os = "windows")))]
        { let _ = (&executable, site, ticket); LaunchResult::NotLaunched(unsupported()) }
    }, publish)
}

enum Waiter {
    Start(Generation, Responder),
    Stop(Responder),
    Select(SiteIdentity, PersistSelection, Responder),
    Shutdown(Responder),
}
struct Actor<B: Boundary> {
    core: Lifecycle<Arc<B>>,
    selected: Option<SiteIdentity>,
    no_clients: bool,
    send: mpsc::Sender<Message<B>>,
    waiters: Vec<Waiter>,
    cancel: Option<Arc<AtomicBool>>,
    port: u16,
    startup_budget: Duration,
    startup_deadline: Option<Instant>,
    launch: Arc<dyn Fn(&SiteIdentity, Ticket) -> LaunchResult<B> + Send + Sync>,
    // Defensive retention of impossible duplicate launch completions. No native
    // capability is ever discarded on rejection. Such an internal fault blocks
    // starts, replacement and exit; it cannot grant authority to another run.
    rejected: Vec<Completion<Arc<B>>>,
}
pub(super) fn spawn_with<B: Boundary>(port: u16, startup_budget: Duration,
    launch: impl Fn(&SiteIdentity, Ticket) -> LaunchResult<B> + Send + Sync + 'static,
    publish: impl Fn(Status) + Send + 'static) -> ManagerHandle {
    let (send, receive) = mpsc::channel();
    let endpoint = Endpoint { send: send.clone() };
    let handle = ManagerHandle { send: Arc::new(move |command| {
        let message = match command {
            Command::Operation(op, reply) => Message::Operation(op, reply),
            Command::Select(path, persist, reply) => Message::Select(path, persist, reply),
            Command::Status(reply) => Message::Status(reply),
        };
        let _ = endpoint.send.send(message);
    }) };
    std::thread::spawn(move || {
        let mut actor = Actor { core: Lifecycle::default(), selected: None, no_clients: false, send,
            waiters: vec![], cancel: None, port, startup_budget, startup_deadline: None, launch: Arc::new(launch), rejected: vec![] };
        while let Ok(message) = receive.recv() {
            let effects = actor.receive(message);
            actor.dispatch(effects);
            actor.settle();
            publish(actor.status());
            if actor.no_clients && actor.core.snapshot().phase == Phase::Idle && actor.rejected.is_empty() { break; }
        }
    });
    handle
}
impl<B: Boundary> Actor<B> {
    fn status(&self) -> Status {
        let snapshot = self.core.snapshot();
        let record = snapshot.active.as_ref().or(snapshot.last_completed.as_ref());
        let phase = match snapshot.phase {
            Phase::Idle => "idle", Phase::Starting => "starting", Phase::Running => "running",
            Phase::Stopping => "stopping", Phase::CleanupFailed => "cleanup_failed",
        };
        let fault = !self.rejected.is_empty();
        Status {
            revision: snapshot.revision,
            generation: record.map(|r| r.generation.0), phase: if fault { "cleanup_failed" } else { phase },
            site_path: self.selected.as_ref().map(|s| s.path().to_string_lossy().into_owned()),
            site_valid: self.selected.as_ref().is_some_and(|s| s.path().join("config/site.yaml").is_file()),
            server_running: !fault && snapshot.phase == Phase::Running,
            closing: snapshot.application_shutdown != ApplicationShutdown::NotRequested,
            original_error: record.and_then(|r| r.original_failure.as_ref()).map(|e| format!("{e:?}")),
            cleanup_error: if fault { Some("Internal duplicate ownership completion; authority retained, exit blocked. Keep Desktop open for diagnosis.".into()) }
                else { record.and_then(|r| r.cleanup_failure.as_ref()).map(|e| format!("{e:?}")) },
            studio_url: format!("http://127.0.0.1:{}/studio", self.port),
            preview_url: format!("http://127.0.0.1:{}/", self.port),
        }
    }
    fn receive(&mut self, message: Message<B>) -> Vec<Effect> {
        match message {
            Message::ClientGone => { self.no_clients = true; return self.core.shutdown(); }
            Message::Status(reply) => { let _ = reply.send(Ok(self.status())); }
            Message::Complete(completion) => match self.core.complete(completion) {
                Ok(effects) => return effects,
                Err(RejectedCompletion(completion @ Completion::LaunchFinished { result: LaunchResult::Owned(_), .. })) => {
                    self.rejected.push(completion);
                    self.core.selection_changed(); // advance the same status revision for the internal fault
                }
                Err(_) => {} // cancelled readiness/monitor results never carry ownership
            },
            Message::Select(path, persist, reply) => {
                if self.status().closing || self.waiters.iter().any(|w| matches!(w, Waiter::Select(..))) || !self.rejected.is_empty() {
                    let _ = reply.send(Err("Site replacement unavailable while closing or another replacement is pending.".into()));
                    return vec![];
                }
                let site = path.canonicalize().map_err(|e| e.to_string()).and_then(|path| SiteIdentity::from_canonical_path(path).map_err(str::to_string));
                match site {
                    Ok(site) if site.path().join("config/site.yaml").is_file() => {
                        if self.selected.as_ref() == Some(&site) {
                            let result = persist(site.path()).map(|_| self.status());
                            let _ = reply.send(result);
                        }
                        else { self.waiters.push(Waiter::Select(site, persist, reply)); return self.core.stop(); }
                    }
                    _ => { let _ = reply.send(Err("This folder is not an Atelier-Kit site (missing config/site.yaml).".into())); }
                }
            }
            Message::Operation(operation, reply) => {
                if !self.rejected.is_empty() {
                    let _ = reply.send(Err("Internal lifecycle completion error; native ownership retained. Cleanup is unverified; keep Desktop open.".into()));
                    return vec![];
                }
                match operation {
                    Operation::Start => {
                        if self.waiters.iter().any(|w| matches!(w, Waiter::Select(..))) {
                            let _ = reply.send(Err("Site replacement is pending; wait for verified cleanup.".into()));
                        } else if let Some(site) = self.selected.clone() {
                            if !site.path().join("config/site.yaml").is_file() {
                                let _ = reply.send(Err("config/site.yaml not found in the selected folder.".into()));
                                return vec![];
                            }
                            match self.core.start(site) {
                                Ok((StartDisposition::Started(g) | StartDisposition::Coalesced(g), effects)) => {
                                    self.waiters.push(Waiter::Start(g, reply)); return effects;
                                }
                                Err(error) => { let _ = reply.send(Err(format!("Cannot start Studio: {error:?}. Stop or retry cleanup first."))); }
                            }
                        } else { let _ = reply.send(Err("Choose a site folder first.".into())); }
                    }
                    Operation::Stop => { self.waiters.push(Waiter::Stop(reply)); return self.core.stop(); }
                    Operation::RetryCleanup => match self.core.retry_cleanup() {
                        Ok(effects) => { self.waiters.push(Waiter::Stop(reply)); return effects; }
                        Err(error) => { let _ = reply.send(Err(format!("Cannot retry owned cleanup: {error:?}"))); }
                    }
                    Operation::Shutdown => { self.waiters.push(Waiter::Shutdown(reply)); return self.core.shutdown(); }
                }
            }
        }
        vec![]
    }
    fn dispatch(&mut self, effects: Vec<Effect>) {
        for effect in effects {
            match effect {
                Effect::CancelLaunch { .. } | Effect::CancelReadiness { .. } => {
                    if let Some(cancel) = &self.cancel { cancel.store(true, Ordering::Release); }
                }
                Effect::Launch { ticket, site } => {
                    let cancel = Arc::new(AtomicBool::new(false));
                    self.cancel = Some(cancel.clone());
                    self.startup_deadline = Some(Instant::now() + self.startup_budget);
                    let launch = self.launch.clone(); let send = self.send.clone();
                    std::thread::spawn(move || {
                        let result = if cancel.load(Ordering::Acquire) { LaunchResult::CancelledBeforeLaunch }
                            else { match launch(&site, ticket) {
                                LaunchResult::Owned(owned) => LaunchResult::Owned(Arc::new(owned)),
                                LaunchResult::NotLaunched(e) => LaunchResult::NotLaunched(e),
                                LaunchResult::CancelledBeforeLaunch => LaunchResult::CancelledBeforeLaunch,
                            } };
                        // Actor remains alive through every outstanding launch;
                        // no selection/stop/exit can retire a pending launch.
                        let _ = send.send(Message::Complete(Completion::LaunchFinished { ticket, result }));
                    });
                }
                Effect::AwaitReadiness { ticket } => {
                    let Some(owned) = self.core.ownership_for(ticket).cloned() else { continue; };
                    let cancel = self.cancel.as_ref().unwrap().clone();
                    let send = self.send.clone(); let port = self.port;
                    let deadline = self.startup_deadline.expect("accepted launch deadline");
                    std::thread::spawn(move || {
                        let mut ready = false;
                        loop {
                            if cancel.load(Ordering::Acquire) { return; }
                            if !ready && Instant::now() >= deadline {
                                let _ = send.send(Message::Complete(Completion::ReadinessFinished { ticket, result: Err(Failure::ReadinessTimeout) }));
                                return;
                            }
                            let observation = readiness::observe(owned.as_ref(), ticket, &cancel, port);
                            if cancel.load(Ordering::Acquire) { return; }
                            let failure = match observation {
                                Ok(true) if !ready => {
                                    if Instant::now() >= deadline { Some(Failure::ReadinessTimeout) }
                                    else {
                                        ready = true;
                                        let _ = send.send(Message::Complete(Completion::ReadinessFinished { ticket, result: Ok(()) }));
                                        None
                                    }
                                }
                                Ok(true) => None,
                                Ok(false) if ready => Some(Failure::Verification("owned listener/HTTP endpoint disappeared; cleanup required".into())),
                                Ok(false) if Instant::now() >= deadline => Some(Failure::ReadinessTimeout),
                                Ok(false) => None,
                                Err(error) => Some(error),
                            };
                            if let Some(failure) = failure {
                                let completion = if ready { Completion::RunFailed { generation: ticket.generation, failure } }
                                    else { Completion::ReadinessFinished { ticket, result: Err(failure) } };
                                let _ = send.send(Message::Complete(completion)); return;
                            }
                            // Short cancellable ticks, including while monitoring Running.
                            for _ in 0..10 {
                                if cancel.load(Ordering::Acquire) { return; }
                                std::thread::sleep(Duration::from_millis(25));
                            }
                        }
                    });
                }
                Effect::Terminate { ticket, mode, budget } => {
                    if let Some(cancel) = &self.cancel { cancel.store(true, Ordering::Release); }
                    let Some(owned) = self.core.ownership_for(ticket).cloned() else { continue; };
                    let send = self.send.clone();
                    std::thread::spawn(move || {
                        let result = owned.terminate(ticket, mode, budget);
                        let _ = send.send(Message::Complete(Completion::CleanupFinished { ticket, result }));
                    });
                }
            }
        }
    }
    fn settle(&mut self) {
        let snapshot = self.core.snapshot();
        let settled = matches!(snapshot.phase, Phase::Idle | Phase::CleanupFailed);
        if !self.rejected.is_empty() {
            for waiter in self.waiters.drain(..) {
                let (Waiter::Start(_, reply) | Waiter::Stop(reply) | Waiter::Select(_, _, reply) | Waiter::Shutdown(reply)) = waiter;
                let _ = reply.send(Err("Internal lifecycle error; ownership retained and cleanup unverified. Keep Desktop open.".into()));
            }
            return;
        }
        let waiters = std::mem::take(&mut self.waiters);
        for waiter in waiters {
            let failure = || format!("Owned cleanup is unverified: {}. Keep Desktop open and use Retry cleanup. Site replacement and exit are blocked.",
                self.status().cleanup_error.unwrap_or_else(|| "ownership unavailable".into()));
            match waiter {
                Waiter::Start(g, reply) => {
                    if snapshot.active.as_ref().is_some_and(|r| r.generation == g && r.phase == Phase::Running) {
                        let _ = reply.send(Ok(self.status()));
                    } else if settled {
                        let _ = reply.send(Err(if snapshot.phase == Phase::CleanupFailed { failure() }
                            else { self.status().original_error.unwrap_or_else(|| "Studio startup cancelled; owned cleanup verified.".into()) }));
                    } else { self.waiters.push(Waiter::Start(g, reply)); }
                }
                Waiter::Stop(reply) | Waiter::Shutdown(reply) if settled => {
                    let _ = reply.send(if snapshot.phase == Phase::Idle { Ok(self.status()) } else { Err(failure()) });
                }
                Waiter::Select(site, persist, reply) if settled => {
                    if snapshot.phase == Phase::CleanupFailed { let _ = reply.send(Err(failure())); }
                    else if self.status().closing { let _ = reply.send(Err("Application shutdown began; site replacement cancelled.".into())); }
                    else {
                        // Preserve the existing cleanup -> preference write ->
                        // selection ordering; full transactional rollback is DH-03.
                        match persist(site.path()) {
                            Ok(()) => { self.selected = Some(site); self.core.selection_changed(); let _ = reply.send(Ok(self.status())); }
                            Err(error) => { let _ = reply.send(Err(error)); }
                        }
                    }
                }
                waiter => self.waiters.push(waiter),
            }
        }
    }
}

#[cfg(test)]
mod tests;
