import { distanceM, type LatLon } from '../routing/geo';
import { flownTurnpoints, freeDistanceM } from './freeDistance';
import { fixAltitude } from './parser';
import type { IgcFlight } from './types';

/** Tunable thresholds of the flight analysis. */
export interface AnalysisConfig {
  /** Vario (climb rate) is the altitude change over a centred window of this length (s). */
  varioWindowS: number;
  /** Ground speed over a centred window (s). */
  speedWindowS: number;
  /** Turn rate is the net heading change over a centred window (s). */
  turnWindowS: number;
  /** Circling: |net turn rate| at least this (°/s). A 360° in 60 s is 6 °/s. */
  circlingTurnRate: number;
  /** Circling runs shorter than this are ignored (s). */
  minCirclingS: number;
  /** Circling runs separated by a straight bit shorter than this are merged (s). */
  mergeGapS: number;
  /** A thermal needs this average climb (m/s) over its circling run… */
  minThermalClimb: number;
  /** …and this height gain (m). */
  minThermalGain: number;
  /** Flying: ground speed at least this (m/s) for takeoffHoldS. */
  takeoffSpeed: number;
  takeoffHoldS: number;
}

export const DEFAULT_ANALYSIS_CONFIG: AnalysisConfig = {
  varioWindowS: 10,
  speedWindowS: 10,
  turnWindowS: 20,
  circlingTurnRate: 6,
  minCirclingS: 40,
  mergeGapS: 20,
  minThermalClimb: 0.3,
  minThermalGain: 50,
  takeoffSpeed: 4,
  takeoffHoldS: 20,
};

/** One analysed fix. Arrays-of-structs keep the UI code simple; 3 h at 1 s is ~11 000 points. */
export interface TrackPoint extends LatLon {
  /** UTC ms. */
  time: number;
  alt: number;
  /** Smoothed climb rate (m/s). */
  vario: number;
  /** Smoothed ground speed (m/s). */
  speed: number;
  /** Net turn rate (°/s, positive = right / clockwise). */
  turnRate: number;
  circling: boolean;
}

export interface Thermal extends LatLon {
  id: number;
  /** Indices into the track points (inclusive). */
  startIndex: number;
  endIndex: number;
  /** UTC ms. */
  entryTime: number;
  exitTime: number;
  durationS: number;
  entryAlt: number;
  exitAlt: number;
  heightGain: number;
  /** Height gain / duration (m/s). */
  avgClimb: number;
  /** Best smoothed vario inside the thermal (m/s). */
  maxClimb: number;
  /** Where the circling started (closer to the trigger than the drifted centre). */
  entry: LatLon;
  direction: 'left' | 'right';
}

export interface FlightStats {
  takeoffIndex: number;
  landingIndex: number;
  takeoff: LatLon & { time: number; alt: number };
  landing: LatLon & { time: number; alt: number };
  durationS: number;
  /** Sum of the leg lengths between fixes while flying (km). */
  trackKm: number;
  /** Free distance over up to three turnpoints (km), as flight contests score it. */
  freeKm: number;
  /** Turnpoints of the task the flight amounts to (none for a straight one). */
  turnpoints: LatLon[];
  /** Takeoff → landing (km). */
  straightKm: number;
  /** Farthest point from takeoff (km). */
  maxFromTakeoffKm: number;
  farthest: LatLon;
  maxAlt: number;
  minAlt: number;
  /** Sum of all climbs, from 10 s-smoothed altitudes (m). */
  totalClimbM: number;
  maxClimb: number;
  maxSink: number;
  avgSpeedKmh: number;
  thermalCount: number;
  thermalTimeS: number;
  circlingTimeS: number;
  /** Height gain in thermals / time in thermals (m/s), NaN without thermals. */
  avgThermalClimb: number;
  /** Ground distance / height lost while not circling, NaN if no height was lost. */
  glideRatio: number;
}

export interface FlightAnalysis {
  points: TrackPoint[];
  thermals: Thermal[];
  stats: FlightStats;
}

function wrap180(d: number): number {
  return ((((d + 180) % 360) + 360) % 360) - 180;
}

