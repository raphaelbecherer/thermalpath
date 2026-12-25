import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import { assembleGrid, asLocationArray } from '../../src/lib/forecast/openMeteo';
import type { ForecastGrid, GridSpec } from '../../src/lib/forecast/types';
import { buildTerrainGrid, cellGridSpec } from '../../src/lib/terrain';
import { DEFAULT_SCORE_CONFIG, createScoreContext } from '../../src/lib/scoring';
import { airspacesToGeoJson } from '../../src/lib/airspace';
import {
  CALM,
  DEFAULT_ROUTE_CONFIG,
  LocalProjection,
  MinHeap,
  POLAR_PRESETS,
  aStar,
  airspaceCeilingAt,
  bearingDeg,
  bestGlide,
  blockingAreasAt,
  buildPolar,
  clusterThermals,
  computeThermalField,
  distanceM,
  elevationSampler,
  polarFor,
  rectArea,
  restrictedAreas,
  routeConfig,
  segmentCeiling,
  segmentIntersects,
  sinkRate,
  validatePolar,
  windComponents,
  withinReach,
  windField850,
} from '../../src/lib/routing';
import { syntheticField } from './helpers/routing';

describe('geo', () => {
  it('distance and bearing', () => {
    expect(distanceM({ lat: 47, lon: 13 }, { lat: 48, lon: 13 })).toBeCloseTo(111_195, -2);
    expect(bearingDeg({ lat: 47, lon: 13 }, { lat: 47, lon: 14 })).toBeCloseTo(90, 0);
    expect(bearingDeg({ lat: 47, lon: 13 }, { lat: 46, lon: 13 })).toBeCloseTo(180, 6);
  });

  it('local projection is close to haversine over 100 km', () => {
    const p = new LocalProjection(47.8, 13.6);
    const a = { lat: 47.5, lon: 13.0 };
    const b = { lat: 48.1, lon: 14.2 };
    const local = Math.hypot(p.x(b.lon) - p.x(a.lon), p.y(b.lat) - p.y(a.lat));
    expect(Math.abs(local - distanceM(a, b)) / distanceM(a, b)).toBeLessThan(0.005);
    expect(p.lat(p.y(47.9))).toBeCloseTo(47.9, 9);
    expect(p.lon(p.x(13.1))).toBeCloseTo(13.1, 9);
  });
});

describe('polar', () => {
  it('EN-B default: trim 38 km/h, best glide 9:1, min sink 1.1 m/s', () => {
    const p = polarFor('en-b');
    expect(p.trimSpeedKmh).toBe(38);
    expect(sinkRate(p, p.vMinSink)).toBeCloseTo(1.1, 9);
    expect(p.vTrim / sinkRate(p, p.vTrim)).toBeCloseTo(9, 6);
    expect(p.vMinSink).toBeLessThan(p.vTrim);
    // Best glide is the tangent from the origin: slower or faster glides worse.
    for (const dv of [-0.5, 0.5, 2]) {
      const v = p.vTrim + dv;
      expect(v / sinkRate(p, v)).toBeLessThan(9);
    }
  });

  it('presets are valid and ordered by performance', () => {
    for (const s of Object.values(POLAR_PRESETS)) expect(validatePolar(s)).toEqual([]);
    const glide = (id: 'en-a' | 'en-b' | 'en-c') => bestGlide(polarFor(id), 0, CALM)!.ratio;
    expect(glide('en-a')).toBeLessThan(glide('en-b'));
    expect(glide('en-b')).toBeLessThan(glide('en-c'));
  });

  it('validates custom polars and clamps inconsistent ones', () => {
    expect(
      validatePolar({ trimSpeedKmh: 10, bestGlide: 9, minSinkMs: 1.1, maxSpeedKmh: 50 }),
    ).toContain('trimRange');
    expect(
      validatePolar({ trimSpeedKmh: 38, bestGlide: 30, minSinkMs: 1.1, maxSpeedKmh: 50 }),
    ).toContain('glideRange');
    expect(
      validatePolar({ trimSpeedKmh: 38, bestGlide: 9, minSinkMs: 0.1, maxSpeedKmh: 50 }),
    ).toContain('sinkRange');
    expect(
      validatePolar({ trimSpeedKmh: 38, bestGlide: 9, minSinkMs: 1.1, maxSpeedKmh: 30 }),
    ).toContain('maxBelowTrim');
    // Min sink 2 m/s at 9:1 would need min sink above trim speed.
    const bad = { trimSpeedKmh: 38, bestGlide: 9, minSinkMs: 2, maxSpeedKmh: 50 };
    expect(validatePolar(bad)).toEqual(['inconsistent']);
    const p = buildPolar(bad);
    expect(p.vMinSink).toBeLessThan(p.vTrim);
    expect(Number.isFinite(p.k) && p.k > 0).toBe(true);
    expect(
      polarFor('custom', { trimSpeedKmh: 40, bestGlide: 11, minSinkMs: 0.95, maxSpeedKmh: 60 })
        .bestGlide,
    ).toBe(11);
    expect(polarFor('custom').trimSpeedKmh).toBe(38);
  });
});

