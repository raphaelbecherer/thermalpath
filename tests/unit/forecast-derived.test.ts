import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import { assembleGrid, asLocationArray } from '../../src/lib/forecast/openMeteo';
import {
  cloudBaseAgl,
  usableCeiling,
  ceilingSlice,
  rampColor,
  mercatorLat,
  renderRaster,
  windPoints,
  weatherWarnings,
  CLOUD_STOPS,
} from '../../src/lib/forecast/derived';
import {
  forecastDates,
  hourRange,
  timeIndex,
  defaultHour,
  localDate,
} from '../../src/lib/forecast/time';

const fc = assembleGrid(
  { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 },
  asLocationArray(fixture),
  'icon_d2',
  0,
);

describe('ceiling', () => {
  it('estimates cloud base at 125 m per °C spread', () => {
    expect(cloudBaseAgl(20, 10)).toBe(1250);
    expect(cloudBaseAgl(5, 6)).toBe(0);
  });

  it('uses BLH, capped at cloud base when cumulus is forecast', () => {
    expect(
      usableCeiling({ blh: 1800, temperature: 20, dewPoint: 10, cloudLow: 5, elevation: 500 }),
    ).toEqual({ agl: 1800, msl: 2300, source: 'blh' });
    expect(
      usableCeiling({ blh: 1800, temperature: 20, dewPoint: 10, cloudLow: 40, elevation: 500 }),
    ).toEqual({ agl: 1250, msl: 1750, source: 'blh' });
  });

  it('falls back to cloud base without BLH (ICON)', () => {
    expect(usableCeiling({ temperature: 20, dewPoint: 12, elevation: 1000 })).toEqual({
      agl: 1000,
      msl: 2000,
      source: 'cloudbase',
    });
    expect(usableCeiling({})).toBeNull();
  });

  it('computes a ceiling slice on the fixture', () => {
    const { values, source } = ceilingSlice(fc, 4);
    expect(source).toBe('cloudbase');
    const loc = fixture[4]!;
    const expected =
      loc.elevation + 125 * (loc.hourly.temperature_2m[4]! - loc.hourly.dew_point_2m[4]!);
    expect(values[4]).toBeCloseTo(expected);
  });
});

describe('colours and raster', () => {
  it('interpolates ramp colours and clamps', () => {
    expect(rampColor(CLOUD_STOPS, -5)).toEqual([255, 255, 255, 0]);
    expect(rampColor(CLOUD_STOPS, 200)).toEqual([150, 155, 165, 210]);
    expect(rampColor(CLOUD_STOPS, 15)).toEqual([245, 248, 250, 30]);
    expect(rampColor(CLOUD_STOPS, NaN)).toEqual([0, 0, 0, 0]);
  });

  it('spaces raster rows in Web Mercator', () => {
    expect(mercatorLat(48, 47, 0)).toBeCloseTo(48);
    expect(mercatorLat(48, 47, 1)).toBeCloseTo(47);
    // Mercator midpoint lies slightly north of the arithmetic midpoint.
    expect(mercatorLat(48, 47, 0.5)).toBeGreaterThan(47.5);
  });

  it('renders RGBA pixels', () => {
    const px = renderRaster(
      [0, 0, 1, 1],
      2,
      2,
      (_lat, lon) => (lon < 0.5 ? 0 : 100),
      (x) => [x, 0, 0, 255],
    );
    expect(Array.from(px)).toEqual([0, 0, 0, 255, 100, 0, 0, 255, 0, 0, 0, 255, 100, 0, 0, 255]);
  });
});

describe('wind points and warnings', () => {
  it('returns one arrow per grid point, thinned when over budget', () => {
    expect(windPoints(fc, '850hPa', 0, 100)).toHaveLength(9);
    expect(windPoints(fc, '850hPa', 0, 4)).toHaveLength(4); // stride 2 → 2 × 2
    const p = windPoints(fc, '700hPa', 0, 100)[0]!;
    expect(p).toMatchObject({ lat: 47.75, lon: 13.55, speed: 22, dirFrom: 260 });
  });

  it('flags overdevelopment and showers late in the day, nothing in the morning', () => {
    expect(weatherWarnings(fc, 0)).toEqual([]);
    expect(weatherWarnings(fc, 11)).toEqual(
      expect.arrayContaining(['precipitation', 'overdevelopment']),
    );
    expect(weatherWarnings(fc, 11)).not.toContain('strongWind');
  });
});

describe('time helpers', () => {
  it('lists today and the next two days', () => {
    expect(forecastDates(new Date(2026, 11, 31, 10))).toEqual([
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    expect(localDate(new Date(2026, 5, 5))).toBe('2026-06-05');
  });

  it('builds the hour range and finds time indices', () => {
    expect(hourRange(8, 11)).toEqual([8, 9, 10, 11]);
    expect(timeIndex(fc.times, '2026-06-15', 13)).toBe(5);
    expect(timeIndex(fc.times, '2026-06-16', 13)).toBe(-1);
  });

  it('picks a sensible default hour', () => {
    expect(defaultHour(new Date(2026, 5, 15, 6), 8, 19, true)).toBe(8);
    expect(defaultHour(new Date(2026, 5, 15, 15), 8, 19, true)).toBe(15);
    expect(defaultHour(new Date(2026, 5, 15, 22), 8, 19, true)).toBe(19);
    expect(defaultHour(new Date(2026, 5, 15, 22), 8, 19, false)).toBe(13);
  });
});
