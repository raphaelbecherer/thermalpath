import type { BBox } from '../forecast/types';
import type { TrackPoint } from '../igc';

export interface ArchiveConfig {
  /** Live forecast endpoint: it also serves past days (about three months back). */
  forecastUrl: string;
  /** Open-Meteo historical forecast archive (older dates). */
  historicalUrl: string;
  /** Dates up to this many days ago use the live endpoint. */
  recentDays: number;
  /** The archive has no ICON data before this date. */
  earliestDate: string;
  /** Dates up to this many days ahead are forecast. */
  aheadDays: number;
}

export type ArchiveSource =
  | { kind: 'forecast'; baseUrl: string }
  | { kind: 'archive'; baseUrl: string }
  | { kind: 'unavailable'; reason: 'future' | 'tooOld' };

const DAY = 86_400_000;

/** Which Open-Meteo endpoint has the forecast for a flight date ("YYYY-MM-DD", UTC). */
export function archiveSource(date: string, now: Date, cfg: ArchiveConfig): ArchiveSource {
  const d = Date.parse(`${date}T00:00:00Z`);
  const today = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  const days = Math.round((today - d) / DAY);
  if (days < -cfg.aheadDays) return { kind: 'unavailable', reason: 'future' };
  if (date < cfg.earliestDate) return { kind: 'unavailable', reason: 'tooOld' };
  if (days <= cfg.recentDays) return { kind: 'forecast', baseUrl: cfg.forecastUrl };
  return { kind: 'archive', baseUrl: cfg.historicalUrl };
}

/** Bounding box of the flown track, padded (degrees) so detours and nearby thermals fit. */
export function flightBBox(
  pts: readonly TrackPoint[],
  from: number,
  to: number,
  padDeg = 0.05,
): BBox {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (let i = from; i <= to; i++) {
    const p = pts[i]!;
    if (p.lon < w) w = p.lon;
    if (p.lon > e) e = p.lon;
    if (p.lat < s) s = p.lat;
    if (p.lat > n) n = p.lat;
  }
  const padLon = padDeg / Math.cos((((s + n) / 2) * Math.PI) / 180);
  return [w - padLon, s - padDeg, e + padLon, n + padDeg];
}

/** Local date and whole local hours spanned by [start, end] (UTC ms) at a UTC offset. */
export function localHours(
  start: number,
  end: number,
  utcOffsetSeconds: number,
): { date: string; hours: number[] } {
  const toLocal = (ms: number) => new Date(ms + utcOffsetSeconds * 1000);
  const a = toLocal(start);
  const b = toLocal(end);
  const date = a.toISOString().slice(0, 10);
  const last = b.toISOString().slice(0, 10) === date ? b.getUTCHours() : 23;
  const hours: number[] = [];
  for (let h = a.getUTCHours(); h <= last; h++) hours.push(h);
  return { date, hours };
}