/** Fast local bearing for short legs (equirectangular), degrees 0..360. */
function legBearing(a: LatLon, b: LatLon): number {
  const dy = b.lat - a.lat;
  const dx = (b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180);
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

/** Fast local distance for short legs (equirectangular), metres. */
function legDistance(a: LatLon, b: LatLon): number {
  const dy = (b.lat - a.lat) * 111_195;
  const dx = (b.lon - a.lon) * 111_195 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

/**
 * For each i, the window [lo, hi] of indices with |t − t_i| ≤ half; returns the rate
 * (cum[hi] − cum[lo]) / (t[hi] − t[lo]) using two pointers (O(n)).
 */
function windowRate(t: Float64Array, cum: Float64Array, half: number): Float64Array {
  const n = t.length;
  const out = new Float64Array(n);
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    while (t[lo]! < t[i]! - half) lo++;
    if (hi < i) hi = i;
    while (hi + 1 < n && t[hi + 1]! <= t[i]! + half) hi++;
    const dt = t[hi]! - t[lo]!;
    out[i] = dt > 0 ? (cum[hi]! - cum[lo]!) / dt : 0;
  }
  return out;
}

/** Smoothed per-fix values: altitude, vario, ground speed, turn rate. */
export function trackPoints(flight: IgcFlight, cfg = DEFAULT_ANALYSIS_CONFIG): TrackPoint[] {
  const fx = flight.fixes;
  const n = fx.length;
  const t = new Float64Array(n);
  const alt = new Float64Array(n);
  const dist = new Float64Array(n);
  const heading = new Float64Array(n);
  const t0 = fx[0]?.time ?? 0;
  for (let i = 0; i < n; i++) {
    const f = fx[i]!;
    t[i] = (f.time - t0) / 1000;
    alt[i] = fixAltitude(f, flight.altitudeSource);
    if (i > 0) dist[i] = dist[i - 1]! + legDistance(fx[i - 1]!, f);
  }
  // Heading change accumulated along the track; legs under 1 m keep the previous heading.
  let lastBearing = NaN;
  for (let i = 1; i < n; i++) {
    const d = legDistance(fx[i - 1]!, fx[i]!);
    let delta = 0;
    if (d >= 1) {
      const b = legBearing(fx[i - 1]!, fx[i]!);
      if (!Number.isNaN(lastBearing)) delta = wrap180(b - lastBearing);
      lastBearing = b;
    }
    heading[i] = heading[i - 1]! + delta;
  }
  const vario = windowRate(t, alt, cfg.varioWindowS / 2);
  const speed = windowRate(t, dist, cfg.speedWindowS / 2);
  const turn = windowRate(t, heading, cfg.turnWindowS / 2);
  const out: TrackPoint[] = new Array<TrackPoint>(n);
  for (let i = 0; i < n; i++) {
    const f = fx[i]!;
    out[i] = {
      time: f.time,
      lat: f.lat,
      lon: f.lon,
      alt: alt[i]!,
      vario: vario[i]!,
      speed: speed[i]!,
      turnRate: turn[i]!,
      circling: Math.abs(turn[i]!) >= cfg.circlingTurnRate,
    };
  }
  return out;
}

/** First and last index of sustained flight (ground speed ≥ takeoffSpeed for takeoffHoldS). */
export function flightBounds(
  pts: readonly TrackPoint[],
  cfg = DEFAULT_ANALYSIS_CONFIG,
): { takeoff: number; landing: number } {
  const n = pts.length;
  if (n === 0) return { takeoff: 0, landing: 0 };
  const sustained = (from: number, step: 1 | -1): number => {
    let runStart = -1;
    for (let i = from; i >= 0 && i < n; i += step) {
      if (pts[i]!.speed >= cfg.takeoffSpeed) {
        if (runStart < 0) runStart = i;
        if (Math.abs(pts[i]!.time - pts[runStart]!.time) / 1000 >= cfg.takeoffHoldS)
          return runStart;
      } else runStart = -1;
    }
    return -1;
  };
  const takeoff = sustained(0, 1);
  const landing = sustained(n - 1, -1);
  if (takeoff < 0 || landing < 0 || landing <= takeoff) return { takeoff: 0, landing: n - 1 };
  return { takeoff, landing };
}

/** Runs of circling fixes within [from, to], gaps ≤ mergeGapS merged, runs ≥ minCirclingS. */
export function circlingRuns(
  pts: readonly TrackPoint[],
  from: number,
  to: number,
  cfg = DEFAULT_ANALYSIS_CONFIG,
): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  let start = -1;
  for (let i = from; i <= to + 1; i++) {
    const c = i <= to && pts[i]!.circling;
    if (c && start < 0) start = i;
    else if (!c && start >= 0) {
      runs.push([start, i - 1]);
      start = -1;
    }
  }
  const merged: Array<[number, number]> = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && (pts[r[0]]!.time - pts[last[1]]!.time) / 1000 <= cfg.mergeGapS) last[1] = r[1];
    else merged.push([r[0], r[1]]);
  }
  return merged.filter(([a, b]) => (pts[b]!.time - pts[a]!.time) / 1000 >= cfg.minCirclingS);
}

