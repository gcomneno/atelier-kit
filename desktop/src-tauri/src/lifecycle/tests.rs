use super::*;
use std::cell::Cell;
use std::rc::Rc;

/// A non-Clone capability. The counter detects accidental release of authority.
#[derive(Debug)]
struct FakeOwnership(Rc<Cell<usize>>);

impl Drop for FakeOwnership {
    fn drop(&mut self) {
        self.0.set(self.0.get() + 1);
    }
}

#[derive(Default)]
struct Harness {
    manager: Lifecycle<FakeOwnership>,
    released: Rc<Cell<usize>>,
}

fn site(name: &str) -> SiteIdentity {
    // Synthetic OS-canonical identities; no filesystem or network access.
    let root = if cfg!(windows) { "C:\\sites" } else { "/sites" };
    SiteIdentity::from_canonical_path(PathBuf::from(root).join(name)).unwrap()
}

fn ticket(effects: &[Effect]) -> Ticket {
    match effects.last().unwrap() {
        Effect::Launch { ticket, .. }
        | Effect::AwaitReadiness { ticket }
        | Effect::Terminate { ticket, .. } => *ticket,
        other => panic!("expected native operation, got {other:?}"),
    }
}

impl Harness {
    fn start(&mut self, name: &str) -> Ticket {
        let (disposition, effects) = self.manager.start(site(name)).unwrap();
        let ticket = ticket(&effects);
        assert_eq!(disposition, StartDisposition::Started(ticket.generation));
        assert_eq!(effects, vec![Effect::Launch { ticket, site: site(name) }]);
        ticket
    }

    fn owned(&mut self, launch: Ticket) -> Vec<Effect> {
        self.manager.complete(Completion::LaunchFinished {
            ticket: launch,
            result: LaunchResult::Owned(FakeOwnership(self.released.clone())),
        }).unwrap()
    }

    fn starting(&mut self) -> Ticket {
        let launch = self.start("a");
        ticket(&self.owned(launch))
    }

    fn ready(&mut self, readiness: Ticket) {
        assert!(self.manager.complete(Completion::ReadinessFinished {
            ticket: readiness, result: Ok(()),
        }).unwrap().is_empty());
    }

    fn running(&mut self) -> Generation {
        let readiness = self.starting();
        self.ready(readiness);
        readiness.generation
    }

    fn cleanup(&mut self, ticket: Ticket, result: CleanupResult) -> Vec<Effect> {
        self.manager.complete(Completion::CleanupFinished { ticket, result }).unwrap()
    }

    fn fail_cleanup(&mut self) -> Ticket {
        let graceful = ticket(&self.manager.stop());
        let forced = ticket(&self.cleanup(graceful, CleanupResult::Incomplete(
            Failure::Termination("graceful failed".into()),
        )));
        self.cleanup(forced, CleanupResult::Incomplete(Failure::Verification("still alive".into())));
        forced
    }

    fn active(&self) -> RunRecord {
        self.manager.snapshot().active.unwrap()
    }
}

#[test]
fn successful_start_readiness_stop_and_verified_cleanup() {
    let mut h = Harness::default();
    assert_eq!(h.manager.snapshot().phase, Phase::Idle);
    let generation = h.running();
    assert_eq!(h.active().site, site("a"));
    assert_eq!(h.active().startup, StartupOutcome::Ready);
    assert_eq!(h.active().phase, Phase::Running);
    let effects = h.manager.stop();
    let graceful = ticket(&effects);
    assert_eq!(effects, vec![Effect::Terminate {
        ticket: graceful, mode: Termination::Graceful, budget: Duration::from_secs(5),
    }]);
    assert!(h.manager.ownership_for(graceful).is_some());
    assert_eq!(h.released.get(), 0);
    h.cleanup(graceful, CleanupResult::Verified);
    let snapshot = h.manager.snapshot();
    assert_eq!(snapshot.phase, Phase::Idle);
    assert!(snapshot.active.is_none());
    let completed = snapshot.last_completed.unwrap();
    assert_eq!(completed.generation, generation);
    assert_eq!(completed.shutdown, ShutdownOutcome::Verified);
    assert_eq!(h.released.get(), 1);
}

