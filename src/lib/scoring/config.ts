import type { StaleConfidenceConfig } from '../offline/stale';
/**
 * Tunable parameters of the v1 thermal score (SPEC §4.2). Everything the heuristic uses is
 * here so it can be calibrated later (e.g. against IGC flights in Learn mode).
 */
export interface ScoreConfig {
  climb: {
    /** Heuristic: climb = coeff · blh · (shortwave / radiationRef) · (1 − cloudLow/100). */
    coeff: number;
    radiationRef: number;
    /** Climb estimates are clamped to 0..max (m/s). */
    max: number;
    /** Multiplier applied to the Deardorff w* (1 = use w* as the climb estimate). */
    wStarFactor: number;
  };
  /** base = normalize(climb, min, max). */
  base: { min: number; max: number };
  /** terrain = min + (1 − min) · sunFactor (SPEC: 0.5 + 0.5 · sunFactor). */
  terrain: { min: number };
  /**
   * hotspotB = min + (1 − min) · hotspot; `default` is used where there is no hotspot data.
   * `relative`: divide by hotspotB(default), so no data = 1 (see hotspotFactor).
   */
  hotspot: { min: number; default: number; relative: boolean };
  /** 850 hPa wind (km/h): no penalty up to `start`, linear to 0 at `zero`. */
  wind: { start: number; zero: number };
  overdevelopment: {
    /** CAPE (J/kg) where the risk starts / is full. */
    capeLow: number;
    capeHigh: number;
    /** |CIN| (J/kg): below cinWeak convection is uncapped; above cinStrong it is well capped. */
    cinWeak: number;
    cinStrong: number;
    /** Capped convection still carries this fraction of the CAPE risk. */
    cappedFactor: number;
    /** Lifted index at or below which the air mass counts as very unstable (adds risk). */
    liftedIndexUnstable: number;
    /** Rising cloud cover (percentage points over the previous 2 h) in the afternoon. */
    cloudTrendRising: number;
    afternoonHour: number;
    /** Score multiplier at full risk is 1 − maxPenalty. */
    maxPenalty: number;
  };
  /** Precipitation (mm/h): no penalty up to `start`, linear to 0 at `zero`. */
  precip: { start: number; zero: number };
  /** Low cloud cover (%) at which cumulus is assumed and the ceiling is capped at cloud base. */
  cumulusThreshold: number;
  /** BLH estimate used when no model provides boundary_layer_height (see estimateBlh). */
  blhEstimate: { dryBase: number; dryRange: number; max: number };
  confidence: {
    weights: { agreement: number; leadTime: number; hotspot: number };
    /** Lead time (h) up to which the forecast counts as fresh, and where it bottoms out. */
    leadFull: number;
    leadZero: number;
    leadMin: number;
    /** Value used for a factor we cannot assess (no comparison model, no hotspot data). */
    unknown: number;
    /** Multiplier when BLH is an estimate rather than model output. */
    blhEstimateFactor: number;
    /** Below this, the heatmap is drawn hatched and faded. */
    lowThreshold: number;
    /** Saved (expired) forecast used offline: multiplier 1 → min between these ages (h). */
    stale: StaleConfidenceConfig;
  };
}

export const DEFAULT_SCORE_CONFIG: ScoreConfig = {
  climb: { coeff: 0.004, radiationRef: 800, max: 5, wStarFactor: 1 },
  base: { min: 0, max: 4 },
  terrain: { min: 0.5 },
  hotspot: { min: 0.6, default: 0.5, relative: true },
  wind: { start: 25, zero: 45 },
  overdevelopment: {
    capeLow: 500,
    capeHigh: 1500,
    cinWeak: 25,
    cinStrong: 100,
    cappedFactor: 0.3,
    liftedIndexUnstable: -4,
    cloudTrendRising: 10,
    afternoonHour: 12,
    maxPenalty: 0.7,
  },
  precip: { start: 0.2, zero: 1 },
  cumulusThreshold: 20,
  blhEstimate: { dryBase: 300, dryRange: 2200, max: 3500 },
  confidence: {
    weights: { agreement: 0.5, leadTime: 0.3, hotspot: 0.2 },
    leadFull: 12,
    leadZero: 72,
    leadMin: 0.3,
    unknown: 0.5,
    blhEstimateFactor: 0.9,
    lowThreshold: 0.5,
    stale: { fullHours: 1, zeroHours: 24, min: 0.4 },
  },
};
