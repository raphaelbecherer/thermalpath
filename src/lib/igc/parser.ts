import type { IgcFix, IgcFlight, IgcHeader } from './types';

export class IgcParseError extends Error {
  constructor(
    message: string,
    readonly code: 'noDate' | 'noFixes' | 'notIgc',
  ) {
    super(message);
    this.name = 'IgcParseError';
  }
}

const DAY_MS = 86_400_000;

/** DDMMmmm + N/S → degrees. */
function parseLat(s: string): number {
  const deg = Number(s.slice(0, 2));
  const min = Number(s.slice(2, 7)) / 1000;
  const v = deg + min / 60;
  return s[7] === 'S' ? -v : v;
}

/** DDDMMmmm + E/W → degrees. */
function parseLon(s: string): number {
  const deg = Number(s.slice(0, 3));
  const min = Number(s.slice(3, 8)) / 1000;
  const v = deg + min / 60;
  return s[8] === 'W' ? -v : v;
}

/** "DDMMYY" → "YYYY-MM-DD" (years 80–99 are 19xx, the IGC format dates from 1990s). */
function parseDate(ddmmyy: string): string | null {
  if (!/^\d{6}$/.test(ddmmyy)) return null;
  const dd = ddmmyy.slice(0, 2);
  const mm = ddmmyy.slice(2, 4);
  const yy = Number(ddmmyy.slice(4, 6));
  const year = yy >= 80 ? 1900 + yy : 2000 + yy;
  const d = Number(dd);
  const m = Number(mm);
  if (d < 1 || d > 31 || m < 1 || m > 12) return null;
  return `${year}-${mm}-${dd}`;
}

/** Value after the colon of "HFPLTPILOTINCHARGE:Jane Doe", or after a fixed prefix. */
function headerValue(line: string, prefixLen = 5): string | undefined {
  const i = line.indexOf(':');
  const v = (i >= 0 ? line.slice(i + 1) : line.slice(prefixLen)).trim();
  return v && v.toUpperCase() !== 'NIL' && v.toUpperCase() !== 'NOT SET' ? v : undefined;
}

const B_RECORD = /^B(\d{2})(\d{2})(\d{2})(\d{7}[NS])(\d{8}[EW])([AV])([-\d]{5})([-\d]{5})/;

/**
 * Parse an IGC file (FAI flight recorder format). Reads the A record (logger), H records
 * (date, pilot, glider, site) and B records (fixes); everything else is ignored. Times roll
 * over past midnight UTC. Throws {@link IgcParseError} when there is no date or no fix.
 */
export function parseIgc(text: string): IgcFlight {
  const lines = text.split(/\r?\n/);
  const header: Partial<IgcHeader> = {};
  const warnings: string[] = [];
  const raw: Array<{ secs: number; lat: number; lon: number; p: number; g: number; v: boolean }> =
    [];
  let bad = 0;
  let sawRecord = false;

  for (const line of lines) {
    const c = line[0];
    if (c === 'B') {
      const m = B_RECORD.exec(line);
      if (!m) {
        bad++;
        continue;
      }
      sawRecord = true;
      const secs = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
      const lat = parseLat(m[4]!);
      const lon = parseLon(m[5]!);
      if (
        secs >= 86_400 ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        Math.abs(lat) > 90 ||
        Math.abs(lon) > 180
      ) {
        bad++;
        continue;
      }
      raw.push({ secs, lat, lon, p: Number(m[7]), g: Number(m[8]), v: m[6] === 'A' });
    } else if (c === 'A') {
      sawRecord = true;
      header.logger ??= line.slice(1).trim() || undefined;
    } else if (c === 'H') {
      sawRecord = true;
      const code = line.slice(2, 5).toUpperCase();
      if (code === 'DTE') {
        // HFDTEDDMMYY or HFDTEDATE:DDMMYY,NN
        const digits = /(\d{6})/.exec(line.slice(5));
        const d = digits ? parseDate(digits[1]!) : null;
        if (d) header.date = d;
      } else if (code === 'PLT') header.pilot = headerValue(line);
      else if (code === 'GTY') header.gliderType = headerValue(line);
      else if (code === 'GID') header.gliderId = headerValue(line);
      else if (code === 'SIT') header.site = headerValue(line);
    }
  }

  if (!sawRecord) throw new IgcParseError('Not an IGC file', 'notIgc');
  if (raw.length === 0) throw new IgcParseError('The file has no position fixes', 'noFixes');
  if (!header.date) throw new IgcParseError('The file has no date (HFDTE record)', 'noDate');
  if (bad > 0) warnings.push(`${bad} unreadable B record(s) skipped`);

  const dayStart = Date.parse(`${header.date}T00:00:00Z`);
  const fixes: IgcFix[] = [];
  let dayOffset = 0;
  let prev = -1;
  let dropped = 0;
  for (const r of raw) {
    // Midnight UTC rollover (a later fix with an earlier clock time).
    if (prev >= 0 && r.secs < prev - 43_200) dayOffset += DAY_MS;
    const time = dayStart + dayOffset + r.secs * 1000;
    const last = fixes[fixes.length - 1];
    if (last && time <= last.time) {
      dropped++;
      continue;
    }
    prev = r.secs;
    fixes.push({
      time,
      lat: r.lat,
      lon: r.lon,
      pressureAlt: r.p === 0 ? null : r.p,
      gpsAlt: r.g === 0 ? null : r.g,
      valid: r.v,
    });
  }
  if (dropped > 0) warnings.push(`${dropped} duplicate or out-of-order fix(es) skipped`);

  const withBaro = fixes.filter((f) => f.pressureAlt !== null).length;
  const altitudeSource = withBaro >= fixes.length * 0.9 ? 'pressure' : 'gps';
  return {
    header: { date: header.date, ...stripUndefined(header) },
    fixes,
    altitudeSource,
    warnings,
  };
}

function stripUndefined(h: Partial<IgcHeader>): Omit<Partial<IgcHeader>, 'date'> {
  const out: Omit<Partial<IgcHeader>, 'date'> = {};
  if (h.pilot) out.pilot = h.pilot;
  if (h.gliderType) out.gliderType = h.gliderType;
  if (h.gliderId) out.gliderId = h.gliderId;
  if (h.site) out.site = h.site;
  if (h.logger) out.logger = h.logger;
  return out;
}

/** Altitude of a fix from the flight's chosen source (the other one as a fallback). */
export function fixAltitude(f: IgcFix, source: IgcFlight['altitudeSource']): number {
  const a = source === 'pressure' ? (f.pressureAlt ?? f.gpsAlt) : (f.gpsAlt ?? f.pressureAlt);
  return a ?? 0;
}