#[test]
fn cancellation_interrupts_readiness_without_a_timeout() {
    let mut h = Harness::default();
    let readiness = h.starting();
    let effects = h.manager.stop();
    assert_eq!(effects[0], Effect::CancelReadiness { ticket: readiness });
    let graceful = ticket(&effects);
    assert_eq!(h.active().startup, StartupOutcome::Cancelled);
    let before = h.manager.snapshot();
    assert!(h.manager.complete(Completion::ReadinessFinished {
        ticket: readiness, result: Ok(()),
    }).is_err());
    assert_eq!(h.manager.snapshot(), before);
    h.cleanup(graceful, CleanupResult::Verified);
    assert_eq!(h.manager.snapshot().last_completed.unwrap().startup, StartupOutcome::Cancelled);
}

#[test]
fn cancellation_before_launch_acknowledgement_waits_for_positive_non_launch() {
    let mut h = Harness::default();
    let launch = h.start("a");
    assert_eq!(h.manager.stop(), vec![Effect::CancelLaunch { ticket: launch }]);
    assert_eq!(h.active().phase, Phase::Stopping);
    assert!(h.manager.start(site("b")).is_err());
    h.manager.complete(Completion::LaunchFinished {
        ticket: launch, result: LaunchResult::CancelledBeforeLaunch,
    }).unwrap();
    let completed = h.manager.snapshot().last_completed.unwrap();
    assert_eq!(completed.startup, StartupOutcome::Cancelled);
    assert_eq!(completed.shutdown, ShutdownOutcome::NotLaunched);
    assert_eq!(completed.original_failure, None);
}

#[test]
fn acquisition_racing_with_stop_goes_directly_to_cleanup() {
    let mut h = Harness::default();
    let launch = h.start("a");
    h.manager.stop();
    let effects = h.owned(launch);
    assert!(matches!(effects.as_slice(), [Effect::Terminate { mode: Termination::Graceful, .. }]));
    assert_eq!(h.active().startup, StartupOutcome::Cancelled);
    h.cleanup(ticket(&effects), CleanupResult::Verified);
    assert_eq!(h.released.get(), 1);
}

#[test]
fn spawn_failure_before_ownership_acquisition() {
    let mut h = Harness::default();
    let launch = h.start("a");
    let failure = Failure::Spawn("no executable".into());
    assert!(h.manager.complete(Completion::LaunchFinished {
        ticket: launch, result: LaunchResult::NotLaunched(failure.clone()),
    }).unwrap().is_empty());
    let snapshot = h.manager.snapshot();
    assert_eq!(snapshot.phase, Phase::Idle);
    let completed = snapshot.last_completed.unwrap();
    assert_eq!(completed.startup, StartupOutcome::Failed(failure.clone()));
    assert_eq!(completed.original_failure, Some(failure));
    assert_eq!(completed.shutdown, ShutdownOutcome::NotLaunched);
    assert_eq!(h.released.get(), 0);
}

fn startup_failure_requires_cleanup(failure: Failure) {
    let mut h = Harness::default();
    let readiness = h.starting();
    let effects = h.manager.complete(Completion::ReadinessFinished {
        ticket: readiness, result: Err(failure.clone()),
    }).unwrap();
    assert_eq!(h.active().phase, Phase::Stopping);
    assert_eq!(h.active().startup, StartupOutcome::Failed(failure.clone()));
    assert_eq!(h.active().original_failure, Some(failure.clone()));
    assert_eq!(h.released.get(), 0);
    assert!(h.manager.start(site("b")).is_err());
    h.cleanup(ticket(&effects), CleanupResult::Verified);
    let completed = h.manager.snapshot().last_completed.unwrap();
    assert_eq!(completed.original_failure, Some(failure));
    assert_eq!(completed.shutdown, ShutdownOutcome::Verified);
}

#[test]
fn startup_failure_after_acquisition() {
    startup_failure_requires_cleanup(Failure::Startup("configuration rejected".into()));
}

#[test]
fn readiness_timeout_requires_cleanup() {
    startup_failure_requires_cleanup(Failure::ReadinessTimeout);
}

#[test]
fn port_conflict_before_launch_does_not_adopt_or_terminate_unrelated_owner() {
    let mut h = Harness::default();
    let launch = h.start("a");
    let effects = h.manager.complete(Completion::LaunchFinished {
        ticket: launch, result: LaunchResult::NotLaunched(Failure::PortConflict),
    }).unwrap();
    assert!(effects.is_empty());
    assert_eq!(h.manager.snapshot().phase, Phase::Idle);
    assert_eq!(h.manager.snapshot().last_completed.unwrap().original_failure, Some(Failure::PortConflict));
    assert_eq!(h.released.get(), 0);
}

