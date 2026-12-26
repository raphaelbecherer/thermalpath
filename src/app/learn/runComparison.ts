import { bilinear, forecastTimeToDate, timeIndex, type ForecastGrid } from '../../lib/forecast';
import type { FlightAnalysis } from '../../lib/igc';
import {
  flightTask,
  forecastMatch,
  missedThermals,
  nearTrack,
  weakClimbs,
  DEFAULT_COMPARE_CONFIG,
  type ForecastMatch,
  type HourlyCandidates,
  type MissedThermal,
  type WeakClimbSummary,
} from '../../lib/learn';
import {
  clusterThermals,
  computeThermalField,
  elevationSampler,
  planRoute,
  routeConfig,
  windField850,
  withinReach,
  type PlanResult,
  type Polar,
  type TaskPoint,
  type ThermalField,
} from '../../lib/routing';
import {
  DEFAULT_SCORE_CONFIG,
  evaluatePoint,
  terrainSampleAt,
  viewScoreContext,
  type HotspotProvider,
} from '../../lib/scoring';
import type { TerrainGrid } from '../../lib/terrain';

export interface ComparisonInput {
  analysis: FlightAnalysis;
  forecast: ForecastGrid;
  comparison: ForecastGrid | null;
  terrain: TerrainGrid;
  /** Local date and hours of the flight. */
  date: string;
  hours: readonly number[];
  polar: Polar;
  hotspots?: HotspotProvider;
  now: Date;
}

export interface ComparisonResult {
  task: TaskPoint[];
  /** Planner route with the forecast of the hour midway through the flight, if there is one. */
  plan: PlanResult | null;
  planHour: number;
  missed: MissedThermal[];
  weak: WeakClimbSummary;
  match: ForecastMatch;
  ms: number;
}

/**
 * Compare a flight with the forecast for its day (SPEC §5 Phase 3): the planner's route for
 * the same task, high-score forecast thermals that were within glide but not used, time lost in
 * weak climbs and the forecast at the thermals you used. The forecast thermal waypoints are
 * computed per flight hour.
 */
export function runComparison(i: ComparisonInput): ComparisonResult {
  const t0 = performance.now();
  const { analysis, forecast, terrain } = i;
  const { stats } = analysis;
  const cfg = routeConfig();
  const offset = forecast.utcOffsetSeconds ?? 0;
  const elevationAt = elevationSampler(terrain, (lat, lon) =>
    bilinear(forecast.grid, forecast.elevation, lat, lon),
  );
  const task = flightTask(stats);
  const launch = task[0]!;

  const contexts = new Map<number, ReturnType<typeof viewScoreContext>>();
  const ctxFor = (t: number) => {
    let c = contexts.get(t);
    if (!c) {
      c = viewScoreContext({
        forecast,
        comparison: i.comparison,
        t,
        now: i.now,
        config: DEFAULT_SCORE_CONFIG,
        hotspots: i.hotspots,
      });
      contexts.set(t, c);
    }
    return c;
  };

  const passed = nearTrack(analysis.points, stats.takeoffIndex, stats.landingIndex);
  const candidates: Array<HourlyCandidates & { hour: number; t: number; field: ThermalField }> = [];
  for (const hour of i.hours) {
    const t = timeIndex(forecast.times, i.date, hour);
    if (t < 0) continue;
    const field = computeThermalField(ctxFor(t), terrain);
    candidates.push({
      hour,
      t,
      field,
      time: forecastTimeToDate(forecast.times[t]!, offset).getTime(),
      clusters: clusterThermals(field, cfg.thermal, { within: passed }),
    });
  }

  const missed = missedThermals({
    points: analysis.points,
    from: stats.takeoffIndex,
    to: stats.landingIndex,
    thermals: analysis.thermals,
    candidates,
    glideRatio: i.polar.bestGlide,
    elevationAt,
  });

  const weak = weakClimbs(analysis.thermals);

  const tAt = (time: number) => {
    let best: (typeof candidates)[number] | undefined;
    for (const c of candidates) if (c.time <= time && (!best || c.time > best.time)) best = c;
    return best ?? candidates[0];
  };
  const match = forecastMatch(
    analysis.thermals,
    (th) => {
      const c = tAt(th.entryTime);
      if (!c) return null;
      const ground = terrainSampleAt(
        terrain,
        th.entry.lat,
        th.entry.lon,
        elevationAt(th.lat, th.lon),
      );
      const e = evaluatePoint(ctxFor(c.t), th.entry.lat, th.entry.lon, ground);
      return Number.isFinite(e.input.temperature ?? NaN)
        ? { score: e.score, climb: e.climb }
        : null;
    },
    cfg.thermal.minScore,
  );

  // One hour stands for the flight, as in the planner: the one midway through it.
  const middle = tAt((stats.takeoff.time + stats.landing.time) / 2);
  const plan = middle
    ? planRoute({
        task,
        thermals: clusterThermals(middle.field, cfg.thermal, {
          anchors: [launch],
          anchorRadiusM: cfg.houseThermalM,
          within: withinReach(task, cfg.reach),
        }),
        polar: i.polar,
        elevationAt,
        windAt: windField850(forecast, middle.t),
        // Post-flight comparison: not checked against airspace (the UI says so).
        airspace: [],
        config: cfg,
      })
    : null;

  return {
    task,
    plan,
    planHour: middle?.hour ?? NaN,
    missed,
    weak,
    match,
    ms: performance.now() - t0,
  };
}

export { DEFAULT_COMPARE_CONFIG };