/**
 * Thermals: circling runs with a positive climb (average ≥ minThermalClimb and gain ≥
 * minThermalGain), trimmed to the part between the lowest point and the top. Circling in sink
 * (searching) is not a thermal.
 */
export function detectThermals(
  pts: readonly TrackPoint[],
  from: number,
  to: number,
  cfg = DEFAULT_ANALYSIS_CONFIG,
): Thermal[] {
  const out: Thermal[] = [];
  for (const [ra, rb] of circlingRuns(pts, from, to, cfg)) {
    // Trim to the climbing part: from the lowest point before the top to the top. Circling on
    // in sink after the lift died (or searching before it) is not part of the thermal.
    let b = ra;
    for (let i = ra; i <= rb; i++) if (pts[i]!.alt > pts[b]!.alt) b = i;
    let a = ra;
    for (let i = ra; i <= b; i++) if (pts[i]!.alt < pts[a]!.alt) a = i;
    if (b <= a) continue;
    const pa = pts[a]!;
    const pb = pts[b]!;
    const durationS = (pb.time - pa.time) / 1000;
    const gain = pb.alt - pa.alt;
    const avgClimb = gain / durationS;
    if (gain < cfg.minThermalGain || avgClimb < cfg.minThermalClimb) continue;
    let lat = 0;
    let lon = 0;
    let maxClimb = -Infinity;
    let turn = 0;
    for (let i = a; i <= b; i++) {
      const p = pts[i]!;
      lat += p.lat;
      lon += p.lon;
      turn += p.turnRate;
      if (p.vario > maxClimb) maxClimb = p.vario;
    }
    const k = b - a + 1;
    out.push({
      id: out.length,
      lat: lat / k,
      lon: lon / k,
      startIndex: a,
      endIndex: b,
      entryTime: pa.time,
      exitTime: pb.time,
      durationS,
      entryAlt: pa.alt,
      exitAlt: pb.alt,
      heightGain: gain,
      avgClimb,
      maxClimb,
      entry: { lat: pa.lat, lon: pa.lon },
      direction: turn >= 0 ? 'right' : 'left',
    });
  }
  return out;
}