#[test]
fn port_conflict_after_launch_cleans_only_acquired_boundary() {
    startup_failure_requires_cleanup(Failure::PortConflict);
}

#[test]
fn unexpected_launcher_exit_does_not_prove_descendants_are_gone() {
    let mut h = Harness::default();
    let generation = h.running();
    let effects = h.manager.complete(Completion::LauncherExited { generation }).unwrap();
    assert_eq!(h.active().phase, Phase::Stopping);
    assert_eq!(h.active().original_failure, Some(Failure::LauncherExited));
    assert_eq!(h.released.get(), 0);
    assert!(h.manager.start(site("b")).is_err());
    let forced = ticket(&h.cleanup(ticket(&effects), CleanupResult::Incomplete(
        Failure::Verification("descendants survived launcher".into()),
    )));
    assert_eq!(h.released.get(), 0);
    h.cleanup(forced, CleanupResult::Verified);
    assert_eq!(h.released.get(), 1);
}

#[test]
fn launcher_exit_during_startup_cancels_readiness_and_preserves_failure() {
    let mut h = Harness::default();
    let readiness = h.starting();
    let effects = h.manager.complete(Completion::LauncherExited { generation: readiness.generation }).unwrap();
    assert_eq!(effects[0], Effect::CancelReadiness { ticket: readiness });
    assert_eq!(h.active().startup, StartupOutcome::Failed(Failure::LauncherExited));
    assert_eq!(h.active().phase, Phase::Stopping);
}

#[test]
fn graceful_failure_escalates_with_independent_five_second_verification_budget() {
    let mut h = Harness::default();
    h.running();
    let graceful = ticket(&h.manager.stop());
    let failure = Failure::Termination("graceful signaling failed".into());
    let effects = h.cleanup(graceful, CleanupResult::Incomplete(failure.clone()));
    let forced = ticket(&effects);
    assert_ne!(graceful, forced);
    assert_eq!(effects, vec![Effect::Terminate {
        ticket: forced, mode: Termination::Forced, budget: Duration::from_secs(5),
    }]);
    assert!(h.manager.ownership_for(graceful).is_none());
    assert!(h.manager.ownership_for(forced).is_some());
    h.cleanup(forced, CleanupResult::Verified);
    assert_eq!(h.manager.snapshot().last_completed.unwrap().cleanup_failure, Some(failure));
}

#[test]
fn failed_forced_termination_retains_ownership() {
    failed_force_retains(Failure::Termination("force failed".into()));
}

#[test]
fn failed_forced_verification_retains_ownership() {
    failed_force_retains(Failure::Verification("verification timed out".into()));
}

fn failed_force_retains(failure: Failure) {
    let mut h = Harness::default();
    h.running();
    let graceful = ticket(&h.manager.stop());
    let forced = ticket(&h.cleanup(graceful, CleanupResult::Incomplete(Failure::Verification("not empty".into()))));
    assert!(h.cleanup(forced, CleanupResult::Incomplete(failure.clone())).is_empty());
    assert_eq!(h.active().phase, Phase::CleanupFailed);
    assert_eq!(h.active().shutdown, ShutdownOutcome::Failed(failure.clone()));
    assert_eq!(h.active().cleanup_failure, Some(failure));
    assert!(matches!(h.manager.active.as_ref().unwrap().ownership, Ownership::Held(_)));
    assert_eq!(h.released.get(), 0);
}

#[test]
fn successful_cleanup_retry_uses_retained_capability_and_keeps_diagnostics() {
    let mut h = Harness::default();
    let generation = h.running();
    h.fail_cleanup();
    let failure = h.active().cleanup_failure;
    let retry = ticket(&h.manager.retry_cleanup().unwrap());
    assert_eq!(retry.generation, generation);
    assert!(h.manager.ownership_for(retry).is_some());
    assert_eq!(h.released.get(), 0);
    h.cleanup(retry, CleanupResult::Verified);
    assert_eq!(h.manager.snapshot().phase, Phase::Idle);
    assert_eq!(h.manager.snapshot().last_completed.unwrap().cleanup_failure, failure);
    let replacement = h.start("b");
    assert!(replacement.generation.0 > generation.0);
}

