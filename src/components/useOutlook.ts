import { useMemo } from 'react';
import { DEFAULT_SCORE_CONFIG, areaOutlook, daySummary, type DaySummary } from '../lib/scoring';
import type { OutlookHour, OutlookInput } from '../lib/scoring';
import { HOURS, useForecastStore } from '../store/forecastStore';
import { useHotspotStore } from '../store/hotspotStore';
import { useTerrainStore } from '../store/terrainStore';

export interface Outlook {
  hours: OutlookHour[];
  summary: DaySummary | null;
}

type Key = Omit<OutlookInput, 'hours' | 'now' | 'config' | 'maxCells'>;
let last: { key: Key; value: Outlook } | null = null;

function outlookFor(key: Key): Outlook {
  if (last && (Object.keys(key) as Array<keyof Key>).every((k) => last!.key[k] === key[k]))
    return last.value;
  const hours = areaOutlook({
    ...key,
    hours: HOURS,
    now: new Date(),
    config: DEFAULT_SCORE_CONFIG,
  });
  const value = { hours, summary: daySummary(hours) };
  last = { key, value };
  return value;
}

/** The forecast or the terrain for the area on the map is still on its way. */
export function useAreaLoading(): boolean {
  const status = useForecastStore((s) => s.status);
  const view = useForecastStore((s) => s.view);
  const terrainView = useTerrainStore((s) => s.view);
  return status === 'idle' || status === 'loading' || (status === 'ready' && terrainView !== view);
}

/**
 * The selected day for the visible area: null until forecast and terrain are loaded, and when
 * there is no forecast for it (the last one shown was for another area).
 */
export function useOutlook(): Outlook | null {
  const forecast = useForecastStore((s) => s.forecast);
  const comparison = useForecastStore((s) => s.comparison);
  const staleSince = useForecastStore((s) => s.staleSince);
  const date = useForecastStore((s) => s.date);
  const terrain = useTerrainStore((s) => s.terrain);
  const hotspots = useHotspotStore((s) => s.provider);
  // A new area's forecast is here, its terrain is not yet: figures from both would be wrong.
  const status = useForecastStore((s) => s.status);
  const mixed = useAreaLoading() && status === 'ready';
  const none = status !== 'ready' && status !== 'loading';
  return useMemo(() => {
    if (!forecast || !terrain || none) return null;
    const value =
      mixed && last?.key.date === date
        ? last.value
        : outlookFor({ forecast, comparison, staleSince, date, terrain, hotspots });
    // While another day loads, the old forecast has no hours for it.
    return value.hours.some((h) => Number.isFinite(h.score)) ? value : null;
  }, [forecast, comparison, staleSince, date, terrain, hotspots, mixed, none]);
}
