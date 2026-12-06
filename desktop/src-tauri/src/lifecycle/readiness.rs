//! Bounded loopback HTTP observation, bracketed by native listener evidence.
use super::{CleanupResult, Failure, Termination, Ticket};
use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

pub(super) trait Boundary: std::fmt::Debug + Send + Sync + 'static {
    type Evidence: Eq;
    fn poll(&self, ticket: Ticket, cancel: &AtomicBool) -> Result<(), Failure>;
    fn listener(&self, ticket: Ticket) -> Result<Option<Self::Evidence>, Failure>;
    fn terminate(&self, ticket: Ticket, mode: Termination, budget: Duration) -> CleanupResult;
}

pub(super) fn observe<B: Boundary>(owned: &B, ticket: Ticket, cancel: &AtomicBool, port: u16) -> Result<bool, Failure> {
    observe_with_probe(owned, ticket, cancel, || http_probe(port, cancel))
}
fn observe_with_probe<B: Boundary>(owned: &B, ticket: Ticket, cancel: &AtomicBool, probe: impl FnOnce() -> bool) -> Result<bool, Failure> {
    if cancel.load(Ordering::Acquire) { return Ok(false); }
    owned.poll(ticket, cancel)?;
    let Some(before) = owned.listener(ticket)? else { return Ok(false); };
    let http = probe();
    // Keep the first evidence (including pinned native handles) alive until the
    // second observation and launcher check have completed.
    let after = owned.listener(ticket)?;
    owned.poll(ticket, cancel)?;
    if cancel.load(Ordering::Acquire) { return Ok(false); }
    if after.as_ref() != Some(&before) {
        return Err(Failure::Verification("listener identity changed during HTTP readiness; owned cleanup required".into()));
    }
    Ok(http)
}

fn http_probe(port: u16, cancel: &AtomicBool) -> bool {
    let deadline = Instant::now() + Duration::from_millis(350);
    let addr = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(100)) else { return false; };
    if stream.set_read_timeout(Some(Duration::from_millis(50))).is_err()
        || stream.set_write_timeout(Some(Duration::from_millis(50))).is_err() { return false; }
    if cancel.load(Ordering::Acquire) { return false; }
    if stream.write_all(format!("GET /studio HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n").as_bytes()).is_err() { return false; }
    let mut line = Vec::new();
    let mut bytes = [0; 256];
    while Instant::now() < deadline && !cancel.load(Ordering::Acquire) && line.len() < 1024 {
        match stream.read(&mut bytes) {
            Ok(0) => return false,
            Ok(n) => {
                line.extend_from_slice(&bytes[..n]);
                if let Some(end) = line.windows(2).position(|s| s == b"\r\n") {
                    let Ok(text) = std::str::from_utf8(&line[..end]) else { return false; };
                    let mut fields = text.split_whitespace();
                    return matches!(fields.next(), Some("HTTP/1.1" | "HTTP/1.0"))
                        && fields.next().and_then(|v| v.parse::<u16>().ok()).is_some_and(|code| (200..400).contains(&code));
                }
            }
            Err(e) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut | std::io::ErrorKind::Interrupted) => continue,
            Err(_) => return false,
        }
    }
    false
}

