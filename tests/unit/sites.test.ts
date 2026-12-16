import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import sitesJson from '../../public/data/sites.json';
import { assembleGrid, asLocationArray } from '../../src/lib/forecast/openMeteo';
import { pointGrid } from '../../src/lib/forecast/points';
import type { ForecastGrid } from '../../src/lib/forecast/types';
import { DEFAULT_SCORE_CONFIG as CFG } from '../../src/lib/scoring';
import {
  angleDiff,
  compass16,
  bestWindow,
  launchAspect,
  parseSites,
  ratingSortValue,
  siteHourlyScores,
  siteRating,
  windFit,
  filterAndSortSites,
  type LaunchSite,
  type WindowHour,
} from '../../src/lib/sites';

describe('sites.json', () => {
  it('is valid and marked approximate', () => {
    const { file, errors } = parseSites(sitesJson);
    expect(errors).toEqual([]);
    expect(file!.meta.approximate).toBe(true);
    expect(file!.sites.length).toBeGreaterThanOrEqual(10);
  });

  it('only has sites in and around Upper Austria / Salzkammergut', () => {
    for (const s of parseSites(sitesJson).file!.sites) {
      expect(s.lat).toBeGreaterThan(47);
      expect(s.lat).toBeLessThan(49);
      expect(s.lon).toBeGreaterThan(12.5);
      expect(s.lon).toBeLessThan(15);
      expect(s.elevation).toBeGreaterThan(400);
      expect(s.elevation).toBeLessThan(3000);
    }
  });
});

describe('parseSites', () => {
  const site = {
    id: 'a',
    name: 'A',
    region: 'R',
    lat: 47.8,
    lon: 13.6,
    elevation: 900,
    wind: ['S'],
    note: { en: 'x', de: 'y' },
  };
  const meta = { version: 1, updated: '2026-01-01', approximate: true, notice: 'n' };

  it('accepts a minimal file and optional slope/aspect', () => {
    const r = parseSites({ meta, sites: [site, { ...site, id: 'b', slope: 20, aspect: 180 }] });
    expect(r.errors).toEqual([]);
    expect(r.file!.sites[1]).toMatchObject({ slope: 20, aspect: 180 });
  });

  it('reports bad fields, unknown directions and duplicate ids', () => {
    const r = parseSites({
      meta,
      sites: [
        { ...site, lat: 95 },
        { ...site, wind: ['SOUTH'] },
        { ...site, note: { en: 'x' } },
        site,
        site,
        { ...site, id: 'Bad Id' },
      ],
    });
    expect(r.file).toBeNull();
    expect(r.errors.join('\n')).toMatch(/sites\[0\]\.lat/);
    expect(r.errors.join('\n')).toMatch(/sites\[1\]\.wind/);
    expect(r.errors.join('\n')).toMatch(/sites\[2\]\.note/);
    expect(r.errors.join('\n')).toMatch(/duplicate id: a/);
    expect(r.errors.join('\n')).toMatch(/sites\[5\]\.id/);
  });

  it('rejects a missing meta block or sites array', () => {
    expect(parseSites({ sites: [] }).errors).toContain(
      'meta: needs version, updated, approximate, notice',
    );
    expect(parseSites({ meta }).file).toBeNull();
    expect(parseSites(null).file).toBeNull();
  });
});

describe('wind fit', () => {
  it('measures angles across north', () => {
    expect(angleDiff(350, 10)).toBe(20);
    expect(angleDiff(10, 350)).toBe(20);
    expect(angleDiff(90, 270)).toBe(180);
  });

  it('classifies on / cross / off / calm / strong / unknown', () => {
    expect(windFit(12, 180, ['S'])).toBe('on');
    expect(windFit(12, 200, ['S'])).toBe('on');
    expect(windFit(12, 230, ['S'])).toBe('cross');
    expect(windFit(12, 0, ['S'])).toBe('off');
    expect(windFit(12, 350, ['N', 'NE'])).toBe('on');
    expect(windFit(3, 0, ['S'])).toBe('calm');
    expect(windFit(30, 180, ['S'])).toBe('strong');
    expect(windFit(NaN, 180, ['S'])).toBe('unknown');
  });

  it('names 16-point directions', () => {
    expect(compass16(0)).toBe('N');
    expect(compass16(65)).toBe('ENE');
    expect(compass16(350)).toBe('N');
    expect(compass16(-90)).toBe('W');
  });

  it('derives the launch facing from its wind directions', () => {
    expect(launchAspect(['S'])).toBeCloseTo(180);
    expect(launchAspect(['SE', 'S', 'SW'])).toBeCloseTo(180);
    expect(launchAspect(['NW', 'N', 'NE'])).toBeCloseTo(0);
    expect(launchAspect(['N', 'S'])).toBeNaN();
  });
});

