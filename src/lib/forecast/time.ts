/** Local date as "YYYY-MM-DD". */
export function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Today plus the next `extraDays` days, as local dates. */
export function forecastDates(now: Date, extraDays = 2): string[] {
  return Array.from({ length: extraDays + 1 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    return localDate(d);
  });
}

export function hourRange(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** Index of "YYYY-MM-DDTHH:00" in the time axis, or -1. */
export function timeIndex(times: readonly string[], date: string, hour: number): number {
  return times.indexOf(`${date}T${String(hour).padStart(2, '0')}:00`);
}

/** Default slider hour: the current hour clamped to the slider range (today), else midday. */
export function defaultHour(now: Date, first: number, last: number, isToday: boolean): number {
  if (!isToday) return Math.min(last, Math.max(first, 13));
  return Math.min(last, Math.max(first, now.getHours()));
}

/**
 * Absolute instant of a forecast time "YYYY-MM-DDTHH:MM". With the location's UTC offset
 * (from Open-Meteo) the result is exact; without it the browser's time zone is assumed.
 */
export function forecastTimeToDate(time: string, utcOffsetSeconds?: number): Date {
  const [y, mo, d] = time.slice(0, 10).split('-').map(Number);
  const h = Number(time.slice(11, 13));
  const mi = Number(time.slice(14, 16)) || 0;
  if (typeof utcOffsetSeconds === 'number') {
    return new Date(Date.UTC(y!, mo! - 1, d!, h, mi) - utcOffsetSeconds * 1000);
  }
  return new Date(y!, mo! - 1, d!, h, mi);
}
