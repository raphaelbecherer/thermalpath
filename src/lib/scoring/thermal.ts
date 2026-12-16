import type { ScoreConfig } from './config';
import { usableCeiling, cloudBaseAgl, estimateBlh, type Ceiling } from './ceiling';
import { clamp, finite, normalize } from './math';

const G = 9.81;
const CP = 1005;

/** Air density (kg/m³) at an elevation (m), standard atmosphere approximation. */
export function airDensity(elevation: number): number {
  return 1.225 * Math.exp(-(finite(elevation) ? Math.max(0, elevation) : 0) / 8500);
}

/**
 * Deardorff convective velocity scale (m/s): w* = ((g / T) · (H / (ρ·cp)) · blh)^(1/3).
 * H = upward sensible heat flux (W/m²), T in °C (converted to K), blh in m. 0 if H ≤ 0.
 */
export function deardorffWStar(H: number, temperatureC: number, blh: number, rho = 1.2): number {
  if (!(H > 0) || !(blh > 0) || !finite(temperatureC)) return 0;
  const T = temperatureC + 273.15;
  return Math.cbrt((G / T) * (H / (rho * CP)) * blh);
}

/**
 * Sign that turns a sensible heat flux field into "upward positive". Models differ in sign
 * convention, so look at sunny points: daytime heating must be upward. Returns +1 or −1.
 */
export function upwardFluxSign(
  flux: ArrayLike<number>,
  shortwave: ArrayLike<number>,
  minRadiation = 150,
): 1 | -1 {
  let sum = 0;
  for (let i = 0; i < flux.length; i++) {
    const h = flux[i]!;
    const sw = shortwave[i]!;
    if (finite(h) && sw > minRadiation) sum += Math.sign(h);
  }
  return sum < 0 ? -1 : 1;
}

/** SPEC §4.2 heuristic climb (m/s) when w* is not available. */
export function heuristicClimb(
  blh: number,
  shortwave: number,
  cloudLow: number,
  cfg: ScoreConfig['climb'],
): number {
  if (!finite(blh) || !finite(shortwave)) return 0;
  const cl = finite(cloudLow) ? clamp(cloudLow, 0, 100) : 0;
  return clamp(cfg.coeff * blh * (shortwave / cfg.radiationRef) * (1 - cl / 100), 0, cfg.max);
}

export interface ClimbInput {
  blh: number;
  shortwave: number;
  cloudLow: number;
  /** Upward sensible heat flux (W/m²), if the model provides it. */
  heatFlux?: number;
  temperature?: number;
  elevation?: number;
}

export interface ClimbEstimate {
  climb: number;
  source: 'wstar' | 'heuristic';
}

/** Climb estimate (m/s): Deardorff w* when the heat flux is available, else the heuristic. */
export function climbEstimate(i: ClimbInput, cfg: ScoreConfig['climb']): ClimbEstimate {
  if (finite(i.heatFlux) && finite(i.temperature) && finite(i.blh)) {
    const w = deardorffWStar(i.heatFlux, i.temperature, i.blh, airDensity(i.elevation ?? 0));
    return { climb: clamp(w * cfg.wStarFactor, 0, cfg.max), source: 'wstar' };
  }
  return { climb: heuristicClimb(i.blh, i.shortwave, i.cloudLow, cfg), source: 'heuristic' };
}

export function baseFactor(climb: number, cfg: ScoreConfig['base']): number {
  return finite(climb) ? normalize(climb, cfg.min, cfg.max) : 0;
}

/** terrain = min + (1 − min) · sunFactor. */
export function terrainFactor(sunFactor: number, cfg: ScoreConfig['terrain']): number {
  const s = finite(sunFactor) ? clamp(sunFactor, 0, 1) : 0;
  return cfg.min + (1 - cfg.min) * s;
}

/**
 * hotspotB = min + (1 − min) · hotspot (SPEC §4.2); hotspot is cfg.default where there is no
 * hotspot data. With `relative`, hotspotB is divided by its value at the default, so "no data"
 * is neutral (1) and hotspot data moves the score up or down from there (0.75..1.25 with the
 * default min 0.6). Without it, scores without hotspot data top out at 80.
 */
export function hotspotFactor(hotspot: number | undefined, cfg: ScoreConfig['hotspot']): number {
  const h = finite(hotspot) ? clamp(hotspot, 0, 1) : cfg.default;
  const f = cfg.min + (1 - cfg.min) * h;
  return cfg.relative ? f / (cfg.min + (1 - cfg.min) * cfg.default) : f;
}

/** 1 up to `start` km/h at 850 hPa, linear to 0 at `zero`. Unknown wind → 1. */
export function windPenalty(wind850: number | undefined, cfg: ScoreConfig['wind']): number {
  if (!finite(wind850)) return 1;
  return 1 - normalize(wind850, cfg.start, cfg.zero);
}

/** 1 up to `start` mm/h of precipitation, linear to 0 at `zero`. */
export function precipFactor(precip: number | undefined, cfg: ScoreConfig['precip']): number {
  if (!finite(precip)) return 1;
  return 1 - normalize(precip, cfg.start, cfg.zero);
}

export interface OverdevelopmentInput {
  cape?: number;
  /** CIN; sign ignored (Open-Meteo reports a magnitude). */
  cin?: number;
  liftedIndex?: number;
  /** Change in total cloud cover over the previous 2 h (percentage points). */
  cloudTrend?: number;
  /** Local hour of day. */
  hour: number;
}

