import { cellCentre, type CellGridSpec, type TerrainGrid } from '../terrain/grid';
import { evaluatePoint, type ScoreContext } from './evaluate';

export interface ScoreGrid extends CellGridSpec {
  /** 0..100 per cell; NaN where the forecast has no data. */
  score: Float32Array;
  /** 0..1 per cell. */
  confidence: Float32Array;
}

/** Evaluate the score at every terrain cell (~500 m) for the context's hour. */
export function computeScoreGrid(ctx: ScoreContext, terrain: TerrainGrid): ScoreGrid {
  const n = terrain.nx * terrain.ny;
  const score = new Float32Array(n);
  const conf = new Float32Array(n);
  for (let iy = 0; iy < terrain.ny; iy++) {
    for (let ix = 0; ix < terrain.nx; ix++) {
      const i = iy * terrain.nx + ix;
      const { lat, lon } = cellCentre(terrain, ix, iy);
      const e = evaluatePoint(ctx, lat, lon, {
        elevation: terrain.elevation[i]!,
        slope: terrain.slope[i]!,
        aspect: terrain.aspect[i]!,
      });
      // No temperature at all means no forecast here: leave the cell empty.
      const hasData = Number.isFinite(e.input.temperature ?? NaN);
      score[i] = hasData ? e.score : NaN;
      conf[i] = hasData ? e.confidence : NaN;
    }
  }
  const { lonMin, latMin, dLon, dLat, nx, ny, cellSizeM } = terrain;
  return { lonMin, latMin, dLon, dLat, nx, ny, cellSizeM, score, confidence: conf };
}
