import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import { assembleGrid, asLocationArray } from '../../src/lib/forecast/openMeteo';
import type { ForecastGrid, GridSpec } from '../../src/lib/forecast/types';
import { buildTerrainGrid, cellGridSpec } from '../../src/lib/terrain';
import { DEFAULT_PLAN_SETTINGS, type PlanSettings } from '../../src/lib/plans';
import { airspacesToGeoJson } from '../../src/lib/airspace';
import { distanceM } from '../../src/lib/routing';
import {
  bboxOf,
  clockTime,
  confidenceRating,
  contains,
  runPlanner,
  taskViewBBox,
  type PlannerData,
} from '../../src/app/plan/runPlanner';

const grid: GridSpec = { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 };
const forecast = (): ForecastGrid => {
  const fc = assembleGrid(grid, asLocationArray(fixture), 'icon_d2', 0);
  // GFS-like boundary layer height (the E2E mock does the same).
  const n = fc.times.length * 9;
  return {
    ...fc,
    values: { ...fc.values, boundary_layer_height: Array.from({ length: n }, () => 1600) },
  };
};
const date = forecast().times[0]!.slice(0, 10);
// A ridge running north-south through the area.
const terrain = buildTerrainGrid(
  cellGridSpec([13.55, 47.75, 13.65, 47.85], 500, 10_000)!,
  (_lat, lon) => 600 + 500 * Math.exp(-(((lon - 13.6) / 0.02) ** 2)),
);

const settings: PlanSettings = {
  ...DEFAULT_PLAN_SETTINGS,
  // West of the ridge (upwind: the fixture's 850 hPa wind is ~24 km/h from WNW).
  launch: { lat: 47.77, lon: 13.575, name: 'West', altitude: 900 },
  points: [{ lat: 47.83, lon: 13.64, name: 'Goal' }],
};

const data = (over: Partial<PlannerData> = {}): PlannerData => ({
  forecast: forecast(),
  comparison: null,
  terrain,
  airspace: { keyConfigured: false, collection: null, bbox: null },
  date,
  hour: 14,
  now: new Date(`${date}T08:00:00Z`),
  ...over,
});

