/** "14:00" for the hour 14. */
export function hh(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

/** Span of the hours `first` to `last`: the hour 14 lasts from 14:00 to 15:00. */
export function hourSpan(first: number, last: number): string {
  return `${hh(first)}–${hh(last + 1)}`;
}

/** Hours as a compact list of spans, "10:00–11:00, 13:00–16:00". */
export function hourSpans(hours: readonly number[]): string {
  const sorted = [...new Set(hours)].sort((a, b) => a - b);
  const out: string[] = [];
  let start = -1;
  sorted.forEach((h, i) => {
    if (i === 0 || h !== sorted[i - 1]! + 1) start = h;
    if (sorted[i + 1] !== h + 1) out.push(hourSpan(start, h));
  });
  return out.join(', ');
}

/** Number with a fixed count of decimals in the language's notation ("2.1", German "2,1"). */
export function decimal(x: number, digits: number, lang: string): string {
  if (!Number.isFinite(x)) return '–';
  return new Intl.NumberFormat(lang, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: false,
  }).format(x);
}

/** A rate with its sign, "+2.1" or "−1.4" (with a real minus). */
export function signed(x: number, digits: number, lang: string): string {
  if (!Number.isFinite(x)) return '–';
  const text = decimal(Math.abs(x), digits, lang);
  const zero = Number(Math.abs(x).toFixed(digits)) === 0;
  return zero ? text : `${x > 0 ? '+' : '−'}${text}`;
}

/** Rounded to the nearest `step`, without grouping ("2480"); an en dash when unknown. */
export function rounded(x: number, step = 1): string {
  if (!Number.isFinite(x)) return '–';
  const r = Math.round(x / step) * step;
  return String(r === 0 ? 0 : r);
}

/** Like `rounded` for figures that can get long: "9870", but "10,230" (German "10.230"). */
export function grouped(x: number, step: number, lang: string): string {
  if (!Number.isFinite(x)) return '–';
  const r = Math.round(x / step) * step;
  return new Intl.NumberFormat(lang, { useGrouping: 'min2' }).format(r === 0 ? 0 : r);
}

/** A distance at a glance, as value and unit: "560 m", "2.4 km", "12 km". */
export function distanceParts(m: number, lang: string): { value: string; unit: 'm' | 'km' } {
  const near = Math.round(m / 10) * 10;
  if (near < 1000) return { value: String(near), unit: 'm' };
  const km = m / 1000;
  return { value: decimal(km, km < 9.95 ? 1 : 0, lang), unit: 'km' };
}

/** A time span at a glance: "2:05 h", "12 min" or "45 s". */
export function durationText(seconds: number): string {
  if (!Number.isFinite(seconds)) return '–';
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  return min < 60 ? `${min} min` : `${hoursMinutes(s)} h`;
}

/** Hours and minutes of a time span without a unit, "2:05". */
export function hoursMinutes(seconds: number): string {
  if (!Number.isFinite(seconds)) return '–';
  const min = Math.round(seconds / 60);
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
}

/** "14:05" for a moment (ms, UTC) at a place with this UTC offset (s). */
export function clock(ms: number, offsetS: number): string {
  return Number.isFinite(ms) ? new Date(ms + offsetS * 1000).toISOString().slice(11, 16) : '–';
}

/** Local "YYYY-MM-DD" as text in the language, e.g. { weekday: 'short', day: 'numeric' }. */
export function dateText(date: string, lang: string, opts: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(lang, opts).format(new Date(y!, m! - 1, d!));
}
