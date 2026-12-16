import { clamp, finite } from './math';

/** Convective cloud base above ground (m), Espy's approximation: 125 m per °C of spread. */
export function cloudBaseAgl(temperature: number, dewPoint: number): number {
  return Math.max(0, 125 * (temperature - dewPoint));
}

/** Low cloud cover (%) above which we assume cumulus caps the climb at cloud base. */
export const CUMULUS_THRESHOLD = 20;

export interface CeilingInput {
  blh?: number;
  temperature?: number;
  dewPoint?: number;
  cloudLow?: number;
  elevation?: number;
  cumulusThreshold?: number;
}

export interface Ceiling {
  agl: number;
  msl: number;
  source: 'blh' | 'cloudbase';
}

/**
 * Usable ceiling (SPEC §4.2): terrain + boundary layer height, capped at cloud base if
 * cumulus is forecast. Without BLH the cloud base estimate is used.
 */
export function usableCeiling(i: CeilingInput): Ceiling | null {
  const elev = finite(i.elevation) ? i.elevation : 0;
  const base =
    finite(i.temperature) && finite(i.dewPoint) ? cloudBaseAgl(i.temperature, i.dewPoint) : NaN;
  const cuThreshold = i.cumulusThreshold ?? CUMULUS_THRESHOLD;
  if (finite(i.blh)) {
    const capped =
      finite(base) && finite(i.cloudLow) && i.cloudLow >= cuThreshold
        ? Math.min(i.blh, base)
        : i.blh;
    return { agl: capped, msl: elev + capped, source: 'blh' };
  }
  if (finite(base)) return { agl: base, msl: elev + base, source: 'cloudbase' };
  return null;
}

export interface BlhEstimateInput {
  temperature: number;
  dewPoint: number;
  /** Shortwave radiation (W/m²). */
  shortwave: number;
  /** Low cloud cover (%). */
  cloudLow: number;
}

export interface BlhEstimateParams {
  dryBase: number;
  dryRange: number;
  max: number;
  cumulusThreshold: number;
  radiationRef: number;
}

/**
 * Boundary layer height estimate (m AGL) for models without `boundary_layer_height`
 * (Open-Meteo's ICON models). Documented heuristic, not physics:
 *
 * - With cumulus (cloudLow ≥ threshold) the convective layer reaches the condensation level,
 *   so BLH ≈ cloud base = 125 m · (T − Td).
 * - Without cumulus ("blue" thermals) the layer is limited by daytime heating:
 *   BLH ≈ dryBase + dryRange · √(shortwave / radiationRef), but never above the cloud base
 *   (air reaching it would form cumulus).
 *
 * The result is capped at `max`.
 */
export function estimateBlh(i: BlhEstimateInput, p: BlhEstimateParams): number {
  if (!finite(i.temperature) || !finite(i.dewPoint)) return NaN;
  const lcl = cloudBaseAgl(i.temperature, i.dewPoint);
  if (finite(i.cloudLow) && i.cloudLow >= p.cumulusThreshold) return Math.min(lcl, p.max);
  const r = clamp(finite(i.shortwave) ? i.shortwave / p.radiationRef : 0, 0, 1.25);
  const dry = p.dryBase + p.dryRange * Math.sqrt(r);
  return Math.min(lcl, dry, p.max);
}
