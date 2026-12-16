import {
  CALM,
  clusterThermals,
  distanceM,
  planRoute,
  polarFor,
  rectArea,
  routeConfig,
  segmentIntersects,
  type PlanInput,
  type PlannedRoute,
  type RestrictedArea,
  type ThermalCluster,
  type Wind,
} from '../../src/lib/routing';
import { syntheticField } from './helpers/routing';

const LAT = 47.8;
/** Longitude offset for a distance east of 13°E at 47.8°N. */
const lonAt = (km: number) => 13 + km / (111.32 * Math.cos((LAT * Math.PI) / 180));

let nextId = 0;
function thermal(km: number, opts: Partial<ThermalCluster> = {}): ThermalCluster {
  return {
    id: nextId++,
    lat: LAT,
    lon: lonAt(km),
    score: 70,
    confidence: 0.7,
    climb: 2.5,
    ceiling: 2500,
    elevation: 500,
    cells: 5,
    ...opts,
  };
}

function input(over: Partial<PlanInput> = {}): PlanInput {
  return {
    task: [
      { lat: LAT, lon: lonAt(0), name: 'Launch', altitude: 1000 },
      { lat: LAT, lon: lonAt(40), name: 'Goal' },
    ],
    thermals: [],
    polar: polarFor('en-b'),
    elevationAt: () => 500,
    windAt: () => CALM,
    airspace: [],
    config: routeConfig(),
    ...over,
  };
}

/** Thermals every `stepKm` along the course. */
const chain = (
  fromKm: number,
  toKm: number,
  stepKm: number,
  opts: Partial<ThermalCluster> = {},
) => {
  const out: ThermalCluster[] = [];
  for (let km = fromKm; km <= toKm + 1e-9; km += stepKm) out.push(thermal(km, opts));
  return out;
};

/** Safety invariants every route must satisfy. */
function checkRoute(r: PlannedRoute, inp: PlanInput) {
  const cfg = inp.config;
  let prevEta = -1;
  for (const [i, w] of r.waypoints.entries()) {
    expect(w.etaS).toBeGreaterThanOrEqual(prevEta);
    prevEta = w.etaS;
    expect(w.departAltM).toBeGreaterThanOrEqual(w.arrivalAltM - 1e-6);
    if (w.kind === 'thermal' || w.kind === 'goal') {
      const margin = w.kind === 'thermal' && i === 1 ? cfg.launchMarginM : cfg.glideMarginM;
      expect(w.arrivalAltM).toBeGreaterThanOrEqual(w.terrainM + margin - 1e-6);
    }
    if (w.kind === 'thermal') {
      expect(w.climbMs).toBeGreaterThan(0);
      expect(w.departAltM).toBeLessThanOrEqual(
        inp.thermals.find((t) => t.id === w.thermalId)!.ceiling,
      );
    }
  }
  expect(r.waypoints[0]!.kind).toBe('launch');
  expect(r.waypoints.at(-1)!.kind).toBe('goal');
  expect(r.durationS).toBeCloseTo(r.glideTimeS + r.climbTimeS, 6);
  expect(r.durationS).toBeCloseTo(r.waypoints.at(-1)!.etaS, 6);
  expect(r.polyline).toHaveLength(r.waypoints.length);
  expect(r.confidence).toBeGreaterThan(0);
  expect(r.confidence).toBeLessThanOrEqual(1);
}

/** No segment of the route may touch an area at or above its floor. */
function assertAirspaceClear(r: PlannedRoute, areas: RestrictedArea[]) {
  for (let i = 0; i + 1 < r.waypoints.length; i++) {
    const a = r.waypoints[i]!;
    const b = r.waypoints[i + 1]!;
    for (const area of areas) {
      if (!segmentIntersects(area, a, b)) continue;
      expect(area.lowerM).not.toBeNull();
      expect(a.departAltM).toBeLessThan(area.lowerM!);
    }
  }
}

