// Timing statistics for the benchmark. Pure, unit-tested.

export interface TimingSummary {
  runs: number;
  medianMs: number;
  p90Ms: number;
  meanMs: number;
  minMs: number;
  maxMs: number;
}

/** Percentile with linear interpolation between closest ranks (p in 0..100). */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (idx - lo);
}

export function summarize(timesMs: readonly number[]): TimingSummary {
  const s = [...timesMs].sort((a, b) => a - b);
  const round = (x: number) => Math.round(x * 10) / 10;
  return {
    runs: s.length,
    medianMs: round(percentile(s, 50)),
    p90Ms: round(percentile(s, 90)),
    meanMs: round(s.reduce((a, b) => a + b, 0) / Math.max(1, s.length)),
    minMs: round(s[0] ?? NaN),
    maxMs: round(s[s.length - 1] ?? NaN),
  };
}