describe('glide in wind', () => {
  const p = polarFor('en-b');

  it('calm air: best glide at trim', () => {
    const g = bestGlide(p, 90, CALM)!;
    expect(g.ratio).toBeCloseTo(9, 1);
    expect(g.airspeed).toBeCloseTo(p.vTrim, 0);
    expect(g.groundSpeed).toBeCloseTo(g.airspeed, 9);
  });

  it('wind components (meteorological direction)', () => {
    // Wind from the west, flying east: pure tailwind.
    const c = windComponents(90, { speedMs: 5, fromDeg: 270 });
    expect(c.tail).toBeCloseTo(5, 9);
    expect(c.cross).toBeCloseTo(0, 9);
    expect(windComponents(270, { speedMs: 5, fromDeg: 270 }).tail).toBeCloseTo(-5, 9);
    expect(Math.abs(windComponents(0, { speedMs: 5, fromDeg: 270 }).cross)).toBeCloseTo(5, 9);
  });

  it('headwind: worse glide, faster airspeed; tailwind: better glide, slower airspeed', () => {
    const head = bestGlide(p, 90, { speedMs: 5, fromDeg: 90 })!;
    const tail = bestGlide(p, 90, { speedMs: 5, fromDeg: 270 })!;
    const calm = bestGlide(p, 90, CALM)!;
    expect(head.ratio).toBeLessThan(calm.ratio);
    expect(tail.ratio).toBeGreaterThan(calm.ratio);
    expect(head.airspeed).toBeGreaterThan(calm.airspeed);
    expect(tail.airspeed).toBeLessThanOrEqual(calm.airspeed);
    expect(tail.groundSpeed).toBeGreaterThan(head.groundSpeed);
  });

  it('crosswind is crabbed out; a headwind stronger than top speed makes no progress', () => {
    const cross = bestGlide(p, 0, { speedMs: 5, fromDeg: 90 })!;
    expect(cross.ratio).toBeLessThan(bestGlide(p, 0, CALM)!.ratio);
    expect(bestGlide(p, 90, { speedMs: 15, fromDeg: 90 })).toBeNull();
  });
});

describe('A*', () => {
  it('heap pops in priority order', () => {
    const h = new MinHeap();
    [5, 1, 4, 2, 3, 0].forEach((x) => h.push(x, x * 10));
    const out: number[] = [];
    while (h.size) out.push(h.pop()!);
    expect(out).toEqual([0, 10, 20, 30, 40, 50]);
    expect(h.pop()).toBeUndefined();
  });

  it('finds the cheapest path with payloads', () => {
    //   0 →1→ 1 →1→ 3,  0 →5→ 3,  0 →1→ 2 →1→ 3 (tie broken by order), 1 →0.5→ 2
    const edges: Record<number, [number, number][]> = {
      0: [
        [1, 1],
        [3, 5],
        [2, 1.6],
      ],
      1: [
        [3, 1],
        [2, 0.5],
      ],
      2: [[3, 0.2]],
    };
    const r = aStar<string>({
      start: 0,
      isGoal: (s) => s === 3,
      heuristic: () => 0,
      neighbours: (s, edge) => (edges[s] ?? []).forEach(([t, c]) => edge(t, c, `${s}-${t}`)),
    })!;
    expect(r.states).toEqual([0, 1, 2, 3]);
    expect(r.payloads).toEqual(['0-1', '1-2', '2-3']);
    expect(r.cost).toBeCloseTo(1.7, 9);
    expect(
      aStar({ start: 0, isGoal: () => false, heuristic: () => 0, neighbours: () => {} }),
    ).toBeNull();
  });
});

