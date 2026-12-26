import { describe, expect, it } from 'vitest';
import { analyzeFlight, parseIgc, type Thermal } from '../../src/lib/igc';
import {
  DEFAULT_COMPARE_CONFIG,
  archiveSource,
  flightBBox,
  flightTask,
  forecastMatch,
  localHours,
  missedThermals,
  nearTrack,
  weakClimbs,
  type ArchiveConfig,
} from '../../src/lib/learn';
import type { ThermalCluster } from '../../src/lib/routing';
import { distanceM, type LatLon } from '../../src/lib/routing/geo';
import xcText from '../fixtures/igc/xc-3h-feuerkogel.igc?raw';
import localText from '../fixtures/igc/local-gps-only.igc?raw';
import truth from '../fixtures/igc/thermals-truth.json';
import sampleText from '../../src/assets/sample-flight.igc?raw';

const xc = analyzeFlight(parseIgc(xcText));
const local = analyzeFlight(parseIgc(localText));

const cluster = (id: number, lat: number, lon: number, score = 70, elevation = 800) =>
  ({
    id,
    lat,
    lon,
    score,
    confidence: 0.7,
    climb: 2.5,
    ceiling: 2800,
    elevation,
    cells: 4,
  }) as ThermalCluster;

describe('flightTask', () => {
  const { takeoff, landing } = xc.stats;
  const place = ({ lat, lon }: LatLon) => ({ lat, lon });

  it('goes from take-off to landing where the flight did', () => {
    const t = flightTask({ ...xc.stats, turnpoints: [] });
    expect(t).toHaveLength(2);
    expect(t[0]).toMatchObject({ name: 'Takeoff', altitude: takeoff.alt });
    expect(t[1]).toMatchObject(place(landing));
  });

  it('takes the turnpoints of the flight, so that the planner has as far to go', () => {
    // The sample lands 4 km from its take-off after turning 45 km out.
    const { stats } = analyzeFlight(parseIgc(sampleText));
    expect(stats.straightKm).toBeLessThan(5);
    const t = flightTask(stats);
    expect(t.map((p) => p.name)).toEqual(['Takeoff', 'Turnpoint 1', 'Landing']);
    expect(distanceM(t[1]!, stats.farthest)).toBeLessThan(1000);
  });

  it('leaves a short local flight without turnpoints', () => {
    const near = { lat: takeoff.lat + 0.02, lon: takeoff.lon };
    const s = { ...xc.stats, landing: takeoff, turnpoints: [near] };
    expect(flightTask(s)).toHaveLength(2);
    expect(flightTask({ ...s, turnpoints: [{ ...near, lat: takeoff.lat + 0.05 }] })).toHaveLength(
      3,
    );
  });
});

describe('nearTrack', () => {
  it('keeps what lies within the distance of the flown part', () => {
    const { points, stats } = xc;
    const near = nearTrack(points, stats.takeoffIndex, stats.landingIndex, 4000);
    const p = points[Math.round((stats.takeoffIndex + stats.landingIndex) / 2)]!;
    expect(near(p)).toBe(true);
    for (const cell of [
      { lat: p.lat + 0.03, lon: p.lon },
      { lat: p.lat + 0.3, lon: p.lon },
      { lat: p.lat - 0.02, lon: p.lon + 0.02 },
    ]) {
      const d = Math.min(...points.map((q) => distanceM(q, cell)));
      if (d <= 4000) expect(near(cell)).toBe(true);
      // Up to an eighth more is let through; the exact distance is checked later.
      if (d > 4500) expect(near(cell)).toBe(false);
    }
  });
});

