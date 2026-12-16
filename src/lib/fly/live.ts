import { distanceM, type LatLon } from '../routing/geo';
import type { ThermalCluster } from '../routing/thermals';
import type { LiveAircraft, LiveThermal } from './types';

/** How live pilot climbs change the target choice (documented in the README). */
export interface LiveBoostConfig {
  /** Live thermals older than this are ignored, s. */
  maxAgeS: number;
  /** A forecast thermal within this distance of a live one is boosted, m. */
  radiusM: number;
  /** Largest climb multiplier (fresh, ≥ refClimbMs). */
  maxBoost: number;
  /** A live climb this strong gives the full boost, m/s. */
  refClimbMs: number;
  /** Live climbs weaker than this are ignored, m/s. */
  minClimbMs: number;
}

export const DEFAULT_LIVE_BOOST: LiveBoostConfig = {
  maxAgeS: 600,
  radiusM: 1000,
  maxBoost: 0.5,
  refClimbMs: 2,
  minClimbMs: 0.3,
};

/** 1 for a thermal seen just now, falling linearly to 0 at maxAgeS. */
export function freshness(ageS: number, maxAgeS: number): number {
  return Math.max(0, Math.min(1, 1 - ageS / maxAgeS));
}

function usable(t: LiveThermal, cfg: LiveBoostConfig): boolean {
  return t.ageS < cfg.maxAgeS && t.climbMs >= cfg.minClimbMs && Number.isFinite(t.lat);
}

/**
 * Climb multiplier (≥ 1) for a forecast thermal from live climbs nearby:
 * 1 + maxBoost · freshness · min(1, liveClimb / refClimb), the strongest live thermal within
 * radiusM counting.
 */
export function liveBoost(
  p: LatLon,
  live: readonly LiveThermal[],
  cfg: LiveBoostConfig = DEFAULT_LIVE_BOOST,
): number {
  let best = 1;
  for (const t of live) {
    if (!usable(t, cfg) || distanceM(p, t) > cfg.radiusM) continue;
    const b =
      1 + cfg.maxBoost * freshness(t.ageS, cfg.maxAgeS) * Math.min(1, t.climbMs / cfg.refClimbMs);
    best = Math.max(best, b);
  }
  return best;
}

export interface BoostedThermals {
  thermals: ThermalCluster[];
  /** Ids of forecast thermals that were boosted and of live-only thermals that were added. */
  boosted: Set<number>;
  liveIds: Set<number>;
}

/**
 * Merge live climbs into the forecast thermal waypoints: forecast thermals near a live climb get
 * their climb multiplied by liveBoost and their confidence raised (to ≥ 0.5 + 0.4 · freshness);
 * a live climb with no forecast thermal within radiusM becomes a waypoint of its own (climb =
 * observed climb / climbEfficiency, so the planner's net climb matches what pilots get there;
 * confidence 0.2 + 0.6 · freshness; ceiling from the forecast there, else the highest altitude
 * seen + 300 m).
 */
export function mergeLiveThermals(
  forecast: readonly ThermalCluster[],
  live: readonly LiveThermal[],
  opts: {
    ceilingAt: (lat: number, lon: number) => number;
    elevationAt: (lat: number, lon: number) => number;
    climbEfficiency: number;
    firstId?: number;
  },
  cfg: LiveBoostConfig = DEFAULT_LIVE_BOOST,
): BoostedThermals {
  const boosted = new Set<number>();
  const liveIds = new Set<number>();
  const fresh = live.filter((t) => usable(t, cfg));
  const thermals = forecast.map((th) => {
    const b = liveBoost(th, fresh, cfg);
    if (b <= 1) return th;
    boosted.add(th.id);
    const near = fresh.filter((t) => distanceM(th, t) <= cfg.radiusM);
    const f = Math.max(...near.map((t) => freshness(t.ageS, cfg.maxAgeS)));
    return { ...th, climb: th.climb * b, confidence: Math.max(th.confidence, 0.5 + 0.4 * f) };
  });
  let id = opts.firstId ?? Math.max(1_000_000, ...forecast.map((t) => t.id + 1));
  for (const t of fresh) {
    if (forecast.some((th) => distanceM(th, t) <= cfg.radiusM)) continue;
    if (thermals.some((th) => liveIds.has(th.id) && distanceM(th, t) <= cfg.radiusM)) continue;
    const fcCeiling = opts.ceilingAt(t.lat, t.lon);
    const ceiling = Number.isFinite(fcCeiling)
      ? Math.max(fcCeiling, t.topM ?? -Infinity)
      : (t.topM ?? NaN) + 300;
    if (!Number.isFinite(ceiling)) continue;
    const f = freshness(t.ageS, cfg.maxAgeS);
    liveIds.add(id);
    thermals.push({
      id: id++,
      lat: t.lat,
      lon: t.lon,
      score: 50,
      confidence: 0.2 + 0.6 * f,
      climb: t.climbMs / opts.climbEfficiency,
      ceiling,
      elevation: opts.elevationAt(t.lat, t.lon),
      cells: 1,
    });
  }
  return { thermals, boosted, liveIds };
}