describe('thermal clustering', () => {
  const blob = (lat0: number, lon0: number, lat: number, lon: number) =>
    Math.max(0, 80 - (40 * distanceM({ lat, lon }, { lat: lat0, lon: lon0 })) / 1000);

  it('clusters high-score cells into waypoints, strongest first', () => {
    const field = syntheticField([13, 47.5, 13.3, 47.7], 500, (lat, lon) => ({
      score: Math.max(blob(47.6, 13.05, lat, lon), 0.8 * blob(47.6, 13.25, lat, lon)),
    }));
    const th = clusterThermals(field, DEFAULT_ROUTE_CONFIG.thermal);
    expect(th).toHaveLength(2);
    expect(th[0]!.score).toBeGreaterThan(th[1]!.score);
    expect(distanceM(th[0]!, { lat: 47.6, lon: 13.05 })).toBeLessThan(400);
    expect(distanceM(th[1]!, { lat: 47.6, lon: 13.25 })).toBeLessThan(400);
    expect(th[0]!.cells).toBeGreaterThan(1);
    expect(th.map((t) => t.id)).toEqual([0, 1]);
  });

  it('gives an anchor (the launch) its own waypoint at the best nearby cell', () => {
    const field = syntheticField([13, 47.5, 13.3, 47.7], 500, (lat, lon) => ({
      score: blob(47.6, 13.05, lat, lon),
    }));
    const launch = { lat: 47.6, lon: 13.065 };
    const plain = clusterThermals(field, DEFAULT_ROUTE_CONFIG.thermal);
    expect(plain).toHaveLength(1);
    const th = clusterThermals(field, DEFAULT_ROUTE_CONFIG.thermal, { anchors: [launch] });
    expect(th.length).toBeGreaterThanOrEqual(1);
    expect(distanceM(th[0]!, launch)).toBeLessThanOrEqual(600);
    // No qualifying cell near the anchor: nothing changes.
    const far = clusterThermals(field, DEFAULT_ROUTE_CONFIG.thermal, {
      anchors: [{ lat: 47.6, lon: 13.25 }],
    });
    expect(far).toEqual(plain);
  });

  it('ignores weak and missing cells and splits large areas', () => {
    const empty = syntheticField([13, 47.5, 13.1, 47.6], 500, () => ({ score: 20 }));
    expect(clusterThermals(empty, DEFAULT_ROUTE_CONFIG.thermal)).toEqual([]);
    const nan = syntheticField([13, 47.5, 13.1, 47.6], 500, () => ({ score: NaN }));
    expect(clusterThermals(nan, DEFAULT_ROUTE_CONFIG.thermal)).toEqual([]);
    const plateau = syntheticField([13, 47.5, 13.4, 47.8], 500, () => ({ score: 60 }));
    const many = clusterThermals(plateau, DEFAULT_ROUTE_CONFIG.thermal);
    expect(many.length).toBeGreaterThan(50);
    // Waypoints are at least a cluster radius apart (seeds), so roughly evenly spread.
    for (let i = 1; i < 20; i++)
      expect(distanceM(many[0]!, many[i]!)).toBeGreaterThan(
        DEFAULT_ROUTE_CONFIG.thermal.clusterRadiusM * 0.5,
      );
  });

  it('spaces waypoints further apart when there are too many, leaving no region empty', () => {
    // Strong in the south, just good enough in the north.
    const field = syntheticField([13, 47.4, 13.8, 48], 500, (lat) => ({
      score: 90 - ((lat - 47.4) / 0.6) * 55,
    }));
    const cfg = { ...DEFAULT_ROUTE_CONFIG.thermal, maxThermals: 60 };
    expect(clusterThermals(field, DEFAULT_ROUTE_CONFIG.thermal).length).toBeGreaterThan(300);
    const few = clusterThermals(field, cfg);
    expect(few.length).toBeLessThanOrEqual(60);
    expect(few.length).toBeGreaterThan(30);
    for (const p of [
      { lat: 47.95, lon: 13.1 },
      { lat: 47.95, lon: 13.7 },
      { lat: 47.7, lon: 13.4 },
      { lat: 47.45, lon: 13.1 },
    ])
      expect(Math.min(...few.map((t) => distanceM(t, p)))).toBeLessThan(9000);
    // The strongest cell of the whole area is still one of them.
    expect(few[0]!.score).toBeCloseTo(Math.max(...field.score), 5);
  });

  it('considers only thermals a route for the task can sensibly visit', () => {
    const launch = { lat: 47.7, lon: 13.2 };
    const goal = { lat: 47.7, lon: 13.6 };
    const reach = { stretch: 1.3, extraM: 10_000 };
    const near = withinReach([launch, goal], reach);
    const leg = distanceM(launch, goal);
    // Along the leg, off to the side and behind the launch: as far as the detour allows.
    expect(near({ lat: 47.7, lon: 13.4 })).toBe(true);
    const side = Math.sqrt(((leg * 1.3 + 10_000) / 2) ** 2 - (leg / 2) ** 2) / 111_320;
    expect(near({ lat: 47.7 + side * 0.98, lon: 13.4 })).toBe(true);
    expect(near({ lat: 47.7 + side * 1.02, lon: 13.4 })).toBe(false);
    const behind = (leg * 0.3 + 10_000) / 2 / (111_320 * Math.cos((47.7 * Math.PI) / 180));
    expect(near({ lat: 47.7, lon: 13.2 - behind * 0.98 })).toBe(true);
    expect(near({ lat: 47.7, lon: 13.2 - behind * 1.02 })).toBe(false);
    // A triangle reaches around each of its legs; without a task there is nothing to reach.
    const tp = { lat: 48.0, lon: 13.4 };
    expect(near(tp)).toBe(false);
    expect(withinReach([launch, tp, goal, launch], reach)(tp)).toBe(true);
    expect(withinReach([], reach)(launch)).toBe(false);

    const field = syntheticField([12.8, 47.3, 14, 48.1], 500, () => ({ score: 60 }));
    const all = clusterThermals(field, { ...DEFAULT_ROUTE_CONFIG.thermal, maxThermals: Infinity });
    const some = clusterThermals(field, DEFAULT_ROUTE_CONFIG.thermal, { within: near });
    expect(some.length).toBeGreaterThan(50);
    expect(some.length).toBeLessThan(all.length / 2);
  });

  it('computes a thermal field from the forecast fixture', () => {
    const grid: GridSpec = { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 };
    const fc: ForecastGrid = assembleGrid(grid, asLocationArray(fixture), 'icon_d2', 0);
    const ctx = createScoreContext({
      forecast: fc,
      t: 6,
      sun: { altitude: 55, azimuth: 200 },
      leadHours: 5,
      config: DEFAULT_SCORE_CONFIG,
    });
    const spec = cellGridSpec([13.55, 47.75, 13.65, 47.85], 500, 10_000)!;
    const terrain = buildTerrainGrid(spec, (lat) => 500 + (lat - 47.75) * 5000);
    const field = computeThermalField(ctx, terrain);
    expect(field.nx).toBe(terrain.nx);
    const i = Math.floor((field.nx * field.ny) / 2);
    expect(field.score[i]).toBeGreaterThan(0);
    expect(field.climb[i]).toBeGreaterThan(0);
    expect(field.ceiling[i]).toBeGreaterThan(field.elevation[i]!);

    const wind = windField850(fc, 6)(47.8, 13.6);
    expect(wind.speedMs).toBeGreaterThanOrEqual(0);
    expect(wind.fromDeg).toBeGreaterThanOrEqual(0);
    expect(windField850(fc, -1)(47.8, 13.6)).toEqual({ speedMs: 0, fromDeg: 0 });

    const elev = elevationSampler(terrain, () => 123);
    expect(elev(47.8, 13.6)).toBeCloseTo(750, -1);
    expect(elev(10, 10)).toBe(123);
    expect(elevationSampler(null, () => 7)(47.8, 13.6)).toBe(7);
  });

  it('windField850 interpolates via u/v (no 0/360° wrap artefacts)', () => {
    const grid: GridSpec = { lonMin: 13, latMin: 47, step: 1, nLon: 2, nLat: 1 };
    const fc = {
      grid,
      times: ['2026-06-01T12:00'],
      modelByTime: ['icon_d2'],
      elevation: [0, 0],
      values: { wind_speed_850hPa: [36, 36], wind_direction_850hPa: [350, 10] },
      available: ['wind_speed_850hPa', 'wind_direction_850hPa'],
      fetchedAt: 0,
    } as ForecastGrid;
    const w = windField850(fc, 0)(47, 13.5);
    expect(Math.min(w.fromDeg, 360 - w.fromDeg)).toBeLessThan(0.5);
    expect(w.speedMs).toBeCloseTo((36 / 3.6) * Math.cos((10 * Math.PI) / 180), 3);
  });
});