#[test]
fn replacement_blocked_during_every_active_phase_including_failed_cleanup() {
    let mut h = Harness::default();
    let launch = h.start("a");
    assert!(h.manager.start(site("b")).is_err());
    let readiness = ticket(&h.owned(launch));
    assert!(h.manager.start(site("b")).is_err());
    h.ready(readiness);
    assert!(h.manager.start(site("b")).is_err());
    let graceful = ticket(&h.manager.stop());
    for name in ["a", "b"] { assert!(h.manager.start(site(name)).is_err()); }
    let forced = ticket(&h.cleanup(graceful, CleanupResult::Incomplete(Failure::Verification("alive".into()))));
    h.cleanup(forced, CleanupResult::Incomplete(Failure::Verification("unknown".into())));
    let before = h.manager.snapshot();
    for name in ["a", "b"] { assert!(h.manager.start(site(name)).is_err()); }
    assert_eq!(h.manager.snapshot(), before);
    assert_eq!(h.active().site, site("a"));
    assert_eq!(h.released.get(), 0);
}

#[test]
fn overlapping_compatible_starts_coalesce_without_additional_effects_or_revisions() {
    let mut h = Harness::default();
    let launch = h.start("a");
    let assert_coalesced = |h: &mut Harness| {
        let before = h.manager.snapshot();
        assert_eq!(h.manager.start(site("a")).unwrap(), (StartDisposition::Coalesced(launch.generation), vec![]));
        assert_eq!(h.manager.snapshot(), before);
    };
    assert_coalesced(&mut h);
    let readiness = ticket(&h.owned(launch));
    assert_coalesced(&mut h);
    h.ready(readiness);
    assert_coalesced(&mut h);
}

#[test]
fn repeated_stop_is_idempotent_in_idle_pending_launch_cleanup_and_failure() {
    let mut h = Harness::default();
    let assert_noop = |h: &mut Harness| {
        let before = h.manager.snapshot();
        assert!(h.manager.stop().is_empty());
        assert_eq!(h.manager.snapshot(), before);
    };
    assert_noop(&mut h);
    let launch = h.start("a");
    h.manager.stop();
    assert_noop(&mut h);
    let graceful = ticket(&h.owned(launch));
    assert_noop(&mut h);
    let forced = ticket(&h.cleanup(graceful, CleanupResult::Incomplete(Failure::Verification("alive".into()))));
    assert_noop(&mut h);
    h.cleanup(forced, CleanupResult::Incomplete(Failure::Verification("unknown".into())));
    assert_noop(&mut h);
    let retry = ticket(&h.manager.retry_cleanup().unwrap());
    assert_noop(&mut h);
    h.cleanup(retry, CleanupResult::Verified);
    assert_noop(&mut h);
}

#[test]
fn stale_generation_completions_cannot_mutate_replacement_or_release_ownership() {
    let mut h = Harness::default();
    let old_readiness = h.starting();
    h.ready(old_readiness);
    let old_cleanup = ticket(&h.manager.stop());
    h.cleanup(old_cleanup, CleanupResult::Verified);
    let current = h.starting();
    let before = h.manager.snapshot();
    for completion in [
        Completion::ReadinessFinished { ticket: old_readiness, result: Ok(()) },
        Completion::CleanupFinished { ticket: old_cleanup, result: CleanupResult::Verified },
        Completion::LauncherExited { generation: old_readiness.generation },
        Completion::OwnershipLost { generation: old_readiness.generation },
    ] {
        assert!(h.manager.complete(completion).is_err());
        assert_eq!(h.manager.snapshot(), before);
        assert!(h.manager.ownership_for(current).is_some());
        assert_eq!(h.released.get(), 1);
    }
}

#[test]
fn stale_launch_completion_returns_transferred_ownership_intact() {
    let mut h = Harness::default();
    let old = h.start("a");
    h.manager.complete(Completion::LaunchFinished {
        ticket: old, result: LaunchResult::NotLaunched(Failure::PortConflict),
    }).unwrap();
    let current = h.starting();
    let before = h.manager.snapshot();
    let rejected = h.manager.complete(Completion::LaunchFinished {
        ticket: old, result: LaunchResult::Owned(FakeOwnership(h.released.clone())),
    }).unwrap_err();
    assert_eq!(h.released.get(), 0);
    assert_eq!(h.manager.snapshot(), before);
    assert!(h.manager.ownership_for(current).is_some());
    assert!(matches!(&rejected.0, Completion::LaunchFinished { result: LaunchResult::Owned(_), .. }));
    // The test adapter now owns the rejected capability; the manager did not drop it.
    drop(rejected);
    assert_eq!(h.released.get(), 1);
}

