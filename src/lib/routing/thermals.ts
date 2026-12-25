import { bilinear, uvToWind, windToUV, type ForecastGrid } from '../forecast';
import { evaluatePoint, finite, type ScoreContext } from '../scoring';
import { cellCentre, cellIndexAt, type CellGridSpec, type TerrainGrid } from '../terrain/grid';
import type { RouteConfig } from './config';
import { LocalProjection, type LatLon } from './geo';
import type { Wind } from './glide';

/** Per-cell thermal data on the ~500 m terrain grid. NaN where there is no forecast. */
export interface ThermalField extends CellGridSpec {
  score: Float32Array;
  confidence: Float32Array;
  /** Climb estimate (m/s) from the score model. */
  climb: Float32Array;
  /** Usable ceiling, m MSL. */
  ceiling: Float32Array;
  /** DEM elevation, m MSL. */
  elevation: Float32Array;
}

/** Score, confidence, climb and ceiling at every terrain cell for the context's hour. */
export function computeThermalField(ctx: ScoreContext, terrain: TerrainGrid): ThermalField {
  const n = terrain.nx * terrain.ny;
  const score = new Float32Array(n).fill(NaN);
  const confidence = new Float32Array(n).fill(NaN);
  const climb = new Float32Array(n).fill(NaN);
  const ceiling = new Float32Array(n).fill(NaN);
  for (let iy = 0; iy < terrain.ny; iy++) {
    for (let ix = 0; ix < terrain.nx; ix++) {
      const i = iy * terrain.nx + ix;
      const { lat, lon } = cellCentre(terrain, ix, iy);
      const e = evaluatePoint(ctx, lat, lon, {
        elevation: terrain.elevation[i]!,
        slope: terrain.slope[i]!,
        aspect: terrain.aspect[i]!,
      });
      if (!finite(e.input.temperature)) continue;
      score[i] = e.score;
      confidence[i] = e.confidence;
      climb[i] = e.climb;
      ceiling[i] = e.ceiling?.msl ?? NaN;
    }
  }
  const { lonMin, latMin, dLon, dLat, nx, ny, cellSizeM } = terrain;
  return {
    lonMin,
    latMin,
    dLon,
    dLat,
    nx,
    ny,
    cellSizeM,
    score,
    confidence,
    climb,
    ceiling,
    elevation: terrain.elevation,
  };
}

/** A thermal waypoint: a cluster of high-scoring cells. */
export interface ThermalCluster {
  id: number;
  lat: number;
  lon: number;
  /** Values of the strongest cell. */
  score: number;
  confidence: number;
  climb: number;
  ceiling: number;
  /** Terrain under the (centroid) waypoint, m MSL. */
  elevation: number;
  cells: number;
}

/**
 * Which points a route for the task may sensibly visit: no further off a leg than a path
 * `stretch` × as long plus `extraM` reaches (an ellipse around each leg).
 */
export function withinReach(
  task: readonly LatLon[],
  { stretch, extraM }: RouteConfig['reach'],
): (p: LatLon) => boolean {
  const first = task[0];
  if (!first) return () => false;
  const proj = new LocalProjection(first.lat, first.lon);
  const pts = task.map((p) => ({ x: proj.x(p.lon), y: proj.y(p.lat) }));
  const legs = (pts.length > 1 ? pts.slice(1) : pts).map((b, i) => {
    const a = pts[i]!;
    return { a, b, limit: Math.hypot(b.x - a.x, b.y - a.y) * stretch + extraM };
  });
  return (p) => {
    const x = proj.x(p.lon);
    const y = proj.y(p.lat);
    return legs.some(
      ({ a, b, limit }) => Math.hypot(x - a.x, y - a.y) + Math.hypot(x - b.x, y - b.y) <= limit,
    );
  };
}

export interface ClusterOptions {
  /**
   * Points (e.g. the launch) that get their own waypoint at the best qualifying cell within
   * anchorRadiusM, placed at that cell rather than at a cluster centroid: the "house thermal".
   */
  anchors?: readonly LatLon[];
  anchorRadiusM?: number;
  /** Leaves out cells of no use, e.g. those out of reach of the task (withinReach). */
  within?: (p: LatLon) => boolean;
}

interface Candidate {
  /** Cell index in the field. */
  i: number;
  x: number;
  y: number;
  score: number;
  anchored: boolean;
}

interface Cluster {
  seed: Candidate;
  /** Score-weighted sums over the members near the seed. */
  sx: number;
  sy: number;
  w: number;
  cells: number;
}

/**
 * Greedy: strongest candidate first; one within `spacing` of an earlier seed joins the nearest,
 * otherwise it seeds a new cluster. Only members within `radius` of the seed move its centroid.
 */