describe('airspace check', () => {
  const box = rectArea('R1', [13.1, 47.5, 13.2, 47.6]);

  it('detects segments crossing or touching a polygon', () => {
    expect(segmentIntersects(box, { lat: 47.55, lon: 13.0 }, { lat: 47.55, lon: 13.3 })).toBe(true);
    expect(segmentIntersects(box, { lat: 47.7, lon: 13.0 }, { lat: 47.7, lon: 13.3 })).toBe(false);
    // Entirely inside.
    expect(segmentIntersects(box, { lat: 47.55, lon: 13.12 }, { lat: 47.56, lon: 13.18 })).toBe(
      true,
    );
    // Diagonal that passes the corner's bbox but not the polygon.
    const tri = {
      ...box,
      feature: {
        ...box.feature,
        geometry: {
          type: 'Polygon' as const,
          coordinates: [
            [
              [13.1, 47.5],
              [13.2, 47.5],
              [13.2, 47.6],
              [13.1, 47.5],
            ],
          ],
        },
      },
    };
    expect(segmentIntersects(tri, { lat: 47.58, lon: 13.1 }, { lat: 47.6, lon: 13.12 })).toBe(
      false,
    );
  });

  it('floors: ground-based areas block, high floors cap the altitude', () => {
    const high = rectArea('TMA', [13.0, 47.5, 13.3, 47.7], 2000);
    const a = { lat: 47.55, lon: 12.9 };
    const b = { lat: 47.55, lon: 13.4 };
    expect(segmentCeiling([box], a, b, 100)).toBe(-Infinity);
    expect(segmentCeiling([high], a, b, 100)).toBe(1900);
    expect(segmentCeiling([high], { lat: 48, lon: 12 }, { lat: 48, lon: 12.5 }, 100)).toBe(
      Infinity,
    );
    expect(airspaceCeilingAt([high], { lat: 47.6, lon: 13.1 }, 100)).toBe(1900);
    expect(blockingAreasAt([box, high], { lat: 47.55, lon: 13.15 }).map((x) => x.id)).toEqual([
      'R1',
    ]);
  });

  it('builds restricted areas from parsed OpenAIP data', () => {
    const fc = airspacesToGeoJson({
      items: [
        {
          _id: 'ctr',
          name: 'CTR',
          type: 4,
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [13, 47],
                [13.1, 47],
                [13.1, 47.1],
                [13, 47],
              ],
            ],
          },
          lowerLimit: { value: 0, unit: 1, referenceDatum: 0 },
        },
        {
          _id: 'tma',
          name: 'TMA',
          type: 7,
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [13, 47],
                [13.1, 47],
                [13.1, 47.1],
                [13, 47],
              ],
            ],
          },
          lowerLimit: { value: 95, unit: 6, referenceDatum: 2 },
        },
        {
          _id: 'e',
          name: 'E',
          type: 0,
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [13, 47],
                [13.1, 47],
                [13.1, 47.1],
                [13, 47],
              ],
            ],
          },
        },
      ],
    });
    const areas = restrictedAreas(fc);
    expect(areas.map((a) => a.id)).toEqual(['ctr', 'tma']);
    expect(areas[0]!.lowerM).toBeNull();
    expect(areas[1]!.lowerM).toBe(Math.round(9500 * 0.3048));
    expect(areas[0]!.bbox).toEqual([13, 47, 13.1, 47.1]);
    expect(restrictedAreas(null)).toEqual([]);
  });
});

describe('routeConfig', () => {
  it('merges overrides', () => {
    const c = routeConfig({
      glideMarginM: 200,
      thermal: { ...DEFAULT_ROUTE_CONFIG.thermal, minScore: 50 },
    });
    expect(c.glideMarginM).toBe(200);
    expect(c.thermal.minScore).toBe(50);
    expect(c.thermal.clusterRadiusM).toBe(DEFAULT_ROUTE_CONFIG.thermal.clusterRadiusM);
    expect(c.alternatives).toEqual(DEFAULT_ROUTE_CONFIG.alternatives);
  });
});