/** Flight statistics over the flying part of the track. */
export function flightStats(
  pts: readonly TrackPoint[],
  thermals: readonly Thermal[],
  bounds: { takeoff: number; landing: number },
  cfg = DEFAULT_ANALYSIS_CONFIG,
): FlightStats {
  const { takeoff: a, landing: b } = bounds;
  const pa = pts[a]!;
  const pb = pts[b]!;
  let trackM = 0;
  let maxAlt = -Infinity;
  let minAlt = Infinity;
  let maxClimb = -Infinity;
  let maxSink = Infinity;
  let maxFrom = 0;
  let farthest: LatLon = { lat: pa.lat, lon: pa.lon };
  let glideM = 0;
  let glideLoss = 0;
  let circlingS = 0;
  for (let i = a; i <= b; i++) {
    const p = pts[i]!;
    if (p.alt > maxAlt) maxAlt = p.alt;
    if (p.alt < minAlt) minAlt = p.alt;
    if (p.vario > maxClimb) maxClimb = p.vario;
    if (p.vario < maxSink) maxSink = p.vario;
    if (i > a) {
      const q = pts[i - 1]!;
      const d = legDistance(q, p);
      trackM += d;
      const dt = (p.time - q.time) / 1000;
      if (p.circling) circlingS += dt;
      else {
        glideM += d;
        glideLoss += q.alt - p.alt;
      }
    }
    const from = legDistance(pa, p);
    if (from > maxFrom) {
      maxFrom = from;
      farthest = { lat: p.lat, lon: p.lon };
    }
  }
  // Total climb from 10 s-smoothed altitudes, so GPS/baro noise does not add up.
  let totalClimb = 0;
  let lastAlt = pa.alt;
  let lastT = pa.time;
  for (let i = a + 1; i <= b; i++) {
    const p = pts[i]!;
    if ((p.time - lastT) / 1000 >= cfg.varioWindowS || i === b) {
      if (p.alt > lastAlt) totalClimb += p.alt - lastAlt;
      lastAlt = p.alt;
      lastT = p.time;
    }
  }
  const durationS = (pb.time - pa.time) / 1000;
  const thermalTimeS = thermals.reduce((s, th) => s + th.durationS, 0);
  const thermalGain = thermals.reduce((s, th) => s + th.heightGain, 0);
  const flown = pts.slice(a, b + 1);
  return {
    takeoffIndex: a,
    landingIndex: b,
    takeoff: { lat: pa.lat, lon: pa.lon, time: pa.time, alt: pa.alt },
    landing: { lat: pb.lat, lon: pb.lon, time: pb.time, alt: pb.alt },
    durationS,
    trackKm: trackM / 1000,
    freeKm: freeDistanceM(flown) / 1000,
    turnpoints: flownTurnpoints(flown),
    straightKm: distanceM(pa, pb) / 1000,
    maxFromTakeoffKm: maxFrom / 1000,
    farthest,
    maxAlt,
    minAlt,
    totalClimbM: totalClimb,
    maxClimb,
    maxSink,
    avgSpeedKmh: durationS > 0 ? (trackM / durationS) * 3.6 : 0,
    thermalCount: thermals.length,
    thermalTimeS,
    circlingTimeS: circlingS,
    avgThermalClimb: thermalTimeS > 0 ? thermalGain / thermalTimeS : NaN,
    glideRatio: glideLoss > 0 ? glideM / glideLoss : NaN,
  };
}

/** Parse result → track points, thermals and stats (SPEC §5 Phase 3). */
export function analyzeFlight(flight: IgcFlight, cfg = DEFAULT_ANALYSIS_CONFIG): FlightAnalysis {
  const points = trackPoints(flight, cfg);
  const bounds = flightBounds(points, cfg);
  const thermals = detectThermals(points, bounds.takeoff, bounds.landing, cfg);
  return { points, thermals, stats: flightStats(points, thermals, bounds, cfg) };
}

/** One coloured piece of the track for the map. */
export interface ClimbSegment {
  /** [lon, lat] pairs (GeoJSON order), sharing end points with the neighbours. */
  coords: Array<[number, number]>;
  /** Mean vario over the piece (m/s). */
  vario: number;
}

/**
 * Split the flying part of the track into at most `maxSegments` pieces, each coloured by its
 * mean climb rate. Neighbouring pieces share their end point so the line is continuous.
 */
export function climbSegments(
  pts: readonly TrackPoint[],
  from: number,
  to: number,
  maxSegments = 3000,
): ClimbSegment[] {
  const n = to - from + 1;
  if (n < 2) return [];
  const k = Math.max(1, Math.ceil((n - 1) / maxSegments));
  const out: ClimbSegment[] = [];
  for (let a = from; a < to; a += k) {
    const b = Math.min(to, a + k);
    const coords: Array<[number, number]> = [];
    let v = 0;
    for (let i = a; i <= b; i++) {
      coords.push([pts[i]!.lon, pts[i]!.lat]);
      if (i > a) v += pts[i]!.vario;
    }
    out.push({ coords, vario: v / (b - a) });
  }
  return out;
}
