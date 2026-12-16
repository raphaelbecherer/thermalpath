import { bearingDeg, distanceM } from '../routing/geo';
import type { GpsFix } from './types';

export interface VarioConfig {
  /** Least-squares window, s. The vario lags by about half of it. */
  windowS: number;
  /** At least this many fixes and this much time span are needed. */
  minFixes: number;
  minSpanS: number;
  /** Fixes with a worse vertical accuracy (m) are ignored. */
  maxAltAccuracyM: number;
  /** Plausibility clamp, m/s. */
  maxAbsMs: number;
}

export const DEFAULT_VARIO_CONFIG: VarioConfig = {
  windowS: 10,
  minFixes: 3,
  minSpanS: 3,
  maxAltAccuracyM: 60,
  maxAbsMs: 15,
};

/**
 * Smoothed climb rate (m/s) from GPS altitudes: the least-squares slope of altitude over time
 * in the last `windowS` seconds. GPS altitude is noisy, so this is a delayed, averaged vario,
 * never a replacement for a pressure vario. Null when there is not enough data.
 */
export function gpsVario(
  fixes: readonly GpsFix[],
  cfg: VarioConfig = DEFAULT_VARIO_CONFIG,
): number | null {
  const last = fixes[fixes.length - 1];
  if (!last) return null;
  const from = last.time - cfg.windowS * 1000;
  const pts: [number, number][] = [];
  for (let i = fixes.length - 1; i >= 0; i--) {
    const f = fixes[i]!;
    if (f.time < from) break;
    if (f.alt === null || !Number.isFinite(f.alt)) continue;
    if (f.altAccuracy != null && f.altAccuracy > cfg.maxAltAccuracyM) continue;
    pts.push([(f.time - last.time) / 1000, f.alt]);
  }
  if (pts.length < cfg.minFixes) return null;
  const span = pts[0]![0] - pts[pts.length - 1]![0];
  if (span < cfg.minSpanS) return null;
  const n = pts.length;
  const mt = pts.reduce((s, p) => s + p[0], 0) / n;
  const ma = pts.reduce((s, p) => s + p[1], 0) / n;
  let num = 0;
  let den = 0;
  for (const [t, a] of pts) {
    num += (t - mt) * (a - ma);
    den += (t - mt) ** 2;
  }
  if (den === 0) return null;
  const slope = num / den;
  return Math.max(-cfg.maxAbsMs, Math.min(cfg.maxAbsMs, slope));
}

export interface GroundTrack {
  /** Course over ground, degrees from north. */
  courseDeg: number;
  speedMs: number;
}

/**
 * Course and speed over ground: from the device when it reports them (moving), otherwise from
 * the positions in the last `windowS` seconds. Null when not moving enough to tell.
 */
export function groundTrack(
  fixes: readonly GpsFix[],
  windowS = 8,
  minDistanceM = 15,
): GroundTrack | null {
  const last = fixes[fixes.length - 1];
  if (!last) return null;
  if (last.heading != null && Number.isFinite(last.heading) && last.speed != null && last.speed > 1)
    return { courseDeg: ((last.heading % 360) + 360) % 360, speedMs: last.speed };
  let first: GpsFix | null = null;
  for (let i = fixes.length - 2; i >= 0; i--) {
    const f = fixes[i]!;
    if (last.time - f.time > windowS * 1000) break;
    first = f;
  }
  if (!first) return null;
  const d = distanceM(first, last);
  const dt = (last.time - first.time) / 1000;
  if (d < minDistanceM || dt <= 0) return null;
  return { courseDeg: bearingDeg(first, last), speedMs: d / dt };
}

/** Keep only the fixes of the last `keepS` seconds (bounded memory). */
export function trimFixes(fixes: readonly GpsFix[], keepS = 120, max = 600): GpsFix[] {
  const last = fixes[fixes.length - 1];
  if (!last) return [];
  const from = last.time - keepS * 1000;
  const out = fixes.filter((f) => f.time >= from);
  return out.length > max ? out.slice(out.length - max) : out;
}
