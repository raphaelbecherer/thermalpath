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
 * Cluster cells scoring ≥ minScore into thermal waypoints (SPEC §4.3: "cells with score >
 * threshold, clustered to waypoints"). Greedy: strongest cell first; a cell within
 * clusterRadiusM of an existing waypoint seed joins it, otherwise it seeds a new one. The
 * position is the score-weighted centroid of the members; the strength is the seed's.
 */
export function clusterThermals(
  field: ThermalField,
  cfg: RouteConfig['thermal'],
  /**
   * Points (e.g. the launch) that get their own waypoint at the best qualifying cell within
   * anchorRadiusM, placed at that cell rather than at a cluster centroid: the "house thermal".
   */
  anchors: readonly LatLon[] = [],
  anchorRadiusM = 600,
): ThermalCluster[] {
  const n = field.nx * field.ny;
  let cand: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = field.score[i]!;
    if (s >= cfg.minScore && finite(field.climb[i]!) && finite(field.ceiling[i]!)) cand.push(i);
  }
  cand.sort((a, b) => field.score[b]! - field.score[a]! || a - b);
  const midLat = field.latMin + (field.ny * field.dLat) / 2;
  const proj = new LocalProjection(midLat, field.lonMin);
  const anchored = new Set<number>();
  for (const a of anchors) {
    const ax = proj.x(a.lon);
    const ay = proj.y(a.lat);
    const best = cand.find((i) => {
      const ix = i % field.nx;
      const c = cellCentre(field, ix, (i - ix) / field.nx);
      return Math.hypot(proj.x(c.lon) - ax, proj.y(c.lat) - ay) <= anchorRadiusM;
    });
    if (best !== undefined) anchored.add(best);
  }
  if (anchored.size > 0) cand = [...anchored, ...cand.filter((i) => !anchored.has(i))];
  const r = cfg.clusterRadiusM;
  const r2 = r * r;
  const buckets = new Map<string, number[]>();
  const key = (bx: number, by: number) => `${bx},${by}`;
  interface Acc {
    sx: number;
    sy: number;
    x0: number;
    y0: number;
    w: number;
    seed: number;
    cells: number;
    anchored: boolean;
  }
  const acc: Acc[] = [];
  for (const i of cand) {
    const ix = i % field.nx;
    const iy = (i - ix) / field.nx;
    const c = cellCentre(field, ix, iy);
    const x = proj.x(c.lon);
    const y = proj.y(c.lat);
    const bx = Math.floor(x / r);
    const by = Math.floor(y / r);
    let bestK = -1;
    let bestD = Infinity;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        for (const k of buckets.get(key(bx + ox, by + oy)) ?? []) {
          const a = acc[k]!;
          const d = (a.x0 - x) ** 2 + (a.y0 - y) ** 2;
          if (d <= r2 && d < bestD) {
            bestD = d;
            bestK = k;
          }
        }
      }
    }
    const w = field.score[i]!;
    if (bestK >= 0) {
      const a = acc[bestK]!;
      a.sx += w * x;
      a.sy += w * y;
      a.w += w;
      a.cells++;
    } else if (acc.length < cfg.maxThermals) {
      acc.push({
        sx: w * x,
        sy: w * y,
        x0: x,
        y0: y,
        w,
        seed: i,
        cells: 1,
        anchored: anchored.has(i),
      });
      const list = buckets.get(key(bx, by)) ?? [];
      list.push(acc.length - 1);
      buckets.set(key(bx, by), list);
    }
  }
  return acc.map((a, id) => {
    const lat = proj.lat(a.anchored ? a.y0 : a.sy / a.w);
    const lon = proj.lon(a.anchored ? a.x0 : a.sx / a.w);
    const ci = cellIndexAt(field, lat, lon);
    const elevation = ci >= 0 ? field.elevation[ci]! : field.elevation[a.seed]!;
    return {
      id,
      lat,
      lon,
      score: field.score[a.seed]!,
      confidence: field.confidence[a.seed]!,
      climb: field.climb[a.seed]!,
      ceiling: field.ceiling[a.seed]!,
      elevation: finite(elevation) ? elevation : field.elevation[a.seed]!,
      cells: a.cells,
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
