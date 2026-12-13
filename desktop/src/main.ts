import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { newerStatus, lifecycleControls, stoppedFeedback } from "./lifecycle-status";
import type { DesktopStatus as LifecycleStatus } from "./lifecycle-status";
import { selectBackendProtocol } from "./backend-protocol";
import type { BackendProtocol } from "./backend-protocol";

interface BaselineStatus {
  site_path: string | null;
  site_valid: boolean;
  server_running: boolean;
  studio_url: string;
  preview_url: string;
}
type DesktopStatus = BaselineStatus | LifecycleStatus;
let backendProtocol: BackendProtocol | null = null;

const NOT_TAURI_MESSAGE =
  "Open Atelier Desktop as a native app, not in the browser: cd desktop && npm run tauri dev";

let currentStatus: LifecycleStatus | null = null;

const sitePathEl = document.querySelector("#site-path") as HTMLElement;
const serverStatusEl = document.querySelector("#server-status") as HTMLElement;
const messageEl = document.querySelector("#message") as HTMLElement;
const pickFolderBtn = document.querySelector("#pick-folder") as HTMLButtonElement;
const startStudioBtn = document.querySelector("#start-studio") as HTMLButtonElement;
const openPreviewBtn = document.querySelector("#open-preview") as HTMLButtonElement;
const stopServerBtn = document.querySelector("#stop-server") as HTMLButtonElement;

function showMessage(text: string, isError = false) {
  messageEl.textContent = text;
  messageEl.hidden = false;
  messageEl.classList.toggle("error", isError);
}

function clearMessage() {
  messageEl.hidden = true;
  messageEl.textContent = "";
  messageEl.classList.remove("error");
}

function renderStatus(status: LifecycleStatus) {
  sitePathEl.textContent = status.site_path ?? "—";
  serverStatusEl.textContent = status.phase.replace("_", " ") + (status.closing ? " · closing" : "");
  serverStatusEl.classList.toggle("running", status.phase === "running");
  const controls = lifecycleControls(status);
  startStudioBtn.disabled = !controls.start || startStudioBtn.dataset.busy === "true";
  openPreviewBtn.disabled = !controls.start || openPreviewBtn.dataset.busy === "true";
  pickFolderBtn.disabled = !controls.replace || pickFolderBtn.dataset.busy === "true";
  stopServerBtn.disabled = !controls.stop || stopServerBtn.dataset.busy === "true";
  stopServerBtn.textContent = controls.retry ? "Retry cleanup" : "Stop dev server";
}

function applyStatus(status: DesktopStatus): boolean {
  if (backendProtocol === "baseline-v1") {
    sitePathEl.textContent = status.site_path ?? "—";
    serverStatusEl.textContent = status.server_running ? "running" : "stopped";
    serverStatusEl.classList.toggle("running", status.server_running);
    startStudioBtn.disabled = !status.site_valid;
    openPreviewBtn.disabled = !status.site_valid;
    stopServerBtn.disabled = !status.server_running;
    return true;
  }
  if (backendProtocol !== "linux-lifecycle-v1" || !("phase" in status)) {
    throw new Error("Desktop backend protocol mismatch.");
  }
  const next = newerStatus(currentStatus, status);
  if (next !== status) return false;
  currentStatus = next;
  renderStatus(next);
  if (next.phase === "cleanup_failed") {
    showMessage(`Cleanup unverified: ${next.cleanup_error ?? "ownership unavailable"}. Keep Desktop open and retry cleanup.`, true);
  }
  return true;
}

async function refreshStatus() {
  if (!isTauri()) {
    return;
  }

  const status = await invoke<DesktopStatus>("get_status");
  applyStatus(status);
}

async function withBusy(button: HTMLButtonElement, action: () => Promise<void>) {
  if (!backendProtocol) {
    showMessage("Desktop backend protocol unavailable.", true);
    return;
  }
  const label = button.textContent ?? "";
  button.disabled = true;
  button.dataset.busy = "true";

  try {
    await action();
  } finally {
    button.dataset.busy = "";
    button.textContent = label;
    if (backendProtocol === "baseline-v1") button.disabled = false;
    if (currentStatus) renderStatus(currentStatus);
    if (backendProtocol === "baseline-v1") await refreshStatus();
    else await refreshStatus().catch((error) => showMessage(String(error), true));
  }
}

pickFolderBtn.addEventListener("click", () => {
  if (!isTauri()) {
    showMessage(NOT_TAURI_MESSAGE, true);
    return;
  }

  withBusy(pickFolderBtn, async () => {
    clearMessage();

    try {
      const status = await invoke<DesktopStatus>("pick_site_folder");
      applyStatus(status);

      if (status.site_valid) {
        showMessage("Site folder saved. You can open the studio.");
      }
    } catch (error) {
      showMessage(String(error), true);
    }
  });
});

startStudioBtn.addEventListener("click", () => {
  withBusy(startStudioBtn, async () => {
    clearMessage();
    startStudioBtn.textContent = "Starting…";

    try {
      const status = await invoke<DesktopStatus>("start_studio");
      if (backendProtocol === "baseline-v1" || (applyStatus(status) && "phase" in status && status.phase === "running")) {
        showMessage("Studio opened. Edit your site in the new window.");
      }
    } catch (error) {
      showMessage(String(error), true);
    }
  });
});

openPreviewBtn.addEventListener("click", () => {
  withBusy(openPreviewBtn, async () => {
    clearMessage();

    try {
      await invoke("open_preview");
      showMessage("Preview request sent to your default browser. If it does not appear, retry Open preview.");
    } catch (error) {
      showMessage(String(error), true);
    }
  });
});

stopServerBtn.addEventListener("click", () => {
  withBusy(stopServerBtn, async () => {
    clearMessage();

    try {
      const command = currentStatus?.phase === "cleanup_failed" ? "retry_cleanup" : "stop_studio";
      const status = await invoke<DesktopStatus>(command);
      if (backendProtocol === "baseline-v1") {
        showMessage("Dev server stopped.");
      } else if (applyStatus(status)) {
        const feedback = stoppedFeedback(status as LifecycleStatus, currentStatus);
        if (feedback) showMessage(feedback);
      }
    } catch (error) {
      showMessage(String(error), true);
    }
  });
});

window.addEventListener("DOMContentLoaded", () => {
  if (!isTauri()) {
    pickFolderBtn.disabled = true;
    startStudioBtn.disabled = true;
    openPreviewBtn.disabled = true;
    stopServerBtn.disabled = true;
    showMessage(NOT_TAURI_MESSAGE, true);
    return;
  }

  // Backend authority comes from the compiled Rust backend, never browser OS.
  [pickFolderBtn, startStudioBtn, openPreviewBtn, stopServerBtn].forEach((button) => { button.disabled = true; });
  invoke<unknown>("get_backend_protocol").then(async (value) => {
    backendProtocol = selectBackendProtocol(value);
    if (backendProtocol === "linux-lifecycle-v1") {
      await Promise.all([
        listen<LifecycleStatus>("lifecycle-status", ({ payload }) => applyStatus(payload)),
        listen<string>("lifecycle-error", ({ payload }) => showMessage(payload, true)),
      ]);
      window.setInterval(() => {
        refreshStatus().catch((error) => showMessage(String(error), true));
      }, 1000);
    }
    pickFolderBtn.disabled = false;
    await refreshStatus();
  }).catch((error) => showMessage(String(error), true));
});
