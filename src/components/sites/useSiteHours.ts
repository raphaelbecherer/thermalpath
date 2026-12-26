import { useMemo } from 'react';
import { config } from '../../config';
import { DEFAULT_SCORE_CONFIG, type HotspotProvider } from '../../lib/scoring';
import {
  siteHourlyScores,
  siteRating,
  type LaunchSite,
  type SiteHour,
  type SiteRating,
} from '../../lib/sites';
import { HOURS, useForecastStore } from '../../store/forecastStore';
import { useSitesStore, type SiteForecasts } from '../../store/sitesStore';
import { useHotspotStore } from '../../store/hotspotStore';

export interface SiteDay {
  hours: SiteHour[];
  rating: SiteRating;
}

/** Site id → its hours and rating, for one date. */
export type SiteDays = Record<string, SiteDay>;

type Args = [LaunchSite[], SiteForecasts, HotspotProvider | undefined];
let last: { args: Args; value: Record<string, SiteDays> } | null = null;

/**
 * All sites on all days. Several components need this at once (map markers, list, day selector),
 * so the last result is shared instead of computed per component.
 */
function allSiteDays(...args: Args): Record<string, SiteDays> {
  if (last && args.every((a, i) => a === last!.args[i])) return last.value;
  const [sites, forecasts, hotspots] = args;
  const now = new Date();
  const value: Record<string, SiteDays> = {};
  for (const date of forecasts.dates) {
    const day: SiteDays = (value[date] = {});
    for (const site of sites) {
      const fc = forecasts.byId[site.id];
      if (!fc) continue;
      const hours = siteHourlyScores({
        site,
        forecast: fc,
        comparison: forecasts.comparisonById?.[site.id] ?? null,
        date,
        hours: HOURS,
        now,
        config: DEFAULT_SCORE_CONFIG,
        hotspots,
        defaultSlope: config.sites.defaultSlope,
        windFit: config.sites.windFit,
        staleSince: forecasts.staleSince,
      });
      day[site.id] = { hours, rating: siteRating(hours, config.sites.bestWindow) };
    }
  }
  last = { args, value };
  return value;
}

function useAllSiteDays(): Record<string, SiteDays> {
  const sites = useSitesStore((s) => s.sites);
  const forecasts = useSitesStore((s) => s.forecasts);
  const hotspots = useHotspotStore((s) => s.provider);
  return useMemo(
    () => (forecasts ? allSiteDays(sites, forecasts, hotspots) : {}),
    [sites, forecasts, hotspots],
  );
}

/** The launch sites' forecasts are still on their way (they follow the map's forecast). */
export function useSitesLoading(): boolean {
  return useSitesStore((s) => s.forecastStatus === 'idle' || s.forecastStatus === 'loading');
}

const NONE: SiteDays = {};

/** Hourly scores and the rating of every site for the selected day (empty until loaded). */
export function useSiteDays(): SiteDays {
  const date = useForecastStore((s) => s.date);
  return useAllSiteDays()[date] ?? NONE;
}

export interface DayBest {
  site: LaunchSite;
  score: number;
  hour: number;
}

/** The best launch site of each day: date → site, score and hour; null when nothing fits. */
export function useDayBests(): Record<string, DayBest | null> {
  const all = useAllSiteDays();
  const sites = useSitesStore((s) => s.sites);
  return useMemo(() => {
    const out: Record<string, DayBest | null> = {};
    for (const [date, days] of Object.entries(all)) {
      let best: DayBest | null = null;
      for (const site of sites) {
        const b = days[site.id]?.rating.best;
        if (b && (!best || b.score > best.score)) best = { site, score: b.score, hour: b.hour };
      }
      out[date] = best;
    }
    return out;
  }, [all, sites]);
}
