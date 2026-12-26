import { OfflineError } from './cache';
import { ForecastApiError, exceededLimit } from './openMeteo';

/** Why a forecast could not be loaded, as far as it tells the pilot what to do about it. */
export type FailureKind = 'offline' | 'minute' | 'hour' | 'day' | 'down';

export interface LoadFailure {
  kind: FailureKind;
  /** The service's or the browser's own words, for diagnosis. */
  detail: string;
}

export function loadFailure(e: unknown): LoadFailure {
  const detail = e instanceof Error ? e.message : String(e);
  if (e instanceof OfflineError) return { kind: 'offline', detail };
  if (e instanceof ForecastApiError && e.status === 429)
    return { kind: exceededLimit(detail) ?? 'minute', detail };
  return { kind: 'down', detail };
}