#[cfg(target_os = "linux")]
impl Boundary for super::linux::LinuxOwnership {
    type Evidence = super::linux::ListenerEvidence;
    fn poll(&self, ticket: Ticket, cancel: &AtomicBool) -> Result<(), Failure> {
        use super::linux::ReadinessObservation::*;
        match self.poll_readiness(ticket, cancel) {
            AwaitingSocketOwnerEvidence | Cancelled => Ok(()),
            Failed(error) => Err(error),
        }
    }
    fn listener(&self, ticket: Ticket) -> Result<Option<Self::Evidence>, Failure> { self.listener_evidence(ticket) }
    fn terminate(&self, ticket: Ticket, mode: Termination, budget: Duration) -> CleanupResult { self.terminate(ticket, mode, budget) }
}
#[cfg(target_os = "windows")]
impl Boundary for super::windows::WindowsOwnership {
    type Evidence = super::windows::ListenerEvidence;
    fn poll(&self, ticket: Ticket, cancel: &AtomicBool) -> Result<(), Failure> {
        use super::windows::ReadinessObservation::*;
        match self.poll_readiness(ticket, cancel) {
            AwaitingSocketOwnerEvidence | Cancelled => Ok(()),
            Failed(error) => Err(error),
        }
    }
    fn listener(&self, ticket: Ticket) -> Result<Option<Self::Evidence>, Failure> { self.listener_evidence(ticket) }
    fn terminate(&self, ticket: Ticket, mode: Termination, budget: Duration) -> CleanupResult { self.terminate(ticket, mode, budget) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::VecDeque;
    use std::sync::{Mutex, atomic::AtomicUsize};
    use crate::lifecycle::{Effect, Lifecycle, SiteIdentity};
    #[derive(Debug)]
    struct Observed { evidence: Mutex<VecDeque<Result<Option<u64>, Failure>>>, polls: AtomicUsize, fail_second_poll: bool }
    impl Boundary for Observed {
        type Evidence = u64;
        fn poll(&self, _: Ticket, _: &AtomicBool) -> Result<(), Failure> {
            if self.polls.fetch_add(1, Ordering::SeqCst) == 1 && self.fail_second_poll { Err(Failure::LauncherExited) } else { Ok(()) }
        }
        fn listener(&self, _: Ticket) -> Result<Option<u64>, Failure> { self.evidence.lock().unwrap().pop_front().unwrap() }
        fn terminate(&self, _: Ticket, _: Termination, _: Duration) -> CleanupResult { unreachable!() }
    }
    fn observed(evidence: &[Option<u64>]) -> Observed {
        Observed { evidence: Mutex::new(evidence.iter().copied().map(Ok).collect()), polls: AtomicUsize::new(0), fail_second_poll: false }
    }
    fn ticket() -> Ticket {
        let path = if cfg!(windows) { std::path::PathBuf::from("C:\\disposable") } else { std::path::PathBuf::from("/disposable") };
        let mut core: Lifecycle<()> = Lifecycle::default();
        let effects = core.start(SiteIdentity::from_canonical_path(path).unwrap()).unwrap().1;
        match effects[0] { Effect::Launch { ticket, .. } => ticket, _ => unreachable!() }
    }
    #[test]
    fn absent_listener_never_probes_http() {
        assert!(!observe_with_probe(&observed(&[None]), ticket(), &AtomicBool::new(false), || panic!("foreign HTTP must never be queried")).unwrap());
    }
    #[test]
    fn owned_http_requires_matching_evidence_and_live_launcher_twice() {
        let owned = observed(&[Some(41), Some(41)]);
        assert!(observe_with_probe(&owned, ticket(), &AtomicBool::new(false), || true).unwrap());
        assert_eq!(owned.polls.load(Ordering::Acquire), 2);
    }
    #[test]
    fn stale_listener_evidence_rejects_even_successful_http() {
        assert!(matches!(observe_with_probe(&observed(&[Some(41), Some(42)]), ticket(), &AtomicBool::new(false), || true), Err(Failure::Verification(_))));
    }
    #[test]
    fn cancellation_during_http_cannot_complete_readiness() {
        let cancelled = AtomicBool::new(false);
        assert!(!observe_with_probe(&observed(&[Some(41), Some(41)]), ticket(), &cancelled, || { cancelled.store(true, Ordering::Release); true }).unwrap());
    }
    #[test]
    fn tcp_or_owned_socket_without_http_is_not_ready() {
        assert!(!observe_with_probe(&observed(&[Some(41), Some(41)]), ticket(), &AtomicBool::new(false), || false).unwrap());
    }
    #[test]
    fn launcher_exit_after_http_rejects_readiness() {
        let mut owned = observed(&[Some(41), Some(41)]); owned.fail_second_poll = true;
        assert_eq!(observe_with_probe(&owned, ticket(), &AtomicBool::new(false), || true), Err(Failure::LauncherExited));
    }
}
