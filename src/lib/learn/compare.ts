import type { FlightStats, Thermal, TrackPoint } from '../igc';
import { distanceM, type LatLon } from '../routing/geo';
import type { TaskPoint } from '../routing/planner';
import type { ThermalCluster } from '../routing/thermals';

/** Thresholds for comparing a flight with the forecast. */
export interface CompareConfig {
  /** A landing this close to takeoff (m) makes the flight a closed (out-and-return) task. */
  closedTaskM: number;
  /** …if the flight went at least this far out (m). */
  minOutM: number;
  /** "High-score" forecast thermals: score at least this. */
  missedMinScore: number;
  /** A forecast thermal within this distance of one you climbed in counts as used (m). */
  usedRadiusM: number;
  /** Must arrive this high above the terrain at the missed thermal (m). */
  glideMarginM: number;
  /** Glide ratio used for reachability = polar best glide × this (wind, speed to fly). */
  glideSafety: number;
  /** Check the track every … s while gliding. */
  sampleEveryS: number;
  /** Missed thermals within this distance of each other are listed once (m). */
  dedupeM: number;
  maxMissed: number;
  /** A thermal is weak if its climb is below this fraction of your reference climb. */
  weakFraction: number;
  /** Reference climb = mean climb of your best … of thermals (by climb). */
  bestShare: number;
}

export const DEFAULT_COMPARE_CONFIG: CompareConfig = {
  closedTaskM: 3000,
  minOutM: 5000,
  missedMinScore: 45,
  usedRadiusM: 1500,
  glideMarginM: 300,
  glideSafety: 0.8,
  sampleEveryS: 30,
  dedupeM: 2000,
  maxMissed: 10,
  weakFraction: 0.6,
  bestShare: 1 / 3,
};

/**
 * The planner task for the same flight: takeoff → landing, or takeoff → farthest point →
 * landing when the flight returned near its takeoff (out-and-return / local flight).
 */
export function flightTask(stats: FlightStats, cfg = DEFAULT_COMPARE_CONFIG): TaskPoint[] {
  const launch: TaskPoint = {
    lat: stats.takeoff.lat,
    lon: stats.takeoff.lon,
    altitude: stats.takeoff.alt,
    name: 'Takeoff',
  };
  const landing: TaskPoint = { lat: stats.landing.lat, lon: stats.landing.lon, name: 'Landing' };
  const closed = stats.straightKm * 1000 <= cfg.closedTaskM;
  if (closed && stats.maxFromTakeoffKm * 1000 >= cfg.minOutM)
    return [launch, { ...stats.farthest, name: 'Turnpoint' }, landing];
  return [launch, landing];
}

/** Forecast thermal waypoints valid from `time` (UTC ms) for one hour. */
export interface HourlyCandidates {
  time: number;
  clusters: readonly ThermalCluster[];
}

export interface MissedThermal extends LatLon {
  score: number;
  climb: number;
  confidence: number;
  /** When it was within glide (UTC ms): the moment with the most height to spare. */
  time: number;
  /** Distance from the track at that moment (m). */
  distanceM: number;
  /** Height above the terrain on arrival at that moment (m). */
  arrivalAglM: number;
  /** Your altitude at that moment (m). */
  pilotAlt: number;
}

export interface MissedInput {
  points: readonly TrackPoint[];
  from: number;
  to: number;
  thermals: readonly Pick<Thermal, 'lat' | 'lon' | 'entry'>[];
  candidates: readonly HourlyCandidates[];
  /** Still-air best glide ratio of the glider. */
  glideRatio: number;
  elevationAt: (lat: number, lon: number) => number;
}

/** The candidate hour for a time: the latest one starting at or before it (else the first). */
function hourFor(c: readonly HourlyCandidates[], time: number): HourlyCandidates | undefined {
  let best: HourlyCandidates | undefined;
  for (const h of c) if (h.time <= time && (!best || h.time > best.time)) best = h;
  return best ?? c[0];
}

/**
 * "Missed thermals within glide range": high-score forecast thermal waypoints that were within
 * safe glide (best glide × safety, arriving glideMarginM above the terrain) at some moment of
 * a glide, but where you never climbed (no thermal of yours within usedRadiusM). Sorted by
 * score; nearby ones are listed once.
 */
