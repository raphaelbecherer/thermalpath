import { describe, expect, it } from 'vitest';
import { analyzeFlight, parseIgc } from '../../src/lib/igc';
import {
  DEFAULT_HOTSPOT_CONFIG,
  buildHotspotGrid,
  combineHotspots,
  decodeKk7Pixels,
  flightId,
  hotspotColor,
  kk7HotspotProvider,
  kk7Intensity,
  personalHotspotProvider,
  renderHotspotRaster,
  sampleHotspot,
  toStoredFlight,
  type StoredFlight,
} from '../../src/lib/hotspots';
import { distanceM } from '../../src/lib/routing/geo';
import type { HotspotProvider } from '../../src/lib/scoring';
import xcText from '../fixtures/igc/xc-3h-feuerkogel.igc?raw';

const parsed = parseIgc(xcText);
const analysis = analyzeFlight(parsed);
const stored = toStoredFlight('xc.igc', parsed, analysis, 1000);

describe('toStoredFlight', () => {
  it('keeps the thermals and a coarse trace of the track', () => {
    expect(stored.id).toBe(flightId(parsed));
    expect(stored.date).toBe('2026-07-15');
    expect(stored.thermals).toHaveLength(analysis.thermals.length);
    expect(stored.thermals[0]!.avgClimb).toBeCloseTo(analysis.thermals[0]!.avgClimb, 2);
    // ~500 m spacing over the ~100 km flown (circling adds a few more).
    expect(stored.coverage.length).toBeGreaterThan(100);
    expect(stored.coverage.length).toBeLessThan(600);
    for (let i = 1; i < stored.coverage.length; i++) {
      const [a, b] = [stored.coverage[i - 1]!, stored.coverage[i]!];
      expect(distanceM({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] })).toBeGreaterThan(490);
    }
    // Small enough for IndexedDB without thinking twice.
    expect(JSON.stringify(stored).length).toBeLessThan(30_000);
  });
});

describe('personal hotspot grid', () => {
  const g = buildHotspotGrid([stored]);
  const th = stored.thermals[0]!;

  it('raises the value at a thermal and has no data far away', () => {
    const at = sampleHotspot(g, th.lat, th.lon)!;
    expect(at.value).toBeGreaterThan(0.7);
    expect(at.thermal).toBeGreaterThan(0.3);
    expect(at.density).toBeGreaterThan(0.3);
    expect(sampleHotspot(g, 46.5, 11)).toBeUndefined();
    expect(g.thermalCount).toBe(stored.thermals.length);
    expect(g.flightCount).toBe(1);
    expect(g.bbox![0]).toBeLessThan(th.lon);
  });

  it('lowers it a little where you flew without finding a thermal', () => {
    // A coverage point far (> 3 km) from every thermal.
    const far = stored.coverage.find(([lat, lon]) =>
      stored.thermals.every((t) => distanceM({ lat, lon }, t) > 3000),
    )!;
    const s = sampleHotspot(g, far[0], far[1])!;
    expect(s.value).toBeLessThan(DEFAULT_HOTSPOT_CONFIG.neutral);
    expect(s.value).toBeGreaterThan(DEFAULT_HOTSPOT_CONFIG.neutral - 0.2);
  });

  it('gets stronger and better backed with repeated flights', () => {
    const copies: StoredFlight[] = [1, 2, 3].map((i) => ({ ...stored, id: `${stored.id}-${i}` }));
    const g3 = buildHotspotGrid(copies);
    const one = sampleHotspot(g, th.lat, th.lon)!;
    const three = sampleHotspot(g3, th.lat, th.lon)!;
    expect(three.value).toBeGreaterThan(one.value);
    expect(three.value).toBeLessThanOrEqual(1);
    expect(three.density).toBeGreaterThan(one.density);
  });

  it('weights strong thermals more than weak ones', () => {
    const mk = (avgClimb: number): StoredFlight => ({
      ...stored,
      coverage: [],
      thermals: [{ lat: 47, lon: 13, time: 0, avgClimb, heightGain: 500, durationS: 300 }],
    });
    const weak = sampleHotspot(buildHotspotGrid([mk(0.5)]), 47, 13)!;
    const strong = sampleHotspot(buildHotspotGrid([mk(3)]), 47, 13)!;
    expect(strong.value).toBeGreaterThan(weak.value);
  });

  it('is empty without flights', () => {
    const e = buildHotspotGrid([]);
    expect(e.bbox).toBeNull();
    expect(personalHotspotProvider(e).valueAt(47, 13)).toBeUndefined();
  });

  it('builds 50 flights quickly', () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ ...stored, id: String(i) }));
    const t0 = performance.now();
    buildHotspotGrid(many);
    expect(performance.now() - t0).toBeLessThan(3000);
  });

  it('renders to a raster: coloured at thermals, transparent without data', () => {
    const px = renderHotspotRaster(
      g,
      [th.lon - 0.001, th.lat - 0.001, th.lon + 0.001, th.lat + 0.001],
      2,
      2,
    );
    expect(px[3]).toBeGreaterThan(100);
    expect(hotspotColor(undefined, 0.5)[3]).toBe(0);
    expect(hotspotColor(0.35, 0.5)[3]).toBeGreaterThan(0);
  });
});

describe('KK7 intensity', () => {
  it('maps the hue from blue (rare) to red (frequent), transparent = no data', () => {
    expect(kk7Intensity(0, 0, 0, 0)).toBeNaN();
    const red = kk7Intensity(255, 0, 0, 255);
    const yellow = kk7Intensity(255, 255, 0, 255);
    const green = kk7Intensity(0, 255, 0, 255);
    const blue = kk7Intensity(0, 0, 255, 255);
    expect(red).toBeCloseTo(1, 6);
    expect(red).toBeGreaterThan(yellow);
    expect(yellow).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue);
    expect(blue).toBeCloseTo(0.2, 6);
    expect(kk7Intensity(255, 0, 0, 128)).toBeLessThan(red);
    const px = decodeKk7Pixels([255, 0, 0, 255, 0, 0, 0, 0], 1);
    expect(px[0]).toBeCloseTo(1, 6);
  });

  it('never lowers the score: value = neutral + (1 − neutral) · intensity', () => {
    const p = kk7HotspotProvider({ sample: (lat) => (lat > 47 ? 0.4 : NaN) });
    expect(p.valueAt(47.5, 13)).toBeCloseTo(0.7, 9);
    expect(p.densityAt(47.5, 13)).toBe(0.6);
    expect(p.valueAt(46.5, 13)).toBeUndefined();
    expect(p.densityAt(46.5, 13)).toBeUndefined();
  });
});

describe('combineHotspots', () => {
  const a: HotspotProvider = { valueAt: () => 0.9, densityAt: () => 0.9 };
  const b: HotspotProvider = { valueAt: () => 0.3, densityAt: () => 0.3 };
  const none: HotspotProvider = { valueAt: () => undefined, densityAt: () => undefined };

  it('averages by density and keeps the highest density', () => {
    const c = combineHotspots([a, b]);
    expect(c.valueAt(0, 0)).toBeCloseTo((0.9 * 0.9 + 0.3 * 0.3) / 1.2, 9);
    expect(c.densityAt(0, 0)).toBe(0.9);
  });

  it('uses whichever source has data', () => {
    const c = combineHotspots([none, b]);
    expect(c.valueAt(0, 0)).toBe(0.3);
    expect(combineHotspots([none, none]).valueAt(0, 0)).toBeUndefined();
    expect(combineHotspots([a])).toBe(a);
  });
});
