import type { LonLatBBox } from './tiles';

/** Metres per degree of latitude (mean). */
export const M_PER_DEG_LAT = 111_320;

/**
 * A regular lat/lon grid of square-ish cells (≈ cellSizeM on the ground), row-major from the
 * south-west. Values refer to cell centres: centre (ix, iy) = (lonMin + (ix + .5) dLon, …).
 */
export interface CellGridSpec {
  lonMin: number;
  latMin: number;
  dLon: number;
  dLat: number;
  nx: number;
  ny: number;
  cellSizeM: number;
}

export interface TerrainGrid extends CellGridSpec {
  /** Elevation (m MSL) per cell; NaN if unknown. */
  elevation: Float32Array;
  /** Slope (degrees, 0 = flat). */
  slope: Float32Array;
  /** Aspect: compass direction the slope faces (degrees from north, clockwise). */
  aspect: Float32Array;
}

/**
 * Cell grid over a bbox with cells of `cellSizeM`, enlarged so there are at most `maxCells`
 * cells. Returns null for an empty bbox.
 */
export function cellGridSpec(
  bbox: LonLatBBox,
  cellSizeM: number,
  maxCells: number,
): CellGridSpec | null {
  const [w, s, e, n] = bbox;
  if (!(e > w && n > s)) return null;
  const midLat = (s + n) / 2;
  const mPerDegLon = M_PER_DEG_LAT * Math.cos((midLat * Math.PI) / 180);
  const widthM = (e - w) * mPerDegLon;
  const heightM = (n - s) * M_PER_DEG_LAT;
  const minCell = Math.sqrt((widthM * heightM) / maxCells);
  const cell = Math.max(cellSizeM, minCell);
  const nx = Math.max(1, Math.ceil(widthM / cell));
  const ny = Math.max(1, Math.ceil(heightM / cell));
  return {
    lonMin: w,
    latMin: s,
    dLon: (e - w) / nx,
    dLat: (n - s) / ny,
    nx,
    ny,
    cellSizeM: cell,
  };
}

export function cellCentre(g: CellGridSpec, ix: number, iy: number): { lat: number; lon: number } {
  return { lat: g.latMin + (iy + 0.5) * g.dLat, lon: g.lonMin + (ix + 0.5) * g.dLon };
}

/** Index of the cell containing a point, or -1 outside the grid. */
export function cellIndexAt(g: CellGridSpec, lat: number, lon: number): number {
  const ix = Math.floor((lon - g.lonMin) / g.dLon);
  const iy = Math.floor((lat - g.latMin) / g.dLat);
  if (ix < 0 || iy < 0 || ix >= g.nx || iy >= g.ny) return -1;
  return iy * g.nx + ix;
}

/**
 * Elevation between the cell centres, for drawing a ground line without steps. Cells without
 * data are left out of the mean; NaN outside the grid or where nothing is known.
 */
export function smoothElevationAt(g: TerrainGrid, lat: number, lon: number): number {
  if (cellIndexAt(g, lat, lon) < 0) return NaN;
  const x = Math.min(g.nx - 1, Math.max(0, (lon - g.lonMin) / g.dLon - 0.5));
  const y = Math.min(g.ny - 1, Math.max(0, (lat - g.latMin) / g.dLat - 0.5));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  let sum = 0;
  let weight = 0;
  for (const [ix, wx] of [
    [x0, 1 - (x - x0)],
    [Math.min(g.nx - 1, x0 + 1), x - x0],
  ] as const)
    for (const [iy, wy] of [
      [y0, 1 - (y - y0)],
      [Math.min(g.ny - 1, y0 + 1), y - y0],
    ] as const) {
      const e = g.elevation[iy * g.nx + ix]!;
      const w = wx * wy;
      if (w <= 0 || !Number.isFinite(e)) continue;
      sum += w * e;
      weight += w;
    }
  return weight > 0 ? sum / weight : NaN;
}

export function cellBBox(g: CellGridSpec): LonLatBBox {
  return [g.lonMin, g.latMin, g.lonMin + g.nx * g.dLon, g.latMin + g.ny * g.dLat];
}

/**
 * Slope and aspect with Horn's method (3×3 finite differences, edges clamped). NaN elevations
 * are replaced by the centre value so a single gap doesn't spread.
 */
export function slopeAspect(
  g: CellGridSpec,
  elevation: ArrayLike<number>,
): { slope: Float32Array; aspect: Float32Array } {
  const { nx, ny } = g;
  const slope = new Float32Array(nx * ny);
  const aspect = new Float32Array(nx * ny);
  const midLat = g.latMin + (ny * g.dLat) / 2;
  const dx = g.dLon * M_PER_DEG_LAT * Math.cos((midLat * Math.PI) / 180);
  const dy = g.dLat * M_PER_DEG_LAT;
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      const i = iy * nx + ix;
      const c = elevation[i]!;
      if (Number.isNaN(c)) {
        slope[i] = NaN;
        aspect[i] = NaN;
        continue;
      }
      const z = (ox: number, oy: number) => {
        const x = Math.min(nx - 1, Math.max(0, ix + ox));
        const y = Math.min(ny - 1, Math.max(0, iy + oy));
        const v = elevation[y * nx + x]!;
        return Number.isNaN(v) ? c : v;
      };
      // Rows run south→north, so +oy is north.
      const dzdx =
        (z(1, 1) + 2 * z(1, 0) + z(1, -1) - (z(-1, 1) + 2 * z(-1, 0) + z(-1, -1))) / (8 * dx);
      const dzdy =
        (z(-1, 1) + 2 * z(0, 1) + z(1, 1) - (z(-1, -1) + 2 * z(0, -1) + z(1, -1))) / (8 * dy);
      const grad = Math.hypot(dzdx, dzdy);
      slope[i] = (Math.atan(grad) * 180) / Math.PI;
      // The slope faces downhill: opposite to the gradient (east = +x, north = +y).
      aspect[i] = grad === 0 ? 0 : ((Math.atan2(-dzdx, -dzdy) * 180) / Math.PI + 360) % 360;
    }
  }
  return { slope, aspect };
}

/** Sample elevation at every cell centre and derive slope and aspect. */
export function buildTerrainGrid(
  spec: CellGridSpec,
  elevationAt: (lat: number, lon: number) => number,
): TerrainGrid {
  const elevation = new Float32Array(spec.nx * spec.ny);
  for (let iy = 0; iy < spec.ny; iy++) {
    for (let ix = 0; ix < spec.nx; ix++) {
      const { lat, lon } = cellCentre(spec, ix, iy);
      elevation[iy * spec.nx + ix] = elevationAt(lat, lon);
    }
  }
  return { ...spec, elevation, ...slopeAspect(spec, elevation) };
}
