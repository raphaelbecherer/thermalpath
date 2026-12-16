import { forecastTimeToDate, sampleWind, timeIndex, type ForecastGrid } from '../forecast';
import {
  createScoreContext,
  evaluatePoint,
  type HotspotProvider,
  type RiskLevel,
  riskLevel,
  type ScoreConfig,
} from '../scoring';
import { sunPosition } from '../terrain/sun';
import { forecastAgeHours } from '../offline/stale';
import type { LaunchSite } from './types';
import { DEFAULT_WIND_FIT, launchAspect, windFit, type WindFit, type WindFitConfig } from './wind';

/** Score and launch conditions at one site for one hour. NaN / null where there is no data. */
export interface SiteHour {
  hour: number;
  score: number;
  confidence: number;
  climb: number;
  /** Usable ceiling (m MSL), NaN if unknown. */
  ceiling: number;
  /** Surface (10 m) wind, km/h and direction it blows from. */
  wind: { speed: number; dirFrom: number } | null;
  wind850: number;
  fit: WindFit;
  odRisk: RiskLevel;
  precip: number;
}

export interface SiteHourlyInput {
  site: LaunchSite;
  /** Forecast covering the site (a 1×1 point forecast or any grid around it). */
  forecast: ForecastGrid;
  /** Comparison model for the confidence (optional). */
  comparison?: ForecastGrid | null;
  date: string;
  hours: readonly number[];
  now: Date;
  config: ScoreConfig;
  /** Slope (degrees) assumed around the launch when the site doesn't give one. */
  defaultSlope: number;
  windFit?: WindFitConfig;
  hotspots?: HotspotProvider;
  /** Fetch time (ms) of a saved forecast shown because fresh data was unavailable. */
  staleSince?: number | null;
}

function emptyHour(hour: number): SiteHour {
  return {
    hour,
    score: NaN,
    confidence: NaN,
    climb: NaN,
    ceiling: NaN,
    wind: null,
    wind850: NaN,
    fit: 'unknown',
    odRisk: 'low',
    precip: NaN,
  };
}

/**
 * Thermal score (SPEC §4.2) at a launch site for each hour of a day. The terrain is the launch
 * itself: its elevation, and a slope facing the launch direction (the mean of its usable wind
 * directions) for the sun factor. The sun position is computed at the site.
 */
export function siteHourlyScores(i: SiteHourlyInput): SiteHour[] {
  const { site, forecast: fc } = i;
  const aspect = site.aspect ?? launchAspect(site.wind);
  const terrain = {
    elevation: site.elevation,
    slope: Number.isFinite(aspect) ? (site.slope ?? i.defaultSlope) : 0,
    aspect: Number.isFinite(aspect) ? aspect : 0,
  };
  return i.hours.map((hour) => {
    const t = timeIndex(fc.times, i.date, hour);
    if (t < 0) return emptyHour(hour);
    const when = forecastTimeToDate(fc.times[t]!, fc.utcOffsetSeconds);
    const ctx = createScoreContext({
      forecast: fc,
      comparison: i.comparison,
      t,
      sun: sunPosition(when, site.lat, site.lon),
      leadHours: Math.max(0, (when.getTime() - i.now.getTime()) / 3_600_000),
      staleHours: i.staleSince ? forecastAgeHours(i.staleSince, i.now.getTime()) : 0,
      hotspots: i.hotspots,
      config: i.config,
    });
    const e = evaluatePoint(ctx, site.lat, site.lon, terrain);
    if (!Number.isFinite(e.input.temperature ?? NaN)) return emptyHour(hour);
    const w = sampleWind(fc, '10m', t, site.lat, site.lon);
    return {
      hour,
      score: e.score,
      confidence: e.confidence,
      climb: e.climb,
      ceiling: e.ceiling ? e.ceiling.msl : NaN,
      wind: w ? { speed: w.speed, dirFrom: w.dirFrom } : null,
      wind850: e.input.wind850 ?? NaN,
      fit: w ? windFit(w.speed, w.dirFrom, site.wind, i.windFit ?? DEFAULT_WIND_FIT) : 'unknown',
      odRisk: riskLevel(e.odRisk),
      precip: e.input.precip ?? NaN,
    };
  });
}
