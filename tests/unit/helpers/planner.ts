import fixture from '../../fixtures/open-meteo-icon_d2-3x3.json';
import { assembleGrid, asLocationArray } from '../../../src/lib/forecast/openMeteo';
import type { ForecastGrid, GridSpec } from '../../../src/lib/forecast/types';
import { buildTerrainGrid, cellGridSpec } from '../../../src/lib/terrain';
import { DEFAULT_PLAN_SETTINGS, type PlanSettings } from '../../../src/lib/plans';
import type { PlannerData } from '../../../src/app/plan/runPlanner';

const grid: GridSpec = { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 };

export const plannerForecast = (): ForecastGrid => {
  const fc = assembleGrid(grid, asLocationArray(fixture), 'icon_d2', 0);
  // GFS-like boundary layer height (the E2E mock does the same).
  const n = fc.times.length * 9;
  return {
    ...fc,
    values: { ...fc.values, boundary_layer_height: Array.from({ length: n }, () => 1600) },
  };
};

export const plannerDate = plannerForecast().times[0]!.slice(0, 10);

/** A ridge running north-south through the area. */
const terrain = buildTerrainGrid(
  cellGridSpec([13.55, 47.75, 13.65, 47.85], 500, 10_000)!,
  (_lat, lon) => 600 + 500 * Math.exp(-(((lon - 13.6) / 0.02) ** 2)),
);

/** A short task across the ridge that has a route in the fixture weather. */
export const plannerSettings: PlanSettings = {
  ...DEFAULT_PLAN_SETTINGS,
  // West of the ridge (upwind: the fixture's 850 hPa wind is ~24 km/h from WNW).
  launch: { lat: 47.77, lon: 13.575, name: 'West', altitude: 900 },
  points: [{ lat: 47.83, lon: 13.64, name: 'Goal' }],
};

export const plannerData = (over: Partial<PlannerData> = {}): PlannerData => ({
  forecast: plannerForecast(),
  comparison: null,
  terrain,
  airspace: { keyConfigured: false, collection: null, bbox: null },
  date: plannerDate,
  hour: 14,
  now: new Date(`${plannerDate}T08:00:00Z`),
  ...over,
});