const h = (hour: number, score: number, fit: WindowHour['fit'] = 'on', confidence = 0.6) => ({
  hour,
  score,
  confidence,
  fit,
});

describe('bestWindow', () => {
  it('finds the contiguous run around the peak', () => {
    const w = bestWindow([h(10, 20), h(11, 50), h(12, 62), h(13, 70), h(14, 55), h(15, 30)]);
    // threshold = 0.75 · 70 = 52.5
    expect(w).toMatchObject({ start: 12, end: 14, peakHour: 13, peakScore: 70 });
    expect(w!.meanScore).toBeCloseTo((62 + 70 + 55) / 3);
    expect(w!.meanConfidence).toBeCloseTo(0.6);
  });

  it('skips hours where the wind does not fit the launch', () => {
    const w = bestWindow([h(11, 60), h(12, 70, 'off'), h(13, 65), h(14, 64), h(15, 10)]);
    expect(w).toMatchObject({ start: 13, end: 14, peakHour: 13, peakScore: 65 });
  });

  it('counts calm hours, not crosswind or strong wind', () => {
    expect(bestWindow([h(12, 50, 'calm')])).toMatchObject({ start: 12, end: 12 });
    expect(bestWindow([h(12, 50, 'cross'), h(13, 50, 'strong')])).toBeNull();
  });

  it('prefers the run with the larger total, ties to the earlier one', () => {
    expect(bestWindow([h(9, 60), h(10, 10), h(13, 58), h(14, 58)])).toMatchObject({
      start: 13,
      end: 14,
    });
    expect(bestWindow([h(9, 60), h(10, 10), h(13, 60)])).toMatchObject({ start: 9, end: 9 });
  });

  it('breaks runs at gaps in the hour sequence and ignores missing data', () => {
    expect(bestWindow([h(10, 60), h(12, 60), h(13, NaN)])).toMatchObject({ start: 10, end: 10 });
  });

  it('returns null below the minimum score or with no data', () => {
    expect(bestWindow([h(12, 15)])).toBeNull();
    expect(bestWindow([])).toBeNull();
  });
});

describe('siteRating', () => {
  it('reports the best launchable hour and the window', () => {
    const r = siteRating([h(11, 40), h(12, 80, 'off'), h(13, 55)]);
    expect(r.best).toMatchObject({ hour: 13, score: 55 });
    expect(r.bestAny).toMatchObject({ hour: 12, score: 80 });
    expect(r.windOk).toBe(true);
    expect(r.window).toMatchObject({ start: 13, end: 13 });
    expect(ratingSortValue(r)).toBe(55);
  });

  it('flags days when the wind never fits', () => {
    const r = siteRating([h(12, 70, 'off'), h(13, 70, 'strong')]);
    expect(r.best).toBeNull();
    expect(r.windOk).toBe(false);
    expect(r.bestAny!.score).toBe(70);
    expect(ratingSortValue(r)).toBe(-1);
    expect(ratingSortValue(undefined)).toBe(-1);
  });
});