function greedyClusters(cand: readonly Candidate[], radius: number, spacing: number): Cluster[] {
  const clusters: Cluster[] = [];
  const buckets = new Map<string, Cluster[]>();
  const key = (bx: number, by: number) => `${bx},${by}`;
  for (const c of cand) {
    const bx = Math.floor(c.x / spacing);
    const by = Math.floor(c.y / spacing);
    let nearest: Cluster | null = null;
    let d2 = spacing * spacing;
    for (let ox = -1; ox <= 1; ox++)
      for (let oy = -1; oy <= 1; oy++)
        for (const k of buckets.get(key(bx + ox, by + oy)) ?? []) {
          const d = (k.seed.x - c.x) ** 2 + (k.seed.y - c.y) ** 2;
          if (d < d2 || (d === d2 && !nearest)) {
            d2 = d;
            nearest = k;
          }
        }
    if (nearest) {
      if (d2 > radius * radius) continue;
      nearest.sx += c.score * c.x;
      nearest.sy += c.score * c.y;
      nearest.w += c.score;
      nearest.cells++;
      continue;
    }
    const cluster = { seed: c, sx: c.score * c.x, sy: c.score * c.y, w: c.score, cells: 1 };
    clusters.push(cluster);
    const list = buckets.get(key(bx, by));
    if (list) list.push(cluster);
    else buckets.set(key(bx, by), [cluster]);
  }
  return clusters;
}

/**
 * Cluster cells scoring ≥ minScore into thermal waypoints (SPEC §4.3: "cells with score >
 * threshold, clustered to waypoints"), strongest first. The position is the score-weighted
 * centroid of the members; the strength is that of the strongest cell. If there are more than
 * maxThermals, the waypoints are spaced further apart until they fit.
 */
export function clusterThermals(
  field: ThermalField,
  cfg: RouteConfig['thermal'],
  { anchors = [], anchorRadiusM = 600, within }: ClusterOptions = {},
): ThermalCluster[] {
  const proj = new LocalProjection(field.latMin + (field.ny * field.dLat) / 2, field.lonMin);
  const cand: Candidate[] = [];
  for (let i = 0; i < field.nx * field.ny; i++) {
    const score = field.score[i]!;
    if (!(score >= cfg.minScore && finite(field.climb[i]!) && finite(field.ceiling[i]!))) continue;
    const ix = i % field.nx;
    const c = cellCentre(field, ix, (i - ix) / field.nx);
    if (within && !within(c)) continue;
    cand.push({ i, x: proj.x(c.lon), y: proj.y(c.lat), score, anchored: false });
  }
  cand.sort((a, b) => b.score - a.score || a.i - b.i);
  for (const a of anchors) {
    const ax = proj.x(a.lon);
    const ay = proj.y(a.lat);
    const best = cand.find((c) => Math.hypot(c.x - ax, c.y - ay) <= anchorRadiusM);
    if (best) best.anchored = true;
  }
  const ordered = [...cand.filter((c) => c.anchored), ...cand.filter((c) => !c.anchored)];

  const radius = cfg.clusterRadiusM;
  let spacing = radius;
  let clusters = greedyClusters(ordered, radius, spacing);
  // The number of waypoints falls with the square of their spacing.
  for (let n = 0; clusters.length > cfg.maxThermals && n < 6; n++) {
    spacing *= Math.max(1.08, Math.sqrt(clusters.length / cfg.maxThermals) * 1.04);
    clusters = greedyClusters(ordered, radius, spacing);
  }

  return clusters.slice(0, cfg.maxThermals).map(({ seed, sx, sy, w, cells }, id) => {
    const lat = proj.lat(seed.anchored ? seed.y : sy / w);
    const lon = proj.lon(seed.anchored ? seed.x : sx / w);
    const ci = cellIndexAt(field, lat, lon);
    const elevation = ci >= 0 ? field.elevation[ci]! : field.elevation[seed.i]!;
    return {
      id,
      lat,
      lon,
      score: field.score[seed.i]!,
      confidence: field.confidence[seed.i]!,
      climb: field.climb[seed.i]!,
      ceiling: field.ceiling[seed.i]!,
      elevation: finite(elevation) ? elevation : field.elevation[seed.i]!,
      cells,
    };
  });
}

/** 850 hPa wind at any point (interpolated via u/v), in m/s. Calm where unknown. */
export function windField850(fc: ForecastGrid, t: number): (lat: number, lon: number) => Wind {
  const n = fc.grid.nLon * fc.grid.nLat;
  const sp = fc.values.wind_speed_850hPa;
  const dir = fc.values.wind_direction_850hPa;
  if (!sp || !dir || t < 0) return () => ({ speedMs: 0, fromDeg: 0 });
  const u = new Float64Array(n);
  const v = new Float64Array(n);
  for (let p = 0; p < n; p++) {
    const s = sp[t * n + p] ?? NaN;
    const d = dir[t * n + p] ?? NaN;
    [u[p], v[p]] = Number.isFinite(s) && Number.isFinite(d) ? windToUV(s, d) : [NaN, NaN];
  }
  return (lat, lon) => {
    const uu = bilinear(fc.grid, u, lat, lon);
    const vv = bilinear(fc.grid, v, lat, lon);
    if (!Number.isFinite(uu) || !Number.isFinite(vv)) return { speedMs: 0, fromDeg: 0 };
    const w = uvToWind(uu, vv);
    return { speedMs: w.speed / 3.6, fromDeg: w.dirFrom };
  };
}

/** Terrain elevation from the DEM grid, falling back to `fallback` outside it or where NaN. */
export function elevationSampler(
  terrain: TerrainGrid | null,
  fallback: (lat: number, lon: number) => number,
): (lat: number, lon: number) => number {
  return (lat, lon) => {
    if (terrain) {
      const i = cellIndexAt(terrain, lat, lon);
      if (i >= 0) {
        const e = terrain.elevation[i]!;
        if (Number.isFinite(e)) return e;
      }
    }
    return fallback(lat, lon);
  };
}
