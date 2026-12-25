import { routeProfile, type PlannedRoute } from '../../src/lib/routing';

const route: PlannedRoute = {
  waypoints: [
    {
      kind: 'launch',
      lat: 47.9,
      lon: 13.8,
      etaS: 0,
      arrivalAltM: 1000,
      departAltM: 1000,
      terrainM: 990,
    },
    {
      kind: 'thermal',
      lat: 47.9,
      lon: 13.83,
      etaS: 240,
      arrivalAltM: 760,
      departAltM: 1960,
      terrainM: 500,
      climbMs: 2,
      climbTimeS: 600,
      score: 64,
      confidence: 0.8,
    },
    {
      kind: 'goal',
      lat: 47.9,
      lon: 13.9,
      etaS: 1440,
      arrivalAltM: 1100,
      departAltM: 1100,
      terrainM: 600,
    },
  ],
  polyline: [
    [13.8, 47.9],
    [13.83, 47.9],
    [13.9, 47.9],
  ],
  distanceM: 7500,
  durationS: 1440,
  glideTimeS: 840,
  climbTimeS: 600,
  confidence: 0.8,
  thermalIds: [1],
};

/** Flat at 500 m with a ridge up to 1300 m between 13.86 and 13.87. */
const ridge = (_lat: number, lon: number) => (lon > 13.86 && lon < 13.87 ? 1300 : 500);

describe('routeProfile', () => {
  const p = routeProfile(route, ridge);

  it('follows the planned altitudes and times, with a vertical climb', () => {
    expect(p.points[0]).toMatchObject({ timeS: 0, altM: 1000, distM: 0 });
    const last = p.points[p.points.length - 1]!;
    expect(last).toMatchObject({ timeS: 1440, altM: 1100, lat: 47.9, lon: 13.9 });
    expect(last.distM).toBeCloseTo(route.distanceM, 6);
    expect(p.climbs).toEqual([
      { waypoint: 1, startS: 240, endS: 840, fromM: 760, toM: 1960, climbMs: 2, score: 64 },
    ]);
    const top = p.points.find((x) => x.timeS === 840)!;
    const bottom = p.points.find((x) => x.timeS === 240)!;
    expect(top.altM - bottom.altM).toBe(1200);
    expect(top.distM).toBe(bottom.distM);
  });

  it('is sampled closely in order of time and distance', () => {
    for (let i = 1; i < p.points.length; i++) {
      const a = p.points[i - 1]!;
      const b = p.points[i]!;
      expect(b.timeS).toBeGreaterThan(a.timeS);
      expect(b.distM - a.distM).toBeGreaterThanOrEqual(0);
      expect(b.distM - a.distM).toBeLessThanOrEqual(200.5);
    }
  });

  it('finds the closest approach to the terrain, not counting the launch slope', () => {
    // Launch: 500 m above the flat model terrain, thermal arrival: 260 m, ridge: about 180 m.
    expect(p.lowest!.lon).toBeGreaterThan(13.86);
    expect(p.lowest!.lon).toBeLessThan(13.87);
    const h = p.lowest!.altM - p.lowest!.groundM;
    expect(h).toBe(
      Math.min(...p.points.filter((x) => x.distM >= 1500).map((x) => x.altM - x.groundM)),
    );
  });

  it('copes with unknown terrain', () => {
    const q = routeProfile(route, () => NaN);
    expect(q.lowest).toBeNull();
    expect(q.points.length).toBe(p.points.length);
  });
});