export interface RelaySnapshot {
  type: 'snapshot';
  /** Server time, ms. */
  time: number;
  aircraft: LiveAircraft[];
  thermals: LiveThermal[];
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const numOrNull = (x: unknown): number | null => (num(x) ? x : null);
const latLon = (o: Record<string, unknown>) =>
  num(o.lat) && num(o.lon) && Math.abs(o.lat) <= 90 && Math.abs(o.lon) <= 180;

/**
 * Parse a relay WebSocket message (`/ws` of the server in /server). Anything malformed is
 * dropped; null when the message is not a snapshot.
 */
export function parseRelayMessage(text: string): RelaySnapshot | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(json) || json.type !== 'snapshot') return null;
  const aircraft: LiveAircraft[] = [];
  for (const a of Array.isArray(json.aircraft) ? json.aircraft : []) {
    if (!isObj(a) || !latLon(a) || typeof a.id !== 'string') continue;
    aircraft.push({
      id: a.id.slice(0, 32),
      lat: a.lat as number,
      lon: a.lon as number,
      altM: numOrNull(a.alt_m),
      climbMs: numOrNull(a.climb_ms),
      circling: a.circling === true,
      trackDeg: numOrNull(a.track_deg),
      speedKmh: numOrNull(a.speed_kmh),
      ageS: num(a.age_s) ? a.age_s : 0,
      type: typeof a.type === 'string' ? a.type.slice(0, 32) : 'unknown',
    });
  }
  const thermals: LiveThermal[] = [];
  for (const t of Array.isArray(json.thermals) ? json.thermals : []) {
    if (!isObj(t) || !latLon(t) || !num(t.climb_ms)) continue;
    thermals.push({
      lat: t.lat as number,
      lon: t.lon as number,
      climbMs: t.climb_ms,
      topM: numOrNull(t.top_m),
      ageS: num(t.age_s) ? t.age_s : 0,
      pilots: num(t.pilots) ? Math.max(1, Math.round(t.pilots)) : 1,
    });
  }
  return { type: 'snapshot', time: num(json.time) ? json.time : 0, aircraft, thermals };
}

/**
 * WebSocket URL for the relay around a position. The position is rounded to 0.01° (~1 km):
 * the relay only needs the area, not where exactly the pilot is.
 */
export function relaySocketUrl(base: string, p: LatLon, radiusKm: number): string {
  const u = new URL(base);
  u.protocol = u.protocol === 'https:' || u.protocol === 'wss:' ? 'wss:' : 'ws:';
  u.pathname = u.pathname.replace(/\/+$/, '') + '/ws';
  u.search = '';
  u.searchParams.set('lat', p.lat.toFixed(2));
  u.searchParams.set('lon', p.lon.toFixed(2));
  u.searchParams.set('radius_km', String(Math.round(radiusKm)));
  return u.toString();
}

/** Re-subscribe when the pilot moved this far from the subscribed centre. */
export function needsResubscribe(centre: LatLon | null, p: LatLon, maxShiftKm = 5): boolean {
  return !centre || distanceM(centre, p) > maxShiftKm * 1000;
}
