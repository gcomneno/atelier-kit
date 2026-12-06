import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { newerStatus, lifecycleControls, stoppedFeedback } from "./lifecycle-status";
import type { DesktopStatus } from "./lifecycle-status";

const NOT_TAURI_MESSAGE =
  "Open Atelier Desktop as a native app, not in the browser: cd desktop && npm run tauri dev";

let currentStatus: DesktopStatus | null = null;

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

function renderStatus(status: DesktopStatus) {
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
  const label = button.textContent ?? "";
  button.disabled = true;
  button.dataset.busy = "true";

  try {
    await action();
  } finally {
    button.dataset.busy = "";
    button.textContent = label;
    if (currentStatus) renderStatus(currentStatus);
    await refreshStatus().catch((error) => showMessage(String(error), true));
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
      if (applyStatus(status) && status.phase === "running") {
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
      showMessage("Preview opened in your browser.");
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
      if (applyStatus(status)) {
        const feedback = stoppedFeedback(status, currentStatus);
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

  Promise.all([
    listen<DesktopStatus>("lifecycle-status", ({ payload }) => applyStatus(payload)),
    listen<string>("lifecycle-error", ({ payload }) => showMessage(payload, true)),
  ]).then(() => refreshStatus()).catch((error) => showMessage(String(error), true));
  window.setInterval(() => {
    refreshStatus().catch((error) => showMessage(String(error), true));
  }, 1000);
});
