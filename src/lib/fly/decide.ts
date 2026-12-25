import { airspaceCeilingAt, segmentCeiling, type RestrictedArea } from '../routing/airspace';
import { routeConfig, type RouteConfig } from '../routing/config';
import { distanceM, type LatLon } from '../routing/geo';
import type { Wind } from '../routing/glide';
import { planRoute, type PlanStatus, type PlannedRoute, type TaskPoint } from '../routing/planner';
import type { Polar } from '../routing/polar';
import { withinReach, type ThermalCluster } from '../routing/thermals';
import { glideToTarget, type GlideCheck } from './glide';
import { DEFAULT_LIVE_BOOST, mergeLiveThermals, type LiveBoostConfig } from './live';
import type { FlyTarget, LiveThermal } from './types';

/**
 * Route config for re-routing in flight: the "launch" is the current position, so the
 * launch-only relaxations (slope clearance, house thermal) are switched off and the first glide
 * keeps the normal en-route clearance. No alternatives (they are not shown in flight).
 */
export function flyRouteConfig(glideMarginM: number, over: Partial<RouteConfig> = {}): RouteConfig {
  const base = routeConfig({ glideMarginM, ...over });
  return {
    ...base,
    launchMarginM: base.enRouteClearanceM,
    launchClearSkipM: 0,
    houseThermalM: 0,
    alternatives: { ...base.alternatives, count: 0 },
  };
}

/**
 * Index of the next task point to fly to. Task points are [launch, turnpoints…, goal]; a point
 * counts as reached inside its cylinder (radius as in the XCTrack export, 400 m). Returns
 * task.length once the goal is reached.
 */
export function advanceTask(
  task: readonly LatLon[],
  next: number,
  pos: LatLon,
  cylinderM = 400,
): number {
  let i = Math.max(1, next);
  while (i < task.length && distanceM(pos, task[i]!) <= cylinderM) i++;
  return i;
}

export interface DecideInput {
  pos: LatLon;
  /** Altitude used for the glide calculations, m MSL (null without GPS altitude). */
  altM: number | null;
  /** Forecast thermal waypoints (clustered score cells). */
  thermals: readonly ThermalCluster[];
  live: readonly LiveThermal[];
  polar: Polar;
  windAt: (lat: number, lon: number) => Wind;
  elevationAt: (lat: number, lon: number) => number;
  /** Usable ceiling from the forecast, m MSL (NaN where unknown). */
  ceilingAt: (lat: number, lon: number) => number;
  airspace: readonly RestrictedArea[];
  /** Remaining task points (turnpoints, goal) of the active plan; null = no plan. */
  remaining: readonly TaskPoint[] | null;
  glideMarginM: number;
  route?: Partial<RouteConfig>;
  liveConfig?: LiveBoostConfig;
  /** Thermals closer than this are not suggested as the next target, m. */
  minTargetDistanceM?: number;
}

export type DecisionReason = 'noAltitude' | 'noThermals' | 'noneReachable' | 'taskDone';

export interface FlyDecision {
  /** route = next waypoint of a re-planned route; best = best reachable thermal; none. */
  mode: 'route' | 'best' | 'none';
  target: FlyTarget | null;
  /** Planner status when a plan is active (a failed plan falls back to the best thermal). */
  routeStatus: PlanStatus | null;
  reason: DecisionReason | null;
  route: PlannedRoute | null;
  /** Glide to the target at decision time (best mode). */
  glide: GlideCheck | null;
  /** Live thermals that were usable for the decision. */
  liveUsed: number;
}

const none = (reason: DecisionReason, routeStatus: PlanStatus | null = null): FlyDecision => ({
  mode: 'none',
  target: null,
  routeStatus,
  reason,
  route: null,
  glide: null,
  liveUsed: 0,
});

/**
 * Pick the next target (SPEC §5 Phase 4). With an active plan: re-plan from the current
 * position and altitude through the remaining task points with the routing library and
 * point at the route's next waypoint. Without a plan, or when no route is found: the best
 * reachable thermal (see bestReachableThermal). Live climbs nearby boost thermals first.
 */
