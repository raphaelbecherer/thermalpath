import type { LatLon } from '../routing/geo';

/** One position from the device GPS (or the simulator). */
export interface GpsFix extends LatLon {
  /** Milliseconds since the Unix epoch (flight time in the simulator). */
  time: number;
  /** GPS altitude, m (null when the device gives none). */
  alt: number | null;
  /** Horizontal / vertical accuracy, m (95 %), if known. */
  accuracy?: number | null;
  altAccuracy?: number | null;
  /** Course over ground (degrees) and ground speed (m/s) reported by the device, if any. */
  heading?: number | null;
  speed?: number | null;
}

/** A thermal reported live by the relay (pilots circling and climbing there). */
export interface LiveThermal extends LatLon {
  /** Average climb of the pilots there, m/s. */
  climbMs: number;
  /** Highest altitude reached there, m MSL, if known. */
  topM: number | null;
  /** Seconds since it was last seen. */
  ageS: number;
  pilots: number;
}

/** A nearby aircraft from the relay (anonymised). */
export interface LiveAircraft extends LatLon {
  id: string;
  altM: number | null;
  climbMs: number | null;
  circling: boolean;
  trackDeg: number | null;
  speedKmh: number | null;
  ageS: number;
  /** OGN aircraft type, e.g. "paraglider", "hang_glider", "glider". */
  type: string;
}

export type TargetKind = 'thermal' | 'live' | 'turnpoint' | 'goal';

/** Where the arrow points. */
export interface FlyTarget extends LatLon {
  /** Stable-ish id (for cue rate limiting): changes when the target changes. */
  id: string;
  kind: TargetKind;
  name?: string;
  /** Expected net climb for this glider, m/s (thermals only). */
  climbMs: number | null;
  confidence: number | null;
  /** True when live pilot data raised this thermal's rating. */
  liveBoosted: boolean;
}
