import { LAUNCHABLE, type WindFit } from './wind';

export interface WindowHour {
  hour: number;
  score: number;
  confidence: number;
  fit: WindFit;
}

export interface BestWindowConfig {
  /** A day whose best launchable hour scores below this has no window. */
  minScore: number;
  /** Hours in the window score at least this fraction of the peak. */
  relative: number;
}

export const DEFAULT_BEST_WINDOW: BestWindowConfig = { minScore: 20, relative: 0.75 };

export interface BestWindow {
  /** First and last hour of the window (inclusive). */
  start: number;
  end: number;
  peakHour: number;
  peakScore: number;
  meanScore: number;
  meanConfidence: number;
}

export function isLaunchable(h: WindowHour): boolean {
  return Number.isFinite(h.score) && LAUNCHABLE.includes(h.fit);
}

/**
 * Best flying window of a day: the run of consecutive launchable hours (wind fits the launch)
 * scoring at least max(minScore, relative · peak), with the highest total score. Ties go to
 * the earlier run. Null if no launchable hour reaches minScore.
 */
export function bestWindow(
  hours: readonly WindowHour[],
  cfg: BestWindowConfig = DEFAULT_BEST_WINDOW,
): BestWindow | null {
  const sorted = [...hours].sort((a, b) => a.hour - b.hour);
  const ok = sorted.filter(isLaunchable);
  if (ok.length === 0) return null;
  const peak = Math.max(...ok.map((h) => h.score));
  if (peak < cfg.minScore) return null;
  const threshold = Math.max(cfg.minScore, cfg.relative * peak);

  let best: WindowHour[] = [];
  let bestSum = -Infinity;
  let run: WindowHour[] = [];
  const close = () => {
    const sum = run.reduce((s, h) => s + h.score, 0);
    if (run.length > 0 && sum > bestSum) {
      best = run;
      bestSum = sum;
    }
    run = [];
  };
  for (const h of sorted) {
    const prev = run[run.length - 1];
    if (prev && h.hour !== prev.hour + 1) close();
    if (isLaunchable(h) && h.score >= threshold) run.push(h);
    else close();
  }
  close();

  const top = best.reduce((a, b) => (b.score > a.score ? b : a));
  const confs = best.map((h) => h.confidence).filter(Number.isFinite);
  return {
    start: best[0]!.hour,
    end: best[best.length - 1]!.hour,
    peakHour: top.hour,
    peakScore: top.score,
    meanScore: bestSum / best.length,
    meanConfidence: confs.length ? confs.reduce((s, c) => s + c, 0) / confs.length : NaN,
  };
}

export interface SiteRating {
  /** Best launchable hour, or null if the wind never fits / no data. */
  best: { hour: number; score: number; confidence: number } | null;
  /** Best hour ignoring the launch wind (shown when the wind never fits). */
  bestAny: { hour: number; score: number } | null;
  window: BestWindow | null;
  /** True if any hour has launchable wind. */
  windOk: boolean;
}

/** Quick "today's rating" for the site list: the best hour and the best window. */
export function siteRating(
  hours: readonly WindowHour[],
  cfg: BestWindowConfig = DEFAULT_BEST_WINDOW,
): SiteRating {
  const pick = (hs: readonly WindowHour[]) =>
    hs.reduce<WindowHour | null>((a, b) => (!a || b.score > a.score ? b : a), null);
  const ok = hours.filter(isLaunchable);
  const b = pick(ok);
  const any = pick(hours.filter((h) => Number.isFinite(h.score)));
  return {
    best: b ? { hour: b.hour, score: b.score, confidence: b.confidence } : null,
    bestAny: any ? { hour: any.hour, score: any.score } : null,
    window: bestWindow(hours, cfg),
    windOk: ok.length > 0,
  };
}

/** Sort key for "best rating first": launchable best score, sites without one last. */
export function ratingSortValue(r: SiteRating | undefined): number {
  return r?.best ? r.best.score : -1;
}
