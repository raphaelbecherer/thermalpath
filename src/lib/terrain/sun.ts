import SunCalc from 'suncalc';

const DEG = Math.PI / 180;

export interface SunPosition {
  /** Degrees above the horizon. */
  altitude: number;
  /** Compass azimuth (degrees from north, clockwise). */
  azimuth: number;
}

/** Sun position from suncalc (whose azimuth is measured from south, positive towards west). */
export function sunPosition(date: Date, lat: number, lon: number): SunPosition {
  const p = SunCalc.getPosition(date, lat, lon);
  return { altitude: p.altitude / DEG, azimuth: (p.azimuth / DEG + 180 + 360) % 360 };
}

/** Unit vector (east, north, up) towards the sun. */
export function sunVector(sun: SunPosition): [number, number, number] {
  const alt = sun.altitude * DEG;
  const az = sun.azimuth * DEG;
  return [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
}

/** Unit surface normal (east, north, up) for a slope (deg) facing `aspect` (deg from north). */
export function surfaceNormal(slope: number, aspect: number): [number, number, number] {
  const s = slope * DEG;
  const a = aspect * DEG;
  return [Math.sin(s) * Math.sin(a), Math.sin(s) * Math.cos(a), Math.cos(s)];
}

/**
 * Sun factor (SPEC §4.1): dot product of the surface normal and the sun vector, clamped to
 * 0..1. 0 when the sun is below the horizon. Terrain shadowing is not modelled yet.
 */
export function sunFactor(slope: number, aspect: number, sun: SunPosition): number {
  if (!(sun.altitude > 0) || Number.isNaN(slope)) return 0;
  const n = surfaceNormal(slope, Number.isNaN(aspect) ? 0 : aspect);
  const v = sunVector(sun);
  const dot = n[0] * v[0] + n[1] * v[1] + n[2] * v[2];
  return Math.min(1, Math.max(0, dot));
}
