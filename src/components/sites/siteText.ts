import type { TFunction } from 'i18next';
import { compass16, type LaunchSite, type SiteHour } from '../../lib/sites';
import { hh, hourSpan, hourSpans } from '../../lib/format';
import { DEFAULT_SCORE_CONFIG as CFG } from '../../lib/scoring';
import type { SiteDay } from './useSiteHours';

/** The day at a site in a few words: "best 73 at 14:00", or why there is no rating. */
export function siteSummary(t: TFunction, day: SiteDay | undefined): string {
  if (!day || !day.rating.bestAny) return t('sites.noData');
  if (!day.rating.best) return t('sites.windNever');
  return t('sites.best', {
    score: Math.round(day.rating.best.score),
    time: hh(day.rating.best.hour),
  });
}

/** Best window as "12:00–16:00", or null. */
export function siteWindow(day: SiteDay | undefined): string | null {
  const w = day?.rating.window;
  return w ? hourSpan(w.start, w.end) : null;
}

/** "W 14 km/h" */
export function windShort(t: TFunction, wind: SiteHour['wind']): string {
  return wind
    ? `${t(`compass16.${compass16(wind.dirFrom)}`)} ${Math.round(wind.speed)} km/h`
    : t('sites.fit.unknown');
}

export const launchDirs = (t: TFunction, site: LaunchSite) =>
  site.wind.map((d) => t(`compass16.${d}`)).join(', ');

/** Weather and launch-wind risks of the day at a site, with their hours (always shown). */
export function siteWarnings(t: TFunction, day: SiteDay | undefined): string[] {
  if (!day) return [];
  const at = (pred: (x: SiteHour) => boolean) => day.hours.filter(pred).map((x) => x.hour);
  const checks: Array<[key: 'overdevelopment' | 'precipitation' | 'wind850' | 'strong', number[]]> =
    [
      ['overdevelopment', at((x) => x.odRisk !== 'low')],
      ['precipitation', at((x) => x.precip > CFG.precip.start)],
      ['wind850', at((x) => x.wind850 > CFG.wind.start)],
      ['strong', at((x) => x.fit === 'strong')],
    ];
  return checks
    .filter(([, hours]) => hours.length > 0)
    .map(([key, hours]) => t(`sites.warnings.${key}`, { hours: hourSpans(hours) }));
}
