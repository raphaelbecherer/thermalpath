import type { GroundTrack } from './vario';

export type HeadingSource = 'gps' | 'compass' | 'none';

/**
 * Which way the pilot is facing for the arrow: the GPS course while moving (≥ minSpeedMs),
 * otherwise the device compass, otherwise none (the arrow then shows the bearing north-up).
 */
export function chooseHeading(
  track: GroundTrack | null,
  compassDeg: number | null,
  minSpeedMs = 2,
): { deg: number | null; source: HeadingSource } {
  if (track && track.speedMs >= minSpeedMs) return { deg: track.courseDeg, source: 'gps' };
  if (compassDeg !== null && Number.isFinite(compassDeg))
    return { deg: normDeg(compassDeg), source: 'compass' };
  return { deg: null, source: 'none' };
}

export function normDeg(d: number): number {
  return ((d % 360) + 360) % 360;
}

/** Bearing relative to the heading, −180..180 (positive = to the right). */
export function relativeBearing(bearingDeg: number, headingDeg: number | null): number {
  const r = normDeg(bearingDeg - (headingDeg ?? 0));
  return r > 180 ? r - 360 : r;
}

/**
 * The direction `to`, written so that turning there from `from` goes the short way round: from
 * 350° to 10° is 370°. Keeps a turning needle from spinning back through a whole circle.
 */
export function shortWay(from: number, to: number): number {
  const turn = relativeBearing(to, from);
  return Math.abs(turn) < 1e-6 ? from : from + turn;
}

/**
 * Compass heading (degrees from north) from a deviceorientation event: iOS gives
 * `webkitCompassHeading`; elsewhere an absolute event's alpha is counter-clockwise from north.
 * `screenAngle` corrects for a rotated screen. Null when the event is not absolute.
 */
export function compassFromOrientation(
  e: { alpha: number | null; absolute: boolean; webkitCompassHeading?: number | null },
  screenAngle = 0,
): number | null {
  if (e.webkitCompassHeading != null && Number.isFinite(e.webkitCompassHeading))
    return normDeg(e.webkitCompassHeading + screenAngle);
  if (!e.absolute || e.alpha === null || !Number.isFinite(e.alpha)) return null;
  return normDeg(360 - e.alpha + screenAngle);
}

/** Whole degrees for display and speech (0 shown as 360 like a compass). */
export function bearingLabel(deg: number): number {
  const r = Math.round(normDeg(deg));
  return r === 0 ? 360 : r;
}
