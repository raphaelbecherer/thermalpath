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

/** Rounded to the nearest `step`, without grouping ("2480"); an en dash when unknown. */
export function rounded(x: number, step = 1): string {
  if (!Number.isFinite(x)) return '–';
  const r = Math.round(x / step) * step;
  return String(r === 0 ? 0 : r);
}

/** Local "YYYY-MM-DD" as text in the language, e.g. { weekday: 'short', day: 'numeric' }. */
export function dateText(date: string, lang: string, opts: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(lang, opts).format(new Date(y!, m! - 1, d!));
}