export function decideTarget(input: DecideInput): FlyDecision {
  const { pos, altM } = input;
  if (altM === null || !Number.isFinite(altM)) return none('noAltitude');
  if (input.remaining && input.remaining.length === 0) return none('taskDone');
  const cfg = flyRouteConfig(input.glideMarginM, input.route);
  const liveCfg = input.liveConfig ?? DEFAULT_LIVE_BOOST;
  const merged = mergeLiveThermals(
    input.thermals,
    input.live,
    {
      ceilingAt: input.ceilingAt,
      elevationAt: input.elevationAt,
      climbEfficiency: cfg.thermal.climbEfficiency,
    },
    liveCfg,
  );
  const liveUsed = input.live.filter(
    (t) => t.ageS < liveCfg.maxAgeS && t.climbMs >= liveCfg.minClimbMs,
  ).length;
  const toTarget = (th: ThermalCluster, climbMs: number | null): FlyTarget => ({
    id: `th:${th.id}:${th.lat.toFixed(4)},${th.lon.toFixed(4)}`,
    kind: merged.liveIds.has(th.id) ? 'live' : 'thermal',
    lat: th.lat,
    lon: th.lon,
    climbMs,
    confidence: th.confidence,
    liveBoosted: merged.boosted.has(th.id) || merged.liveIds.has(th.id),
  });

  let routeStatus: PlanStatus | null = null;
  if (input.remaining) {
    const task: TaskPoint[] = [
      { lat: pos.lat, lon: pos.lon, name: 'position', altitude: altM },
      ...input.remaining,
    ];
    const result = planRoute({
      task,
      thermals: merged.thermals.filter(withinReach(task, cfg.reach)),
      polar: input.polar,
      elevationAt: input.elevationAt,
      windAt: input.windAt,
      airspace: input.airspace,
      config: cfg,
    });
    routeStatus = result.status;
    const wp = result.best?.waypoints[1];
    if (result.status === 'ok' && result.best && wp) {
      let target: FlyTarget;
      if (wp.kind === 'thermal') {
        const th = merged.thermals.find((t) => t.id === wp.thermalId);
        target = th
          ? toTarget(th, wp.climbMs ?? null)
          : {
              id: `th:${wp.thermalId}`,
              kind: 'thermal',
              lat: wp.lat,
              lon: wp.lon,
              climbMs: wp.climbMs ?? null,
              confidence: wp.confidence ?? null,
              liveBoosted: false,
            };
      } else {
        const k = input.remaining.findIndex((p) => p.lat === wp.lat && p.lon === wp.lon);
        target = {
          id: `tp:${k}:${wp.lat.toFixed(4)},${wp.lon.toFixed(4)}`,
          kind: wp.kind === 'goal' ? 'goal' : 'turnpoint',
          lat: wp.lat,
          lon: wp.lon,
          name: wp.name,
          climbMs: null,
          confidence: null,
          liveBoosted: false,
        };
      }
      return {
        mode: 'route',
        target,
        routeStatus,
        reason: null,
        route: result.best,
        glide: null,
        liveUsed,
      };
    }
  }
  const best = bestReachableThermal({
    pos,
    altM,
    thermals: merged.thermals,
    polar: input.polar,
    windAt: input.windAt,
    elevationAt: input.elevationAt,
    airspace: input.airspace,
    config: cfg,
    minTargetDistanceM: input.minTargetDistanceM,
  });
  if (!best)
    return {
      ...none(merged.thermals.length === 0 ? 'noThermals' : 'noneReachable', routeStatus),
      liveUsed,
    };
  return {
    mode: 'best',
    target: toTarget(best.thermal, best.netClimbMs),
    routeStatus,
    reason: null,
    route: null,
    glide: best.glide,
    liveUsed,
  };
}

export interface BestThermalInput {
  pos: LatLon;
  altM: number;
  thermals: readonly ThermalCluster[];
  polar: Polar;
  windAt: (lat: number, lon: number) => Wind;
  elevationAt: (lat: number, lon: number) => number;
  airspace: readonly RestrictedArea[];
  config: RouteConfig;
  minTargetDistanceM?: number;
}

export interface BestThermal {
  thermal: ThermalCluster;
  netClimbMs: number;
  glide: GlideCheck;
  utility: number;
}

/**
 * "Best reachable thermal" without a plan. A thermal qualifies when, flying straight there in
 * the 850 hPa wind, the glider arrives with the glide margin and keeps the en-route clearance
 * above the terrain, the glide stays below any restricted airspace floor, the thermal's top is
 * at least 100 m above the arrival altitude, and its net climb for this glider is at least the
 * planner's minimum. Among those, the highest utility wins:
 *   utility = netClimb · (0.7 + 0.3 · confidence) / (1 + glideTime / 300 s)
 * i.e. a strong, certain thermal is worth a longer glide, but every 5 minutes of gliding halves
 * its value. Thermals closer than minTargetDistanceM (300 m: the one you are in) are skipped.
 */
export function bestReachableThermal(b: BestThermalInput): BestThermal | null {
  const tc = b.config.thermal;
  const minD = b.minTargetDistanceM ?? 300;
  let best: BestThermal | null = null;
  for (const th of b.thermals) {
    const net = th.climb * tc.climbEfficiency - (b.polar.minSinkMs - tc.referenceMinSinkMs);
    if (!(net >= tc.minNetClimbMs)) continue;
    const d = distanceM(b.pos, th);
    if (d < minD || d > 60_000) continue;
    // Cheap pre-filter: even a 20:1 glide would not get there.
    if (d > (b.altM - th.elevation) * 20) continue;
    const glide = glideToTarget({
      from: b.pos,
      altM: b.altM,
      to: th,
      polar: b.polar,
      windAt: b.windAt,
      elevationAt: b.elevationAt,
      sampleM: b.config.terrainSampleM,
    });
    if (!glide.reachable) continue;
    if (!(glide.arrivalAglM >= b.config.glideMarginM)) continue;
    if (!(glide.minClearanceM >= b.config.enRouteClearanceM)) continue;
    if (segmentCeiling(b.airspace, b.pos, th, b.config.airspaceBufferM) < b.altM) continue;
    const top = Math.min(
      th.ceiling - tc.topBufferM,
      airspaceCeilingAt(b.airspace, th, b.config.airspaceBufferM),
    );
    if (!(top >= glide.arrivalAltM + 100)) continue;
    const conf = Number.isFinite(th.confidence) ? th.confidence : 0.5;
    const utility = (net * (0.7 + 0.3 * conf)) / (1 + glide.timeS / 300);
    if (!best || utility > best.utility) best = { thermal: th, netClimbMs: net, glide, utility };
  }
  return best;
}