describe('runPlanner', () => {
  it('needs a complete task and a valid polar', () => {
    expect(runPlanner(DEFAULT_PLAN_SETTINGS, data()).kind).toBe('incomplete');
    const bad = {
      ...settings,
      polarId: 'custom' as const,
      customPolar: { trimSpeedKmh: 38, bestGlide: 9, minSinkMs: 2, maxSpeedKmh: 50 },
    };
    expect(runPlanner(bad, data())).toEqual({ kind: 'invalidPolar', issues: ['inconsistent'] });
  });

  it('asks for the task area when forecast or terrain do not cover it', () => {
    const far = { ...settings, points: [{ lat: 48.2, lon: 14.2 }] };
    const r = runPlanner(far, data());
    expect(r.kind).toBe('needsArea');
    if (r.kind === 'needsArea')
      expect(contains(r.bbox, bboxOf([settings.launch!, ...far.points]))).toBe(true);
    expect(runPlanner(settings, data({ terrain: null })).kind).toBe('needsArea');
    expect(runPlanner(settings, data({ forecast: null })).kind).toBe('needsArea');
    expect(runPlanner(settings, data({ hour: 3 })).kind).toBe('noForecast');
  });

  it('plans on the forecast fixture and flags missing airspace data', () => {
    const r = runPlanner(settings, data());
    expect(r.kind).toBe('done');
    if (r.kind !== 'done') return;
    expect(r.airspaceGap).toBe('noKey');
    expect(r.task[0]!.altitude).toBe(900);
    expect(r.result.best!.thermalIds.length).toBeGreaterThan(0);
    expect(r.thermals).toBeGreaterThan(0);
    expect(r.result.status).toBe('ok');
    expect(r.result.best!.waypoints.at(-1)!.kind).toBe('goal');
    expect(r.takeoff.toISOString()).toBe(`${date}T12:00:00.000Z`);
    expect(r.utcOffsetSeconds).toBe(7200);
    const notLoaded = runPlanner(
      settings,
      data({ airspace: { keyConfigured: true, collection: null, bbox: null } }),
    );
    expect(notLoaded.kind === 'done' && notLoaded.airspaceGap).toBe('notLoaded');
  });

  it('finds the weaker thermals around the task in a view full of stronger ones', () => {
    // 90 × 90 km of forecast. Three quarters of it are south slopes in the sun, the task crosses
    // the flat north: all the strongest thermals are somewhere else.
    const wide: GridSpec = { lonMin: 13, latMin: 47, step: 0.1, nLon: 13, nLat: 9 };
    const small = forecast();
    const spread = (values: readonly (number | null)[]) =>
      small.times.flatMap((_, t) =>
        Array.from({ length: wide.nLon * wide.nLat }, () => values[t * 9 + 4] ?? null),
      );
    const fc = {
      ...small,
      grid: wide,
      elevation: Array.from({ length: wide.nLon * wide.nLat }, () => 600),
      values: Object.fromEntries(Object.entries(small.values).map(([k, v]) => [k, v && spread(v)])),
    } as ForecastGrid;
    const land = buildTerrainGrid(cellGridSpec([13, 47, 14.2, 47.8], 500, 40_000)!, (lat) =>
      lat > 47.6 ? 600 : 600 + 120 * ((((lat - 47) / 0.02) % 1) + 0.2),
    );
    const across: PlanSettings = {
      ...DEFAULT_PLAN_SETTINGS,
      launch: { lat: 47.72, lon: 13.2, name: 'Launch', altitude: 1100 },
      points: [{ lat: 47.72, lon: 13.65, name: 'Goal' }],
    };
    const r = runPlanner(across, data({ forecast: fc, terrain: land }));
    expect(r.kind).toBe('done');
    if (r.kind !== 'done') return;
    expect(r.result.status).toBe('ok');
    // No detour to the strong slopes: they start 13 km south of the course.
    expect(r.result.best!.distanceM).toBeLessThan(
      1.15 * distanceM(across.launch!, across.points[0]!),
    );
  });

  it('checks loaded airspace and reports a task point inside it', () => {
    const collection = airspacesToGeoJson({
      items: [
        {
          _id: 'ctr',
          name: 'TEST CTR',
          type: 4,
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [13.61, 47.82],
                [13.64, 47.82],
                [13.64, 47.845],
                [13.61, 47.845],
                [13.61, 47.82],
              ],
            ],
          },
          lowerLimit: { value: 0, unit: 1, referenceDatum: 0 },
        },
      ],
    });
    const r = runPlanner(
      settings,
      data({ airspace: { keyConfigured: true, collection, bbox: [13, 47.5, 14, 48] } }),
    );
    expect(r.kind).toBe('done');
    if (r.kind !== 'done') return;
    expect(r.airspaceGap).toBeNull();
    expect(r.restrictedCount).toBe(1);
    expect(r.result.status).toBe('endpointInAirspace');
    expect(r.result.blockingAirspace).toEqual(['TEST CTR']);
  });
});

describe('plan helpers', () => {
  it('clock time at the location, confidence rating, view bbox', () => {
    expect(clockTime(new Date('2026-06-01T10:00:00Z'), 5400, 7200)).toBe('13:30');
    expect(confidenceRating(0.7)).toBe('high');
    expect(confidenceRating(0.5)).toBe('medium');
    expect(confidenceRating(0.2)).toBe('low');
    const b = taskViewBBox([
      { lat: 47, lon: 13 },
      { lat: 48, lon: 14 },
    ]);
    expect(b[0]).toBeLessThan(13);
    expect(b[3]).toBeGreaterThan(48);
    expect(contains([0, 0, 10, 10], [1, 1, 2, 2])).toBe(true);
    expect(contains([0, 0, 10, 10], [1, 1, 12, 2])).toBe(false);
  });
});
