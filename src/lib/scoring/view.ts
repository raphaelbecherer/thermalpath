import { forecastTimeToDate, gridBBox, type ForecastGrid } from '../forecast';
import { cellIndexAt, type TerrainGrid } from '../terrain/grid';
import { sunPosition } from '../terrain/sun';
import { forecastAgeHours } from '../offline/stale';
import type { ScoreConfig } from './config';
import {
  createScoreContext,
  type HotspotProvider,
  type ScoreContext,
  type TerrainSample,
} from './evaluate';

export interface ViewContextInput {
  forecast: ForecastGrid;
  comparison?: ForecastGrid | null;
  t: number;
  now: Date;
  config: ScoreConfig;
  hotspots?: HotspotProvider;
  /** Fetch time (ms) of a saved forecast shown because fresh data was unavailable. */
  staleSince?: number | null;
}

/**
 * Score context for the selected hour: sun position at the centre of the forecast area (it
 * varies by well under a degree across a view) and the lead time from `now`.
 */
export function viewScoreContext(i: ViewContextInput): ScoreContext {
  const time = i.forecast.times[i.t] ?? '';
  const when = forecastTimeToDate(time, i.forecast.utcOffsetSeconds);
  const [w, s, e, n] = gridBBox(i.forecast.grid);
  const sun = sunPosition(when, (s + n) / 2, (w + e) / 2);
  const leadHours = Math.max(0, (when.getTime() - i.now.getTime()) / 3_600_000);
  return createScoreContext({
    forecast: i.forecast,
    comparison: i.comparison,
    t: i.t,
    sun,
    leadHours,
    staleHours: i.staleSince ? forecastAgeHours(i.staleSince, i.now.getTime()) : 0,
    hotspots: i.hotspots,
    config: i.config,
  });
}

/** Terrain at a point from the terrain grid; flat ground at `fallbackElevation` outside it. */
export function terrainSampleAt(
  terrain: TerrainGrid | null,
  lat: number,
  lon: number,
  fallbackElevation: number,
): TerrainSample {
  const i = terrain ? cellIndexAt(terrain, lat, lon) : -1;
  if (!terrain || i < 0) return { elevation: fallbackElevation, slope: 0, aspect: 0 };
  return {
    elevation: terrain.elevation[i]!,
    slope: terrain.slope[i]!,
    aspect: terrain.aspect[i]!,
  };
}