#[test]
fn late_cleanup_proof_from_previous_stage_or_retry_is_rejected() {
    let mut h = Harness::default();
    h.running();
    let old_forced = h.fail_cleanup();
    let retry = ticket(&h.manager.retry_cleanup().unwrap());
    let before = h.manager.snapshot();
    assert!(h.manager.complete(Completion::CleanupFinished {
        ticket: old_forced, result: CleanupResult::Verified,
    }).is_err());
    assert_eq!(h.manager.snapshot(), before);
    let forced = ticket(&h.cleanup(retry, CleanupResult::Incomplete(Failure::Verification("alive".into()))));
    let before = h.manager.snapshot();
    assert!(h.manager.complete(Completion::CleanupFinished { ticket: retry, result: CleanupResult::Verified }).is_err());
    assert_eq!(h.manager.snapshot(), before);
    assert_eq!(h.released.get(), 0);
    h.cleanup(forced, CleanupResult::Verified);
}

#[test]
fn state_revisions_and_generations_are_monotonic_across_runs() {
    let mut h = Harness::default();
    let mut revision = h.manager.snapshot().revision;
    let mut generation = 0;
    for _ in 0..3 {
        let launch = h.start("a");
        assert!(launch.generation.0 > generation);
        generation = launch.generation.0;
        assert!(h.manager.snapshot().revision > revision);
        revision = h.manager.snapshot().revision;
        let readiness = ticket(&h.owned(launch));
        assert!(h.manager.snapshot().revision > revision);
        revision = h.manager.snapshot().revision;
        h.ready(readiness);
        assert!(h.manager.snapshot().revision > revision);
        revision = h.manager.snapshot().revision;
        let cleanup = ticket(&h.manager.stop());
        assert!(h.manager.snapshot().revision > revision);
        revision = h.manager.snapshot().revision;
        h.cleanup(cleanup, CleanupResult::Verified);
        assert!(h.manager.snapshot().revision > revision);
        revision = h.manager.snapshot().revision;
    }
    h.manager.shutdown();
    assert!(h.manager.snapshot().revision > revision);
}

#[test]
fn shutdown_during_readiness_cancels_and_requires_cleanup() {
    let mut h = Harness::default();
    let readiness = h.starting();
    let effects = h.manager.shutdown();
    assert_eq!(effects[0], Effect::CancelReadiness { ticket: readiness });
    assert_eq!(h.manager.snapshot().application_shutdown, ApplicationShutdown::Pending);
    assert_eq!(h.manager.start(site("a")), Err(RequestError::ShuttingDown));
    h.cleanup(ticket(&effects), CleanupResult::Verified);
    assert_eq!(h.manager.snapshot().application_shutdown, ApplicationShutdown::Complete);
    assert_eq!(h.manager.start(site("b")), Err(RequestError::ShuttingDown));
}

#[test]
fn shutdown_during_launch_waits_for_racing_acquisition_and_cleanup() {
    let mut h = Harness::default();
    let launch = h.start("a");
    assert_eq!(h.manager.shutdown(), vec![Effect::CancelLaunch { ticket: launch }]);
    assert_eq!(h.manager.snapshot().application_shutdown, ApplicationShutdown::Pending);
    let effects = h.owned(launch);
    assert!(matches!(effects.as_slice(), [Effect::Terminate { .. }]));
    h.cleanup(ticket(&effects), CleanupResult::Verified);
    assert_eq!(h.manager.snapshot().application_shutdown, ApplicationShutdown::Complete);
}

#[test]
fn shutdown_while_idle_rejects_all_later_starts_and_is_idempotent() {
    let mut h = Harness::default();
    assert!(h.manager.shutdown().is_empty());
    let before = h.manager.snapshot();
    assert_eq!(before.application_shutdown, ApplicationShutdown::Complete);
    assert!(h.manager.shutdown().is_empty());
    assert_eq!(h.manager.start(site("a")), Err(RequestError::ShuttingDown));
    assert_eq!(h.manager.snapshot(), before);
}

