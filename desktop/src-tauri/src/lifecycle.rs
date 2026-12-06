//! Deterministic lifecycle core used by the serialized production manager.
//!
//! One owner must serialize requests, completions and effect dispatch. Native I/O
//! runs outside transitions and reports tagged completions back to that owner.
//! See docs/architecture/desktop-lifecycle-core.md for the adapter contract.

use std::path::{Path, PathBuf};
use std::time::Duration;

pub const GRACEFUL_BUDGET: Duration = Duration::from_secs(5);
pub const FORCED_VERIFICATION_BUDGET: Duration = Duration::from_secs(5);

/// A trusted adapter supplies the result of OS filesystem canonicalization.
/// This type performs no I/O; lexical normalization alone is not canonicalization.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SiteIdentity(PathBuf);

impl SiteIdentity {
    pub fn from_canonical_path(path: PathBuf) -> Result<Self, &'static str> {
        if !path.is_absolute()
            || path
                .components()
                .any(|c| matches!(c, std::path::Component::ParentDir))
        {
            return Err("site identity requires an OS-canonicalized absolute path");
        }
        Ok(Self(path))
    }

    pub fn path(&self) -> &Path {
        &self.0
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Generation(u64);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Ticket {
    pub generation: Generation,
    operation: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    Idle,
    Starting,
    Running,
    Stopping,
    CleanupFailed,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Failure {
    Spawn(String),
    Startup(String),
    ReadinessTimeout,
    PortConflict,
    LauncherExited,
    Termination(String),
    Verification(String),
    OwnershipLost,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum StartupOutcome {
    Pending,
    Ready,
    Cancelled,
    Failed(Failure),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ShutdownOutcome {
    NotRequested,
    Pending,
    Verified,
    /// The launch adapter positively established that nothing was launched.
    NotLaunched,
    Failed(Failure),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ApplicationShutdown {
    NotRequested,
    Pending,
    Failed,
    Complete,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RunRecord {
    pub generation: Generation,
    pub site: SiteIdentity,
    pub phase: Phase,
    pub startup: StartupOutcome,
    pub shutdown: ShutdownOutcome,
    pub original_failure: Option<Failure>,
    /// Most recent cleanup failure, retained even after a successful retry.
    pub cleanup_failure: Option<Failure>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Snapshot {
    pub revision: u64,
    pub phase: Phase,
    pub application_shutdown: ApplicationShutdown,
    pub active: Option<RunRecord>,
    pub last_completed: Option<RunRecord>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Termination {
    Graceful,
    Forced,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Effect {
    Launch { ticket: Ticket, site: SiteIdentity },
    /// Interrupt launch work; it must still deliver exactly one LaunchFinished.
    CancelLaunch { ticket: Ticket },
    AwaitReadiness { ticket: Ticket },
    CancelReadiness { ticket: Ticket },
    /// Includes verification of the entire ownership boundary within the budget.
    Terminate {
        ticket: Ticket,
        mode: Termination,
        budget: Duration,
    },
}

/// No numeric process identity is accepted by the core. O is a native capability,
/// moved into the manager and never cloned or returned during an active run.
#[derive(Debug)]
pub enum LaunchResult<O> {
    Owned(O),
    /// Cancellation acknowledged with positive proof that nothing was launched.
    CancelledBeforeLaunch,
    /// Valid ONLY if no process/boundary was created, or its absence is proven.
    NotLaunched(Failure),
}

#[derive(Debug)]
pub enum CleanupResult {
    /// Positive proof that the whole boundary is empty and no launch is pending.
    Verified,
    Incomplete(Failure),
    OwnershipLost,
}

#[derive(Debug)]
pub enum Completion<O> {
    LaunchFinished {
        ticket: Ticket,
        result: LaunchResult<O>,
    },
    ReadinessFinished {
        ticket: Ticket,
        result: Result<(), Failure>,
    },
    CleanupFinished {
        ticket: Ticket,
        result: CleanupResult,
    },
    LauncherExited { generation: Generation },
    RunFailed { generation: Generation, failure: Failure },
    OwnershipLost { generation: Generation },
}

impl<O> Completion<O> {
    fn generation(&self) -> Generation {
        match self {
            Self::LaunchFinished { ticket, .. }
            | Self::ReadinessFinished { ticket, .. }
            | Self::CleanupFinished { ticket, .. } => ticket.generation,
            Self::LauncherExited { generation } | Self::RunFailed { generation, .. }
            | Self::OwnershipLost { generation } => *generation,
        }
    }
}

/// Rejected completions are returned intact, including any transferred handle.
/// The adapter must retain/resolve that handle; ignoring this result is unsafe.
#[must_use]
#[derive(Debug)]
pub struct RejectedCompletion<O>(pub Completion<O>);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StartDisposition {
    Started(Generation),
    Coalesced(Generation),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RequestError {
    ShuttingDown,
    ActiveRun { generation: Generation, phase: Phase },
    CleanupNotFailed,
    OwnershipLost,
}

#[derive(Debug)]
enum Ownership<O> {
    Pending,
    Held(O),
    /// Keep the reference for diagnosis; it no longer authorizes native actions.
    Lost(O),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Pending {
    None,
    Launch(Ticket),
    Readiness(Ticket),
    Cleanup(Ticket, Termination),
}

#[derive(Debug)]
struct Run<O> {
    record: RunRecord,
    ownership: Ownership<O>,
    pending: Pending,
    operation: u64,
    launcher_exited: bool,
}

impl<O> Run<O> {
    fn ticket(&mut self) -> Ticket {
        self.operation = self
            .operation
            .checked_add(1)
            .expect("operation counter exhausted");
        Ticket {
            generation: self.record.generation,
            operation: self.operation,
        }
    }

    fn fail(&mut self, failure: Failure) {
        self.record.original_failure.get_or_insert(failure.clone());
        if self.record.startup == StartupOutcome::Pending {
            self.record.startup = StartupOutcome::Failed(failure);
        }
    }

    fn terminate(&mut self, mode: Termination) -> Effect {
        let ticket = self.ticket();
        self.record.phase = Phase::Stopping;
        self.record.shutdown = ShutdownOutcome::Pending;
        self.pending = Pending::Cleanup(ticket, mode);
        Effect::Terminate {
            ticket,
            mode,
            budget: match mode {
                Termination::Graceful => GRACEFUL_BUDGET,
                Termination::Forced => FORCED_VERIFICATION_BUDGET,
            },
        }
    }

    fn cleanup_failed(&mut self, failure: Failure) {
        self.record.phase = Phase::CleanupFailed;
        self.record.shutdown = ShutdownOutcome::Failed(failure.clone());
        self.record.cleanup_failure = Some(failure);
        self.pending = Pending::None;
    }

    fn lose_ownership(&mut self) -> Vec<Effect> {
        self.fail(Failure::OwnershipLost);
        let effects = match self.pending {
            Pending::Readiness(ticket) => vec![Effect::CancelReadiness { ticket }],
            _ => vec![],
        };
        let old = std::mem::replace(&mut self.ownership, Ownership::Pending);
        self.ownership = match old {
            Ownership::Held(ownership) => Ownership::Lost(ownership),
            _ => unreachable!("only a held ownership capability can be lost"),
        };
        self.cleanup_failed(Failure::OwnershipLost);
        effects
    }
}

/// The production actor serializes transition access and effect dispatch.
/// Dropping this value is NOT a shutdown operation or proof of native cleanup.
#[derive(Debug)]
pub struct Lifecycle<O> {
    active: Option<Run<O>>,
    last_completed: Option<RunRecord>,
    generation: u64,
    revision: u64,
    closing: bool,
}

impl<O> Default for Lifecycle<O> {
    fn default() -> Self {
        Self {
            active: None,
            last_completed: None,
            generation: 0,
            revision: 0,
            closing: false,
        }
    }
}

impl<O> Lifecycle<O> {
    pub(crate) fn selection_changed(&mut self) { self.changed(); }

    pub fn snapshot(&self) -> Snapshot {
        let phase = self.active.as_ref().map_or(Phase::Idle, |run| run.record.phase);
        Snapshot {
            revision: self.revision,
            phase,
            application_shutdown: match (self.closing, phase) {
                (false, _) => ApplicationShutdown::NotRequested,
                (true, Phase::Idle) => ApplicationShutdown::Complete,
                (true, Phase::CleanupFailed) => ApplicationShutdown::Failed,
                (true, _) => ApplicationShutdown::Pending,
            },
            active: self.active.as_ref().map(|run| run.record.clone()),
            last_completed: self.last_completed.clone(),
        }
    }

    /// Borrow an intact capability only for the currently pending native effect.
    /// Lost capabilities remain retained internally and cannot be reconstructed.
    pub fn ownership_for(&self, ticket: Ticket) -> Option<&O> {
        let run = self.active.as_ref()?;
        let current = match run.pending {
            Pending::Readiness(current) | Pending::Cleanup(current, _) => current == ticket,
            _ => false,
        };
        match (&run.ownership, current) {
            (Ownership::Held(ownership), true) => Some(ownership),
            _ => None,
        }
    }

    pub fn start(
        &mut self,
        site: SiteIdentity,
    ) -> Result<(StartDisposition, Vec<Effect>), RequestError> {
        if self.closing {
            return Err(RequestError::ShuttingDown);
        }
        if let Some(run) = &self.active {
            if run.record.site == site
                && matches!(run.record.phase, Phase::Starting | Phase::Running)
            {
                return Ok((StartDisposition::Coalesced(run.record.generation), vec![]));
            }
            return Err(RequestError::ActiveRun {
                generation: run.record.generation,
                phase: run.record.phase,
            });
        }
        let generation = Generation(
            self.generation
                .checked_add(1)
                .expect("generation counter exhausted"),
        );
        let ticket = Ticket {
            generation,
            operation: 1,
        };
        self.changed();
        self.generation = generation.0;
        self.active = Some(Run {
            record: RunRecord {
                generation,
                site: site.clone(),
                phase: Phase::Starting,
                startup: StartupOutcome::Pending,
                shutdown: ShutdownOutcome::NotRequested,
                original_failure: None,
                cleanup_failure: None,
            },
            ownership: Ownership::Pending,
            pending: Pending::Launch(ticket),
            operation: 1,
            launcher_exited: false,
        });
        Ok((
            StartDisposition::Started(generation),
            vec![Effect::Launch { ticket, site }],
        ))
    }

    /// Repeated Stop is a no-op, including after failure. Retry is explicit.
    pub fn stop(&mut self) -> Vec<Effect> {
        if !self
            .active
            .as_ref()
            .is_some_and(|run| matches!(run.record.phase, Phase::Starting | Phase::Running))
        {
            return vec![];
        }
        self.changed();
        self.begin_stop()
    }

    pub fn shutdown(&mut self) -> Vec<Effect> {
        if self.closing {
            return vec![];
        }
        self.changed();
        self.closing = true;
        self.begin_stop()
    }

    pub fn retry_cleanup(&mut self) -> Result<Vec<Effect>, RequestError> {
        let run = self.active.as_ref().ok_or(RequestError::CleanupNotFailed)?;
        if run.record.phase != Phase::CleanupFailed {
            return Err(RequestError::CleanupNotFailed);
        }
        if !matches!(run.ownership, Ownership::Held(_)) {
            return Err(RequestError::OwnershipLost);
        }
        self.changed();
        Ok(vec![self
            .active
            .as_mut()
            .unwrap()
            .terminate(Termination::Graceful)])
    }

    pub fn complete(
        &mut self,
        completion: Completion<O>,
    ) -> Result<Vec<Effect>, RejectedCompletion<O>> {
        let Some(run) = self.active.as_ref() else {
            return Err(RejectedCompletion(completion));
        };
        let accepted = completion.generation() == run.record.generation
            && match &completion {
                Completion::LaunchFinished { ticket, .. } => {
                    run.pending == Pending::Launch(*ticket)
                }
                Completion::ReadinessFinished { ticket, .. } => {
                    run.pending == Pending::Readiness(*ticket)
                }
                Completion::CleanupFinished { ticket, .. } => {
                    matches!(run.pending, Pending::Cleanup(current, _) if current == *ticket)
                }
                Completion::LauncherExited { .. } => {
                    matches!(run.ownership, Ownership::Held(_)) && !run.launcher_exited
                }
                Completion::RunFailed { .. } => run.record.phase == Phase::Running,
                Completion::OwnershipLost { .. } => matches!(run.ownership, Ownership::Held(_)),
            };
        if !accepted {
            return Err(RejectedCompletion(completion));
        }
        self.changed();
        let run = self.active.as_mut().unwrap();
        let mut effects = vec![];
        match completion {
            Completion::LaunchFinished {
                result: LaunchResult::CancelledBeforeLaunch,
                ..
            } => {
                run.record.startup = StartupOutcome::Cancelled;
                self.finish(ShutdownOutcome::NotLaunched);
            }
            Completion::LaunchFinished {
                result: LaunchResult::NotLaunched(failure),
                ..
            } => {
                run.fail(failure);
                self.finish(ShutdownOutcome::NotLaunched);
            }
            Completion::LaunchFinished {
                result: LaunchResult::Owned(ownership),
                ..
            } => {
                run.ownership = Ownership::Held(ownership);
                if run.record.phase == Phase::Stopping {
                    effects.push(run.terminate(Termination::Graceful));
                } else {
                    let ticket = run.ticket();
                    run.pending = Pending::Readiness(ticket);
                    effects.push(Effect::AwaitReadiness { ticket });
                }
            }
            Completion::ReadinessFinished { result: Ok(()), .. } => {
                run.record.phase = Phase::Running;
                run.record.startup = StartupOutcome::Ready;
                run.pending = Pending::None;
            }
            Completion::OwnershipLost { .. }
            | Completion::RunFailed { failure: Failure::OwnershipLost, .. }
            | Completion::ReadinessFinished {
                result: Err(Failure::OwnershipLost),
                ..
            }
            | Completion::CleanupFinished {
                result: CleanupResult::OwnershipLost,
                ..
            }
            | Completion::CleanupFinished {
                result: CleanupResult::Incomplete(Failure::OwnershipLost),
                ..
            } => {
                effects = run.lose_ownership();
            }
            Completion::ReadinessFinished { result: Err(failure), .. } => {
                run.fail(failure);
                effects.push(run.terminate(Termination::Graceful));
            }
            Completion::CleanupFinished {
                result: CleanupResult::Verified,
                ..
            } => {
                self.finish(ShutdownOutcome::Verified);
            }
            Completion::CleanupFinished {
                result: CleanupResult::Incomplete(failure),
                ..
            } => {
                run.record.cleanup_failure = Some(failure.clone());
                if matches!(run.pending, Pending::Cleanup(_, Termination::Graceful)) {
                    effects.push(run.terminate(Termination::Forced));
                } else {
                    run.cleanup_failed(failure);
                }
            }
            Completion::RunFailed { failure, .. } => {
                run.fail(failure);
                effects = self.begin_stop();
            }
            Completion::LauncherExited { .. } => {
                run.launcher_exited = true;
                run.fail(Failure::LauncherExited);
                // Launcher exit says nothing about surviving owned descendants.
                if matches!(run.record.phase, Phase::Starting | Phase::Running) {
                    effects = self.begin_stop();
                }
            }
        }
        Ok(effects)
    }

    fn changed(&mut self) {
        // Never wrap an externally visible ordering identifier.
        self.revision = self
            .revision
            .checked_add(1)
            .expect("revision counter exhausted");
    }

    fn begin_stop(&mut self) -> Vec<Effect> {
        let Some(run) = self.active.as_mut() else {
            return vec![];
        };
        if !matches!(run.record.phase, Phase::Starting | Phase::Running) {
            return vec![];
        }
        if run.record.startup == StartupOutcome::Pending {
            run.record.startup = StartupOutcome::Cancelled;
        }
        run.record.phase = Phase::Stopping;
        run.record.shutdown = ShutdownOutcome::Pending;
        match run.pending {
            Pending::Launch(ticket) => vec![Effect::CancelLaunch { ticket }],
            Pending::Readiness(ticket) => vec![
                Effect::CancelReadiness { ticket },
                run.terminate(Termination::Graceful),
            ],
            _ => vec![run.terminate(Termination::Graceful)],
        }
    }

    fn finish(&mut self, shutdown: ShutdownOutcome) {
        // Called only for positive whole-boundary cleanup or proven non-launch.
        let mut run = self.active.take().unwrap();
        run.record.phase = Phase::Idle;
        run.record.shutdown = shutdown;
        self.last_completed = Some(run.record);
        // Ownership is released here, never merely on launcher exit or timeout.
    }
}

#[cfg(test)]
mod tests;

#[cfg(target_os = "linux")]
pub mod linux;

#[cfg(target_os = "windows")]
pub mod windows;

pub mod manager;
mod readiness;
