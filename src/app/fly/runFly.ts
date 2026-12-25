import { bilinear, gridBBox, timeIndex, type ForecastGrid } from '../../lib/forecast';
import { DEFAULT_SCORE_CONFIG, viewScoreContext, type HotspotProvider } from '../../lib/scoring';
import { cellBBox, cellIndexAt, type TerrainGrid } from '../../lib/terrain';
import type { AirspaceCollection } from '../../lib/airspace';
import {
  blockingAreasAt,
  clusterThermals,
  computeThermalField,
  elevationSampler,
  pointInArea,
  restrictedAreas,
  windField850,
  type RestrictedArea,
  type ThermalCluster,
  type Wind,
} from '../../lib/routing';
import { flyRouteConfig } from '../../lib/fly';
import type { LatLon } from '../../lib/routing';
import { contains, type AirspaceGap } from '../plan/runPlanner';

type BBox = readonly [number, number, number, number];

export interface FlyData {
  forecast: ForecastGrid | null;
  comparison: ForecastGrid | null;
  terrain: TerrainGrid | null;
  airspace: { keyConfigured: boolean; collection: AirspaceCollection | null; bbox: BBox | null };
  date: string;
  hour: number;
  hotspots?: HotspotProvider;
  staleSince?: number | null;
  glideMarginM: number;
}

/** Everything the per-fix and per-reroute calculations need, built once per data change. */
export interface FlyContext {
  thermals: ThermalCluster[];
  windAt: (lat: number, lon: number) => Wind;
  elevationAt: (lat: number, lon: number) => number;
  ceilingAt: (lat: number, lon: number) => number;
  airspace: RestrictedArea[];
  airspaceGap: AirspaceGap | null;
  /** Area covered by both the forecast and the terrain grid. */
  bbox: BBox;
}

let memo: { key: unknown[]; ctx: FlyContext | null } | null = null;

/**
 * Thermal waypoints, wind, terrain and airspace for the loaded fly area and the current hour.
 * Memoised on the inputs' identity, so calling it per GPS fix is cheap.
 */
export function flyContext(d: FlyData): FlyContext | null {
  const key = [
    d.forecast,
    d.comparison,
    d.terrain,
    d.airspace.collection,
    d.airspace.bbox,
    d.airspace.keyConfigured,
    d.date,
    d.hour,
    d.hotspots,
    d.staleSince,
    d.glideMarginM,
  ];
  if (memo && memo.key.length === key.length && memo.key.every((k, i) => k === key[i]))
    return memo.ctx;
  memo = { key, ctx: build(d) };
  return memo.ctx;
}

function build(d: FlyData): FlyContext | null {
  const { forecast, terrain } = d;
  if (!forecast || !terrain) return null;
  const t = timeIndex(forecast.times, d.date, d.hour);
  if (t < 0) return null;
  const ctx = viewScoreContext({
    forecast,
    comparison: d.comparison,
    t,
    now: new Date(),
    config: DEFAULT_SCORE_CONFIG,
    hotspots: d.hotspots,
    staleSince: d.staleSince,
  });
  const field = computeThermalField(ctx, terrain);
  const cfg = flyRouteConfig(d.glideMarginM);
  // Every thermal of the area: the flight goes on, so none is out of reach yet (decideTarget).
  const thermals = clusterThermals(field, { ...cfg.thermal, maxThermals: Infinity });
  const elevationAt = elevationSampler(terrain, (lat, lon) =>
    bilinear(forecast.grid, forecast.elevation, lat, lon),
  );
  const ceilingAt = (lat: number, lon: number) => {
    const i = cellIndexAt(field, lat, lon);
    return i >= 0 ? field.ceiling[i]! : NaN;
  };
  const fb = gridBBox(forecast.grid);
  const tb = cellBBox(terrain);
  const bbox: BBox = [
    Math.max(fb[0], tb[0]),
    Math.max(fb[1], tb[1]),
    Math.min(fb[2], tb[2]),
    Math.min(fb[3], tb[3]),
  ];
  const a = d.airspace;
  const airspaceGap: AirspaceGap | null = !a.keyConfigured
    ? 'noKey'
    : !a.collection || !a.bbox || !contains(a.bbox, bbox)
      ? 'notLoaded'
      : null;
  return {
    thermals,
    windAt: windField850(forecast, t),
    elevationAt,
    ceilingAt,
    airspace: a.keyConfigured ? restrictedAreas(a.collection) : [],
    airspaceGap,
    bbox,
  };
}

/** Is the position inside the loaded fly area? */
export function covers(ctx: FlyContext, p: LatLon): boolean {
  const [w, s, e, n] = ctx.bbox;
  return p.lon > w && p.lon < e && p.lat > s && p.lat < n;
}

/**
 * Restricted airspace the pilot is in: ground-based areas, and areas whose floor (MSL) is
 * below the current altitude. Never hidden in the UI.
 */
export function airspaceHere(ctx: FlyContext, p: LatLon, altM: number | null): string[] {
  const names = new Set(blockingAreasAt(ctx.airspace, p).map((a) => a.name));
  if (altM !== null)
    for (const a of ctx.airspace)
      if (a.lowerM !== null && altM >= a.lowerM && pointInArea(a, p)) names.add(a.name);
  return [...names];
}
