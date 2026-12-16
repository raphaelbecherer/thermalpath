import { bearingLabel } from './heading';
import type { MarginClass } from './glide';
import type { FlyTarget } from './types';

export type CueLang = 'en' | 'de';

/** i18next-style translate function (the cue sentences live in src/i18n). */
export type Translate = (key: string, params?: Record<string, string | number>) => string;

export interface CueInput {
  target: FlyTarget;
  distanceM: number;
  bearingDeg: number;
  margin: MarginClass;
}

export function formatNumber(x: number, decimals: number, lang: CueLang): string {
  const s = x.toFixed(decimals);
  return lang === 'de' ? s.replace('.', ',') : s;
}

/** Spoken distance: metres (rounded to 50) below 1 km, one decimal up to 10 km, then whole km. */
export function cueDistance(
  m: number,
  lang: CueLang,
): { key: 'fly.cue.m' | 'fly.cue.km'; value: string } {
  if (m < 975) return { key: 'fly.cue.m', value: String(Math.max(50, Math.round(m / 50) * 50)) };
  const km = m / 1000;
  return { key: 'fly.cue.km', value: formatNumber(km, km < 9.95 ? 1 : 0, lang) };
}

/** Climb rounded to 0.5 m/s ("2", "1.5"). */
export function cueClimb(ms: number, lang: CueLang): string {
  const r = Math.max(0.5, Math.round(ms * 2) / 2);
  return formatNumber(r, Number.isInteger(r) ? 0 : 1, lang);
}

/**
 * The spoken sentence, e.g. "Next thermal 1.2 kilometres, bearing 240, expected 2 metres."
 * A red glide margin is announced first.
 */
export function cueText(t: Translate, c: CueInput, lang: CueLang): string {
  const d = cueDistance(c.distanceM, lang);
  const distance = t(d.key, { value: d.value });
  const bearing = bearingLabel(c.bearingDeg);
  let main: string;
  const k = c.target.kind;
  if ((k === 'thermal' || k === 'live') && c.target.climbMs !== null)
    main = t(k === 'live' ? 'fly.cue.live' : 'fly.cue.thermal', {
      distance,
      bearing,
      climb: cueClimb(c.target.climbMs, lang),
    });
  else if (k === 'goal') main = t('fly.cue.goal', { distance, bearing });
  else if (k === 'turnpoint') main = t('fly.cue.turnpoint', { distance, bearing });
  else main = t('fly.cue.thermalNoClimb', { distance, bearing });
  return c.margin === 'red' ? `${t('fly.cue.marginRed')} ${main}` : main;
}

export interface CueConfig {
  /** Never speak more often than this, ms. */
  minIntervalMs: number;
  /** Repeat the current target's cue (updated distance/bearing) after this long, ms. */
  repeatMs: number;
}

export const DEFAULT_CUE_CONFIG: CueConfig = { minIntervalMs: 15_000, repeatMs: 60_000 };

export interface CueState {
  lastAt: number | null;
  lastTargetId: string | null;
  lastMargin: MarginClass | null;
}

export const INITIAL_CUE_STATE: CueState = { lastAt: null, lastTargetId: null, lastMargin: null };

/**
 * Rate limit for spoken cues: at most one per minIntervalMs; speak when the target changes,
 * when the glide margin turns red, or every repeatMs otherwise.
 */
export function shouldSpeak(
  s: CueState,
  now: number,
  targetId: string,
  margin: MarginClass,
  cfg: CueConfig = DEFAULT_CUE_CONFIG,
): boolean {
  if (s.lastAt === null) return true;
  const elapsed = now - s.lastAt;
  if (elapsed < cfg.minIntervalMs) return false;
  if (targetId !== s.lastTargetId) return true;
  if (margin === 'red' && s.lastMargin !== 'red') return true;
  return elapsed >= cfg.repeatMs;
}
