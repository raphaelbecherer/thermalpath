import { useMemo } from 'react';
import { config } from '../../config';
import { DEFAULT_SCORE_CONFIG } from '../../lib/scoring';
import { siteHourlyScores, siteRating, type SiteHour, type SiteRating } from '../../lib/sites';
import { HOURS, useForecastStore } from '../../store/forecastStore';
import { useSitesStore } from '../../store/sitesStore';
import { useHotspotStore } from '../../store/hotspotStore';

export interface SiteDay {
  hours: SiteHour[];
  rating: SiteRating;
}

/** Hourly scores and the rating of every site for the selected day (empty until loaded). */
export function useSiteDays(): Record<string, SiteDay> {
  const sites = useSitesStore((s) => s.sites);
  const forecasts = useSitesStore((s) => s.forecasts);
  const date = useForecastStore((s) => s.date);
  const hotspots = useHotspotStore((s) => s.provider);
  return useMemo(() => {
    const out: Record<string, SiteDay> = {};
    if (!forecasts || forecasts.date !== date) return out;
    const now = new Date();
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
      out[site.id] = { hours, rating: siteRating(hours, config.sites.bestWindow) };
    }
    return out;
  }, [sites, forecasts, date, hotspots]);
}

export const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