describe('missedThermals', () => {
  const { points, thermals, stats } = xc;
  // Forecast waypoints: one on every thermal you used, one strong one 2.5 km off the first
  // long glide (reachable), one far away (not flown past), one weak one next to the track.
  const g = points[thermals[0]!.endIndex + 200]!; // on the glide after thermal 1
  const off = { lat: g.lat + 2500 / 111_195, lon: g.lon };
  const candidates = [
    {
      time: stats.takeoff.time - 3600_000,
      clusters: [
        ...thermals.map((t, i) => cluster(i, t.lat, t.lon)),
        cluster(100, off.lat, off.lon, 80),
        cluster(101, g.lat + 0.6, g.lon, 90),
        cluster(102, g.lat - 2000 / 111_195, g.lon, 30),
      ],
    },
  ];
  const input = {
    points,
    from: stats.takeoffIndex,
    to: stats.landingIndex,
    thermals,
    candidates,
    glideRatio: 9,
    elevationAt: () => 800,
  };

  it('lists strong reachable forecast thermals you did not use', () => {
    const m = missedThermals(input);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ score: 80 });
    expect(distanceM(m[0]!, off)).toBeLessThan(1);
    expect(m[0]!.arrivalAglM).toBeGreaterThanOrEqual(DEFAULT_COMPARE_CONFIG.glideMarginM);
    const { pilot, distanceM: off0, arrivalAglM } = m[0]!;
    expect(pilot.alt - off0 / (9 * 0.8) - 800).toBeCloseTo(arrivalAglM, 6);
    expect(distanceM(pilot, m[0]!)).toBeCloseTo(off0, 6);
  });

  it('tells when you were closest, and ranks strength against the detour', () => {
    const m = missedThermals(input)[0]!;
    const closest = Math.min(
      ...points.slice(stats.takeoffIndex, stats.landingIndex).map((p) => distanceM(p, off)),
    );
    // Checked every 30 s, in which a glider goes some 300 m.
    expect(m.distanceM).toBeGreaterThanOrEqual(closest);
    expect(m.distanceM).toBeLessThan(closest + 200);
    // 1 km more detour costs 3 points: the weaker thermal next to the track comes first.
    const side = (km: number, id: number, score: number) =>
      cluster(id, g.lat + (km * 1000) / 111_195, g.lon - id * 0.05, score);
    const order = (a: number, b: number) =>
      missedThermals({
        ...input,
        thermals: [],
        candidates: [{ time: 0, clusters: [side(5, 0, a), side(-1.6, 1, b)] }],
      }).map((x) => x.score);
    expect(order(70, 65)).toEqual([65, 70]);
    expect(order(90, 65)).toEqual([90, 65]);
  });

  it('respects the terrain under the thermal and the glide margin', () => {
    // On a 2 600 m ridge nothing is reachable from a 2 400 m glide.
    expect(
      missedThermals({
        ...input,
        candidates: [
          {
            ...candidates[0]!,
            clusters: [{ ...candidates[0]!.clusters.find((c) => c.id === 100)!, elevation: 2600 }],
          },
        ],
      }),
    ).toEqual([]);
  });

  it('lists nearby duplicates once and caps the list', () => {
    const many = Array.from({ length: 30 }, (_, k) =>
      cluster(200 + k, off.lat + (k % 2) * 0.001, off.lon + Math.floor(k / 2) * 0.03, 60),
    );
    const m = missedThermals({ ...input, candidates: [{ time: 0, clusters: many }] });
    expect(m.length).toBeLessThanOrEqual(DEFAULT_COMPARE_CONFIG.maxMissed);
    for (let i = 0; i < m.length; i++)
      for (let j = i + 1; j < m.length; j++)
        expect(distanceM(m[i]!, m[j]!)).toBeGreaterThanOrEqual(DEFAULT_COMPARE_CONFIG.dedupeM);
  });

  it('finds nothing without candidates', () => {
    expect(missedThermals({ ...input, candidates: [] })).toEqual([]);
  });
});

