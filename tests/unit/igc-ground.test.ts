import { describe, expect, it } from 'vitest';
import {
  altitudeShift,
  analyzeFlight,
  parseIgc,
  shiftAltitudes,
  smoothGround,
} from '../../src/lib/igc';
import xcText from '../fixtures/igc/xc-3h-feuerkogel.igc?raw';

const flight = analyzeFlight(parseIgc(xcText));
const first = flight.points[0]!;
const last = flight.points[flight.points.length - 1]!;
const near = (p: { lat: number }, lat: number) => Math.abs(p.lat - lat) < 1e-9;
/** Terrain that is `a` m above the recorded altitude at the launch and `b` m at the landing. */
const terrain =
  (a: number, b = a) =>
  (lat: number) =>
    near(first, lat) ? first.alt + a : near(last, lat) ? last.alt + b : NaN;

describe('altitudeShift', () => {
  it('is the height the logger reads too low on the ground', () => {
    expect(altitudeShift(flight, terrain(140))).toBeCloseTo(140, 6);
    expect(altitudeShift(flight, terrain(-45))).toBeCloseTo(-45, 6);
  });

  it('averages launch and landing', () => {
    expect(altitudeShift(flight, terrain(100, 160))).toBeCloseTo(130, 6);
  });

  it('ignores an end that is implausibly far off or outside the terrain', () => {
    expect(altitudeShift(flight, terrain(120, 900))).toBeCloseTo(120, 6);
    expect(altitudeShift(flight, terrain(120, NaN))).toBeCloseTo(120, 6);
    expect(altitudeShift(flight, () => NaN)).toBe(0);
  });

  it('needs time on the ground: a file cut to the air has no reference', () => {
    const { points, stats } = flight;
    const cut = points.slice(stats.takeoffIndex, stats.landingIndex + 1);
    const air = { points: cut, stats: { ...stats, takeoffIndex: 0, landingIndex: cut.length - 1 } };
    expect(altitudeShift(air, () => 0)).toBe(0);
  });
});

describe('smoothGround', () => {
  const at = (...s: number[]) => s.map((x) => ({ time: x * 1000 }));

  it('averages what lies within the window on both sides', () => {
    expect(smoothGround(at(0, 20, 40, 60, 80), [100, 200, 100, 200, 100], 20)).toEqual([
      150,
      400 / 3,
      500 / 3,
      400 / 3,
      150,
    ]);
  });

  it('keeps gaps and does not let them spread', () => {
    const out = smoothGround(at(0, 20, 40), [500, NaN, 700], 20);
    expect(out[0]).toBe(500);
    expect(out[1]).toBeNaN();
    expect(out[2]).toBe(700);
  });
});

describe('shiftAltitudes', () => {
  it('moves every altitude and leaves climbs and distances alone', () => {
    const up = shiftAltitudes(flight, 150);
    expect(up.points[500]!.alt).toBeCloseTo(flight.points[500]!.alt + 150, 6);
    expect(up.points[500]!.vario).toBe(flight.points[500]!.vario);
    expect(up.thermals[3]!.exitAlt - up.thermals[3]!.entryAlt).toBeCloseTo(
      flight.thermals[3]!.heightGain,
      6,
    );
    expect(up.stats.maxAlt).toBeCloseTo(flight.stats.maxAlt + 150, 6);
    expect(up.stats.takeoff.alt).toBeCloseTo(flight.stats.takeoff.alt + 150, 6);
    expect(up.stats.trackKm).toBe(flight.stats.trackKm);
    expect(shiftAltitudes(flight, 0)).toBe(flight);
  });
});