export function missedThermals(i: MissedInput, cfg = DEFAULT_COMPARE_CONFIG): MissedThermal[] {
  const used = (p: LatLon) =>
    i.thermals.some(
      (t) => distanceM(p, t) <= cfg.usedRadiusM || distanceM(p, t.entry) <= cfg.usedRadiusM,
    );
  const ratio = i.glideRatio * cfg.glideSafety;
  const best = new Map<ThermalCluster, MissedThermal>();
  const usedCache = new Map<ThermalCluster, boolean>();
  let lastT = -Infinity;
  for (let k = i.from; k <= i.to; k++) {
    const p = i.points[k]!;
    if (p.circling || (p.time - lastT) / 1000 < cfg.sampleEveryS) continue;
    lastT = p.time;
    const hour = hourFor(i.candidates, p.time);
    if (!hour) continue;
    for (const c of hour.clusters) {
      if (c.score < cfg.missedMinScore) continue;
      const d = distanceM(p, c);
      const elev = Number.isFinite(c.elevation) ? c.elevation : i.elevationAt(c.lat, c.lon);
      const arrival = p.alt - d / ratio - elev;
      if (arrival < cfg.glideMarginM) continue;
      let u = usedCache.get(c);
      if (u === undefined) {
        u = used(c);
        usedCache.set(c, u);
      }
      if (u) continue;
      const prev = best.get(c);
      if (!prev || arrival > prev.arrivalAglM)
        best.set(c, {
          lat: c.lat,
          lon: c.lon,
          score: c.score,
          climb: c.climb,
          confidence: c.confidence,
          time: p.time,
          distanceM: d,
          arrivalAglM: arrival,
          pilotAlt: p.alt,
        });
    }
  }
  const all = [...best.values()].sort((a, b) => b.score - a.score || a.distanceM - b.distanceM);
  const out: MissedThermal[] = [];
  for (const m of all) {
    if (out.some((o) => distanceM(o, m) < cfg.dedupeM)) continue;
    out.push(m);
    if (out.length >= cfg.maxMissed) break;
  }
  return out;
}

export interface WeakClimb {
  thermalId: number;
  avgClimb: number;
  durationS: number;
  /** Time you would have saved gaining the same height at the reference climb (s). */
  lostS: number;
}

export interface WeakClimbSummary {
  /** Mean climb of your best thermals (m/s), NaN without thermals. */
  referenceClimb: number;
  weak: WeakClimb[];
  totalLostS: number;
}

/**
 * Time lost in weak climbs: thermals climbing at less than weakFraction × your reference
 * climb (the mean of your best third of thermals, or `referenceClimb` if given). Lost time =
 * time in the thermal − height gained / reference climb.
 */
export function weakClimbs(
  thermals: readonly Thermal[],
  referenceClimb?: number,
  cfg = DEFAULT_COMPARE_CONFIG,
): WeakClimbSummary {
  if (thermals.length === 0) return { referenceClimb: NaN, weak: [], totalLostS: 0 };
  let ref = referenceClimb;
  if (ref === undefined || !Number.isFinite(ref) || ref <= 0) {
    const sorted = thermals.map((t) => t.avgClimb).sort((a, b) => b - a);
    const k = Math.max(1, Math.round(sorted.length * cfg.bestShare));
    ref = sorted.slice(0, k).reduce((a, b) => a + b, 0) / k;
  }
  const weak: WeakClimb[] = [];
  for (const t of thermals) {
    if (t.avgClimb >= cfg.weakFraction * ref) continue;
    const lostS = Math.max(0, t.durationS - t.heightGain / ref);
    weak.push({ thermalId: t.id, avgClimb: t.avgClimb, durationS: t.durationS, lostS });
  }
  return { referenceClimb: ref, weak, totalLostS: weak.reduce((s, w) => s + w.lostS, 0) };
}

export interface ThermalForecast {
  thermalId: number;
  /** Forecast score / climb at the thermal for its hour; NaN where there is no forecast. */
  score: number;
  climb: number;
  measured: number;
}

export interface ForecastMatch {
  perThermal: ThermalForecast[];
  /** Share of your thermals where the forecast score was at least `minScore`. */
  hitRate: number;
  /** Median of measured / forecast climb (calibration hint), NaN if unknown. */
  climbRatio: number;
}

/** How the forecast did at the thermals you actually used. */
export function forecastMatch(
  thermals: readonly Thermal[],
  forecastAt: (t: Thermal) => { score: number; climb: number } | null,
  minScore: number,
): ForecastMatch {
  const perThermal = thermals.map((t) => {
    const f = forecastAt(t);
    return {
      thermalId: t.id,
      score: f?.score ?? NaN,
      climb: f?.climb ?? NaN,
      measured: t.avgClimb,
    };
  });
  const known = perThermal.filter((p) => Number.isFinite(p.score));
  const hitRate =
    known.length > 0 ? known.filter((p) => p.score >= minScore).length / known.length : NaN;
  const ratios = known
    .filter((p) => Number.isFinite(p.climb) && p.climb > 0.1)
    .map((p) => p.measured / p.climb)
    .sort((a, b) => a - b);
  const climbRatio =
    ratios.length === 0
      ? NaN
      : ratios.length % 2
        ? ratios[(ratios.length - 1) / 2]!
        : (ratios[ratios.length / 2 - 1]! + ratios[ratios.length / 2]!) / 2;
  return { perThermal, hitRate, climbRatio };
}