describe('planRoute', () => {
  it('rejects invalid tasks', () => {
    expect(planRoute(input({ task: [{ lat: LAT, lon: 13 }] })).status).toBe('invalidTask');
    expect(
      planRoute(
        input({
          task: [
            { lat: NaN, lon: 13 },
            { lat: LAT, lon: 13.1 },
          ],
        }),
      ).status,
    ).toBe('invalidTask');
  });

  it('a short final glide needs no thermal', () => {
    const inp = input({
      task: [
        { lat: LAT, lon: lonAt(0), altitude: 1500 },
        { lat: LAT, lon: lonAt(5) },
      ],
    });
    const r = planRoute(inp);
    expect(r.status).toBe('ok');
    expect(r.best!.thermalIds).toEqual([]);
    expect(r.best!.distanceM).toBeCloseTo(5000, -1);
    // 5 km at ~9:1 from 1500 m: arrive around 945 m.
    expect(r.best!.waypoints[1]!.arrivalAltM).toBeCloseTo(1500 - 5000 / 9, -1);
    checkRoute(r.best!, inp);
  });

  it('uses thermals along the course, in order, with ETAs and altitude bands', () => {
    const inp = input({ thermals: chain(1, 39, 6) });
    const r = planRoute(inp);
    expect(r.status).toBe('ok');
    const best = r.best!;
    checkRoute(best, inp);
    expect(best.thermalIds.length).toBeGreaterThanOrEqual(2);
    const lons = best.waypoints.map((w) => w.lon);
    expect([...lons].sort((a, b) => a - b)).toEqual(lons);
    const th = best.waypoints.filter((w) => w.kind === 'thermal');
    expect(th.every((w) => w.climbTimeS! >= 0 && w.score === 70)).toBe(true);
    // Total time is plausible: 40 km at ≤ 50 km/h, plus climbs.
    expect(best.durationS).toBeGreaterThan(40_000 / (50 / 3.6));
    expect(best.confidence).toBeCloseTo(0.7, 9);
    // The final climb is only as high as the final glide needs (300 m over goal + loss).
    const last = th.at(-1)!;
    const glideKm = (40 - (last.lon - 13) * 111.32 * Math.cos((LAT * Math.PI) / 180)) * 1000;
    expect(last.departAltM).toBeLessThanOrEqual(500 + 300 + glideKm / 8.9 + 10);
    expect(best.waypoints.at(-1)!.arrivalAltM).toBeCloseTo(800, -1);
  });

  it('never starts below the terrain at the launch', () => {
    const r = planRoute(
      input({
        task: [
          { lat: LAT, lon: lonAt(0), altitude: 300 },
          { lat: LAT, lon: lonAt(3) },
        ],
        elevationAt: (_lat, lon) => (lon < lonAt(0.5) ? 1500 : 500),
      }),
    );
    expect(r.status).toBe('ok');
    expect(r.best!.waypoints[0]!.departAltM).toBe(1500);
  });

  it('returns noRoute when the gaps are too large', () => {
    const r = planRoute(input({ thermals: [thermal(30)] }));
    expect(r.status).toBe('noRoute');
    expect(r.best).toBeNull();
    expect(r.usableThermals).toBe(1);
    expect(r.noRouteReason).toBe('launch');
    const gap = planRoute(input({ thermals: [thermal(1), thermal(30)] }));
    expect(gap.noRouteReason).toBe('gap');
  });

  it('respects the glide margin (configurable)', () => {
    // From a 1500 m top, a 9.4 km glide to the goal at 500 m arrives at ~455 m AGL... use 11 km:
    // arrives ~ 1500 − 1222 − 500 = −222 → no. Pick a gap that only works with a smaller margin.
    const thermals = [thermal(0.3, { ceiling: 1600 }), thermal(9.3, { ceiling: 1600 })];
    // 9 km at 9:1 = 1000 m loss from 1500 m top → arrive 500 m = 0 m AGL: never.
    // With top 1500 and margin 300 a 6 km glide arrives at 833 m (333 AGL): ok.
    const ok = input({
      thermals: [thermal(0.3), thermal(6.3)],
      task: [
        { lat: LAT, lon: lonAt(0), altitude: 1000 },
        { lat: LAT, lon: lonAt(12) },
      ],
    });
    expect(planRoute(ok).status).toBe('ok');
    const tight = input({
      thermals,
      task: [
        { lat: LAT, lon: lonAt(0), altitude: 1000 },
        { lat: LAT, lon: lonAt(14) },
      ],
    });
    expect(planRoute(tight).status).toBe('noRoute');
    // Gap 9 km, top 1500 m (ceiling 1600 − 100): loss ≈ 1000 m → arrive ≈ 500 m = 0 AGL. A 100 m
    // margin still fails; but with a 7.5 km gap and 100 m margin it works where 300 m does not.
    const mid = (margin: number) =>
      planRoute(
        input({
          thermals: [thermal(0.3, { ceiling: 1600 }), thermal(7.8, { ceiling: 1600 })],
          task: [
            { lat: LAT, lon: lonAt(0), altitude: 1000 },
            { lat: LAT, lon: lonAt(10) },
          ],
          config: routeConfig({ glideMarginM: margin }),
        }),
      );
    expect(mid(300).status).toBe('noRoute');
    const r = mid(100);
    expect(r.status).toBe('ok');
    for (const w of r.best!.waypoints.slice(2))
      expect(w.arrivalAltM - w.terrainM).toBeGreaterThanOrEqual(100 - 1e-6);
  });

  it('goes around a ridge it cannot clear', () => {
    // A 3000 m wall across the direct line between 15 and 17 km, except north of 47.85°.
    const elevationAt = (lat: number, lon: number) =>
      lon > lonAt(15) && lon < lonAt(17) && lat < 47.85 ? 3000 : 500;
    const thermals = [
      ...chain(1, 13, 6),
      thermal(14, { lat: 47.87 }),
      thermal(18, { lat: 47.87 }),
      ...chain(21, 39, 6),
    ];
    const inp = input({ thermals, elevationAt });
    const r = planRoute(inp);
    expect(r.status).toBe('ok');
    checkRoute(r.best!, inp);
    for (let i = 0; i + 1 < r.best!.waypoints.length; i++) {
      const a = r.best!.waypoints[i]!;
      const b = r.best!.waypoints[i + 1]!;
      for (let f = 0; f <= 1; f += 0.01) {
        const lat = a.lat + f * (b.lat - a.lat);
        const lon = a.lon + f * (b.lon - a.lon);
        expect(elevationAt(lat, lon)).toBe(500);
      }
    }
  });

  it('headwind makes the route slower than tailwind', () => {
    const wind = (fromDeg: number): Wind => ({ speedMs: 5, fromDeg });
    const head = planRoute(input({ thermals: chain(1, 39, 5), windAt: () => wind(90) }));
    const tail = planRoute(input({ thermals: chain(1, 39, 5), windAt: () => wind(270) }));
    expect(head.status).toBe('ok');
    expect(tail.status).toBe('ok');
    expect(head.best!.glideTimeS).toBeGreaterThan(tail.best!.glideTimeS * 1.3);
  });

  it('prefers stronger and more confident thermals', () => {
    const weak = chain(1, 39, 4, { climb: 1.2, lat: LAT });
    const strong = chain(1, 39, 4, { climb: 3.5, lat: LAT + 0.02 });
    const inp = input({ thermals: [...weak, ...strong] });
    const r = planRoute(inp);
    const strongIds = new Set(strong.map((t) => t.id));
    const used = r.best!.thermalIds;
    expect(used.filter((id) => strongIds.has(id)).length).toBeGreaterThan(used.length / 2);
  });

  it('ignores thermals too weak for the glider (net climb)', () => {
    const r = planRoute(input({ thermals: chain(1, 39, 6, { climb: 0.6 }) }));
    expect(r.usableThermals).toBe(0);
    expect(r.status).toBe('noRoute');
  });

  it('flies a triangle through its turnpoints in order and back to launch', () => {
    const tp1 = { lat: LAT + 0.15, lon: lonAt(10), name: 'TP1' };
    const tp2 = { lat: LAT, lon: lonAt(20), name: 'TP2' };
    const launch = { lat: LAT, lon: lonAt(0), name: 'L', altitude: 1000 };
    const field = syntheticField([12.9, 47.7, 13.4, 48.05], 500, (lat, lon) => ({
      // Thermal lines every ~3 km.
      score:
        Math.round((lat - 47.7) / 0.027) % 2 === 0 && Math.round((lon - 12.9) / 0.04) % 2 === 0
          ? 70
          : 0,
    }));
    const thermals = clusterThermals(field, routeConfig().thermal);
    const inp = input({ task: [launch, tp1, tp2, { ...launch, name: 'Goal' }], thermals });
    const r = planRoute(inp);
    expect(r.status).toBe('ok');
    const kinds = r.best!.waypoints.map((w) => w.kind);
    expect(kinds.filter((k) => k === 'turnpoint')).toHaveLength(2);
    const names = r.best!.waypoints.filter((w) => w.kind !== 'thermal').map((w) => w.name);
    expect(names).toEqual(['L', 'TP1', 'TP2', 'Goal']);
    const goal = r.best!.waypoints.at(-1)!;
    expect(distanceM(goal, launch)).toBeLessThan(1);
    // Triangle distance ≥ sum of legs.
    const legs = distanceM(launch, tp1) + distanceM(tp1, tp2) + distanceM(tp2, launch);
    expect(r.best!.distanceM).toBeGreaterThanOrEqual(legs * 0.995);
    checkRoute(r.best!, inp);
  });

  it('returns alternatives that differ from the best route', () => {
    const thermals = [
      ...chain(1, 39, 5),
      ...chain(3, 37, 5, { lat: LAT + 0.03 }),
      ...chain(2, 38, 5, { lat: LAT - 0.03 }),
    ];
    const inp = input({ thermals });
    const r = planRoute(inp);
    expect(r.status).toBe('ok');
    expect(r.alternatives.length).toBeGreaterThanOrEqual(1);
    expect(r.alternatives.length).toBeLessThanOrEqual(2);
    const sigs = [r.best!, ...r.alternatives].map((x) => x.thermalIds.join(','));
    expect(new Set(sigs).size).toBe(sigs.length);
    for (const alt of r.alternatives) {
      checkRoute(alt, inp);
      expect(alt.durationS).toBeLessThanOrEqual(r.best!.durationS * 1.75);
    }
    const none = planRoute(
      input({
        thermals,
        config: routeConfig({ alternatives: { count: 0, reusePenaltyS: 0, maxSlowdown: 2 } }),
      }),
    );
    expect(none.alternatives).toEqual([]);
  });
});

