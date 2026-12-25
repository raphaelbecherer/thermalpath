import type { ForecastGrid } from '../forecast';
import { sampleWind, timeIndex, weatherWarnings, type WeatherWarning } from '../forecast';
import { cellCentre, type TerrainGrid } from '../terrain/grid';
import type { ScoreConfig } from './config';
import { evaluatePoint, type HotspotProvider, type TerrainSample } from './evaluate';
import { viewScoreContext } from './view';

/** How one hour looks across the visible area. NaN where the forecast has no data. */
export interface OutlookHour {
  hour: number;
  /** Score of the good spots: the 90th percentile over the area, 0..100. */
  score: number;
  /** Means over those good spots. */
  confidence: number;
  climb: number;
  /** Usable ceiling (m MSL). */
  ceiling: number;
  /** 850 hPa wind at the centre of the area. */
  wind: { speed: number; dirFrom: number } | null;
  /** Weather risks anywhere in the loaded area (same rules as the map warnings). */
  warnings: WeatherWarning[];
}

export interface OutlookInput {
  forecast: ForecastGrid;
  comparison?: ForecastGrid | null;
  terrain: TerrainGrid;
  date: string;
  hours: readonly number[];
  now: Date;
  config: ScoreConfig;
  hotspots?: HotspotProvider;
  staleSince?: number | null;
  /** Cells evaluated per hour, spread evenly over the grid. */
  maxCells?: number;
}

/** Share of cells that count as "the good spots". */
const TOP = 0.1;

function emptyHour(hour: number): OutlookHour {
  return {
    hour,
    score: NaN,
    confidence: NaN,
    climb: NaN,
    ceiling: NaN,
    wind: null,
    warnings: [],
  };
}

/** Evenly spread sample of cell indices, at most ~max of them. */
function sampleCells(t: TerrainGrid, max: number): Array<[number, number]> {
  const stride = Math.max(1, Math.ceil(Math.sqrt((t.nx * t.ny) / max)));
  const off = Math.floor(stride / 2);
  const out: Array<[number, number]> = [];
  for (let iy = Math.min(off, t.ny - 1); iy < t.ny; iy += stride)
    for (let ix = Math.min(off, t.nx - 1); ix < t.nx; ix += stride) out.push([ix, iy]);
  return out;
}

const mean = (xs: number[]) => {
  const ok = xs.filter(Number.isFinite);
  return ok.length ? ok.reduce((s, x) => s + x, 0) / ok.length : NaN;
};

/**
 * The day at a glance: for each hour, what the good spots in the area offer. Uses the same
 * score as the map on a few hundred cells, so a whole day costs less than one map redraw.
 */
export function areaOutlook(i: OutlookInput): OutlookHour[] {
  const cells = sampleCells(i.terrain, i.maxCells ?? 360);
  const mid = cellCentre(i.terrain, (i.terrain.nx - 1) / 2, (i.terrain.ny - 1) / 2);
  return i.hours.map((hour) => {
    const t = timeIndex(i.forecast.times, i.date, hour);
    if (t < 0) return emptyHour(hour);
    const ctx = viewScoreContext({
      forecast: i.forecast,
      comparison: i.comparison,
      t,
      now: i.now,
      config: i.config,
      hotspots: i.hotspots,
      staleSince: i.staleSince,
    });
    const evals = cells
      .map(([ix, iy]) => {
        const { lat, lon } = cellCentre(i.terrain, ix, iy);
        const c = iy * i.terrain.nx + ix;
        return evaluatePoint(ctx, lat, lon, {
          elevation: i.terrain.elevation[c]!,
          slope: i.terrain.slope[c]!,
          aspect: i.terrain.aspect[c]!,
        });
      })
      .filter((e) => Number.isFinite(e.input.temperature ?? NaN))
      .sort((a, b) => b.score - a.score);
    if (evals.length === 0) return emptyHour(hour);
    const n = Math.max(1, Math.round(evals.length * TOP));
    const top = evals.slice(0, n);
    return {
      hour,
      score: top[n - 1]!.score,
      confidence: mean(top.map((e) => e.confidence)),
      climb: mean(top.map((e) => e.climb)),
      ceiling: mean(top.map((e) => e.ceiling?.msl ?? NaN)),
      wind: sampleWind(i.forecast, '850hPa', t, mid.lat, mid.lon),
      warnings: weatherWarnings(i.forecast, t),
    };
  });
}

export interface PointOutlookInput extends Omit<OutlookInput, 'terrain' | 'maxCells'> {
  lat: number;
  lon: number;
  /** Terrain at the point; the forecast's own elevation is used for flat ground. */
  ground: TerrainSample;
}

/** The same day curve for one point: exactly the score the map shows there. */
export function pointOutlook(i: PointOutlookInput): OutlookHour[] {
  return i.hours.map((hour) => {
    const t = timeIndex(i.forecast.times, i.date, hour);
    if (t < 0) return emptyHour(hour);
    const ctx = viewScoreContext({
      forecast: i.forecast,
      comparison: i.comparison,
      t,
      now: i.now,
      config: i.config,
      hotspots: i.hotspots,
      staleSince: i.staleSince,
    });
    const e = evaluatePoint(ctx, i.lat, i.lon, i.ground);
    if (!Number.isFinite(e.input.temperature ?? NaN)) return emptyHour(hour);
    return {
      hour,
      score: e.score,
      confidence: e.confidence,
      climb: e.climb,
      ceiling: e.ceiling?.msl ?? NaN,
      wind: sampleWind(i.forecast, '850hPa', t, i.lat, i.lon),
      warnings: weatherWarnings(i.forecast, t),
    };
  });
}

/** Verbal bands for a day's peak score (used for headlines, together with the number). */
export type DayGrade = 'excellent' | 'strong' | 'good' | 'weak' | 'poor';

export function dayGrade(peak: number): DayGrade {
  if (peak >= 72) return 'excellent';
  if (peak >= 55) return 'strong';
  if (peak >= 40) return 'good';
  if (peak >= 25) return 'weak';
  return 'poor';
}

export interface DaySummary {
  grade: DayGrade;
  /** Hour with the highest score. */
  peak: OutlookHour;
  /** Consecutive hours around the peak scoring at least `relative` of it (inclusive). */
  start: number;
  end: number;
  /** Hours with a weather risk, in order. */
  risks: Array<{ hour: number; warnings: WeatherWarning[] }>;
}

/** The day in one line: how good, when, and which hours carry a weather risk. */
export function daySummary(hours: readonly OutlookHour[], relative = 0.8): DaySummary | null {
  const ok = hours.filter((h) => Number.isFinite(h.score));
  if (ok.length === 0) return null;
  const peak = ok.reduce((a, b) => (b.score > a.score ? b : a));
  const byHour = new Map(ok.map((h) => [h.hour, h]));
  const inside = (h: number) => (byHour.get(h)?.score ?? -1) >= relative * peak.score;
  let start = peak.hour;
  let end = peak.hour;
  while (inside(start - 1)) start--;
  while (inside(end + 1)) end++;
  return {
    grade: dayGrade(peak.score),
    peak,
    start,
    end,
    risks: hours
      .filter((h) => h.warnings.length > 0)
      .map((h) => ({ hour: h.hour, warnings: h.warnings })),
  };
}
