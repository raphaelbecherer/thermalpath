import { SliceSampler, type ForecastGrid } from '../forecast';
import { sunFactor, type SunPosition } from '../terrain/sun';
import { estimateBlh } from './ceiling';
import type { ScoreConfig } from './config';
import { confidence, modelAgreement } from './confidence';
import { finite } from './math';
import {
  heuristicClimb,
  scoreCell,
  upwardFluxSign,
  type CellInput,
  type CellScore,
} from './thermal';

/**
 * Source of historical hotspot data (KK7 tiles or IGC-derived, later milestones).
 * `valueAt` → 0..1 hotspot strength; `densityAt` → 0..1 how much data backs it.
 * Return undefined where there is no data; the score then uses the configured default.
 */
export interface HotspotProvider {
  valueAt(lat: number, lon: number): number | undefined;
  densityAt(lat: number, lon: number): number | undefined;
}

/** Placeholder until the hotspot layers exist: no data anywhere (hotspot = default 0.5). */
export const NO_HOTSPOTS: HotspotProvider = {
  valueAt: () => undefined,
  densityAt: () => undefined,
};

/** Terrain at a point (elevation m MSL, slope and aspect in degrees). */
export interface TerrainSample {
  elevation: number;
  slope: number;
  aspect: number;
}

/**
 * Everything needed to evaluate the score at any point for one hour. Building it extracts the
 * forecast slices once; `evaluatePoint` is then cheap enough for a 40 000-cell grid.
 */
export interface ScoreContext {
  now: SliceSampler;
  /** Two hours earlier (for the cloud cover trend), if loaded. */
  earlier: SliceSampler | null;
  /** Comparison model at the same time (icon_eu when `now` is icon_d2), if loaded. */
  comparison: SliceSampler | null;
  fluxSign: 1 | -1;
  hour: number;
  sun: SunPosition;
  leadHours: number;
  /** Age (h) of a saved forecast used offline; 0 when current. */
  staleHours: number;
  hotspots: HotspotProvider;
  config: ScoreConfig;
}

export interface ContextInput {
  forecast: ForecastGrid;
  t: number;
  comparison?: ForecastGrid | null;
  sun: SunPosition;
  leadHours: number;
  staleHours?: number;
  hotspots?: HotspotProvider;
  config: ScoreConfig;
}

export function createScoreContext(i: ContextInput): ScoreContext {
  const fc = i.forecast;
  const now = new SliceSampler(fc, i.t);
  const tPrev = i.t >= 2 ? i.t - 2 : i.t - 1;
  const earlier = tPrev >= 0 ? new SliceSampler(fc, tPrev) : null;
  const time = fc.times[i.t];
  let comparison: SliceSampler | null = null;
  if (i.comparison && time && fc.modelByTime[i.t] !== i.comparison.modelByTime[0]) {
    const ct = i.comparison.times.indexOf(time);
    if (ct >= 0) comparison = new SliceSampler(i.comparison, ct);
  }
  const flux = now.slice('sensible_heat_flux');
  const sw = now.slice('shortwave_radiation');
  return {
    now,
    earlier,
    comparison,
    fluxSign: flux && sw ? upwardFluxSign(flux, sw) : 1,
    hour: Number(time?.slice(11, 13) ?? 12),
    sun: i.sun,
    leadHours: i.leadHours,
    staleHours: i.staleHours ?? 0,
    hotspots: i.hotspots ?? NO_HOTSPOTS,
    config: i.config,
  };
}

export interface PointEvaluation extends CellScore {
  confidence: number;
  /** Model agreement 0..1, NaN when no comparison model is available for this hour. */
  agreement: number;
  sunFactor: number;
  input: CellInput;
}

/** Climb from the heuristic with estimated BLH: the like-for-like basis for model agreement. */
function comparableClimb(s: SliceSampler, cfg: ScoreConfig): number {
  const t = s.get('temperature_2m');
  const td = s.get('dew_point_2m');
  const sw = s.get('shortwave_radiation');
  const cl = s.get('cloud_cover_low');
  const blh = estimateBlh(
    { temperature: t, dewPoint: td, shortwave: sw, cloudLow: cl },
    {
      ...cfg.blhEstimate,
      cumulusThreshold: cfg.cumulusThreshold,
      radiationRef: cfg.climb.radiationRef,
    },
  );
  return heuristicClimb(blh, sw, cl, cfg.climb);
}

/** Score, confidence and all intermediate values at one point. */
export function evaluatePoint(
  ctx: ScoreContext,
  lat: number,
  lon: number,
  terrain: TerrainSample,
): PointEvaluation {
  const s = ctx.now.locate(lat, lon);
  const cloudNow = s.get('cloud_cover');
  const cloudBefore = ctx.earlier ? ctx.earlier.locate(lat, lon).get('cloud_cover') : NaN;
  const sun = sunFactor(terrain.slope, terrain.aspect, ctx.sun);
  const flux = s.get('sensible_heat_flux');
  const pointElevation = s.elevation();
  const input: CellInput = {
    blh: s.get('boundary_layer_height'),
    temperature: s.get('temperature_2m'),
    dewPoint: s.get('dew_point_2m'),
    shortwave: s.get('shortwave_radiation'),
    heatFlux: finite(flux) ? flux * ctx.fluxSign : undefined,
    cloudLow: s.get('cloud_cover_low'),
    cloudTrend: cloudNow - cloudBefore,
    cape: s.get('cape'),
    cin: s.get('convective_inhibition'),
    liftedIndex: s.get('lifted_index'),
    precip: s.get('precipitation'),
    wind850: s.get('wind_speed_850hPa'),
    sunFactor: sun,
    hotspot: ctx.hotspots.valueAt(lat, lon),
    // Ceiling follows the forecast's (smoothed) point elevation, like the ceiling layer;
    // fall back to the DEM where Open-Meteo gave none.
    elevation: finite(pointElevation) ? pointElevation : terrain.elevation,
    hour: ctx.hour,
  };
  const cell = scoreCell(input, ctx.config);
  let agreement = NaN;
  if (ctx.comparison) {
    const c = ctx.comparison.locate(lat, lon);
    agreement = modelAgreement(
      {
        climb: comparableClimb(s, ctx.config),
        cloudLow: input.cloudLow ?? NaN,
        wind850: input.wind850 ?? NaN,
      },
      {
        climb: comparableClimb(c, ctx.config),
        cloudLow: c.get('cloud_cover_low'),
        wind850: c.get('wind_speed_850hPa'),
      },
    );
  }
  const conf = confidence(
    {
      agreement,
      leadHours: ctx.leadHours,
      hotspotDensity: ctx.hotspots.densityAt(lat, lon),
      blhEstimated: cell.blhSource !== 'model',
      staleHours: ctx.staleHours,
    },
    ctx.config.confidence,
  );
  return { ...cell, confidence: conf, agreement, sunFactor: sun, input };
}
