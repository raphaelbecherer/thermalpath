import type { BBox, GridSpec } from './types';

/** Round to 6 decimals to keep floating-point noise out of coordinates and cache keys. */
export function round6(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}

/** Snap a bbox outwards to multiples of `step`. */
export function snapBBox(bbox: BBox, step: number): BBox {
  const [w, s, e, n] = bbox;
  return [
    round6(Math.floor(w / step) * step),
    round6(Math.floor(s / step) * step),
    round6(Math.ceil(e / step) * step),
    round6(Math.ceil(n / step) * step),
  ];
}

export function gridForBBox(bbox: BBox, step: number): GridSpec {
  const [w, s, e, n] = snapBBox(bbox, step);
  return {
    lonMin: w,
    latMin: s,
    step,
    nLon: Math.round((e - w) / step) + 1,
    nLat: Math.round((n - s) / step) + 1,
  };
}

export function pointCount(grid: GridSpec): number {
  return grid.nLon * grid.nLat;
}

/**
 * Pick the finest step from `steps` (ascending) whose grid stays within `maxPoints`.
 * Returns null if even the coarsest step is too dense (the user should zoom in).
 */
export function chooseGrid(
  bbox: BBox,
  steps: readonly number[],
  maxPoints: number,
): GridSpec | null {
  for (const step of steps) {
    const grid = gridForBBox(bbox, step);
    if (pointCount(grid) <= maxPoints) return grid;
  }
  return null;
}

/** Grid points as [lat, lon], row-major from the south-west corner. */
export function gridPoints(grid: GridSpec): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let iy = 0; iy < grid.nLat; iy++) {
    for (let ix = 0; ix < grid.nLon; ix++) {
      pts.push([round6(grid.latMin + iy * grid.step), round6(grid.lonMin + ix * grid.step)]);
    }
  }
  return pts;
}

export function gridBBox(grid: GridSpec): BBox {
  return [
    grid.lonMin,
    grid.latMin,
    round6(grid.lonMin + (grid.nLon - 1) * grid.step),
    round6(grid.latMin + (grid.nLat - 1) * grid.step),
  ];
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** True if the bbox lies completely inside `domain`. */
export function bboxWithin(bbox: BBox, domain: BBox): boolean {
  return (
    bbox[0] >= domain[0] && bbox[1] >= domain[1] && bbox[2] <= domain[2] && bbox[3] <= domain[3]
  );
}
