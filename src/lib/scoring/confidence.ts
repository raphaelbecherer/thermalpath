import type { ScoreConfig } from './config';
import { clamp, finite, normalize } from './math';
import { staleConfidenceFactor } from '../offline/stale';

export interface ModelSample {
  /** Climb estimate (m/s) computed the same way for both models. */
  climb: number;
  cloudLow: number;
  wind850: number;
}

/**
 * Agreement 0..1 between two models (icon_d2 vs icon_eu) at one cell: 1 = identical, falling
 * with the climb difference (1.5 m/s), low cloud difference (50 %) and 850 hPa wind
 * difference (20 km/h). Missing components are skipped; all missing → NaN.
 */
export function modelAgreement(a: ModelSample, b: ModelSample): number {
  const parts: Array<[number, number]> = [
    [Math.abs(a.climb - b.climb) / 1.5, 0.5],
    [Math.abs(a.cloudLow - b.cloudLow) / 50, 0.3],
    [Math.abs(a.wind850 - b.wind850) / 20, 0.2],
  ];
  let sum = 0;
  let wsum = 0;
  for (const [d, w] of parts) {
    if (!finite(d)) continue;
    sum += Math.min(1, d) * w;
    wsum += w;
  }
  return wsum === 0 ? NaN : clamp(1 - sum / wsum, 0, 1);
}

/** 1 for lead times up to leadFull hours, falling linearly to leadMin at leadZero hours. */
export function leadTimeFactor(leadHours: number, cfg: ScoreConfig['confidence']): number {
  if (!finite(leadHours)) return cfg.unknown;
  const f = normalize(leadHours, cfg.leadFull, cfg.leadZero);
  return 1 - f * (1 - cfg.leadMin);
}

export interface ConfidenceInput {
  /** Model agreement 0..1, NaN/undefined if no second model is available. */
  agreement?: number;
  leadHours: number;
  /** Hotspot data density 0..1, undefined until hotspot layers exist. */
  hotspotDensity?: number;
  blhEstimated: boolean;
  /** Age (h) of a saved forecast shown because fresh data was unavailable; 0/undefined = current. */
  staleHours?: number;
}

/**
 * Confidence 0..1: weighted model agreement, lead time and hotspot density (SPEC §4.2), reduced
 * for estimated BLH and for saved forecasts shown offline.
 */
export function confidence(i: ConfidenceInput, cfg: ScoreConfig['confidence']): number {
  const w = cfg.weights;
  const agreement = finite(i.agreement) ? clamp(i.agreement, 0, 1) : cfg.unknown;
  const density = finite(i.hotspotDensity) ? clamp(i.hotspotDensity, 0, 1) : cfg.unknown;
  const total = w.agreement + w.leadTime + w.hotspot;
  const c =
    (w.agreement * agreement +
      w.leadTime * leadTimeFactor(i.leadHours, cfg) +
      w.hotspot * density) /
    total;
  const stale = i.staleHours ? staleConfidenceFactor(i.staleHours, cfg.stale) : 1;
  return clamp(c * (i.blhEstimated ? cfg.blhEstimateFactor : 1) * stale, 0, 1);
}
