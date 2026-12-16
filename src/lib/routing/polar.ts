/**
 * Glider polars. A paraglider polar is modelled as a parabola
 *   sink(v) = minSink + k · (v − vMinSink)²
 * fitted so that the best glide (tangent from the origin) is at trim speed with the given
 * glide ratio, and the minimum sink rate is `minSinkMs`. Tangency gives
 *   vMinSink = 2 · minSink · bestGlide − vTrim,   k = 1 / (2 · bestGlide · (vTrim − vMinSink)).
 * Speeds in the spec are km/h (as pilots quote them); the model works in m/s.
 */

export type PolarClass = 'en-a' | 'en-b' | 'en-c';
export type PolarId = PolarClass | 'custom';

export interface PolarSpec {
  /** Hands-up (trim) speed, km/h. Best glide is assumed at trim. */
  trimSpeedKmh: number;
  /** Best glide ratio in still air (e.g. 9 for 9:1). */
  bestGlide: number;
  /** Minimum sink rate, m/s (positive). */
  minSinkMs: number;
  /** Top speed with full speed bar, km/h. */
  maxSpeedKmh: number;
}

/** Typical values per certification class (SPEC §4.3: default EN-B 38 km/h, 9:1, 1.1 m/s). */
export const POLAR_PRESETS: Record<PolarClass, PolarSpec> = {
  'en-a': { trimSpeedKmh: 36, bestGlide: 8.5, minSinkMs: 1.1, maxSpeedKmh: 46 },
  'en-b': { trimSpeedKmh: 38, bestGlide: 9, minSinkMs: 1.1, maxSpeedKmh: 50 },
  'en-c': { trimSpeedKmh: 39, bestGlide: 10, minSinkMs: 1.0, maxSpeedKmh: 55 },
};

export const DEFAULT_POLAR_ID: PolarClass = 'en-b';

export interface Polar extends PolarSpec {
  /** Speed of minimum sink, m/s (the slowest speed the planner flies). */
  vMinSink: number;
  vTrim: number;
  vMax: number;
  /** Curvature of the parabola. */
  k: number;
}

export type PolarIssue = 'trimRange' | 'glideRange' | 'sinkRange' | 'maxBelowTrim' | 'inconsistent';

/** Plausibility limits for a custom polar. */
export const POLAR_LIMITS = {
  trimSpeedKmh: [20, 70],
  bestGlide: [3, 20],
  minSinkMs: [0.5, 3],
  maxSpeedKmh: [20, 100],
} as const;

/** Problems with a (custom) polar spec; empty if it is usable. */
export function validatePolar(s: PolarSpec): PolarIssue[] {
  const out: PolarIssue[] = [];
  const inRange = (x: number, [lo, hi]: readonly [number, number]) =>
    Number.isFinite(x) && x >= lo && x <= hi;
  if (!inRange(s.trimSpeedKmh, POLAR_LIMITS.trimSpeedKmh)) out.push('trimRange');
  if (!inRange(s.bestGlide, POLAR_LIMITS.bestGlide)) out.push('glideRange');
  if (!inRange(s.minSinkMs, POLAR_LIMITS.minSinkMs)) out.push('sinkRange');
  if (!(s.maxSpeedKmh >= s.trimSpeedKmh)) out.push('maxBelowTrim');
  if (out.length === 0) {
    // Min sink must happen below trim speed, and the sink at trim (vTrim / glide) must exceed it.
    const vTrim = s.trimSpeedKmh / 3.6;
    const vMs = 2 * s.minSinkMs * s.bestGlide - vTrim;
    if (!(vMs > 0.4 * vTrim && vMs < vTrim)) out.push('inconsistent');
  }
  return out;
}

/** Build the polar model. Inconsistent specs are clamped (min sink speed 40–95 % of trim). */
export function buildPolar(s: PolarSpec): Polar {
  const vTrim = s.trimSpeedKmh / 3.6;
  const vMinSink = Math.min(
    0.95 * vTrim,
    Math.max(0.4 * vTrim, 2 * s.minSinkMs * s.bestGlide - vTrim),
  );
  const k = 1 / (2 * s.bestGlide * (vTrim - vMinSink));
  return { ...s, vMinSink, vTrim, vMax: Math.max(vTrim, s.maxSpeedKmh / 3.6), k };
}

/** Sink rate (m/s, positive) at airspeed v (m/s). */
export function sinkRate(p: Polar, v: number): number {
  return p.minSinkMs + p.k * (v - p.vMinSink) ** 2;
}

/** The polar for a selector value; `custom` uses the given spec. */
export function polarFor(id: PolarId, custom?: PolarSpec): Polar {
  if (id === 'custom' && custom) return buildPolar(custom);
  return buildPolar(POLAR_PRESETS[id === 'custom' ? DEFAULT_POLAR_ID : id]);
}
