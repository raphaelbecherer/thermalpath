import { fixAltitude, type IgcFlight } from '../igc';
import type { GpsFix } from './types';

export interface ReplayPoint {
  time: number;
  lat: number;
  lon: number;
  alt: number;
}

/** Valid fixes of a parsed IGC flight as a replay track (GPS altitude preferred). */
export function replayTrack(flight: IgcFlight): ReplayPoint[] {
  const out: ReplayPoint[] = [];
  for (const f of flight.fixes) {
    if (!f.valid) continue;
    const alt = f.gpsAlt ?? fixAltitude(f, flight.altitudeSource);
    if (out.length > 0 && f.time <= out[out.length - 1]!.time) continue;
    out.push({ time: f.time, lat: f.lat, lon: f.lon, alt });
  }
  return out;
}

/**
 * The simulated GPS position `elapsedMs` after the replay started, linearly interpolated
 * between fixes. `speed` replays faster (2 = twice as fast); with `loop` the flight restarts
 * at the end (the fix time then jumps back), otherwise it stays at the last fix. The fix time
 * is flight time, so vario and track work as with a real GPS.
 */
export function replayAt(
  track: readonly ReplayPoint[],
  elapsedMs: number,
  opts: { speed?: number; loop?: boolean } = {},
): GpsFix | null {
  const first = track[0];
  const last = track[track.length - 1];
  if (!first || !last) return null;
  const duration = last.time - first.time;
  let t = Math.max(0, elapsedMs * (opts.speed ?? 1));
  if (duration <= 0) t = 0;
  else if (opts.loop ?? true) t %= duration;
  else t = Math.min(t, duration);
  const time = first.time + t;
  let lo = 0;
  let hi = track.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (track[mid]!.time <= time) lo = mid;
    else hi = mid;
  }
  const a = track[lo]!;
  const b = track[hi]!;
  const f = b.time > a.time ? Math.min(1, Math.max(0, (time - a.time) / (b.time - a.time))) : 0;
  return {
    time,
    lat: a.lat + f * (b.lat - a.lat),
    lon: a.lon + f * (b.lon - a.lon),
    alt: a.alt + f * (b.alt - a.alt),
    accuracy: 5,
    altAccuracy: 10,
    heading: null,
    speed: null,
  };
}
