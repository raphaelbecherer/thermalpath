/** IGC flight data (FAI IGC flight recorder format). Plain data, structured-clone safe. */

export interface IgcFix {
  /** Milliseconds since the Unix epoch (UTC). */
  time: number;
  lat: number;
  lon: number;
  /** Pressure altitude (m, ISA), null when the logger recorded none (0). */
  pressureAlt: number | null;
  /** GNSS altitude (m above the ellipsoid / geoid), null when none (0). */
  gpsAlt: number | null;
  /** 'A' = 3D fix, 'V' = 2D or no GPS fix. */
  valid: boolean;
}

export interface IgcHeader {
  /** UTC date of the first fix, "YYYY-MM-DD" (from HFDTE). */
  date: string;
  pilot?: string;
  gliderType?: string;
  gliderId?: string;
  site?: string;
  /** Logger manufacturer and id from the A record. */
  logger?: string;
}

export interface IgcFlight {
  header: IgcHeader;
  fixes: IgcFix[];
  /** Which altitude the analysis uses: pressure when the logger has a baro sensor. */
  altitudeSource: 'pressure' | 'gps';
  /** Lines that could not be parsed (count), and other non-fatal problems. */
  warnings: string[];
}
