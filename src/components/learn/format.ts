/** "2 h 05 min", "12 min" or "45 s". */
export function fmtDuration(s: number): string {
  if (!Number.isFinite(s)) return '–';
  const total = Math.round(s);
  if (total < 60) return `${total} s`;
  const h = Math.floor(total / 3600);
  const m = Math.round((total - h * 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, '0')} min`;
}

/**
 * "HH:MM" at the flight's location when its UTC offset is known (from the forecast), else in
 * the browser's time zone.
 */
export function fmtTime(ms: number, utcOffsetSeconds: number | null): string {
  if (utcOffsetSeconds === null) {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  return new Date(ms + utcOffsetSeconds * 1000).toISOString().slice(11, 16);
}
