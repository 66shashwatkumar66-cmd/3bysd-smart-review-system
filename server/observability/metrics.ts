/**
 * In-process metrics registry. Intentionally dependency-free: numbers are
 * exposed on /api/health for single-instance visibility. For fleet-wide
 * metrics, wire the same interface to Cloud Monitoring or OpenTelemetry.
 */

export interface TimingSummary {
  count: number;
  totalMs: number;
  maxMs: number;
}

export interface MetricsSnapshot {
  startedAt: string;
  uptimeSeconds: number;
  counters: Record<string, number>;
  timings: Record<string, TimingSummary>;
}

const counters = new Map<string, number>();
const timings = new Map<string, TimingSummary>();
const startedAt = new Date();

export function incrementCounter(name: string, by = 1): void {
  counters.set(name, (counters.get(name) || 0) + by);
}

export function observeTiming(name: string, ms: number): void {
  const current = timings.get(name) || { count: 0, totalMs: 0, maxMs: 0 };
  current.count += 1;
  current.totalMs += Math.max(0, ms);
  current.maxMs = Math.max(current.maxMs, ms);
  timings.set(name, current);
}

export function snapshotMetrics(): MetricsSnapshot {
  return {
    startedAt: startedAt.toISOString(),
    uptimeSeconds: Math.round((Date.now() - startedAt.getTime()) / 1000),
    counters: Object.fromEntries([...counters.entries()].sort(([a], [b]) => a.localeCompare(b))),
    timings: Object.fromEntries([...timings.entries()].sort(([a], [b]) => a.localeCompare(b))),
  };
}

/** Test helper. */
export function resetMetrics(): void {
  counters.clear();
  timings.clear();
}