describe('planRoute and restricted airspace', () => {
  it('reports a task point inside ground-based restricted airspace', () => {
    const ctr = rectArea('Test CTR', [lonAt(35), 47.7, lonAt(45), 47.9]);
    const r = planRoute(input({ thermals: chain(1, 39, 6), airspace: [ctr] }));
    expect(r.status).toBe('endpointInAirspace');
    expect(r.blockingAirspace).toEqual(['Test CTR']);
  });

  it('goes around a restricted area instead of through it', () => {
    // Blocks the direct line between 15 and 25 km; a detour north is possible.
    const area = rectArea('R', [lonAt(15), 47.7, lonAt(25), 47.83]);
    const thermals = [...chain(1, 39, 5), ...chain(11, 29, 4, { lat: 47.86 })];
    const inp = input({ thermals, airspace: [area] });
    const r = planRoute(inp);
    expect(r.status).toBe('ok');
    checkRoute(r.best!, inp);
    assertAirspaceClear(r.best!, [area]);
    for (const alt of r.alternatives) assertAirspaceClear(alt, [area]);
    // Without the area the direct line is used.
    const free = planRoute(input({ thermals }));
    expect(free.best!.waypoints.every((w) => w.lat < 47.85 || w.kind !== 'thermal')).toBe(true);
  });

  it('fails rather than cross a complete barrier', () => {
    const wall = rectArea('Wall', [lonAt(20), 47, lonAt(21), 49]);
    const r = planRoute(input({ thermals: chain(1, 39, 5), airspace: [wall] }));
    expect(r.status).toBe('noRoute');
  });

  it('stays below the floor of restricted airspace above the route', () => {
    const tma = rectArea('TMA', [lonAt(10), 47.5, lonAt(30), 48.1], 1800);
    const inp = input({ thermals: chain(1, 39, 4), airspace: [tma] });
    const r = planRoute(inp);
    expect(r.status).toBe('ok');
    assertAirspaceClear(r.best!, [tma]);
    const under = r.best!.waypoints.filter((w) => w.lon > lonAt(10) && w.lon < lonAt(30));
    expect(under.length).toBeGreaterThan(0);
    for (const w of under) expect(w.departAltM).toBeLessThanOrEqual(1700 + 1e-6);
  });

  it('never routes through restricted airspace (randomised)', () => {
    let seed = 42;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    let routes = 0;
    for (let n = 0; n < 25; n++) {
      const thermals: ThermalCluster[] = [];
      for (let i = 0; i < 60; i++)
        thermals.push(
          thermal(rnd() * 40, {
            lat: LAT - 0.12 + rnd() * 0.24,
            climb: 1.5 + rnd() * 2,
            ceiling: 1800 + rnd() * 1200,
          }),
        );
      const areas: RestrictedArea[] = [];
      for (let i = 0; i < 4; i++) {
        const lon = lonAt(4 + rnd() * 30);
        const lat = LAT - 0.1 + rnd() * 0.2;
        const floor = rnd() < 0.5 ? null : 1200 + rnd() * 1500;
        const box: [number, number, number, number] = [
          lon,
          lat,
          lon + 0.02 + rnd() * 0.06,
          lat + 0.02 + rnd() * 0.06,
        ];
        // Keep the task points outside ground-based areas.
        if (
          floor === null &&
          box[1] <= LAT &&
          box[3] >= LAT &&
          (box[0] <= lonAt(0) || box[2] >= lonAt(40))
        )
          continue;
        areas.push(rectArea(`A${i}`, box, floor));
      }
      const r = planRoute(input({ thermals, airspace: areas }));
      if (r.status !== 'ok') continue;
      routes++;
      assertAirspaceClear(r.best!, areas);
      for (const alt of r.alternatives) assertAirspaceClear(alt, areas);
    }
    expect(routes).toBeGreaterThan(5);
  });
});
