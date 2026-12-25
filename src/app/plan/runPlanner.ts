import {
  bilinear,
  forecastTimeToDate,
  gridBBox,
  timeIndex,
  type ForecastGrid,
} from '../../lib/forecast';
import { DEFAULT_SCORE_CONFIG, viewScoreContext, type HotspotProvider } from '../../lib/scoring';
import { cellBBox, smoothElevationAt, type TerrainGrid } from '../../lib/terrain';
import type { AirspaceCollection } from '../../lib/airspace';
import { taskPoints, type PlanSettings } from '../../lib/plans';
import {
  clusterThermals,
  computeThermalField,
  elevationSampler,
  planRoute,
  polarFor,
  restrictedAreas,
  routeConfig,
  routeProfile,
  validatePolar,
  windField850,
  withinReach,
  type PlanResult,
  type PolarIssue,
  type RouteProfile,
  type TaskPoint,
} from '../../lib/routing';

type BBox = readonly [number, number, number, number];

export interface PlannerData {
  forecast: ForecastGrid | null;
  comparison: ForecastGrid | null;
  terrain: TerrainGrid | null;
  airspace: {
    keyConfigured: boolean;
    collection: AirspaceCollection | null;
    bbox: BBox | null;
  };
  date: string;
  hour: number;
  now: Date;
  /** Personal / KK7 hotspots for the score, if any. */
  hotspots?: HotspotProvider;
  /** Fetch time of a saved forecast used offline (reduces confidence). */
  staleSince?: number | null;
}

/** Why the route was not checked against airspace (never hidden in the UI). */
export type AirspaceGap = 'noKey' | 'notLoaded';

export type PlanOutcome =
  | { kind: 'incomplete' }
  | { kind: 'invalidPolar'; issues: PolarIssue[] }
  | { kind: 'noForecast' }
  | { kind: 'needsArea'; bbox: BBox }
  | {
      kind: 'done';
      result: PlanResult;
      task: TaskPoint[];
      /** Take-off day and hour the routes were planned for. */
      date: string;
      hour: number;
      /** Side view of the suggested route and each alternative, in that order. */
      profiles: RouteProfile[];
      /** null when the route was checked against loaded airspace. */
      airspaceGap: AirspaceGap | null;
      restrictedCount: number;
      thermals: number;
      takeoff: Date;
      utcOffsetSeconds: number;
      ms: number;
    };

export function bboxOf(points: readonly { lat: number; lon: number }[], pad = 0): BBox {
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  return [
    Math.min(...lons) - pad,
    Math.min(...lats) - pad,
    Math.max(...lons) + pad,
    Math.max(...lats) + pad,
  ];
}

export function contains(outer: BBox, inner: BBox): boolean {
  return (
    outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3]
  );
}

/** Area to show so the whole task (plus room for detours) gets a forecast and terrain. */
export function taskViewBBox(task: readonly { lat: number; lon: number }[]): BBox {
  const [w, s, e, n] = bboxOf(task);
  const padLon = Math.max(0.08, (e - w) * 0.15);
  const padLat = Math.max(0.05, (n - s) * 0.15);
  return [w - padLon, s - padLat, e + padLon, n + padLat];
}

/** Margin (degrees) the loaded area must leave around the task points. */
const COVER_PAD = 0.01;

/**
 * Plan a route for the settings with the loaded forecast, terrain and airspace (the visible
 * map area). If the task is not fully inside it, asks for the area to be shown first.
 */
export function runPlanner(settings: PlanSettings, data: PlannerData): PlanOutcome {
  const pts = taskPoints(settings);
  if (pts.length < 2) return { kind: 'incomplete' };
  if (settings.polarId === 'custom') {
    const issues = validatePolar(settings.customPolar);
    if (issues.length > 0) return { kind: 'invalidPolar', issues };
  }
  const { forecast, terrain } = data;
  const t = forecast ? timeIndex(forecast.times, data.date, data.hour) : -1;
  const need = bboxOf(pts, COVER_PAD);
  if (
    !forecast ||
    !terrain ||
    !contains(gridBBox(forecast.grid), need) ||
    !contains(cellBBox(terrain), need)
  )
    return { kind: 'needsArea', bbox: taskViewBBox(pts) };
  if (t < 0) return { kind: 'noForecast' };

  const t0 = performance.now();
  const cfg = routeConfig({ glideMarginM: settings.glideMarginM });
  const ctx = viewScoreContext({
    forecast,
    comparison: data.comparison,
    t,
    now: data.now,
    config: DEFAULT_SCORE_CONFIG,
    hotspots: data.hotspots,
    staleSince: data.staleSince,
  });
  const field = computeThermalField(ctx, terrain);
  // The launch gets its own "house thermal" waypoint when the cells there qualify.
  const thermals = clusterThermals(field, cfg.thermal, {
    anchors: [pts[0]!],
    anchorRadiusM: cfg.houseThermalM,
    within: withinReach(pts, cfg.reach),
  });
  const elevationAt = elevationSampler(terrain, (lat, lon) =>
    bilinear(forecast.grid, forecast.elevation, lat, lon),
  );
  const a = data.airspace;
  const airspaceGap: AirspaceGap | null = !a.keyConfigured
    ? 'noKey'
    : !a.collection || !a.bbox || !contains(a.bbox, need)
      ? 'notLoaded'
      : null;
  const areas = airspaceGap ? [] : restrictedAreas(a.collection);
  const task: TaskPoint[] = pts.map((p, i) => ({
    lat: p.lat,
    lon: p.lon,
    name: p.name,
    altitude: i === 0 ? (p.altitude ?? elevationAt(p.lat, p.lon)) : undefined,
  }));
  const result = planRoute({
    task,
    thermals,
    polar: polarFor(settings.polarId, settings.customPolar),
    elevationAt,
    windAt: windField850(forecast, t),
    airspace: areas,
    config: cfg,
  });
  const groundAt = (lat: number, lon: number) => {
    const e = smoothElevationAt(terrain, lat, lon);
    return Number.isFinite(e) ? e : elevationAt(lat, lon);
  };
  const profiles = (result.best ? [result.best, ...result.alternatives] : []).map((r) =>
    routeProfile(r, groundAt),
  );
  const time = forecast.times[t]!;
  return {
    kind: 'done',
    result,
    task,
    date: data.date,
    hour: data.hour,
    profiles,
    airspaceGap,
    restrictedCount: areas.length,
    thermals: thermals.length,
    takeoff: forecastTimeToDate(time, forecast.utcOffsetSeconds),
    utcOffsetSeconds:
      forecast.utcOffsetSeconds ?? -forecastTimeToDate(time).getTimezoneOffset() * 60,
    ms: performance.now() - t0,
  };
}

/** Local clock time "HH:MM" at the location, `etaS` seconds after take-off. */
export function clockTime(takeoff: Date, etaS: number, utcOffsetSeconds: number): string {
  return new Date(takeoff.getTime() + (etaS + utcOffsetSeconds) * 1000).toISOString().slice(11, 16);
}

export type ConfidenceRating = 'high' | 'medium' | 'low';

export function confidenceRating(c: number): ConfidenceRating {
  return c >= 0.65 ? 'high' : c >= 0.45 ? 'medium' : 'low';
}