#[test]
fn failed_cleanup_during_application_shutdown_cannot_report_success() {
    let mut h = Harness::default();
    h.running();
    let graceful = ticket(&h.manager.shutdown());
    let before = h.manager.snapshot();
    assert!(h.manager.shutdown().is_empty());
    assert_eq!(h.manager.snapshot(), before);
    let forced = ticket(&h.cleanup(graceful, CleanupResult::Incomplete(Failure::Termination("failed".into()))));
    h.cleanup(forced, CleanupResult::Incomplete(Failure::Verification("unknown".into())));
    assert_eq!(h.manager.snapshot().application_shutdown, ApplicationShutdown::Failed);
    assert_eq!(h.manager.start(site("b")), Err(RequestError::ShuttingDown));
    assert_eq!(h.released.get(), 0);
    let retry = ticket(&h.manager.retry_cleanup().unwrap());
    assert_eq!(h.manager.snapshot().application_shutdown, ApplicationShutdown::Pending);
    h.cleanup(retry, CleanupResult::Verified);
    assert_eq!(h.manager.snapshot().application_shutdown, ApplicationShutdown::Complete);
}

#[test]
fn shutdown_after_prior_cleanup_failure_stays_failed_and_retains_site() {
    let mut h = Harness::default();
    h.running();
    h.fail_cleanup();
    assert!(h.manager.shutdown().is_empty());
    assert_eq!(h.manager.snapshot().application_shutdown, ApplicationShutdown::Failed);
    assert_eq!(h.active().site, site("a"));
    assert_eq!(h.released.get(), 0);
}

#[test]
fn original_startup_failure_survives_launcher_exit_cleanup_failure_and_retry() {
    let mut h = Harness::default();
    let readiness = h.starting();
    let graceful = ticket(&h.manager.complete(Completion::ReadinessFinished {
        ticket: readiness, result: Err(Failure::ReadinessTimeout),
    }).unwrap());
    assert!(h.manager.complete(Completion::LauncherExited { generation: readiness.generation }).unwrap().is_empty());
    let before = h.manager.snapshot();
    assert!(h.manager.complete(Completion::LauncherExited { generation: readiness.generation }).is_err());
    assert_eq!(h.manager.snapshot(), before);
    let forced = ticket(&h.cleanup(graceful, CleanupResult::Incomplete(Failure::Termination("failed".into()))));
    h.cleanup(forced, CleanupResult::Incomplete(Failure::Verification("unknown".into())));
    assert_eq!(h.active().original_failure, Some(Failure::ReadinessTimeout));
    let cleanup_failure = h.active().cleanup_failure;
    let retry = ticket(&h.manager.retry_cleanup().unwrap());
    h.cleanup(retry, CleanupResult::Verified);
    let completed = h.manager.snapshot().last_completed.unwrap();
    assert_eq!(completed.original_failure, Some(Failure::ReadinessTimeout));
    assert_eq!(completed.cleanup_failure, cleanup_failure);
}

#[test]
fn lost_authority_retains_reference_blocks_retry_and_never_reconstructs_from_identity() {
    let mut h = Harness::default();
    let generation = h.running();
    assert!(h.manager.complete(Completion::OwnershipLost { generation }).unwrap().is_empty());
    assert_eq!(h.active().phase, Phase::CleanupFailed);
    assert_eq!(h.active().original_failure, Some(Failure::OwnershipLost));
    assert_eq!(h.active().cleanup_failure, Some(Failure::OwnershipLost));
    assert!(matches!(h.manager.active.as_ref().unwrap().ownership, Ownership::Lost(_)));
    assert_eq!(h.released.get(), 0);
    let before = h.manager.snapshot();
    assert_eq!(h.manager.retry_cleanup(), Err(RequestError::OwnershipLost));
    assert!(h.manager.start(site("a")).is_err());
    assert!(h.manager.start(site("b")).is_err());
    assert!(h.manager.stop().is_empty());
    assert_eq!(h.manager.snapshot(), before);
    h.manager.shutdown();
    assert_eq!(h.manager.snapshot().application_shutdown, ApplicationShutdown::Failed);
    assert_eq!(h.released.get(), 0);
}

#[test]
fn ownership_lost_during_cleanup_rejects_late_verification() {
    let mut h = Harness::default();
    h.running();
    let cleanup = ticket(&h.manager.stop());
    h.cleanup(cleanup, CleanupResult::OwnershipLost);
    assert!(h.manager.ownership_for(cleanup).is_none());
    let before = h.manager.snapshot();
    assert!(h.manager.complete(Completion::CleanupFinished { ticket: cleanup, result: CleanupResult::Verified }).is_err());
    assert_eq!(h.manager.snapshot(), before);
    assert_eq!(h.released.get(), 0);
}

