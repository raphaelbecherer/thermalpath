import { describe, expect, it } from 'vitest';
import { analyzeFlight, flownTurnpoints, freeDistanceM, parseIgc } from '../../src/lib/igc';
import { distanceM, type LatLon } from '../../src/lib/routing';
import xcText from '../fixtures/igc/xc-3h-feuerkogel.igc?raw';

const home: LatLon = { lat: 47.8, lon: 13.7 };
/** The point `m` metres from `a` in a compass direction (flat earth, fine for a few km). */
function destination(a: LatLon, bearing: number, m: number): LatLon {
  const r = (bearing * Math.PI) / 180;
  return {
    lat: a.lat + (m * Math.cos(r)) / 111_195,
    lon: a.lon + (m * Math.sin(r)) / (111_195 * Math.cos((a.lat * Math.PI) / 180)),
  };
}
/** Points every `stepM` along legs given as [bearing, metres]. */
function track(legs: Array<[number, number]>, stepM = 250): LatLon[] {
  const out = [home];
  for (const [bearing, length] of legs) {
    const from = out[out.length - 1]!;
    for (let m = stepM; m <= length; m += stepM) out.push(destination(from, bearing, m));
  }
  return out;
}

describe('freeDistanceM', () => {
  it('is the straight line for a straight flight', () => {
    expect(freeDistanceM(track([[90, 20_000]])) / 1000).toBeCloseTo(20, 1);
  });

  it('counts out and back, and stops counting after the third turnpoint', () => {
    const legs: Array<[number, number]> = [
      [90, 10_000],
      [270, 10_000],
      [90, 10_000],
      [270, 10_000],
    ];
    expect(freeDistanceM(track(legs)) / 1000).toBeCloseTo(40, 0);
    expect(freeDistanceM(track([...legs, [90, 10_000]])) / 1000).toBeCloseTo(40, 0);
    expect(freeDistanceM(track(legs), 1) / 1000).toBeCloseTo(20, 0);
  });

  it('does not count circling', () => {
    const circles = Array.from({ length: 400 }, (_, i) => destination(home, (i * 30) % 360, 40));
    const end = destination(home, 90, 15_000);
    expect(freeDistanceM([...circles, end]) / 1000).toBeCloseTo(15.3, 0);
  });

  it('handles empty and single-point tracks', () => {
    expect(freeDistanceM([])).toBe(0);
    expect(freeDistanceM([home])).toBe(0);
  });

  it('lies between the farthest point and the track length, and is quick', () => {
    const { points, stats } = analyzeFlight(parseIgc(xcText));
    const flown = points.slice(stats.takeoffIndex, stats.landingIndex + 1);
    const t0 = performance.now();
    const km = freeDistanceM(flown) / 1000;
    const ms = performance.now() - t0;
    console.info(
      `free distance ${km.toFixed(1)} km of ${stats.trackKm.toFixed(1)} km track, ${ms.toFixed(0)} ms`,
    );
    expect(km).toBeGreaterThan(stats.maxFromTakeoffKm);
    expect(km).toBeGreaterThan(distanceM(stats.takeoff, stats.landing) / 1000);
    expect(km).toBeLessThan(stats.trackKm);
    expect(ms).toBeLessThan(500);
  });
});

describe('flownTurnpoints', () => {
  it('has none for a flight straight to its landing', () => {
    expect(flownTurnpoints(track([[90, 20_000]]))).toEqual([]);
    // A detour that adds little does not make a turnpoint.
    expect(
      flownTurnpoints(
        track([
          [80, 10_000],
          [100, 10_000],
        ]),
      ),
    ).toEqual([]);
  });

  it('finds where an out-and-return turned, also when it landed a few kilometres short', () => {
    const tps = flownTurnpoints(
      track([
        [90, 40_000],
        [272, 36_000],
      ]),
    );
    expect(tps).toHaveLength(1);
    expect(distanceM(tps[0]!, destination(home, 90, 40_000))).toBeLessThan(400);
  });

  it('finds both corners of a triangle, in the order flown', () => {
    const corner = destination(home, 90, 20_000);
    const tps = flownTurnpoints(
      track([
        [90, 20_000],
        [330, 20_000],
        [210, 20_000],
      ]),
    );
    expect(tps).toHaveLength(2);
    expect(distanceM(tps[0]!, corner)).toBeLessThan(400);
    expect(distanceM(tps[1]!, destination(corner, 330, 20_000))).toBeLessThan(400);
  });

  it('handles tracks too short to turn', () => {
    expect(flownTurnpoints([])).toEqual([]);
    expect(flownTurnpoints([home, destination(home, 0, 500)])).toEqual([]);
    expect(flownTurnpoints([home, destination(home, 0, 500), home])).toHaveLength(1);
  });
});
