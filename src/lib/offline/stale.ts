/**
 * Saved ("stale") forecasts: a forecast older than the cache TTL is never shown as current. It
 * is only used when fresh data cannot be fetched (offline, API down or rate-limited), with a
 * banner naming its fetch time, and its confidence is scaled down by age.
 */

export interface StaleConfidenceConfig {
  /** Age (h) up to which confidence is unchanged. */
  fullHours: number;
  /** Age (h) at which the factor reaches `min`. */
  zeroHours: number;
  min: number;
}

/** Age of a forecast in hours (0 if the clock is behind the fetch time). */
export function forecastAgeHours(fetchedAt: number, now: number): number {
  return Math.max(0, (now - fetchedAt) / 3_600_000);
}

/** Confidence multiplier for a forecast of this age: 1 → `min`, linear in between. */
export function staleConfidenceFactor(ageHours: number, cfg: StaleConfidenceConfig): number {
  if (!Number.isFinite(ageHours)) return cfg.min;
  if (ageHours <= cfg.fullHours) return 1;
  if (ageHours >= cfg.zeroHours) return cfg.min;
  const f = (ageHours - cfg.fullHours) / (cfg.zeroHours - cfg.fullHours);
  return 1 - f * (1 - cfg.min);
}

/** The oldest fetch time among the parts of a result (undefined if none were stale). */
export function oldestStale(...times: Array<number | undefined | null>): number | undefined {
  const xs = times.filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
  return xs.length ? Math.min(...xs) : undefined;
}

/** Fetch time label: "14:05" on the same day, otherwise "Mon 14:05" (local time). */
export function fetchTimeLabel(ms: number, lang: string, now = new Date()): string {
  const d = new Date(ms);
  const sameDay = d.toDateString() === now.toDateString();
  return new Intl.DateTimeFormat(lang, {
    ...(sameDay ? {} : { weekday: 'short' }),
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}
