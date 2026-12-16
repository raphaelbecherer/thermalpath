import { cellGridSpec } from '../../../src/lib/terrain';
import type { ThermalField } from '../../../src/lib/routing';

/** A synthetic field on a regular grid with a score function. */
export function syntheticField(
  [w, s, e, n]: [number, number, number, number],
  cellM: number,
  f: (
    lat: number,
    lon: number,
  ) => { score: number; climb?: number; ceiling?: number; elev?: number },
): ThermalField {
  const spec = cellGridSpec([w, s, e, n], cellM, 1e9)!;
  const N = spec.nx * spec.ny;
  const field: ThermalField = {
    ...spec,
    score: new Float32Array(N),
    confidence: new Float32Array(N),
    climb: new Float32Array(N),
    ceiling: new Float32Array(N),
    elevation: new Float32Array(N),
  };
  for (let iy = 0; iy < spec.ny; iy++)
    for (let ix = 0; ix < spec.nx; ix++) {
      const i = iy * spec.nx + ix;
      const v = f(spec.latMin + (iy + 0.5) * spec.dLat, spec.lonMin + (ix + 0.5) * spec.dLon);
      field.score[i] = v.score;
      field.confidence[i] = 0.7;
      field.climb[i] = v.climb ?? (v.score / 80) * 3;
      field.ceiling[i] = v.ceiling ?? 2500;
      field.elevation[i] = v.elev ?? 500;
    }
  return field;
}