/**
 * Overdevelopment risk 0..1: high CAPE with weak CIN, raised by a very negative lifted index
 * and by cloud cover building in the afternoon (SPEC §4.2).
 */
export function overdevelopmentRisk(
  i: OverdevelopmentInput,
  cfg: ScoreConfig['overdevelopment'],
): number {
  const cape = finite(i.cape) ? i.cape : 0;
  let risk = normalize(cape, cfg.capeLow, cfg.capeHigh);
  if (finite(i.liftedIndex) && i.liftedIndex <= cfg.liftedIndexUnstable) {
    risk = Math.max(risk, 0.5);
  }
  if (risk === 0) return 0;
  // Missing CIN counts as uncapped (the conservative choice).
  const cin = finite(i.cin) ? Math.abs(i.cin) : 0;
  const capped = normalize(cin, cfg.cinWeak, cfg.cinStrong);
  risk *= 1 - capped * (1 - cfg.cappedFactor);
  const building =
    i.hour >= cfg.afternoonHour && finite(i.cloudTrend) && i.cloudTrend >= cfg.cloudTrendRising;
  risk *= building ? 1 : 0.7;
  return clamp(risk, 0, 1);
}

export function overdevelopmentPenalty(risk: number, cfg: ScoreConfig['overdevelopment']): number {
  return 1 - cfg.maxPenalty * clamp(finite(risk) ? risk : 0, 0, 1);
}

export type RiskLevel = 'low' | 'moderate' | 'high';

export function riskLevel(risk: number): RiskLevel {
  if (risk >= 0.6) return 'high';
  if (risk >= 0.3) return 'moderate';
  return 'low';
}

/** All inputs for one cell and hour (SPEC §4.1). Unknown values may be NaN or omitted. */
export interface CellInput {
  /** Model boundary layer height (m AGL), if any model provides it. */
  blh?: number;
  temperature?: number;
  dewPoint?: number;
  shortwave?: number;
  /** Upward sensible heat flux (W/m²). */
  heatFlux?: number;
  cloudLow?: number;
  cloudTrend?: number;
  cape?: number;
  cin?: number;
  liftedIndex?: number;
  precip?: number;
  wind850?: number;
  sunFactor: number;
  hotspot?: number;
  /** Elevation (m MSL) used for the ceiling and air density. */
  elevation?: number;
  hour: number;
}

export interface CellScore {
  /** 0..100. */
  score: number;
  climb: number;
  climbSource: ClimbEstimate['source'];
  blh: number;
  blhSource: 'model' | 'estimate' | 'none';
  cloudBase: number;
  ceiling: Ceiling | null;
  base: number;
  terrain: number;
  hotspot: number;
  windPen: number;
  odRisk: number;
  odPen: number;
  precipPen: number;
}

/** SPEC §4.2: score = 100 · base · terrain · hotspotB · windPen · odPen (· precipitation). */
export function scoreCell(i: CellInput, cfg: ScoreConfig): CellScore {
  let blh = NaN;
  let blhSource: CellScore['blhSource'] = 'none';
  if (finite(i.blh)) {
    blh = i.blh;
    blhSource = 'model';
  } else if (finite(i.temperature) && finite(i.dewPoint)) {
    blh = estimateBlh(
      {
        temperature: i.temperature,
        dewPoint: i.dewPoint,
        shortwave: i.shortwave ?? NaN,
        cloudLow: i.cloudLow ?? NaN,
      },
      {
        ...cfg.blhEstimate,
        cumulusThreshold: cfg.cumulusThreshold,
        radiationRef: cfg.climb.radiationRef,
      },
    );
    if (finite(blh)) blhSource = 'estimate';
  }
  const c = climbEstimate(
    {
      blh,
      shortwave: i.shortwave ?? NaN,
      cloudLow: i.cloudLow ?? NaN,
      heatFlux: i.heatFlux,
      temperature: i.temperature,
      elevation: i.elevation,
    },
    cfg.climb,
  );
  const base = baseFactor(c.climb, cfg.base);
  const terrain = terrainFactor(i.sunFactor, cfg.terrain);
  const hotspot = hotspotFactor(i.hotspot, cfg.hotspot);
  const windPen = windPenalty(i.wind850, cfg.wind);
  const odRisk = overdevelopmentRisk(i, cfg.overdevelopment);
  const odPen = overdevelopmentPenalty(odRisk, cfg.overdevelopment);
  const precipPen = precipFactor(i.precip, cfg.precip);
  const score = clamp(100 * base * terrain * hotspot * windPen * odPen * precipPen, 0, 100);
  const cloudBase =
    finite(i.temperature) && finite(i.dewPoint) ? cloudBaseAgl(i.temperature, i.dewPoint) : NaN;
  const ceiling = usableCeiling({
    blh: finite(blh) ? blh : undefined,
    temperature: i.temperature,
    dewPoint: i.dewPoint,
    cloudLow: i.cloudLow,
    elevation: i.elevation,
    cumulusThreshold: cfg.cumulusThreshold,
  });
  return {
    score,
    climb: c.climb,
    climbSource: c.source,
    blh,
    blhSource,
    cloudBase,
    ceiling,
    base,
    terrain,
    hotspot,
    windPen,
    odRisk,
    odPen,
    precipPen,
  };
}