describe('siteHourlyScores', () => {
  // Centre point of the fixture (47.8 N, 13.6 E) as a 1 × 1 point forecast.
  const loc = asLocationArray(fixture)[4]!;
  const point = (): ForecastGrid => assembleGrid(pointGrid(47.8, 13.6), [loc], 'icon_d2', 0);
  const site = (wind: LaunchSite['wind']): LaunchSite => ({
    id: 't',
    name: 'T',
    region: 'R',
    lat: 47.8,
    lon: 13.6,
    elevation: 900,
    wind,
    note: { en: '', de: '' },
  });
  const run = (s: LaunchSite, hours = [8, 10, 12, 14, 16, 18, 19]) =>
    siteHourlyScores({
      site: s,
      forecast: point(),
      date: '2026-06-15',
      hours,
      now: new Date('2026-06-15T06:00:00Z'),
      config: CFG,
      defaultSlope: 25,
    });

  it('scores every hour with confidence, climb and surface wind', () => {
    const hours = run(site(['SE', 'S', 'SW']));
    expect(hours.map((x) => x.hour)).toEqual([8, 10, 12, 14, 16, 18, 19]);
    for (const x of hours) {
      expect(x.score).toBeGreaterThanOrEqual(0);
      expect(x.score).toBeLessThanOrEqual(100);
      expect(x.confidence).toBeGreaterThan(0);
      expect(x.confidence).toBeLessThanOrEqual(1);
      expect(x.wind).not.toBeNull();
    }
    // Midday beats the morning.
    const at = (hr: number) => hours.find((x) => x.hour === hr)!;
    expect(at(14).score).toBeGreaterThan(at(8).score);
    expect(at(14).climb).toBeGreaterThan(0);
  });

  it('applies the launch wind directions (fixture wind veers N → SE during the day)', () => {
    const north = run(site(['N']));
    const southEast = run(site(['SE']));
    expect(north.find((x) => x.hour === 8)!.fit).toBe('on');
    expect(north.find((x) => x.hour === 18)!.fit).toBe('off');
    expect(southEast.find((x) => x.hour === 18)!.fit).toBe('on');
  });

  it('a sunny south-facing launch scores at least as well as a north-facing one at noon', () => {
    const s = run(site(['S']), [12])[0]!;
    const n = run(site(['N']), [12])[0]!;
    expect(s.score).toBeGreaterThan(n.score);
  });

  it('returns empty hours outside the forecast', () => {
    const [x] = siteHourlyScores({
      site: site(['S']),
      forecast: point(),
      date: '2026-06-16',
      hours: [12],
      now: new Date(),
      config: CFG,
      defaultSlope: 25,
    });
    expect(x!.score).toBeNaN();
    expect(x!.fit).toBe('unknown');
  });
});

describe('filterAndSortSites', () => {
  const mk = (id: string, name: string, elevation: number, region = 'R'): LaunchSite => ({
    id,
    name,
    region,
    lat: 47,
    lon: 13,
    elevation,
    wind: ['S'],
    note: { en: '', de: '' },
  });
  const sites = [
    mk('a', 'Zwölferhorn', 1500),
    mk('b', 'Loser', 1600, 'Ausseerland'),
    mk('c', 'Katrin', 1400),
  ];
  const ratings = {
    a: siteRating([h(12, 40)]),
    b: siteRating([h(12, 70, 'off')]),
    c: siteRating([h(12, 60)]),
  };

  it('sorts by rating (unrated last), name and elevation', () => {
    expect(filterAndSortSites(sites, ratings, '', 'rating').map((s) => s.id)).toEqual([
      'c',
      'a',
      'b',
    ]);
    expect(filterAndSortSites(sites, {}, '', 'rating').map((s) => s.id)).toEqual(['c', 'b', 'a']);
    expect(filterAndSortSites(sites, ratings, '', 'name').map((s) => s.id)).toEqual([
      'c',
      'b',
      'a',
    ]);
    expect(filterAndSortSites(sites, ratings, '', 'elevation').map((s) => s.id)).toEqual([
      'b',
      'a',
      'c',
    ]);
  });

  it('searches name and region, ignoring case and accents', () => {
    expect(filterAndSortSites(sites, ratings, 'zwolf', 'name').map((s) => s.id)).toEqual(['a']);
    expect(filterAndSortSites(sites, ratings, 'AUSSEER', 'name').map((s) => s.id)).toEqual(['b']);
    expect(filterAndSortSites(sites, ratings, 'xyz', 'name')).toEqual([]);
  });
});
