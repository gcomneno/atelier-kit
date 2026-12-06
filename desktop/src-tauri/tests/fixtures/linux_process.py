"""Synthetic native fixture only; every process has an independent hard deadline."""
import os
import signal
import subprocess
import sys
import time
from pathlib import Path

root = Path.cwd()
mode = (root / "mode").read_text()
worker = "worker" in sys.argv or "sibling" in sys.argv

def record(pid):
    text = Path(f"/proc/{pid}/stat").read_text().rsplit(") ", 1)[1].split()
    with open(root / "identities", "a") as out:
        out.write(f"{pid} {text[19]}\n")
    return int(text[1])

def deadline():
    signal.signal(signal.SIGALRM, lambda *_: os._exit(99))
    signal.alarm(12)

def fork_on_term(*_):
    child = os.fork()
    if child == 0:
        deadline()
        signal.signal(signal.SIGTERM, signal.SIG_IGN)
        record(os.getpid())
        (root / "forked").touch()
        while True:
            time.sleep(0.01)
    os._exit(0)

deadline()
record(os.getpid())
if mode in ("refuse", "launcher-exit", "escape"):
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
elif mode == "fork-on-term":
    signal.signal(signal.SIGTERM, fork_on_term)
else:
    signal.signal(signal.SIGTERM, lambda *_: os._exit(0))

if worker:
    if mode == "escape":
        os.setsid()
    (root / "worker-ready").touch()
    if "sibling" in sys.argv:
        (root / "ready").touch()
else:
    # Record actual shell and npm ancestry while the private leader is alive.
    ancestor = os.getppid()
    while ancestor != os.getpgrp():
        ancestor = record(ancestor)
    record(ancestor)
    assert os.environ.get("ATELIER_STUDIO") == "1"
    assert sys.argv[1:] == ["--host", "127.0.0.1", "--port", "5173", "--strictPort"]
    (root / "contract").write_text("ATELIER_STUDIO=1 strictPort host=127.0.0.1")
    subprocess.Popen(["/bin/sh", "-c", "exec /usr/bin/python3 fixture.py worker"])
    while not (root / "worker-ready").exists():
        time.sleep(0.01)
    if mode == "launcher-exit":
        # Only the still-live fixture npm leader, via a stable pidfd.
        fd = os.pidfd_open(os.getpgrp())
        signal.pidfd_send_signal(fd, signal.SIGKILL)
        os.close(fd)
    (root / "ready").touch()
while True:
    time.sleep(0.01)