describe('weakClimbs', () => {
  it('finds the weak thermals of the 3 h flight and the time lost in them', () => {
    const w = weakClimbs(xc.thermals);
    const weakTruth = truth.xc.filter(
      (t) => t.climb < DEFAULT_COMPARE_CONFIG.weakFraction * w.referenceClimb,
    );
    expect(weakTruth.map((t) => t.climb)).toEqual([0.6, 0.8, 1.2]);
    expect(w.weak).toHaveLength(weakTruth.length);
    // Reference = mean of the best third: ~(3.0 + 2.5 + 2.2 + 2.0) / 4 ≈ 2.4.
    expect(w.referenceClimb).toBeGreaterThan(2.1);
    expect(w.referenceClimb).toBeLessThan(2.8);
    for (const x of w.weak) {
      const t = xc.thermals[x.thermalId]!;
      expect(x.lostS).toBeCloseTo(t.durationS - t.heightGain / w.referenceClimb, 6);
      expect(x.lostS).toBeGreaterThan(0);
    }
    expect(w.totalLostS).toBeGreaterThan(300);
  });

  it('uses a given reference climb and handles no thermals', () => {
    expect(weakClimbs(xc.thermals, 10).weak).toHaveLength(xc.thermals.length);
    expect(weakClimbs([])).toEqual({ referenceClimb: NaN, weak: [], totalLostS: 0 });
  });
});

describe('forecastMatch', () => {
  it('reports the hit rate and the measured / forecast climb ratio', () => {
    const f = forecastMatch(
      local.thermals,
      (t: Thermal) => (t.id === 0 ? { score: 60, climb: 1 } : { score: 20, climb: 2 }),
      45,
    );
    expect(f.hitRate).toBe(0.5);
    const r = local.thermals.map((t) => t.avgClimb / (t.id === 0 ? 1 : 2));
    expect(f.climbRatio).toBeCloseTo((r[0]! + r[1]!) / 2, 9);
    const none = forecastMatch(local.thermals, () => null, 45);
    expect(none.hitRate).toBeNaN();
    expect(none.climbRatio).toBeNaN();
  });
});

describe('archive', () => {
  const cfg: ArchiveConfig = {
    forecastUrl: 'F',
    historicalUrl: 'H',
    recentDays: 90,
    earliestDate: '2022-01-01',
    aheadDays: 2,
  };
  const now = new Date('2026-12-16T12:00:00Z');

  it('picks the live endpoint for recent dates and the archive for older ones', () => {
    expect(archiveSource('2026-12-16', now, cfg)).toEqual({ kind: 'forecast', baseUrl: 'F' });
    expect(archiveSource('2026-09-20', now, cfg)).toEqual({ kind: 'forecast', baseUrl: 'F' });
    expect(archiveSource('2026-07-15', now, cfg)).toEqual({ kind: 'archive', baseUrl: 'H' });
    expect(archiveSource('2021-06-01', now, cfg)).toEqual({
      kind: 'unavailable',
      reason: 'tooOld',
    });
    expect(archiveSource('2026-12-25', now, cfg)).toEqual({
      kind: 'unavailable',
      reason: 'future',
    });
  });

  it('pads the flight bbox and lists the local hours', () => {
    const b = flightBBox(xc.points, xc.stats.takeoffIndex, xc.stats.landingIndex, 0.05);
    for (const p of xc.points.slice(xc.stats.takeoffIndex, xc.stats.landingIndex)) {
      expect(p.lon).toBeGreaterThan(b[0]);
      expect(p.lat).toBeGreaterThan(b[1]);
      expect(p.lon).toBeLessThan(b[2]);
      expect(p.lat).toBeLessThan(b[3]);
    }
    // 10:00–13:05 UTC in CEST (+2 h).
    expect(
      localHours(Date.parse('2026-07-15T10:00:00Z'), Date.parse('2026-07-15T13:05:00Z'), 7200),
    ).toEqual({
      date: '2026-07-15',
      hours: [12, 13, 14, 15],
    });
    expect(
      localHours(Date.parse('2026-07-15T22:30:00Z'), Date.parse('2026-07-15T23:30:00Z'), 3600)
        .hours,
    ).toEqual([23]);
  });
});
