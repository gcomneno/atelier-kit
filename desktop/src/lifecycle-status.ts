export type LifecyclePhase = "idle" | "starting" | "running" | "stopping" | "cleanup_failed";
export interface DesktopStatus {
  revision: number;
  generation: number | null;
  phase: LifecyclePhase;
  site_path: string | null;
  site_valid: boolean;
  server_running: boolean;
  closing: boolean;
  original_error: string | null;
  cleanup_error: string | null;
  studio_url: string;
  preview_url: string;
}

/** Used by events, polling and command results alike. Older replies never win. */
export function newerStatus(current: DesktopStatus | null, incoming: DesktopStatus): DesktopStatus {
  return current && incoming.revision < current.revision ? current : incoming;
}

export function lifecycleControls(status: DesktopStatus) {
  const start = status.site_valid && !status.closing && ["idle", "running"].includes(status.phase);
  return {
    start,
    replace: !status.closing && ["idle", "running"].includes(status.phase),
    stop: ["starting", "running", "cleanup_failed"].includes(status.phase),
    retry: status.phase === "cleanup_failed",
  };
}

export function stoppedFeedback(result: DesktopStatus, current: DesktopStatus | null): string | null {
  return result.phase === "idle" && (!current || (current.phase === "idle" && result.revision >= current.revision))
    ? "Dev server stopped. Owned cleanup verified." : null;
}
