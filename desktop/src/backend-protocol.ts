// These values identify the compiled backend contract, not the browser platform.
export type BackendProtocol = "linux-lifecycle-v1" | "baseline-v1";

export function selectBackendProtocol(value: unknown): BackendProtocol {
  if (value === "linux-lifecycle-v1" || value === "baseline-v1") return value;
  throw new Error("Unsupported Desktop backend protocol.");
}