#[test]
fn ownership_loss_reported_as_readiness_or_cleanup_failure_also_fails_closed() {
    for during_readiness in [true, false] {
        let mut h = Harness::default();
        let readiness = h.starting();
        if during_readiness {
            assert_eq!(h.manager.complete(Completion::ReadinessFinished {
                ticket: readiness, result: Err(Failure::OwnershipLost),
            }).unwrap(), vec![Effect::CancelReadiness { ticket: readiness }]);
        } else {
            h.ready(readiness);
            let cleanup = ticket(&h.manager.stop());
            assert!(h.cleanup(cleanup, CleanupResult::Incomplete(Failure::OwnershipLost)).is_empty());
        }
        assert_eq!(h.active().phase, Phase::CleanupFailed);
        assert_eq!(h.manager.retry_cleanup(), Err(RequestError::OwnershipLost));
        assert_eq!(h.released.get(), 0);
    }
}

#[test]
fn unsolicited_or_duplicate_completions_are_noops_and_do_not_release_handles() {
    let mut h = Harness::default();
    let launch = h.start("a");
    let before = h.manager.snapshot();
    assert!(h.manager.complete(Completion::CleanupFinished { ticket: launch, result: CleanupResult::Verified }).is_err());
    assert!(h.manager.complete(Completion::LauncherExited { generation: launch.generation }).is_err());
    assert_eq!(h.manager.snapshot(), before);
    let readiness = ticket(&h.owned(launch));
    h.ready(readiness);
    let before = h.manager.snapshot();
    assert!(h.manager.complete(Completion::ReadinessFinished { ticket: readiness, result: Ok(()) }).is_err());
    assert_eq!(h.manager.snapshot(), before);
    assert_eq!(h.released.get(), 0);
}

#[test]
fn retry_requires_failed_cleanup_and_does_not_relaunch() {
    let mut h = Harness::default();
    assert_eq!(h.manager.retry_cleanup(), Err(RequestError::CleanupNotFailed));
    h.running();
    assert_eq!(h.manager.retry_cleanup(), Err(RequestError::CleanupNotFailed));
    let cleanup = ticket(&h.manager.stop());
    assert_eq!(h.manager.retry_cleanup(), Err(RequestError::CleanupNotFailed));
    h.cleanup(cleanup, CleanupResult::Verified);
    assert_eq!(h.manager.retry_cleanup(), Err(RequestError::CleanupNotFailed));
}

#[test]
fn site_identity_rejects_relative_paths_and_parent_traversal() {
    assert!(SiteIdentity::from_canonical_path(PathBuf::from("relative/site")).is_err());
    assert!(SiteIdentity::from_canonical_path(site("a").0.join("..").join("b")).is_err());
    assert_eq!(site("a").path(), site("a").0.as_path());
}

#[test]
fn running_monitor_failure_requires_owned_cleanup_and_preserves_error() {
    let mut h = Harness::default(); let generation = h.running();
    let effects = h.manager.complete(Completion::RunFailed { generation, failure: Failure::PortConflict }).unwrap();
    assert!(matches!(effects[0], Effect::Terminate { mode: Termination::Graceful, .. }));
    assert_eq!(h.manager.snapshot().active.unwrap().original_failure, Some(Failure::PortConflict));
    assert_eq!(h.released.get(), 0);
}
#[test]
fn running_monitor_ownership_loss_never_dispatches_termination() {
    let mut h = Harness::default(); let generation = h.running();
    assert!(h.manager.complete(Completion::RunFailed { generation, failure: Failure::OwnershipLost }).unwrap().is_empty());
    assert_eq!(h.manager.snapshot().phase, Phase::CleanupFailed);
    assert_eq!(h.manager.retry_cleanup(), Err(RequestError::OwnershipLost)); assert_eq!(h.released.get(), 0);
}
#[test]
fn stale_running_monitor_failure_cannot_change_stopping_run() {
    let mut h = Harness::default(); let generation = h.running(); h.manager.stop();
    let before = h.manager.snapshot();
    assert!(h.manager.complete(Completion::RunFailed { generation, failure: Failure::PortConflict }).is_err());
    assert_eq!(h.manager.snapshot(), before);
}
