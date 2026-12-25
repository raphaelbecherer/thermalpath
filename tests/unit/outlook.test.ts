import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import { assembleGrid, asLocationArray } from '../../src/lib/forecast/openMeteo';
import type { ForecastGrid, GridSpec } from '../../src/lib/forecast/types';
import { buildTerrainGrid, cellGridSpec } from '../../src/lib/terrain';
import {
  DEFAULT_SCORE_CONFIG as CFG,
  areaOutlook,
  computeScoreGrid,
  daySummary,
  dayGrade,
  evaluatePoint,
  pointOutlook,
  terrainSampleAt,
  viewScoreContext,
  type OutlookHour,
} from '../../src/lib/scoring';

const grid: GridSpec = { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 };
const forecast: ForecastGrid = assembleGrid(grid, asLocationArray(fixture), 'icon_d2', 0);
const date = forecast.times[0]!.slice(0, 10);
const now = new Date(`${date}T06:00:00Z`);
const spec = cellGridSpec([13.56, 47.76, 13.64, 47.84], 250, 40_000)!;
const terrain = buildTerrainGrid(
  spec,
  (lat, lon) => 700 + 400 * Math.sin(lat * 400) * Math.cos(lon * 300),
);
const hours = [8, 10, 12, 14, 16, 18, 19];
const input = { forecast, terrain, date, hours, now, config: CFG };

describe('areaOutlook', () => {
  const out = areaOutlook(input);

  it('summarises every requested hour', () => {
    expect(out.map((h) => h.hour)).toEqual(hours);
    for (const h of out) {
      expect(h.score).toBeGreaterThanOrEqual(0);
      expect(h.score).toBeLessThanOrEqual(100);
      expect(h.confidence).toBeGreaterThan(0);
      expect(h.wind!.speed).toBeGreaterThan(0);
    }
    // The fixture's CAPE passes 1000 J/kg at noon, so its best hour comes before the warmest one.
    const best = out.reduce((a, b) => (b.score > a.score ? b : a));
    expect(best.hour).toBe(10);
    expect(best.climb).toBeGreaterThan(0);
    expect(best.ceiling).toBeGreaterThan(700);
  });

  it('reports the good spots of the map: the 90th percentile of the full score grid', () => {
    for (const h of out) {
      const t = forecast.times.indexOf(`${date}T${String(h.hour).padStart(2, '0')}:00`);
      const ctx = viewScoreContext({ forecast, t, now, config: CFG });
      const all = [...computeScoreGrid(ctx, terrain).score].sort((a, b) => a - b);
      expect(Math.abs(h.score - all[Math.floor(all.length * 0.9)]!)).toBeLessThan(1);
    }
  });

  it('carries the weather risks of each hour', () => {
    expect(out.find((h) => h.hour === 8)!.warnings).toEqual([]);
    expect(out.find((h) => h.hour === 19)!.warnings).toEqual(
      expect.arrayContaining(['precipitation', 'overdevelopment']),
    );
  });

  it('gives empty hours outside the forecast', () => {
    const other = areaOutlook({ ...input, date: '1999-01-01' });
    expect(other).toHaveLength(hours.length);
    for (const h of other) expect(h.score).toBeNaN();
    expect(daySummary(other)).toBeNull();
  });

  it('costs less than a map redraw', () => {
    const t0 = performance.now();
    areaOutlook({ ...input, hours: Array.from({ length: 12 }, (_, i) => 8 + i) });
    // Generous bound for slow CI machines; typically ~10 ms.
    expect(performance.now() - t0).toBeLessThan(400);
  });
});

describe('pointOutlook', () => {
  const at = { lat: 47.8, lon: 13.6 };
  const ground = terrainSampleAt(terrain, at.lat, at.lon, 700);
  const point = { forecast, date, hours, now, config: CFG, ...at, ground };

  it('matches the score the map shows at that point, hour by hour', () => {
    const out = pointOutlook(point);
    expect(out.map((h) => h.hour)).toEqual(hours);
    for (const h of out) {
      const t = forecast.times.indexOf(`${date}T${String(h.hour).padStart(2, '0')}:00`);
      const e = evaluatePoint(
        viewScoreContext({ forecast, t, now, config: CFG }),
        at.lat,
        at.lon,
        ground,
      );
      expect(h.score).toBe(e.score);
      expect(h.climb).toBe(e.climb);
      expect(h.confidence).toBe(e.confidence);
      expect(h.ceiling).toBe(e.ceiling!.msl);
    }
  });

  it('gives empty hours outside the forecast and carries the weather risks', () => {
    expect(pointOutlook({ ...point, date: '1999-01-01' }).every((h) => Number.isNaN(h.score))).toBe(
      true,
    );
    expect(pointOutlook(point).find((h) => h.hour === 19)!.warnings).toContain('precipitation');
  });
});

describe('daySummary', () => {
  const mk = (
    hour: number,
    score: number,
    warnings: OutlookHour['warnings'] = [],
  ): OutlookHour => ({
    hour,
    score,
    confidence: 0.7,
    climb: 2,
    ceiling: 2000,
    wind: null,
    warnings,
  });

  it('finds the run of good hours around the peak and lists risky hours', () => {
    const s = daySummary([
      mk(10, 30),
      mk(11, 52),
      mk(12, 60),
      mk(13, 64),
      mk(14, 55),
      mk(15, 20),
      mk(16, 60, ['precipitation']),
      mk(17, NaN, ['overdevelopment']),
    ])!;
    expect(s.peak.hour).toBe(13);
    expect([s.start, s.end]).toEqual([11, 14]);
    expect(s.grade).toBe('strong');
    expect(s.risks.map((r) => r.hour)).toEqual([16, 17]);
  });

  it('grades the peak', () => {
    expect([80, 60, 45, 30, 10].map(dayGrade)).toEqual([
      'excellent',
      'strong',
      'good',
      'weak',
      'poor',
    ]);
  });
});
